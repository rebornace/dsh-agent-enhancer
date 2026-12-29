import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { AuxiliaryResult, PredictRequest, RecentExchange } from '../../host/types.ts'
import type { PromptInput, Coordinator } from './coordinator.ts'

export interface PredictionRequest {
  readonly sessionId: SessionId
  readonly turn: number
  readonly draftRev: number
  readonly context: readonly RecentExchange[]
}
export class PredictionGate {
  private requested = new Set<string>()
  shouldStart(request: PredictionRequest, running: boolean, draft: string): boolean {
    const key = `${String(request.sessionId)}:${request.turn}`
    return !running && draft === '' && request.turn > 0 && !this.requested.has(key)
  }
  mark(request: PredictionRequest): void {
    this.requested.add(`${String(request.sessionId)}:${request.turn}`)
  }
}

export type GeneratePrediction = (
  request: PredictRequest,
  signal: AbortSignal,
) => Promise<AuxiliaryResult | null>

interface PendingPrediction {
  readonly requestId: string
  readonly sessionId: SessionId
  readonly turn: number
  readonly abort: AbortController
}

interface HeldPrediction {
  readonly text: string
  readonly sessionId: SessionId
  readonly turn: number
}

let requestSequence = 0

export class PredictionController {
  private readonly gate = new PredictionGate()
  private current: { readonly input: PromptInput; readonly turn: number } | null = null
  private pending: PendingPrediction | null = null
  private held: HeldPrediction | null = null
  private enabled = true
  private disposed = false

  constructor(
    private readonly coordinator: Pick<Coordinator, 'showPrediction' | 'dismissPrediction' | 'predictionSnapshot'>,
    private readonly generate: GeneratePrediction,
  ) {}

  sync(input: PromptInput, context: readonly RecentExchange[]): void {
    if (this.disposed) return
    const previous = this.current
    const turn = context.at(-1)?.turn ?? 0
    this.current = { input: { ...input, selection: { ...input.selection } }, turn }
    if (previous !== null && (previous.turn !== turn || previous.input.sessionId !== input.sessionId)) {
      this.held = null
      this.coordinator.dismissPrediction()
    }
    if (this.pending !== null && !this.sameTurn(this.pending)) this.abortPending()
    if (!this.enabled || String(input.sessionId).trim() === '') return
    if (input.running) {
      this.held = null
      this.coordinator.dismissPrediction()
      return
    }

    if (input.draft !== '') this.coordinator.dismissPrediction()
    else this.restore(input, turn)

    const request: PredictionRequest = { sessionId: input.sessionId, turn, draftRev: input.draftRev, context }
    if (!this.gate.shouldStart(request, input.running, input.draft)) return
    this.gate.mark(request)
    const pending: PendingPrediction = {
      requestId: `predict-${++requestSequence}`,
      sessionId: input.sessionId,
      turn,
      abort: new AbortController(),
    }
    this.pending = pending
    void this.start(pending, context)
  }

  setEnabled(enabled: boolean): void {
    if (this.disposed || this.enabled === enabled) return
    this.enabled = enabled
    if (!enabled) this.cancel()
  }

  cancel(): void {
    this.held = null
    this.abortPending()
    this.coordinator.dismissPrediction()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.cancel()
  }

  private restore(input: PromptInput, turn: number): void {
    const held = this.held
    if (held === null || held.sessionId !== input.sessionId || held.turn !== turn) return
    if (this.coordinator.predictionSnapshot() === held.text) return
    this.coordinator.showPrediction({
      text: held.text,
      guard: { sessionId: input.sessionId, draftRev: input.draftRev },
    })
  }

  private sameTurn(pending: PendingPrediction): boolean {
    return this.current !== null && this.current.input.sessionId === pending.sessionId &&
      this.current.turn === pending.turn && !this.current.input.running
  }

  private abortPending(): void {
    const pending = this.pending
    this.pending = null
    pending?.abort.abort()
  }

  private async start(pending: PendingPrediction, context: readonly RecentExchange[]): Promise<void> {
    try {
      const result = await this.generate({
        operation: 'predict',
        requestId: pending.requestId,
        sessionId: pending.sessionId,
        context,
      }, pending.abort.signal)
      if (this.pending !== pending || this.disposed) return
      this.pending = null
      if (!this.enabled || !this.sameTurn(pending) || result === null || result.requestId !== pending.requestId) return
      const text = result.text.trim()
      if (text === '') return
      this.held = { text, sessionId: pending.sessionId, turn: pending.turn }
      const current = this.current
      if (current === null || current.input.draft !== '') return
      this.restore(current.input, current.turn)
    } catch {
      if (this.pending === pending) this.pending = null
    }
  }
}
