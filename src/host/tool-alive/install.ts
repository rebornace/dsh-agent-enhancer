import type { Context } from '@deepseek-ai/cordis'
import { ToolAliveTracker } from './tracker.ts'

interface HostSessionEvent {
  readonly type?: string
  /** Unix epoch ms from the DSH session trajectory (SessionEvent.time). */
  readonly time?: number
  readonly data?: {
    readonly callId?: string
    readonly name?: string
    readonly arguments?: string
    readonly message?: { readonly toolCallId?: string }
  }
}

interface LooseContext {
  on(
    name: string,
    listener: (...args: never[]) => unknown,
    options?: { prepend?: boolean; global?: boolean },
  ): () => void
}

function sessionIdOf(session: unknown): string | undefined {
  if (session === null || typeof session !== 'object') return undefined
  const id = (session as { id?: unknown }).id
  return typeof id === 'string' && id !== '' ? id : undefined
}

function eventTime(event: HostSessionEvent): number | undefined {
  return typeof event.time === 'number' && Number.isFinite(event.time) ? event.time : undefined
}

export interface ToolAliveInstall {
  readonly tracker: ToolAliveTracker
  dispose(): void
}

export function installToolAlive(ctx: Context): ToolAliveInstall {
  const tracker = new ToolAliveTracker()
  const loose = ctx as unknown as LooseContext

  const onSessionEvent = (session: unknown, event: HostSessionEvent): void => {
    const sessionId = sessionIdOf(session)
    if (sessionId === undefined) return
    const at = eventTime(event)
    if (event.type === 'turn/start') {
      tracker.onTurnStart({ sessionId, ...(at === undefined ? {} : { now: at }) })
      return
    }
    if (event.type === 'turn/end') {
      tracker.onTurnEnd({ sessionId })
      return
    }
    if (event.type === 'tool/call') {
      const callId = event.data?.callId
      if (typeof callId !== 'string' || callId === '') return
      tracker.onToolCall({
        sessionId,
        callId,
        toolName: typeof event.data?.name === 'string' ? event.data.name : 'tool',
        ...(typeof event.data?.arguments === 'string'
          ? { argumentsJson: event.data.arguments }
          : {}),
        ...(at === undefined ? {} : { now: at }),
      })
      return
    }
    if (event.type === 'tool/result') {
      const callId = event.data?.message?.toolCallId ?? event.data?.callId
      if (typeof callId !== 'string' || callId === '') return
      tracker.onToolResult({ sessionId, callId })
    }
  }

  const onDisposed = (session: unknown): void => {
    const sessionId = sessionIdOf(session)
    if (sessionId !== undefined) tracker.clearSession(sessionId)
  }

  const disposers = [
    loose.on('session/event', onSessionEvent as (...args: never[]) => unknown, { global: true }),
    loose.on('session/disposed', onDisposed as (...args: never[]) => unknown, { global: true }),
  ]

  return {
    tracker,
    dispose() {
      for (const dispose of disposers) {
        try {
          dispose()
        } catch {
          // unload must not throw
        }
      }
    },
  }
}
