import { describe, expect, it } from 'vitest'
import { ToolAliveTracker } from '../src/host/tool-alive/tracker.ts'

describe('ToolAliveTracker', () => {
  it('tracks a running tool and drops it on result, keeping the turn', () => {
    const tracker = new ToolAliveTracker()
    tracker.onTurnStart({ sessionId: 's1', now: 500 })
    tracker.onToolCall({
      sessionId: 's1',
      callId: 'c1',
      toolName: 'bash',
      argumentsJson: JSON.stringify({ command: 'Get-ChildItem C:\\', description: 'list' }),
      now: 1_000,
    })
    expect(tracker.snapshot('s1')).toEqual({
      running: [{
        sessionId: 's1',
        callId: 'c1',
        toolName: 'bash',
        headline: 'Get-ChildItem C:\\',
        startedAt: 1_000,
      }],
      turnStartedAt: 500,
      workStartedAt: 1_000,
      lastHeadline: 'Get-ChildItem C:\\',
      lastToolName: 'bash',
    })
    tracker.onToolResult({ sessionId: 's1', callId: 'c1' })
    expect(tracker.snapshot('s1')).toEqual({
      running: [],
      turnStartedAt: 500,
      workStartedAt: 1_000,
      lastHeadline: 'Get-ChildItem C:\\',
      lastToolName: 'bash',
    })
  })

  it('keeps last headline and work start across short poll tools in one turn', () => {
    const tracker = new ToolAliveTracker()
    tracker.onTurnStart({ sessionId: 's1', now: 1 })
    tracker.onToolCall({
      sessionId: 's1',
      callId: 'launch',
      toolName: 'bash',
      argumentsJson: JSON.stringify({ description: 'Launch full per-drive disk audit' }),
      now: 10,
    })
    tracker.onToolResult({ sessionId: 's1', callId: 'launch' })
    expect(tracker.snapshot('s1').workStartedAt).toBe(10)
    tracker.onToolCall({
      sessionId: 's1',
      callId: 'poll',
      toolName: 'bash',
      argumentsJson: JSON.stringify({ description: 'Poll audit progress' }),
      now: 20,
    })
    tracker.onToolResult({ sessionId: 's1', callId: 'poll' })
    const snap = tracker.snapshot('s1')
    expect(snap.running).toEqual([])
    expect(snap.turnStartedAt).toBe(1)
    expect(snap.workStartedAt).toBe(20)
    expect(snap.lastHeadline).toBe('Poll audit progress')
    expect(snap.lastToolName).toBe('bash')
  })

  it('clears on turn end and scopes by session', () => {
    const tracker = new ToolAliveTracker()
    tracker.onTurnStart({ sessionId: 's1', now: 2 })
    tracker.onToolCall({
      sessionId: 's1',
      callId: 'a',
      toolName: 'bash',
      argumentsJson: JSON.stringify({ description: 'Scan disk' }),
      now: 2,
    })
    tracker.onTurnStart({ sessionId: 's2', now: 3 })
    tracker.onToolCall({
      sessionId: 's2',
      callId: 'b',
      toolName: 'read_file',
      now: 3,
    })
    expect(tracker.snapshot('s1').running.map(row => row.headline)).toEqual(['Scan disk'])
    expect(tracker.snapshot('s2').running.map(row => row.toolName)).toEqual(['read_file'])
    tracker.onTurnEnd({ sessionId: 's2' })
    expect(tracker.snapshot('s2')).toEqual({
      running: [],
      turnStartedAt: null,
      workStartedAt: null,
      lastHeadline: null,
      lastToolName: null,
    })
    expect(tracker.snapshot('s1').turnStartedAt).toBe(2)
    expect(tracker.snapshot('s1').workStartedAt).toBe(2)
    tracker.clearSession('s1')
    expect(tracker.snapshot('s1').turnStartedAt).toBeNull()
    expect(tracker.snapshot('s1').workStartedAt).toBeNull()
  })
})
