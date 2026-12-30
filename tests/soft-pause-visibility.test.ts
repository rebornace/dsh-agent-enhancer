import { describe, expect, it } from 'vitest'
import { runProgressDockVisible } from '../src/client/soft-pause/visibility.ts'

const base = {
  enabled: true,
  running: false,
  engaged: false,
  treeRunning: false,
}

describe('runProgressDockVisible', () => {
  it('shows while this turn runs, the tree is busy, or the session is paused', () => {
    expect(runProgressDockVisible({ ...base, running: true })).toBe(true)
    expect(runProgressDockVisible({ ...base, treeRunning: true })).toBe(true)
    expect(runProgressDockVisible({ ...base, engaged: true })).toBe(true)
  })

  it('hides when idle or the merged switch is off', () => {
    expect(runProgressDockVisible({ ...base })).toBe(false)
    expect(runProgressDockVisible({ ...base, running: true, enabled: false })).toBe(false)
    expect(runProgressDockVisible({ ...base, treeRunning: true, enabled: false })).toBe(false)
    expect(runProgressDockVisible({ ...base, engaged: true, enabled: false })).toBe(false)
  })
})
