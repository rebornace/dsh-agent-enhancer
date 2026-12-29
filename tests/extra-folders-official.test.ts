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
    let resources = [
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
        setResources: async (_id: string, next: readonly { kind: 'dir', path: string }[]) => {
          resources = [...next]
          return { resources }
        },
      },
    } as never)
    return {
      ctx,
      store,
      primary,
      extra,
      nested,
      resources: () => resources,
    }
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

  it('lists files under the session directory', async () => {
    const { ctx, store, primary } = await fixture()
    await writeFile(join(primary, 'README.md'), 'main', 'utf8')
    const result = await listExtraFolderEntriesNow({
      ctx,
      store,
      request: { sessionId, rootPath: primary },
      signal: new AbortController().signal,
    })
    expect(result.entries.map(entry => entry.name).sort()).toEqual(['README.md', 'inside'])
    await ctx.fiber.dispose()
  })

  it('adds a picked folder to the official workspace and ignores the plugin store', async () => {
    const { ctx, store, primary, extra, resources } = await fixture()
    const chosen = join(root, 'chosen')
    await mkdir(chosen, { recursive: true })
    const added = await addExtraFolderNow({
      ctx,
      store,
      request: { sessionId, path: chosen },
      signal: new AbortController().signal,
    })
    expect(added.roots.map(row => row.path)).toEqual([extra, chosen])
    expect(resources().map(row => row.path)).toEqual([primary, extra, join(primary, 'inside'), chosen])
    expect(store.load(primary).roots).toEqual([{
      path: join(root, 'plugin-only'),
      title: 'plugin-only',
    }])
    await ctx.fiber.dispose()
  })

  it('picks a folder into the official workspace environment', async () => {
    const { ctx, store, extra, resources } = await fixture()
    const chosen = join(root, 'picked')
    await mkdir(chosen, { recursive: true })
    const picked = await pickExtraFolderNow({
      ctx,
      store,
      request: { sessionId },
      signal: new AbortController().signal,
      pickDirectory: async () => ({ path: chosen }),
    })
    expect(picked.added).toBe(true)
    expect(picked.path).toBe(chosen)
    expect(picked.roots.map(row => row.path)).toEqual([extra, chosen])
    expect(resources().at(-1)?.path).toBe(chosen)
    await ctx.fiber.dispose()
  })

  it('removes an extra folder from the official workspace and keeps the main directory', async () => {
    const { ctx, store, primary, extra, resources } = await fixture()
    const removed = await removeExtraFolderNow({
      ctx,
      store,
      request: { sessionId, path: extra },
      signal: new AbortController().signal,
    })
    expect(removed.roots).toEqual([])
    expect(resources()[0]?.path).toBe(primary)
    expect(resources().some(row => row.path === extra)).toBe(false)
    await expect(removeExtraFolderNow({
      ctx,
      store,
      request: { sessionId, path: primary },
      signal: new AbortController().signal,
    })).rejects.toEqual(expect.objectContaining({
      code: 'FILE_DENIED',
    }) as ExtraFoldersError)
    await ctx.fiber.dispose()
  })
})
