import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { WORKSPACE_FILE_WRITE_MAX_BYTES, writeWorkspaceFileNow } from './write.ts'

describe('writeWorkspaceFileNow', () => {
  const workspace = join(tmpdir(), 'dsh-workspace-files-write-test')
  const session = { id: 's1', header: { cwd: workspace } }
  const agent = { session }
  const writes = new Map<string, string>()
  const fs = {
    resolve: async (path: string, opts?: { cwd?: string }) => ({
      key: resolve(opts?.cwd ?? workspace, path),
    }),
    writeText: async (target: { key?: string }, content: string) => {
      writes.set(target.key ?? '', content)
      return { version: 'v2' }
    },
  }
  const ctx = {
    agents: { get: (id: string) => (id === 's1' ? agent : undefined) },
    fs,
  } as unknown as Context
  const signal = new AbortController().signal

  it('keeps the default text write limit', async () => {
    const content = 'x'.repeat(WORKSPACE_FILE_WRITE_MAX_BYTES + 1)
    await expect(writeWorkspaceFileNow({
      ctx,
      request: {
        sessionId: 's1' as never,
        path: 'large.txt',
        content,
      },
      signal,
    })).rejects.toThrow(/write limit/)
    expect(writes.has(resolve(workspace, 'large.txt'))).toBe(false)
  })

  it('allows an explicit larger cap for generated collection output', async () => {
    const content = 'x'.repeat(WORKSPACE_FILE_WRITE_MAX_BYTES + 1)
    const written = await writeWorkspaceFileNow({
      ctx,
      request: {
        sessionId: 's1' as never,
        path: 'export.csv',
        content,
      },
      signal,
      maxBytes: WORKSPACE_FILE_WRITE_MAX_BYTES * 2,
    })
    expect(written.bytes).toBe(content.length)
    expect(writes.get(resolve(workspace, 'export.csv'))).toBe(content)
  })

  it('honors a smaller explicit cap', async () => {
    await expect(writeWorkspaceFileNow({
      ctx,
      request: {
        sessionId: 's1' as never,
        path: 'tiny.csv',
        content: '12345',
      },
      signal,
      maxBytes: 4,
    })).rejects.toThrow(/write limit/)
  })

  it('creates a shared workspace file with mode 0o644 on a 0.4.1 filesystem', async () => {
    const calls: unknown[] = []
    const host = {
      agents: { get: (id: string) => (id === 's1' ? agent : undefined) },
      fs: {
        resolve: fs.resolve,
        writeText: async (
          target: { key?: string },
          content: string,
          options?: unknown,
        ) => {
          calls.push(options)
          const createMode = options !== null && typeof options === 'object'
            ? Reflect.get(options, 'createMode')
            : undefined
          if (createMode !== 0o644) {
            const error = new Error(
              'cannot write "notes.txt": set createMode to an integer from 0o000 through 0o777 and put the write guard in options.expected',
            ) as Error & { code: string }
            error.code = 'FS_INVALID_ARGUMENT'
            throw error
          }
          writes.set(target.key ?? '', content)
          return { version: 'v2' }
        },
      },
    } as unknown as Context
    const written = await writeWorkspaceFileNow({
      ctx: host,
      request: {
        sessionId: 's1' as never,
        path: 'notes.txt',
        content: 'saved-041',
      },
      signal,
    })
    expect(written.bytes).toBe('saved-041'.length)
    expect(calls).toEqual([{ createMode: 0o644 }])
    expect(writes.get(resolve(workspace, 'notes.txt'))).toBe('saved-041')
  })

  it('passes the session sandbox policy through to the write', async () => {
    const policy = { mode: 'read-only', workspaceRoot: workspace }
    const policies: unknown[] = []
    const host = {
      agents: { get: (id: string) => (id === 's1' ? agent : undefined) },
      fs: {
        resolve: fs.resolve,
        writeText: async (
          _target: { key?: string },
          _content: string,
          _options?: unknown,
          _signal?: AbortSignal,
          sandboxPolicy?: { mode?: string },
        ) => {
          policies.push(sandboxPolicy)
          if (sandboxPolicy?.mode === 'read-only') {
            const error = new Error('file access denied under read-only mode') as Error & { code: string }
            error.code = 'FS_SANDBOX_DENIED'
            throw error
          }
          return { version: 'v2' }
        },
      },
      get: (name: string) => (name === 'sandboxPolicy' ? { resolve: () => policy } : undefined),
      sandboxPolicy: { resolve: () => policy },
    } as unknown as Context
    await expect(writeWorkspaceFileNow({
      ctx: host,
      request: {
        sessionId: 's1' as never,
        path: 'locked.txt',
        content: 'nope',
      },
      signal,
    })).rejects.toMatchObject({ code: 'FILE_DENIED' })
    expect(policies).toEqual([policy])
  })

  it('refuses a path outside the session workspace', async () => {
    const outside = join(tmpdir(), 'dsh-workspace-files-outside', 'notes.txt')
    await expect(writeWorkspaceFileNow({
      ctx,
      request: {
        sessionId: 's1' as never,
        path: outside,
        content: 'nope',
      },
      signal,
    })).rejects.toMatchObject({ code: 'FILE_DENIED' })
    expect(writes.has(outside)).toBe(false)
  })
})
