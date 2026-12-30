/**
 * Host → client handoff for desktop notices the plugin host cannot post itself.
 * The Desktop host process is Node-mode, so Electron Notification is missing on
 * Mac; the client drains this queue and shows the banner in the Desktop window.
 */

export interface PendingDesktopNotify {
  readonly title: string
  readonly body: string
  readonly tag: string | null
}

export class PendingDesktopNotifyStore {
  private readonly items: PendingDesktopNotify[] = []

  constructor(private readonly limit = 8) {}

  enqueue(input: {
    readonly title: string
    readonly body: string
    readonly tag?: string
  }): void {
    const title = input.title.trim()
    const body = input.body.trim()
    if (title === '' || body === '') return
    const tag = input.tag?.trim() ?? ''
    this.items.push({
      title: title.slice(0, 120),
      body: body.slice(0, 240),
      tag: tag === '' ? null : tag.slice(0, 120),
    })
    while (this.items.length > this.limit) this.items.shift()
  }

  take(): PendingDesktopNotify | null {
    return this.items.shift() ?? null
  }
}
