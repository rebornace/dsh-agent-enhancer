/**
 * Live pulse for the conversation “still working” chrome.
 * Official owns TerminalBlock spinner + “深度搜索中” clock.
 *
 * Covers two real Desktop patterns:
 * 1. One long open tool_call (sleep / foreground scan)
 * 2. Long turns with short tools (launch background job + poll) — the pain
 *    case where 深度搜索中 runs for minutes but no single call stays open
 *
 * Timestamps prefer SessionEvent.time from the DSH trajectory.
 */

export interface ToolAliveEntry {
  readonly sessionId: string
  readonly callId: string
  readonly toolName: string
  readonly headline: string
  readonly startedAt: number
}

export interface ToolAliveTurn {
  readonly sessionId: string
  readonly startedAt: number
  /** When the latest tool/call began (event.time); kept after result for poll gaps. */
  readonly lastStepStartedAt: number | null
  readonly lastHeadline: string | null
  readonly lastToolName: string | null
}

export interface ToolAliveSnapshot {
  readonly running: readonly ToolAliveEntry[]
  /** Turn/start time; null when the session is idle between turns. */
  readonly turnStartedAt: number | null
  /**
   * Start of the current/latest work step (open tool, else last tool/call).
   * Dock elapsed uses this so it does not mirror “深度搜索中” turn time.
   */
  readonly workStartedAt: number | null
  readonly lastHeadline: string | null
  readonly lastToolName: string | null
}

function headlineOf(toolName: string, argumentsJson: string | undefined): string {
  if (typeof argumentsJson === 'string' && argumentsJson.trim() !== '') {
    try {
      const parsed = JSON.parse(argumentsJson) as Record<string, unknown>
      const command = typeof parsed.command === 'string' ? parsed.command.trim() : ''
      if (command !== '') {
        const oneLine = command.replace(/\s+/g, ' ')
        return oneLine.length <= 80 ? oneLine : `${oneLine.slice(0, 79)}…`
      }
      const description = typeof parsed.description === 'string' ? parsed.description.trim() : ''
      if (description !== '') return description
      const path = typeof parsed.path === 'string' ? parsed.path.trim() : ''
      if (path !== '') return path
    } catch {
      // fall through
    }
  }
  return toolName
}

function emptySnap(): ToolAliveSnapshot {
  return {
    running: [],
    turnStartedAt: null,
    workStartedAt: null,
    lastHeadline: null,
    lastToolName: null,
  }
}

/** In-memory unfinished tools + per-session open turn (for poll/long-run UX). */
export class ToolAliveTracker {
  private readonly byKey = new Map<string, ToolAliveEntry>()
  private readonly turns = new Map<string, ToolAliveTurn>()

  private key(sessionId: string, callId: string): string {
    return `${sessionId}::${callId}`
  }

  onTurnStart(input: { readonly sessionId: string; readonly now?: number }): void {
    const sessionId = input.sessionId.trim()
    if (sessionId === '') return
    this.turns.set(sessionId, {
      sessionId,
      startedAt: input.now ?? Date.now(),
      lastStepStartedAt: null,
      lastHeadline: null,
      lastToolName: null,
    })
  }

  onTurnEnd(input: { readonly sessionId: string }): void {
    const sessionId = input.sessionId.trim()
    this.turns.delete(sessionId)
    this.clearTools(sessionId)
  }

  onToolCall(input: {
    readonly sessionId: string
    readonly callId: string
    readonly toolName: string
    readonly argumentsJson?: string
    readonly now?: number
  }): void {
    const sessionId = input.sessionId.trim()
    const callId = input.callId.trim()
    if (sessionId === '' || callId === '') return
    const toolName = input.toolName.trim() === '' ? 'tool' : input.toolName.trim()
    const headline = headlineOf(toolName, input.argumentsJson)
    const now = input.now ?? Date.now()
    this.byKey.set(this.key(sessionId, callId), {
      sessionId,
      callId,
      toolName,
      headline,
      startedAt: now,
    })
    const turn = this.turns.get(sessionId)
    if (turn !== undefined) {
      this.turns.set(sessionId, {
        ...turn,
        lastStepStartedAt: now,
        lastHeadline: headline,
        lastToolName: toolName,
      })
    } else {
      // Tool before turn/start is rare; still remember last step for the dock.
      this.turns.set(sessionId, {
        sessionId,
        startedAt: now,
        lastStepStartedAt: now,
        lastHeadline: headline,
        lastToolName: toolName,
      })
    }
  }

  onToolResult(input: {
    readonly sessionId: string
    readonly callId: string
  }): void {
    this.byKey.delete(this.key(input.sessionId.trim(), input.callId.trim()))
  }

  clearSession(sessionId: string): void {
    const id = sessionId.trim()
    this.turns.delete(id)
    this.clearTools(id)
  }

  snapshot(sessionId?: string): ToolAliveSnapshot {
    const want = sessionId?.trim() ?? ''
    if (want === '') {
      const running = [...this.byKey.values()].sort((a, b) => a.startedAt - b.startedAt)
      return {
        running,
        turnStartedAt: null,
        workStartedAt: null,
        lastHeadline: null,
        lastToolName: null,
      }
    }
    const turn = this.turns.get(want)
    const running = [...this.byKey.values()]
      .filter(entry => entry.sessionId === want)
      .sort((left, right) => left.startedAt - right.startedAt)
    if (turn === undefined && running.length === 0) return emptySnap()
    const open = running[running.length - 1]
    const workStartedAt = open?.startedAt
      ?? turn?.lastStepStartedAt
      ?? turn?.startedAt
      ?? running[0]?.startedAt
      ?? null
    return {
      running,
      turnStartedAt: turn?.startedAt ?? running[0]?.startedAt ?? null,
      workStartedAt,
      lastHeadline: turn?.lastHeadline ?? open?.headline ?? null,
      lastToolName: turn?.lastToolName ?? open?.toolName ?? null,
    }
  }

  private clearTools(sessionId: string): void {
    const prefix = `${sessionId}::`
    for (const key of [...this.byKey.keys()]) {
      if (key.startsWith(prefix)) this.byKey.delete(key)
    }
  }
}
