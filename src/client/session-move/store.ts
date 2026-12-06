export interface SessionMoveRequest {
  readonly sessionId: string
  readonly displayTitle: string
  readonly workspaceId?: string
}

let pending: SessionMoveRequest | null = null
const listeners = new Set<() => void>()

function notify(): void {
  for (const listener of listeners) listener()
}

export function requestSessionMove(request: SessionMoveRequest): void {
  pending = request
  notify()
}

export function settleSessionMoveRequest(): void {
  pending = null
  notify()
}

export function getPendingSessionMove(): SessionMoveRequest | null {
  return pending
}

export function subscribeSessionMove(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
