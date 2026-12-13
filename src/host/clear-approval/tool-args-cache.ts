/** Recent tool/call arguments keyed by callId for approval/request joins. */

const MAX_ENTRIES = 64

export class ToolArgsCache {
  private readonly order: string[] = []
  private readonly byCallId = new Map<string, string>()

  remember(callId: string, argumentsJson: string): void {
    if (callId === '') return
    if (this.byCallId.has(callId)) {
      this.byCallId.set(callId, argumentsJson)
      return
    }
    this.byCallId.set(callId, argumentsJson)
    this.order.push(callId)
    while (this.order.length > MAX_ENTRIES) {
      const oldest = this.order.shift()
      if (oldest !== undefined) this.byCallId.delete(oldest)
    }
  }

  get(callId: string | undefined): string | undefined {
    if (callId === undefined || callId === '') return undefined
    return this.byCallId.get(callId)
  }

  clear(): void {
    this.order.length = 0
    this.byCallId.clear()
  }
}
