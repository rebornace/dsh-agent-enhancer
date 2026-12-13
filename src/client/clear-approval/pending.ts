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

export function pendingFromSnapshot(
  snapshot: ClearApprovalSnapshot,
): ClearApprovalPending | null {
  const pending = snapshot.pending
  if (!snapshot.enabled || pending === null) return null
  return new ClearApprovalPending(pending.sessionId as SessionId, {
    id: pending.id,
    toolName: pending.toolName,
    headline: pending.headline,
    command: pending.command,
    raw: pending.raw,
  })
}
