import type { Context } from '@deepseek-ai/cordis'
import { ClearApprovalGate, toHostApprovalOutcome } from './gate.ts'
import type { ClearApprovalDecision } from './gate.ts'
import { ClearApprovalSessionGrants } from './session-grants.ts'
import { summarizeApproval } from './summarize.ts'
import { ToolArgsCache } from './tool-args-cache.ts'

interface HostAgent {
  readonly session?: { readonly id?: string }
}

interface ApprovalRequestLike {
  readonly agent?: HostAgent
  /** Some host paths put the session on the request instead of agent.session. */
  readonly sessionId?: string
  readonly toolName?: string
  readonly callId?: string
  readonly reason?: string
  readonly displayReason?: { readonly en?: string; readonly zh?: string; readonly [locale: string]: string | undefined }
  readonly signal?: AbortSignal
}

interface HostSessionEvent {
  readonly type?: string
  readonly data?: {
    readonly callId?: string
    readonly name?: string
    readonly arguments?: string
  }
}

interface LooseContext {
  on(
    name: string,
    listener: (...args: never[]) => unknown,
    options?: { prepend?: boolean; global?: boolean },
  ): () => void
}

export interface ClearApprovalRemoteOffer {
  readonly code: string
  readonly wait: Promise<'approve' | 'reject'>
  drop(): void
}

export interface ClearApprovalBridgeOptions {
  readonly enabled: () => boolean
  readonly locale: () => 'zh' | 'en'
  readonly timeoutMs?: number
  /**
   * When clear-approval owns the desktop card, push the same ask to remote IM
   * here. Remote's own approval/request listener should stay quiet (shouldHold false).
   */
  readonly offerRemote?: (
    sessionId: string,
    prompt: string,
  ) => ClearApprovalRemoteOffer | null
  readonly onDecided?: (input: {
    readonly sessionId: string
    readonly decision: 'approve' | 'reject'
  }) => void
}

export interface ClearApprovalBridge {
  readonly gate: ClearApprovalGate
  readonly grants: ClearApprovalSessionGrants
  dispose(): void
}

const DEFAULT_TIMEOUT_MS = 120_000

/** Prefer agent.session.id; fall back to request.sessionId (mirrors remote questions). */
export function sessionIdFromApprovalRequest(request: ApprovalRequestLike): string | undefined {
  const fromAgent = request.agent?.session?.id
  if (typeof fromAgent === 'string' && fromAgent !== '') return fromAgent
  if (typeof request.sessionId === 'string' && request.sessionId !== '') return request.sessionId
  return undefined
}

function displayReasonOf(
  request: ApprovalRequestLike,
  locale: 'zh' | 'en',
): string | undefined {
  const map = request.displayReason
  if (map === undefined) return undefined
  const preferred = map[locale]
  if (typeof preferred === 'string' && preferred.trim() !== '') return preferred
  if (typeof map.en === 'string' && map.en.trim() !== '') return map.en
  return undefined
}

function never<T>(): Promise<T> {
  return new Promise(() => {})
}

function delay(ms: number, signal?: AbortSignal): Promise<'timeout'> {
  return new Promise(resolve => {
    if (signal?.aborted) {
      resolve('timeout')
      return
    }
    const timer = setTimeout(() => resolve('timeout'), ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      resolve('timeout')
    }, { once: true })
  })
}

export function installClearApprovalBridge(
  ctx: Context,
  options: ClearApprovalBridgeOptions,
): ClearApprovalBridge {
  const gate = new ClearApprovalGate()
  const grants = new ClearApprovalSessionGrants()
  const argsCache = new ToolArgsCache()
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const loose = ctx as unknown as LooseContext

  const onSessionEvent = (_session: unknown, event: HostSessionEvent): void => {
    if (event.type !== 'tool/call') return
    const callId = event.data?.callId
    const args = event.data?.arguments
    if (typeof callId !== 'string' || typeof args !== 'string') return
    argsCache.remember(callId, args)
  }

  const onApprovalRequest = async (
    request: ApprovalRequestLike,
    next: () => Promise<ClearApprovalDecision | string>,
  ): Promise<'allowed-once' | 'rejected' | string> => {
    if (!options.enabled()) return next() as Promise<'allowed-once' | 'rejected' | string>
    const sessionId = sessionIdFromApprovalRequest(request)
    if (sessionId === undefined) return next() as Promise<'allowed-once' | 'rejected' | string>

    // Prior "allow for this conversation" — skip the card entirely.
    if (grants.has(sessionId)) return 'allowed-once'

    const toolName = typeof request.toolName === 'string' ? request.toolName : 'tool'
    const localized = displayReasonOf(request, options.locale())
    const argumentsJson = argsCache.get(typeof request.callId === 'string' ? request.callId : undefined)
    const summary = summarizeApproval({
      toolName,
      locale: options.locale(),
      ...(typeof request.reason === 'string' ? { reason: request.reason } : {}),
      ...(localized === undefined ? {} : { displayReason: localized }),
      ...(argumentsJson === undefined ? {} : { argumentsJson }),
    })

    const client = gate.ask({
      sessionId,
      summary,
      ...(request.signal === undefined ? {} : { signal: request.signal }),
    })
    const askId = client.id

    const remote = options.offerRemote?.(
      sessionId,
      `${summary.toolName}: ${summary.headline}`,
    )

    type RaceWinner =
      | { readonly source: 'client'; readonly decision: ClearApprovalDecision }
      | { readonly source: 'remote'; readonly decision: ClearApprovalDecision }
      | { readonly source: 'timeout' }
      | { readonly source: 'cancelled' }

    const clientWait: Promise<RaceWinner> = client.wait.then(
      decision => ({ source: 'client' as const, decision }),
      // Replaced / aborted / disposed — never hand this ask to the official card.
      () => ({ source: 'cancelled' as const }),
    )
    const remoteWait: Promise<RaceWinner> = remote == null
      ? never()
      : remote.wait.then(
        decision => ({
          source: 'remote' as const,
          decision: (decision === 'approve' ? 'allowed-once' : 'rejected') as ClearApprovalDecision,
        }),
        () => ({ source: 'cancelled' as const }),
      )
    const timeoutWait: Promise<RaceWinner> = delay(timeoutMs, request.signal).then(
      () => ({ source: 'timeout' as const }),
    )

    const winner = await Promise.race([clientWait, remoteWait, timeoutWait])

    if (winner.source === 'cancelled') {
      remote?.drop()
      // Settled without a user decision; do not call next() or the official card appears.
      return 'cancelled'
    }

    if (winner.source === 'timeout') {
      remote?.drop()
      // Only the still-active ask may fall through. A replaced/aborted ask must
      // not resurrect the official ApprovalPanel beside the next clear card.
      if (gate.current()?.id === askId) {
        gate.cancel('timeout')
        return next() as Promise<'allowed-once' | 'rejected' | string>
      }
      return 'cancelled'
    }

    if (winner.source === 'client') {
      remote?.drop()
      if (winner.decision === 'allowed-session') grants.grant(sessionId)
      // Remote's askApproval already pushes decided when IM wins; desktop wins
      // need an explicit decided notice so paired chats stop waiting.
      options.onDecided?.({
        sessionId,
        decision: winner.decision === 'rejected' ? 'reject' : 'approve',
      })
      return toHostApprovalOutcome(winner.decision)
    }

    // remote won — controller already fired onDecision → decided notice
    gate.cancel('remote')
    return toHostApprovalOutcome(winner.decision)
  }

  const disposers = [
    loose.on('session/event', onSessionEvent as (...args: never[]) => unknown, { global: true }),
    loose.on('approval/request', onApprovalRequest as (...args: never[]) => unknown, {
      prepend: true,
      global: true,
    }),
  ]

  return {
    gate,
    grants,
    dispose() {
      gate.cancel('dispose')
      grants.clear()
      argsCache.clear()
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
