import type { SessionId } from '@deepseek-ai/dsh-session/types'

export class PredictionPlaceholderStore {
  private readonly texts = new Map<string, string>()
  private readonly listeners = new Set<() => void>()

  textFor(sessionId: SessionId): string | null {
    return this.texts.get(String(sessionId)) ?? null
  }

  publish(sessionId: SessionId, text: string | null): void {
    const key = String(sessionId)
    const next = text?.trim() ?? ''
    const previous = this.texts.get(key) ?? ''
    if (next === previous) return
    if (next === '') this.texts.delete(key)
    else this.texts.set(key, next)
    for (const listener of this.listeners) listener()
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
}

export function selectPredictionPlaceholder(
  store: PredictionPlaceholderStore,
  owner: { readonly sessionId: SessionId },
): string | null {
  return store.textFor(owner.sessionId)
}
