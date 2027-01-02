import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { CheckpointStore } from '../src/host/checkpoint/store.ts'
import { SessionCutStore } from '../src/host/checkpoint/cut-store.ts'
import { SessionCleanupRegistry } from '../src/host/session-cleanup/cleanup.ts'
import {
  createCheckpointCleaner,
  createContextExcludeCleaner,
  createSessionMoveBackupCleaner,
} from '../src/host/session-cleanup/plugin-purge.ts'
import { purgeDeletedSessionLeftovers } from '../src/host/session-cleanup/purge.ts'
import { installSessionDeletedCleanup } from '../src/host/session-cleanup/session-deleted.ts'

const sessionId = 'session-01234567-89ab-cdef-0123-456789abcdef' as SessionId

function digest(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

describe('SessionCleanupRegistry', () => {
  it('runs registered cleaners and reports failures without aborting siblings', async () => {
    const registry = new SessionCleanupRegistry()
    const ok = vi.fn(async () => undefined)
    const fail = vi.fn(async () => {
      throw new Error('boom')
    })
    registry.register({ id: 'ok', label: 'ok', purge: ok })
    registry.register({ id: 'fail', label: 'fail', purge: fail })
    const reports = await registry.purgeAll(sessionId, new AbortController().signal)
    expect(ok).toHaveBeenCalledOnce()
    expect(fail).toHaveBeenCalledOnce()
    expect(reports).toEqual([
      { id: 'ok', label: 'ok', ok: true },
      { id: 'fail', label: 'fail', ok: false, detail: 'boom' },
    ])
  })
})

describe('plugin purge cleaners', () => {
  let root = ''

  afterEach(async () => {
    if (root !== '') await import('node:fs/promises').then(fs => fs.rm(root, { recursive: true, force: true }))
  })

  it('removes checkpoint store rows and context-exclude files', async () => {
    root = await mkdtemp(join(tmpdir(), 'ae-session-delete-'))
    const checkpointRoot = join(root, 'checkpoint')
    const store = new CheckpointStore(checkpointRoot)
    const cutStore = new SessionCutStore(join(checkpointRoot, 'cuts'))
    await store.replace(sessionId, [])
    // Seed a checkpoint file by writing store schema directly after ensure.
    await mkdir(join(checkpointRoot, 'checkpoints'), { recursive: true })
    await writeFile(join(checkpointRoot, 'checkpoints', `${digest(sessionId)}.json`), JSON.stringify({
      schemaVersion: 1,
      checkpoints: [],
    }), 'utf8')
    await cutStore.set(sessionId, {
      hideTurnsFrom: 1,
      cutSeq: 1,
      restoredAtSeq: 2,
      draftPrompt: '',
      scope: 'conversation',
      previous: null,
    })

    const excludeDir = join(root, 'context-exclude', 'sessions')
    await mkdir(excludeDir, { recursive: true })
    await writeFile(join(excludeDir, `${digest(sessionId)}.json`), '{}', 'utf8')

    const registry = new SessionCleanupRegistry()
    registry.register(createCheckpointCleaner({ store, cutStore, storageRoot: checkpointRoot }))
    registry.register(createContextExcludeCleaner(root))
    const reports = await registry.purgeAll(sessionId, new AbortController().signal)
    expect(reports.every(report => report.ok)).toBe(true)
    expect(await cutStore.get(sessionId)).toBeNull()
    await expect(readFile(join(excludeDir, `${digest(sessionId)}.json`), 'utf8')).rejects.toMatchObject({
      code: 'ENOENT',
    })
  })

  it('removes session-move backups for the deleted session', async () => {
    root = await mkdtemp(join(tmpdir(), 'ae-session-move-backup-'))
    const backup = join(root, 'session-move-backup', sessionId, 'stamp', 'session')
    await mkdir(backup, { recursive: true })
    await writeFile(join(backup, 'session.v4.jsonl.zstd'), 'x', 'utf8')
    const other = join(root, 'session-move-backup', 'session-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')
    await mkdir(other, { recursive: true })
    const registry = new SessionCleanupRegistry()
    registry.register(createSessionMoveBackupCleaner(root))
    const reports = await registry.purgeAll(sessionId, new AbortController().signal)
    expect(reports.every(report => report.ok)).toBe(true)
    expect(existsSync(join(root, 'session-move-backup', sessionId))).toBe(false)
    expect(existsSync(other)).toBe(true)
  })
})

describe('purgeDeletedSessionLeftovers', () => {
  it('removes projection cache and spill leftovers and runs plugin cleaners', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ae-session-cleanup-'))
    const previousHome = process.env.DSH_HOME
    const previousSpill = process.env.DSH_SESSION_DELETE_TMP
    process.env.DSH_HOME = root
    process.env.DSH_SESSION_DELETE_TMP = root
    try {
      const childId = 'session-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' as SessionId
      const spillRoot = join(root, 'dsh-spill-abcdef')
      const rootSpill = join(spillRoot, `session-${digest(sessionId).slice(0, 12)}`)
      const childSpill = join(spillRoot, `session-${digest(childId).slice(0, 12)}`)
      await mkdir(rootSpill, { recursive: true })
      await mkdir(childSpill, { recursive: true })
      await writeFile(join(rootSpill, 'scratch.txt'), 'root', 'utf8')
      const projcacheDir = join(root, 'storages', 'session_projcache', 'sessions')
      await mkdir(projcacheDir, { recursive: true })
      await writeFile(join(projcacheDir, `${sessionId}.json`), '{}', 'utf8')
      const purged: string[] = []
      const cleanup = new SessionCleanupRegistry()
      cleanup.register({
        id: 'probe',
        label: 'probe',
        async purge(id) {
          purged.push(id)
        },
      })
      const ctx = new Context()
      const result = await purgeDeletedSessionLeftovers(
        ctx,
        cleanup,
        [sessionId, childId, sessionId],
        new AbortController().signal,
      )
      expect(purged).toEqual([sessionId, childId])
      expect(existsSync(rootSpill)).toBe(false)
      expect(existsSync(childSpill)).toBe(false)
      expect(existsSync(join(projcacheDir, `${sessionId}.json`))).toBe(false)
      expect(result.removedPaths.some(path => path.endsWith(`${sessionId}.json`))).toBe(true)
      await ctx.fiber.dispose()
    } finally {
      if (previousHome === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previousHome
      if (previousSpill === undefined) delete process.env.DSH_SESSION_DELETE_TMP
      else process.env.DSH_SESSION_DELETE_TMP = previousSpill
      await import('node:fs/promises').then(fs => fs.rm(root, { recursive: true, force: true }))
    }
  })
})

describe('workspace/session-deleted cleanup', () => {
  it('purges plugin data for every deleted session id, including descendants', async () => {
    const childId = 'session-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' as SessionId
    const purged: string[] = []
    const cleanup = new SessionCleanupRegistry()
    cleanup.register({
      id: 'probe',
      label: 'probe',
      async purge(id) {
        purged.push(id)
      },
    })
    const ctx = new Context()
    const stop = installSessionDeletedCleanup(ctx, cleanup)
    await ctx.parallel('workspace/session-deleted' as never, {
      sessionIds: [sessionId, childId],
    } as never)
    expect(purged).toEqual([sessionId, childId])
    stop()
    await ctx.fiber.dispose()
  })
})
