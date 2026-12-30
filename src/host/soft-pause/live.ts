import type { Context } from '@deepseek-ai/cordis'
import type { SoftPauseGate } from './gate.ts'
import { isTreeRunning, sessionLineage, sessionStore } from './lineage.ts'
import type { AgentLike, SessionLike } from './lineage.ts'

export interface SoftPauseLiveOptions {
  readonly gate: SoftPauseGate
  readonly enabled: () => boolean
}

function listAgents(ctx: Context): readonly AgentLike[] | null {
  const agents = (ctx as unknown as { agents?: { list?: () => readonly AgentLike[] } }).agents
  if (typeof agents?.list !== 'function') return null
  try {
    return agents.list()
  } catch {
    return null
  }
}

function releaseIdleTree(ctx: Context, gate: SoftPauseGate, session: SessionLike): void {
  const lineage = sessionLineage(session, sessionStore(ctx))
  const root = lineage[lineage.length - 1]
  if (root === undefined) return
  const agents = listAgents(ctx)
  // Without a live agent list we cannot tell a parked pre-step from a finished tree.
  if (agents === null) return
  if (isTreeRunning(root, agents, sessionStore(ctx))) return
  for (const id of lineage) {
    if (gate.isEngaged(id)) gate.release(id)
  }
}

/**
 * Hold the next model step while the session gate is engaged.
 * Coexists with checkpoint / auto-route `agent/pre-step` hooks via `await next()`.
 * When the tree goes idle, drop a leftover pause so the next user message is not held.
 */
export function installSoftPause(ctx: Context, options: SoftPauseLiveOptions): void {
  ctx.on('agent/pre-step', async (payload, next) => {
    if (!options.enabled()) return await next()
    const session = payload.agent.session as unknown as SessionLike
    const own = session.header?.id ?? session.id
    const owners = sessionLineage(session, sessionStore(ctx)).filter(id => options.gate.isEngaged(id))
    if (owners.length === 0) return await next()
    // A stopped turn drops its own pause; a subagent step must not drop an
    // ancestor's, or aborting the child would silently resume the parent.
    await options.gate.waitWhileEngaged(
      owners,
      payload.signal,
      own !== undefined && owners.includes(own) ? { clearOnAbort: own } : {},
    )
    if (payload.signal.aborted) return { kind: 'reject' as const }
    return await next()
  })
  ctx.on('agent/status', payload => {
    if (!options.enabled()) return
    if (payload.status !== 'idle') return
    const session = payload.agent.session as unknown as SessionLike | undefined
    if (session === undefined) return
    releaseIdleTree(ctx, options.gate, session)
  })
}
