import type { ClearApprovalRisk, ClearApprovalSummary } from './summarize.ts'

/** Wire decision: allowed-session is plugin-only; host tools still see allowed-once. */
export type ClearApprovalDecision = 'allowed-once' | 'allowed-session' | 'rejected'

export interface ClearApprovalPending {
  readonly id: string
  readonly sessionId: string
  readonly toolName: string
  /** Human intent one-liner. */
  readonly headline: string
  /** Concrete command / path / URL under the headline. */
  readonly command: string
  readonly risk: ClearApprovalRisk
  readonly raw: string
  readonly createdAt: number
}

interface GateEntry {
  readonly pending: ClearApprovalPending
  readonly resolve: (decision: ClearApprovalDecision) => void
  readonly reject: (error: Error) => void
}

export class ClearApprovalGate {
  private seq = 0
  private entry: GateEntry | null = null

  current(): ClearApprovalPending | null {
    return this.entry?.pending ?? null
  }

  ask(input: {
    readonly sessionId: string
    readonly summary: ClearApprovalSummary
    readonly signal?: AbortSignal
  }): { readonly id: string; readonly wait: Promise<ClearApprovalDecision> } {
    this.cancel('replaced')
    this.seq += 1
    const id = `clear-approval-${this.seq}`
    const pending: ClearApprovalPending = {
      id,
      sessionId: input.sessionId,
      toolName: input.summary.toolName,
      headline: input.summary.headline,
      command: input.summary.command,
      risk: input.summary.risk,
      raw: input.summary.raw,
      createdAt: Date.now(),
    }
    let settle!: (decision: ClearApprovalDecision) => void
    let fail!: (error: Error) => void
    const wait = new Promise<ClearApprovalDecision>((resolve, reject) => {
      settle = resolve
      fail = reject
    })
    this.entry = {
      pending,
      resolve: settle,
      reject: fail,
    }
    const onAbort = () => {
      if (this.entry?.pending.id !== id) return
      this.entry = null
      fail(new Error('clear approval cancelled'))
    }
    if (input.signal !== undefined) {
      if (input.signal.aborted) onAbort()
      else input.signal.addEventListener('abort', onAbort, { once: true })
    }
    return { id, wait }
  }

  resolve(id: string, decision: ClearApprovalDecision): boolean {
    if (this.entry === null || this.entry.pending.id !== id) return false
    const entry = this.entry
    this.entry = null
    entry.resolve(decision)
    return true
  }

  cancel(reason = 'cancelled'): void {
    if (this.entry === null) return
    const entry = this.entry
    this.entry = null
    entry.reject(new Error(`clear approval ${reason}`))
  }
}

/** Map plugin decisions onto the official Host vocabulary. */
export function toHostApprovalOutcome(
  decision: ClearApprovalDecision,
): 'allowed-once' | 'rejected' {
  switch (decision) {
    case 'allowed-once':
    case 'allowed-session':
      return 'allowed-once'
    case 'rejected':
      return 'rejected'
    default: {
      const _exhaustive: never = decision
      return _exhaustive
    }
  }
}
