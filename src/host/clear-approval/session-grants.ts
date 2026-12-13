/**
 * "Allow for this conversation" — plugin-side grant. Official Host only
 * understands `allowed-once` / `rejected`, so we auto-return allowed-once for
 * later asks in the same session until the session is deleted or the plugin unloads.
 */

export class ClearApprovalSessionGrants {
  private readonly sessions = new Set<string>()

  has(sessionId: string): boolean {
    return this.sessions.has(sessionId)
  }

  grant(sessionId: string): void {
    const id = sessionId.trim()
    if (id === '') return
    this.sessions.add(id)
  }

  revoke(sessionId: string): void {
    this.sessions.delete(sessionId)
  }

  clear(): void {
    this.sessions.clear()
  }
}
