/**
 * Client pending-interaction for clear-approval composer takeover.
 * Mirrors official PendingApproval shape enough for uiSession + conversation.composer.
 */

import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionPendingInteractionBase } from '@deepseek-ai/dsh-client-ui-session/client'
import type { ClearApprovalSnapshot } from '../../host/rpc.ts'

export type ClearApprovalUiDecision = 'allowed-once' | 'allowed-session' | 'rejected'

export type ClearApprovalInteractionKind = 'clear-approval'

export interface ClearApprovalPendingFields {
  readonly id: string
  readonly toolName: string
  readonly headline: string
  readonly command: string
  readonly raw: string
  /** Set when a background Session's approval is shown in the currently viewed Session. */
  readonly sourceSessionId?: string
  readonly sourceSessionTitle?: string
}

/** One answerable clear-approval presentation for a Session. */
export class ClearApprovalPending implements SessionPendingInteractionBase, ClearApprovalPendingFields {
  readonly kind: ClearApprovalInteractionKind = 'clear-approval'
  readonly key: string
  readonly id: string
  readonly toolName: string
  readonly headline: string
  readonly command: string
  readonly raw: string
  readonly sourceSessionId?: string
  readonly sourceSessionTitle?: string
  #settled = false

  constructor(
    readonly sessionId: SessionId,
    fields: ClearApprovalPendingFields,
  ) {
    this.key = `clear-approval:${fields.id}`
    this.id = fields.id
    this.toolName = fields.toolName
    this.headline = fields.headline
    this.command = fields.command
    this.raw = fields.raw
    if (fields.sourceSessionId !== undefined) this.sourceSessionId = fields.sourceSessionId
    if (fields.sourceSessionTitle !== undefined) this.sourceSessionTitle = fields.sourceSessionTitle
  }

  get answerable(): boolean {
    return !this.#settled
  }

  /** Mark settled after the host RPC returns (or on teardown). */
  settle(): void {
    this.#settled = true
  }
}

export function isClearApprovalPending(
  value: SessionPendingInteractionBase | undefined,
): value is ClearApprovalPending {
  return value instanceof ClearApprovalPending || value?.kind === 'clear-approval'
}

export interface ClearApprovalPresentationOptions {
  /** Session currently shown in the main conversation view. */
  readonly activeSessionId?: SessionId
  /** Human-facing title of the Session that owns the pending approval. */
  readonly sourceSessionTitle?: string
  /** True when the active Session already has its own other pending interaction. */
  readonly hasActiveSessionOtherPending?: boolean
}

/**
 * Snapshot → card model. A background Session's pending approval is presented
 * in the currently viewed Session's composer using the same custom approval
 * card; the owning Session still gets it when it becomes the main view.
 */
export function pendingFromSnapshot(
  snapshot: ClearApprovalSnapshot,
  options: ClearApprovalPresentationOptions = {},
): ClearApprovalPending | null {
  const pending = snapshot.pending
  if (!snapshot.enabled || pending === null) return null
  const owning = pending.sessionId as SessionId
  const active = options.activeSessionId
  const shift = active !== undefined
    && active !== ''
    && active !== owning
    && options.hasActiveSessionOtherPending !== true
  const title = options.sourceSessionTitle?.trim()
  return new ClearApprovalPending(shift ? active : owning, {
    id: pending.id,
    toolName: pending.toolName,
    headline: pending.headline,
    command: pending.command,
    raw: pending.raw,
    ...(shift
      ? {
        sourceSessionId: owning,
        ...(title === undefined || title === '' ? {} : { sourceSessionTitle: title }),
      }
      : {}),
  })
}
