import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'
import {
  assertInsideAllowedRoots,
  isInsideRoot,
  normalizeRootPath,
} from '../src/host/workspace-files/paths.ts'

describe('workspace-folders path fence', () => {
  const primary = resolve('/workspace/project')
  const extra = resolve('/data/shared')
  const other = resolve('/tmp/outside')

  it('allows the primary root and its descendants', () => {
    expect(isInsideRoot(primary, primary)).toBe(true)
    expect(isInsideRoot(primary, resolve(primary, 'src', 'a.ts'))).toBe(true)
  })

  it('allows attached roots and rejects outsiders', () => {
    expect(() => assertInsideAllowedRoots(primary, [extra], resolve(extra, 'lib.ts'))).not.toThrow()
    expect(() => assertInsideAllowedRoots(primary, [extra], resolve(primary, 'a.ts'))).not.toThrow()
    expect(() => assertInsideAllowedRoots(primary, [extra], other)).toThrow(/outside/)
  })

  it('rejects path traversal out of an attached root', () => {
    const escaped = resolve(extra, '..', 'secret.txt')
    expect(() => assertInsideAllowedRoots(primary, [extra], escaped)).toThrow(/outside/)
  })

  it('normalizes cwd paths stably', () => {
    expect(normalizeRootPath(`${primary}/`)).toBe(primary)
  })
})
