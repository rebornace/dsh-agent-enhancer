import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  listExtraFolderEntriesNow,
  listExtraFoldersNow,
} from '../src/host/workspace-files/io.ts'

const sessionId = 'session-01234567-89ab-cdef-0123-456789abcdef' as SessionId

describe('workspace folders follow the official workspace environment', () => {
  let root = ''

  afterEach(async () => {
    if (root !== '') {
      await import('node:fs/promises').then(fs => fs.rm(root, { recursive: true, force: true }))
      root = ''
    }
  })

  async function fixture() {
    root = await mkdtemp(join(tmpdir(), 'ae-workspace-folders-'))
    const primary = join(root, 'project')
    const extra = join(root, 'shared')
    const nested = join(primary, 'inside')
    await mkdir(primary, { recursive: true })
    await mkdir(extra, { recursive: true })
    await mkdir(nested, { recursive: true })
    await writeFile(join(extra, 'notes.txt'), 'shared', 'utf8')

    const ctx = new Context()
    ctx.provide('agents', {
      get: () => ({ session: { header: { cwd: primary } } }),
    } as never)
    const resources = [
      { kind: 'dir' as const, path: primary },
      { kind: 'dir' as const, path: extra },
      { kind: 'dir' as const, path: nested },
    ]
    ctx.provide('workspaceRegistry', {
      list: () => [{
        id: 'ws-a',
        title: 'Alpha',
        defaultEnvironmentId: 'env-a',
        sessionIds: [sessionId],
      }],
      environments: {
        mainDirectory: () => primary,
        get: () => ({ resources }),
      },
    } as never)
    return { ctx, primary, extra, nested }
  }

  it('lists official extra workspace folders', async () => {
    const { ctx, primary, extra } = await fixture()
    const result = await listExtraFoldersNow({
      ctx,
      request: { sessionId },
      signal: new AbortController().signal,
    })
    expect(result.primaryCwd).toBe(primary)
    expect(result.roots).toEqual([{ path: extra, title: 'shared' }])
    await ctx.fiber.dispose()
  })

  it('lists files under an official extra folder', async () => {
    const { ctx, extra } = await fixture()
    const result = await listExtraFolderEntriesNow({
      ctx,
      request: { sessionId, rootPath: extra },
      signal: new AbortController().signal,
    })
    expect(result.entries.map(entry => entry.name)).toEqual(['notes.txt'])
    await ctx.fiber.dispose()
  })

  it('lists files under the session directory', async () => {
    const { ctx, primary } = await fixture()
    await writeFile(join(primary, 'README.md'), 'main', 'utf8')
    const result = await listExtraFolderEntriesNow({
      ctx,
      request: { sessionId, rootPath: primary },
      signal: new AbortController().signal,
    })
    expect(result.entries.map(entry => entry.name).sort()).toEqual(['README.md', 'inside'])
    await ctx.fiber.dispose()
  })
})
