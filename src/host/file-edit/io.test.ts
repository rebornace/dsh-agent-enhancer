import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { writeWorkspaceFileNow } from './io.ts'
import { FILE_EDIT_MAX_BYTES } from './types.ts'

describe('writeWorkspaceFileNow', () => {
  const workspace = join(tmpdir(), 'dsh-file-edit-io-test')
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

  it('keeps the default in-app edit limit', async () => {
    const content = 'x'.repeat(FILE_EDIT_MAX_BYTES + 1)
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
    const content = 'x'.repeat(FILE_EDIT_MAX_BYTES + 1)
    const written = await writeWorkspaceFileNow({
      ctx,
      request: {
        sessionId: 's1' as never,
        path: 'export.csv',
        content,
      },
      signal,
      maxBytes: FILE_EDIT_MAX_BYTES * 2,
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

  it('writes an extra-folder path with the session sandbox policy', async () => {
    const extra = join(tmpdir(), 'dsh-file-edit-io-extra')
    const extraPath = join(extra, 'notes.txt')
    const policy = {
      mode: 'workspace-write',
      workspaceRoot: workspace,
      additionalWritableRoots: [extra],
    }
    const policies: unknown[] = []
    const resolve = (input: { session?: unknown }) => {
      expect(input.session).toBe(session)
      return policy
    }
    const extraCtx = {
      agents: { get: (id: string) => (id === 's1' ? agent : undefined) },
      fs: {
        resolve: fs.resolve,
        writeText: async (
          target: { key?: string },
          content: string,
          _expected?: unknown,
          _signal?: AbortSignal,
          sandboxPolicy?: unknown,
        ) => {
          policies.push(sandboxPolicy)
          writes.set(target.key ?? '', content)
          return { version: 'v2' }
        },
      },
      get: (name: string) => (name === 'sandboxPolicy' ? { resolve } : undefined),
      sandboxPolicy: { resolve },
    } as unknown as Context
    const written = await writeWorkspaceFileNow({
      ctx: extraCtx,
      request: {
        sessionId: 's1' as never,
        path: extraPath,
        content: 'saved',
      },
      signal,
      extraRoots: [extra],
    })
    expect(written.absolutePath).toBe(extraPath)
    expect(policies).toEqual([policy])
    expect(writes.get(extraPath)).toBe('saved')
  })

  it('adds official extra roots when the session policy has not granted them yet', async () => {
    const extra = join(tmpdir(), 'dsh-file-edit-io-extra')
    const extraPath = join(extra, 'before-turn.txt')
    const policy = {
      mode: 'workspace-write',
      workspaceRoot: workspace,
    }
    const policies: unknown[] = []
    const extraCtx = {
      agents: { get: (id: string) => (id === 's1' ? agent : undefined) },
      fs: {
        resolve: fs.resolve,
        writeText: async (
          target: { key?: string },
          content: string,
          _expected?: unknown,
          _signal?: AbortSignal,
          sandboxPolicy?: { additionalWritableRoots?: readonly string[] },
        ) => {
          policies.push(sandboxPolicy)
          if (sandboxPolicy?.additionalWritableRoots?.includes(extra) !== true) {
            const error = new Error('file access denied under workspace-write mode') as Error & { code: string }
            error.code = 'FS_SANDBOX_DENIED'
            throw error
          }
          writes.set(target.key ?? '', content)
          return { version: 'v2' }
        },
      },
      get: (name: string) => (name === 'sandboxPolicy' ? { resolve: () => policy } : undefined),
      sandboxPolicy: { resolve: () => policy },
    } as unknown as Context
    const written = await writeWorkspaceFileNow({
      ctx: extraCtx,
      request: {
        sessionId: 's1' as never,
        path: extraPath,
        content: 'saved-before-turn',
      },
      signal,
      extraRoots: [extra],
    })
    expect(written.absolutePath).toBe(extraPath)
    expect(policies).toEqual([{
      mode: 'workspace-write',
      workspaceRoot: workspace,
      additionalWritableRoots: [extra],
    }])
    expect(writes.get(extraPath)).toBe('saved-before-turn')
  })

  it('still applies a read-only session policy to extra-folder writes', async () => {
    const extra = join(tmpdir(), 'dsh-file-edit-io-extra')
    const extraPath = join(extra, 'locked.txt')
    const policy = { mode: 'read-only', workspaceRoot: workspace }
    const extraCtx = {
      agents: { get: (id: string) => (id === 's1' ? agent : undefined) },
      fs: {
        resolve: fs.resolve,
        writeText: async (
          _target: { key?: string },
          _content: string,
          _expected?: unknown,
          _signal?: AbortSignal,
          sandboxPolicy?: { mode?: string },
        ) => {
          if (sandboxPolicy?.mode === 'read-only') {
            const error = new Error('file access denied under read-only mode') as Error & { code: string }
            error.code = 'FS_SANDBOX_DENIED'
            throw error
          }
          writes.set(extraPath, 'should-not-write')
          return { version: 'v2' }
        },
      },
      get: (name: string) => (name === 'sandboxPolicy' ? { resolve: () => policy } : undefined),
      sandboxPolicy: { resolve: () => policy },
    } as unknown as Context
    await expect(writeWorkspaceFileNow({
      ctx: extraCtx,
      request: {
        sessionId: 's1' as never,
        path: extraPath,
        content: 'nope',
      },
      signal,
      extraRoots: [extra],
    })).rejects.toMatchObject({ code: 'FILE_DENIED' })
    expect(writes.has(extraPath)).toBe(false)
  })
})
