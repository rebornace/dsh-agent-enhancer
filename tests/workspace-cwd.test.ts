import { describe, expect, it } from 'vitest'
import {
  workspaceCwdFromStorage,
  workspaceMainDirectory,
} from '../src/host/workspace-cwd.ts'

describe('workspaceMainDirectory', () => {
  it('reads the default environment main directory', () => {
    expect(workspaceMainDirectory(
      { environments: { mainDirectory: id => id === 'env-1' ? '/work/proj' : '' } },
      { defaultEnvironmentId: 'env-1' },
    )).toBe('/work/proj')
  })

  it('falls back to the first directory resource when mainDirectory is absent', () => {
    expect(workspaceMainDirectory(
      {
        environments: {
          get: id => id === 'env-2'
            ? { resources: [{ kind: 'dir', path: '/work/other' }] }
            : undefined,
        },
      },
      { defaultEnvironmentId: 'env-2' },
    )).toBe('/work/other')
  })

  it('does not treat a leftover workspace.path as the 0.4 directory', () => {
    expect(workspaceMainDirectory(
      { environments: { mainDirectory: () => '/work/proj' } },
      { defaultEnvironmentId: 'env-1', path: '/stale' },
    )).toBe('/work/proj')
    expect(workspaceMainDirectory(undefined, { path: '/stale' })).toBeUndefined()
  })
})

describe('workspaceCwdFromStorage', () => {
  it('reads the environment main directory from domain v3', () => {
    expect(workspaceCwdFromStorage(
      { defaultEnvironmentId: 'env-b' },
      { resources: [{ kind: 'dir', path: '/store/b' }] },
    )).toBe('/store/b')
  })

  it('keeps a version 2 path until the registry rewrite', () => {
    expect(workspaceCwdFromStorage({ path: '/legacy' }, undefined)).toBe('/legacy')
  })
})
