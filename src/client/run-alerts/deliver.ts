import type { ShowOsNotificationRequest } from '../../host/rpc.ts'
import {
  agentEnhancerRunAlertTakeDesktopNotify,
  agentEnhancerShowOsNotification,
} from '../remote.ts'

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported'

export function notificationPermission(): NotificationPermissionState {
  if (typeof Notification === 'undefined') return 'unsupported'
  return Notification.permission
}

export async function ensureNotificationPermission(): Promise<NotificationPermissionState> {
  const current = notificationPermission()
  if (current !== 'default') return current
  try {
    const result = await Notification.requestPermission()
    if (result === 'granted' || result === 'denied' || result === 'default') return result
    return 'denied'
  } catch {
    return 'denied'
  }
}

export interface SystemNotificationInput {
  readonly title: string
  readonly body: string
  readonly tag?: string
  readonly sessionId?: string
  readonly approvalId?: string
  readonly actions?: ShowOsNotificationRequest['actions']
  readonly hasReply?: boolean
  readonly replyPlaceholder?: string
  /** Host remote for Electron / Windows Action Center notifications. */
  readonly remote?: unknown
  /** Click handler for the Desktop renderer banner (Mac / Web fallback). */
  readonly onOpen?: (sessionId?: string) => void
}

/** Keep banners alive so a click still reaches the renderer after GC. */
const liveWebNotes = new Set<Notification>()

async function showWebNotification(input: SystemNotificationInput): Promise<boolean> {
  const permission = await ensureNotificationPermission()
  if (permission !== 'granted') return false
  try {
    const note = new Notification(input.title, {
      body: input.body,
      tag: input.tag,
      silent: false,
    })
    liveWebNotes.add(note)
    const forget = () => {
      liveWebNotes.delete(note)
    }
    note.onclose = forget
    note.onclick = () => {
      try {
        input.onOpen?.(input.sessionId)
      } catch {
        // Opening the session is best-effort; still focus the Desktop window.
      }
      try {
        window.focus()
      } catch {
        // Focus is best-effort in Desktop webviews.
      }
      try {
        note.close()
      } catch {
        forget()
      }
    }
    return true
  } catch {
    return false
  }
}

/**
 * Prefer host Electron / Windows toast (shows in Action Center), then the
 * Desktop renderer Web Notification. On Mac the plugin host cannot load
 * Electron, so the renderer is the system-notification path and belongs to
 * the same DeepSeek Harness app. Interactive actions / reply only work on
 * the host Electron path (Windows).
 * @returns false when the caller should fall back to Toast.
 */
export async function showSystemNotification(input: SystemNotificationInput): Promise<boolean> {
  if (input.remote !== undefined && input.remote !== null) {
    const host = await agentEnhancerShowOsNotification.invoke(input.remote, {
      title: input.title,
      body: input.body,
      ...(input.tag === undefined ? {} : { tag: input.tag }),
      ...(input.sessionId === undefined ? {} : { sessionId: input.sessionId }),
      ...(input.approvalId === undefined ? {} : { approvalId: input.approvalId }),
      ...(input.actions === undefined ? {} : { actions: input.actions }),
      ...(input.hasReply === true ? { hasReply: true } : {}),
      ...(input.replyPlaceholder === undefined ? {} : { replyPlaceholder: input.replyPlaceholder }),
    })
    if (host.shown) return true
  }
  return await showWebNotification(input)
}

/**
 * Show one host-only notice (WeChat stale warning, etc.) that the plugin host
 * could not post. Returns false when the queue is empty or the banner failed.
 */
export async function drainHostDesktopNotify(
  remote: unknown,
  onOpen?: (sessionId?: string) => void,
): Promise<boolean> {
  const permission = await ensureNotificationPermission()
  if (permission !== 'granted') return false
  const notice = await agentEnhancerRunAlertTakeDesktopNotify.invoke(remote)
  if (notice.title === null || notice.body === null) return false
  return await showWebNotification({
    title: notice.title,
    body: notice.body,
    ...(notice.tag === null ? {} : { tag: notice.tag }),
    ...(onOpen === undefined ? {} : { onOpen }),
  })
}
