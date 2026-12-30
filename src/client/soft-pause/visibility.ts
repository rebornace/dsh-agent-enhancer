export interface RunProgressDockVisibleInput {
  readonly enabled: boolean
  readonly running: boolean
  readonly engaged: boolean
  /**
   * Live work elsewhere in this session's tree (a subagent that outlived the
   * turn). The parent hands off in seconds, so the turn flag alone would hide
   * the only control that can stop the child.
   */
  readonly treeRunning: boolean
}

/** Progress strip shows while this tree has work or the pause gate is held. */
export function runProgressDockVisible(input: RunProgressDockVisibleInput): boolean {
  if (!input.enabled) return false
  return input.running || input.engaged || input.treeRunning
}
