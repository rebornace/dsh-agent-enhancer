/**
 * Latest human prompt text for a session — what run-alert toast *body*
 * (描述) should show instead of the durable session / project title.
 */

import type { Context } from '@deepseek-ai/cordis'
import type { SessionController } from '@deepseek-ai/dsh-api-session-controller'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

function controllerOf(ctx: Context): SessionController | null {
  try {
    const service = ctx.get('sessionController')
    if (service === null || service === undefined || typeof service !== 'object') return null
    if (typeof (service as { events?: unknown }).events !== 'function') return null
    return service as SessionController
  } catch {
    return null
  }
}

/** Flatten text blocks from a user/message payload. Pure — unit-tested. */
export function userMessageText(data: Record<string, unknown>): string | undefined {
  const source = data.source
  if (source !== null && typeof source === 'object') {
    const kind = (source as { kind?: unknown }).kind
    // Only the human turn; skip inject / checkpoint markers / runtime context.
    if (kind !== undefined && kind !== 'user') return undefined
  }
  const content = data.content
  if (!Array.isArray(content)) return undefined
  const parts: string[] = []
  for (const block of content) {
    if (block === null || typeof block !== 'object') continue
    const record = block as { type?: unknown; text?: unknown }
    if (record.type === 'text' && typeof record.text === 'string' && record.text.trim() !== '') {
      parts.push(record.text.trim())
    }
  }
  return parts.length === 0 ? undefined : parts.join('\n')
}

export async function readLatestUserPrompt(
  ctx: Context,
  sessionId: string,
): Promise<string | undefined> {
  const controller = controllerOf(ctx)
  if (controller === null || sessionId.trim() === '') return undefined
  try {
    const page = await controller.events({
      address: { kind: 'session', sessionId: sessionId as SessionId },
      maxMessages: 80,
    }, new AbortController().signal)
    const records = page?.records ?? []
    for (let index = records.length - 1; index >= 0; index -= 1) {
      const entry = records[index]
      if (entry?.type !== 'event' || entry.event?.type !== 'user/message') continue
      const text = userMessageText(entry.event.data as Record<string, unknown>)
      if (text !== undefined && text.trim() !== '') return text
    }
  } catch {
    return undefined
  }
  return undefined
}
