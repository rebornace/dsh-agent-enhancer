import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  addExtraFolderNow,
  listExtraFolderEntriesNow,
  listExtraFoldersNow,
  pickExtraFolderNow,
  removeExtraFolderNow,
} from '../src/host/extra-folders/io.ts'
import { createExtraFoldersStore } from '../src/host/extra-folders/store.ts'
import { ExtraFoldersError } from '../src/host/extra-folders/types.ts'

const sessionId = 'session-01234567-89ab-cdef-0123-456789abcdef' as SessionId

describe('extra folders follow the official workspace environment', () => {
  let root = ''

  afterEach(async () => {
    if (root !== '') {
      await import('node:fs/promises').then(fs => fs.rm(root, { recursive: true, force: true }))
      root = ''
    }
  })

  async function fixture() {
    root = await mkdtemp(join(tmpdir(), 'ae-extra-folders-'))
    const primary = join(root, 'project')
    const extra = join(root, 'shared')
    const nested = join(primary, 'inside')
    await mkdir(primary, { recursive: true })
    await mkdir(extra, { recursive: true })
    await mkdir(nested, { recursive: true })
    await writeFile(join(extra, 'notes.txt'), 'shared', 'utf8')

    const store = createExtraFoldersStore(join(root, 'plugin-extra'))
    store.save(primary, [{ path: join(root, 'plugin-only'), title: 'plugin-only' }])

    const ctx = new Context()
    ctx.provide('agents', {
      get: () => ({ session: { header: { cwd: primary } } }),
    } as never)
    ctx.provide('workspaceRegistry', {
      list: () => [{
        id: 'ws-a',
        title: 'Alpha',
        defaultEnvironmentId: 'env-a',
        sessionIds: [sessionId],
      }],
      environments: {
        mainDirectory: () => primary,
        get: () => ({
          resources: [
            { kind: 'dir', path: primary },
            { kind: 'dir', path: extra },
            { kind: 'dir', path: nested },
          ],
        }),
      },
    } as never)
    return { ctx, store, primary, extra, nested }
  }

  it('lists official extra workspace folders and ignores the plugin attachment store', async () => {
    const { ctx, store, primary, extra } = await fixture()
    const result = await listExtraFoldersNow({
      ctx,
      store,
      request: { sessionId },
      signal: new AbortController().signal,
    })
    expect(result.primaryCwd).toBe(primary)
    expect(result.roots).toEqual([{ path: extra, title: 'shared' }])
    await ctx.fiber.dispose()
  })

  it('lists files under an official extra folder', async () => {
    const { ctx, store, extra } = await fixture()
    const result = await listExtraFolderEntriesNow({
      ctx,
      store,
      request: { sessionId, rootPath: extra },
      signal: new AbortController().signal,
    })
    expect(result.entries.map(entry => entry.name)).toEqual(['notes.txt'])
    await ctx.fiber.dispose()
  })

  it('refuses plugin add, pick, and remove so folder edits stay on the official workspace', async () => {
    const { ctx, store, primary, extra } = await fixture()
    await expect(addExtraFolderNow({
      ctx,
      store,
      request: { sessionId, path: extra },
      signal: new AbortController().signal,
    })).rejects.toEqual(expect.objectContaining({
      code: 'FILE_DENIED',
    }) as ExtraFoldersError)
    await expect(pickExtraFolderNow({
      ctx,
      store,
      request: { sessionId },
      signal: new AbortController().signal,
    })).rejects.toEqual(expect.objectContaining({
      code: 'FILE_DENIED',
    }) as ExtraFoldersError)
    await expect(removeExtraFolderNow({
      ctx,
      store,
      request: { sessionId, path: extra },
      signal: new AbortController().signal,
    })).rejects.toEqual(expect.objectContaining({
      code: 'FILE_DENIED',
    }) as ExtraFoldersError)
    expect(store.load(primary).roots).toEqual([{
      path: join(root, 'plugin-only'),
      title: 'plugin-only',
    }])
    await ctx.fiber.dispose()
  })
})
