/**
 * Elapsed since this work step started (SessionEvent.time / tool startedAt).
 * Distinct from wall clock; pairs with the step headline, not the turn clock.
 */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  if (total < 60) return `${total}s`
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}m ${seconds}s`
}
