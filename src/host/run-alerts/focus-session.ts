/**
 * Host → client handoff: interactive toast click asks the client to open a session.
 * Client polls takeFocusSession() so we do not invent a push channel.
 */

export class FocusSessionStore {
  private sessionId: string | null = null

  request(sessionId: string): void {
    const id = sessionId.trim()
    if (id === '') return
    this.sessionId = id
  }

  /** Destructive read — one client consumer clears the request. */
  take(): string | null {
    const id = this.sessionId
    this.sessionId = null
    return id
  }

  peek(): string | null {
    return this.sessionId
  }
}
