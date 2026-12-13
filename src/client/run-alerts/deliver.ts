import type { ShowOsNotificationRequest } from '../../host/rpc.ts'
import { agentEnhancerShowOsNotification } from '../remote.ts'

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
}

async function showWebNotification(input: SystemNotificationInput): Promise<boolean> {
  const permission = await ensureNotificationPermission()
  if (permission !== 'granted') return false
  try {
    const note = new Notification(input.title, {
      body: input.body,
      tag: input.tag,
      silent: false,
    })
    note.onclick = () => {
      try {
        window.focus()
      } catch {
        // Focus is best-effort in Desktop webviews.
      }
      try {
        note.close()
      } catch {
        // ignore
      }
    }
    return true
  } catch {
    return false
  }
}

/**
 * Prefer host Electron / Windows toast (shows in Action Center), then Web Notification.
 * Interactive actions / reply only work on the host Electron path (Windows).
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
