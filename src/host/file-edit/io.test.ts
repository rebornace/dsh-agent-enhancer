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
})
