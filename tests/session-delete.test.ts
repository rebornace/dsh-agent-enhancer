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
import { SessionCleanupRegistry } from '../src/host/session-delete/cleanup.ts'
import {
  createCheckpointCleaner,
  createContextExcludeCleaner,
  createSessionMoveBackupCleaner,
} from '../src/host/session-delete/plugin-purge.ts'
import { deleteSessionNow, SessionDeleteError } from '../src/host/session-delete/delete.ts'
import { installSessionDeletedCleanup } from '../src/host/session-delete/session-deleted.ts'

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

describe('deleteSessionNow', () => {
  it('rejects invalid session ids', async () => {
    const ctx = new Context()
    await expect(deleteSessionNow({
      ctx,
      request: { sessionId: 'not-a-session' as SessionId },
      cleanup: new SessionCleanupRegistry(),
      signal: new AbortController().signal,
    })).rejects.toEqual(expect.objectContaining({ code: 'INVALID_ID' }) as SessionDeleteError)
    await ctx.fiber.dispose()
  })

  it('rejects busy agents', async () => {
    const ctx = new Context()
    ctx.provide('agents', {
      get: () => ({ status: 'running' }),
    } as never)
    await expect(deleteSessionNow({
      ctx,
      request: { sessionId },
      cleanup: new SessionCleanupRegistry(),
      signal: new AbortController().signal,
    })).rejects.toEqual(expect.objectContaining({ code: 'BUSY' }) as SessionDeleteError)
    await ctx.fiber.dispose()
  })

  it('deletes through official workspaceRegistry.deleteSession and purges plugin data for descendants', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ae-session-delete-live-'))
    const previousHome = process.env.DSH_HOME
    const previousSpill = process.env.DSH_SESSION_DELETE_TMP
    process.env.DSH_HOME = root
    process.env.DSH_SESSION_DELETE_TMP = root
    try {
      const childId = 'session-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' as SessionId
      const workspaceDir = join(root, 'sessions', 'ws-a')
      await mkdir(join(workspaceDir, sessionId), { recursive: true })
      await writeFile(join(workspaceDir, sessionId, 'marker.txt'), 'x', 'utf8')

      const spillRoot = join(root, 'dsh-spill-abcdef')
      const rootSpill = join(spillRoot, `session-${digest(sessionId).slice(0, 12)}`)
      const childSpill = join(spillRoot, `session-${digest(childId).slice(0, 12)}`)
      await mkdir(rootSpill, { recursive: true })
      await mkdir(childSpill, { recursive: true })
      await writeFile(join(rootSpill, 'scratch.txt'), 'root', 'utf8')
      await writeFile(join(childSpill, 'scratch.txt'), 'child', 'utf8')

      const deleteSession = vi.fn(async () => [sessionId, childId])
      const detachSession = vi.fn(async () => undefined)
      const unpinSession = vi.fn(async () => undefined)
      const unarchiveSession = vi.fn(async () => undefined)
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
      ctx.provide('agents', { get: () => undefined } as never)
      ctx.provide('sessions', { get: () => undefined } as never)
      ctx.provide('workspaceRegistry', {
        archivedSessionIds: [],
        pinnedSessionIds: [sessionId],
        list: () => [{
          id: 'ws-a',
          title: 'Alpha',
          sessionIds: [sessionId],
          detachSession,
        }],
        archiveSession: vi.fn(),
        unarchiveSession,
        unpinSession,
        deleteSession,
      } as never)

      const result = await deleteSessionNow({
        ctx,
        request: { sessionId },
        cleanup,
        signal: new AbortController().signal,
      })
      expect(deleteSession).toHaveBeenCalledWith(sessionId)
      expect(detachSession).not.toHaveBeenCalled()
      expect(unpinSession).not.toHaveBeenCalled()
      expect(unarchiveSession).not.toHaveBeenCalled()
      expect(result.registry).toEqual({
        workspaces: ['Alpha'],
        archived: false,
        pinned: true,
      })
      expect(purged).toEqual([sessionId, childId])
      expect(existsSync(join(workspaceDir, sessionId))).toBe(true)
      expect(existsSync(rootSpill)).toBe(false)
      expect(existsSync(childSpill)).toBe(false)
      expect(result.detail).toBe('official-delete')
      await ctx.fiber.dispose()
    } finally {
      if (previousHome === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previousHome
      if (previousSpill === undefined) delete process.env.DSH_SESSION_DELETE_TMP
      else process.env.DSH_SESSION_DELETE_TMP = previousSpill
      await import('node:fs/promises').then(fs => fs.rm(root, { recursive: true, force: true }))
    }
  })

  it('releases an idle resident session before official delete', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ae-session-delete-resident-'))
    const previousHome = process.env.DSH_HOME
    process.env.DSH_HOME = root
    let resident = true
    const order: string[] = []
    const detach = vi.fn(() => {
      order.push('detach')
      resident = false
    })
    const deleteSession = vi.fn(async () => {
      order.push('delete')
      if (resident) {
        const error = new Error(`session "${sessionId}" is already owned by an active write handle`)
        error.name = 'SessionAlreadyOwnedError'
        throw error
      }
      return [sessionId]
    })
    try {
      const ctx = new Context()
      ctx.provide('agents', { get: () => ({ status: 'idle' }) } as never)
      ctx.provide('sessions', {
        get: (id: string) => (resident && id === sessionId ? { id } : undefined),
        liveEntryFor: () => ({ detach }),
      } as never)
      ctx.provide('workspaceRegistry', {
        archivedSessionIds: [],
        pinnedSessionIds: [],
        list: () => [{ id: 'ws-a', title: 'Alpha', sessionIds: [sessionId] }],
        deleteSession,
      } as never)
      const result = await deleteSessionNow({
        ctx,
        request: { sessionId },
        cleanup: new SessionCleanupRegistry(),
        signal: new AbortController().signal,
      })
      expect(result.ok).toBe(true)
      expect(detach).toHaveBeenCalledOnce()
      expect(order).toEqual(['detach', 'delete'])
      await ctx.fiber.dispose()
    } finally {
      if (previousHome === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previousHome
      await import('node:fs/promises').then(fs => fs.rm(root, { recursive: true, force: true }))
    }
  })

  it('does not detach a running session before refusing delete', async () => {
    const detach = vi.fn()
    const ctx = new Context()
    ctx.provide('agents', { get: () => ({ status: 'running' }) } as never)
    ctx.provide('sessions', {
      get: () => ({ id: sessionId }),
      liveEntryFor: () => ({ detach }),
    } as never)
    ctx.provide('workspaceRegistry', {
      archivedSessionIds: [],
      pinnedSessionIds: [],
      list: () => [{ id: 'ws-a', title: 'Alpha', sessionIds: [sessionId] }],
      deleteSession: vi.fn(async () => [sessionId]),
    } as never)
    await expect(deleteSessionNow({
      ctx,
      request: { sessionId },
      cleanup: new SessionCleanupRegistry(),
      signal: new AbortController().signal,
    })).rejects.toEqual(expect.objectContaining({ code: 'BUSY' }) as SessionDeleteError)
    expect(detach).not.toHaveBeenCalled()
    await ctx.fiber.dispose()
  })

  it('maps an official release timeout to BUSY and does not fall back to detach', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ae-session-delete-timeout-'))
    const previousHome = process.env.DSH_HOME
    process.env.DSH_HOME = root
    const detachSession = vi.fn(async () => undefined)
    const deleteSession = vi.fn(async () => {
      const error = new Error('releasing session did not finish')
      error.name = 'WorkspaceSessionReleaseTimeoutError'
      throw error
    })
    try {
      const ctx = new Context()
      ctx.provide('agents', { get: () => undefined } as never)
      ctx.provide('sessions', { get: () => undefined } as never)
      ctx.provide('workspaceRegistry', {
        archivedSessionIds: [],
        pinnedSessionIds: [],
        list: () => [{
          id: 'ws-a',
          title: 'Alpha',
          sessionIds: [sessionId],
          detachSession,
        }],
        archiveSession: vi.fn(),
        unarchiveSession: vi.fn(),
        unpinSession: vi.fn(),
        deleteSession,
      } as never)
      await expect(deleteSessionNow({
        ctx,
        request: { sessionId },
        cleanup: new SessionCleanupRegistry(),
        signal: new AbortController().signal,
      })).rejects.toEqual(expect.objectContaining({ code: 'BUSY' }) as SessionDeleteError)
      expect(detachSession).not.toHaveBeenCalled()
      await ctx.fiber.dispose()
    } finally {
      if (previousHome === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previousHome
      await import('node:fs/promises').then(fs => fs.rm(root, { recursive: true, force: true }))
    }
  })

  it('refuses delete when the official registry cannot delete sessions', async () => {
    const detachSession = vi.fn(async () => undefined)
    const ctx = new Context()
    ctx.provide('agents', { get: () => undefined } as never)
    ctx.provide('sessions', { get: () => undefined } as never)
    ctx.provide('workspaceRegistry', {
      archivedSessionIds: [],
      pinnedSessionIds: [],
      list: () => [{
        id: 'ws-a',
        title: 'Alpha',
        sessionIds: [sessionId],
        detachSession,
      }],
      archiveSession: vi.fn(),
      unarchiveSession: vi.fn(),
      unpinSession: vi.fn(),
    } as never)
    await expect(deleteSessionNow({
      ctx,
      request: { sessionId },
      cleanup: new SessionCleanupRegistry(),
      signal: new AbortController().signal,
    })).rejects.toEqual(expect.objectContaining({ code: 'REGISTRY' }) as SessionDeleteError)
    expect(detachSession).not.toHaveBeenCalled()
    await ctx.fiber.dispose()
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
