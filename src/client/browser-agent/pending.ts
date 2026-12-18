/**
 * Client pending-interaction for the browser mutation approval card.
 * Mirrors ClearApprovalPending so the browser approval uses the same composer
 * approval card layout instead of a separate popup style.
 */

import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionPendingInteractionBase } from '@deepseek-ai/dsh-client-ui-session/client'
import type { BrowserAgentSnapshot } from '../../host/rpc.ts'

export type BrowserApprovalInteractionKind = 'browser-approval'

export interface BrowserApprovalPendingFields {
  readonly id: string
  readonly tool: string
  readonly summary: string
  readonly url?: string
  readonly origin?: string
  readonly hasThumbnail?: boolean
  /** Set when a background Session's browser approval is shown in the viewed Session. */
  readonly sourceSessionId?: string
  readonly sourceSessionTitle?: string
}

export class BrowserApprovalPending implements SessionPendingInteractionBase, BrowserApprovalPendingFields {
  readonly kind: BrowserApprovalInteractionKind = 'browser-approval'
  readonly key: string
  readonly id: string
  readonly tool: string
  readonly summary: string
  readonly url?: string
  readonly origin?: string
  readonly hasThumbnail?: boolean
  readonly sourceSessionId?: string
  readonly sourceSessionTitle?: string
  #settled = false

  constructor(
    readonly sessionId: SessionId,
    fields: BrowserApprovalPendingFields,
  ) {
    this.key = `browser-approval:${fields.id}`
    this.id = fields.id
    this.tool = fields.tool
    this.summary = fields.summary
    if (fields.url !== undefined) this.url = fields.url
    if (fields.origin !== undefined) this.origin = fields.origin
    if (fields.hasThumbnail === true) this.hasThumbnail = true
    if (fields.sourceSessionId !== undefined) this.sourceSessionId = fields.sourceSessionId
    if (fields.sourceSessionTitle !== undefined) this.sourceSessionTitle = fields.sourceSessionTitle
  }

  get answerable(): boolean {
    return !this.#settled
  }

  settle(): void {
    this.#settled = true
  }
}

export function isBrowserApprovalPending(
  value: SessionPendingInteractionBase | undefined,
): value is BrowserApprovalPending {
  return value instanceof BrowserApprovalPending || value?.kind === 'browser-approval'
}

export interface BrowserApprovalPresentationOptions {
  readonly activeSessionId?: SessionId
  readonly sourceSessionTitle?: string
  readonly hasActiveSessionOtherPending?: boolean
}

export function browserPendingFromSnapshot(
  snapshot: BrowserAgentSnapshot | null,
  options: BrowserApprovalPresentationOptions = {},
): BrowserApprovalPending | null {
  if (snapshot === null || !snapshot.enabled || snapshot.pending === null) return null
  const pending = snapshot.pending
  const owning = pending.sessionId as SessionId
  const active = options.activeSessionId
  const shift = active !== undefined
    && active !== ''
    && active !== owning
    && options.hasActiveSessionOtherPending !== true
  const title = options.sourceSessionTitle?.trim()
  return new BrowserApprovalPending(shift ? active : owning, {
    id: pending.id,
    tool: pending.tool,
    summary: pending.summary,
    ...(pending.url === undefined ? {} : { url: pending.url }),
    ...(pending.origin === undefined ? {} : { origin: pending.origin }),
    ...(pending.hasThumbnail === true ? { hasThumbnail: true } : {}),
    ...(shift
      ? {
        sourceSessionId: owning,
        ...(title === undefined || title === '' ? {} : { sourceSessionTitle: title }),
      }
      : {}),
  })
}
