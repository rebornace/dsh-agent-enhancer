import type { PendingDesktopNotifyStore } from './pending-notify.ts'
import type { OsNotificationRequest, OsNotificationResult } from './notify.ts'
import { showOsNotificationNow } from './notify.ts'

/**
 * Post a host-only desktop notice. When Electron / Windows cannot show it,
 * queue it for the Desktop renderer so Mac still gets a system banner.
 */
export async function queueDesktopNotifyIfUnshown(
  input: OsNotificationRequest,
  store: PendingDesktopNotifyStore,
  show: (
    request: OsNotificationRequest,
  ) => Promise<OsNotificationResult> = showOsNotificationNow,
): Promise<OsNotificationResult> {
  const result = await show(input)
  if (!result.shown) {
    store.enqueue({
      title: input.title,
      body: input.body,
      ...(input.tag === undefined ? {} : { tag: input.tag }),
    })
  }
  return result
}
