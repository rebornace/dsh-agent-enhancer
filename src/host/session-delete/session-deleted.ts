import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionCleanupRegistry } from './cleanup.ts'
import { isSessionId, purgeDeletedSessionLeftovers } from './delete.ts'

function sessionIdsOf(request: unknown): SessionId[] {
  if (request === null || typeof request !== 'object') return []
  const sessionIds = (request as { sessionIds?: unknown }).sessionIds
  if (!Array.isArray(sessionIds)) return []
  return sessionIds.filter(isSessionId)
}

/**
 * Official delete announces gone members on `workspace/session-deleted` and
 * does not await listeners. Purge plugin leftovers for every announced id so a
 * crash, another deleter, or a partial official failure cannot leave plugin
 * session files behind. Cleaners must tolerate a second purge from the RPC.
 */
export function installSessionDeletedCleanup(
  ctx: Context,
  cleanup: SessionCleanupRegistry,
): () => void {
  const on = ctx.on.bind(ctx) as (
    name: string,
    listener: (request: unknown) => Promise<void>,
  ) => () => void
  return on('workspace/session-deleted', async (request) => {
    const sessionIds = sessionIdsOf(request)
    if (sessionIds.length === 0) return
    await purgeDeletedSessionLeftovers(ctx, cleanup, sessionIds, new AbortController().signal)
  })
}
