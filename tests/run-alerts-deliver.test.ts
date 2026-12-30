// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  drainHostDesktopNotify,
  ensureNotificationPermission,
  showSystemNotification,
} from '../src/client/run-alerts/deliver.ts'

class FakeNotification {
  static permission: NotificationPermission = 'granted'
  static requestPermission = vi.fn(async () => FakeNotification.permission)
  static instances: FakeNotification[] = []

  readonly title: string
  readonly options: NotificationOptions | undefined
  onclick: ((event: Event) => void) | null = null
  onclose: ((event: Event) => void) | null = null
  closed = false

  constructor(title: string, options?: NotificationOptions) {
    this.title = title
    this.options = options
    FakeNotification.instances.push(this)
  }

  close(): void {
    this.closed = true
    this.onclose?.(new Event('close'))
  }

  click(): void {
    this.onclick?.(new Event('click'))
  }
}

function installNotification(permission: NotificationPermission = 'granted'): void {
  FakeNotification.permission = permission
  FakeNotification.requestPermission = vi.fn(async () => {
    if (FakeNotification.permission === 'default') FakeNotification.permission = 'granted'
    return FakeNotification.permission
  })
  FakeNotification.instances = []
  vi.stubGlobal('Notification', FakeNotification)
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('showSystemNotification Mac / Web fallback', () => {
  it('posts a Desktop Web Notification when the host cannot show an OS toast', async () => {
    installNotification('granted')
    const shown = await showSystemNotification({
      title: '已完成',
      body: '整理这份清单',
      tag: 'agent-enhancer-run-alert:s1:finished:',
      sessionId: 's1',
      remote: {
        agentEnhancer: {
          showOsNotification: async () => ({
            ok: true,
            value: { shown: false, channel: 'none', interactive: false },
          }),
        },
      },
    })
    expect(shown).toBe(true)
    expect(FakeNotification.instances).toHaveLength(1)
    expect(FakeNotification.instances[0]?.title).toBe('已完成')
    expect(FakeNotification.instances[0]?.options?.body).toBe('整理这份清单')
  })

  it('opens the matching session when the Web Notification is clicked', async () => {
    installNotification('granted')
    const onOpen = vi.fn()
    const focus = vi.spyOn(window, 'focus').mockImplementation(() => {})
    await showSystemNotification({
      title: '已完成',
      body: '打开对应会话',
      sessionId: 'sess-42',
      onOpen,
      remote: {
        agentEnhancer: {
          showOsNotification: async () => ({
            ok: true,
            value: { shown: false, channel: 'none', interactive: false },
          }),
        },
      },
    })
    FakeNotification.instances[0]?.click()
    expect(onOpen).toHaveBeenCalledWith('sess-42')
    expect(focus).toHaveBeenCalled()
  })

  it('does not post a Web Notification when the host already showed one', async () => {
    installNotification('granted')
    const shown = await showSystemNotification({
      title: '已完成',
      body: '宿主已发出',
      remote: {
        agentEnhancer: {
          showOsNotification: async () => ({
            ok: true,
            value: { shown: true, channel: 'electron', interactive: false },
          }),
        },
      },
    })
    expect(shown).toBe(true)
    expect(FakeNotification.instances).toHaveLength(0)
  })

  it('asks for notification permission before the first Mac banner', async () => {
    installNotification('default')
    await expect(ensureNotificationPermission()).resolves.toBe('granted')
    expect(FakeNotification.requestPermission).toHaveBeenCalledOnce()
  })

  it('returns false when macOS / Chromium notification permission is denied', async () => {
    installNotification('denied')
    const shown = await showSystemNotification({
      title: '已完成',
      body: '权限被拒绝',
      remote: {
        agentEnhancer: {
          showOsNotification: async () => ({
            ok: true,
            value: { shown: false, channel: 'none', interactive: false },
          }),
        },
      },
    })
    expect(shown).toBe(false)
    expect(FakeNotification.instances).toHaveLength(0)
  })
})

describe('drainHostDesktopNotify', () => {
  it('shows a host-only notice through the Desktop renderer', async () => {
    installNotification('granted')
    const shown = await drainHostDesktopNotify({
      agentEnhancer: {
        runAlertTakeDesktopNotify: async () => ({
          ok: true,
          value: {
            title: '微信远程推送可能收不到',
            body: '离开电脑前给机器人发一条消息。',
            tag: 'remote-wechat-stale',
          },
        }),
      },
    })
    expect(shown).toBe(true)
    expect(FakeNotification.instances[0]?.title).toBe('微信远程推送可能收不到')
    expect(FakeNotification.instances[0]?.options?.tag).toBe('remote-wechat-stale')
  })

  it('does nothing when the host queue is empty', async () => {
    installNotification('granted')
    const shown = await drainHostDesktopNotify({
      agentEnhancer: {
        runAlertTakeDesktopNotify: async () => ({
          ok: true,
          value: { title: null, body: null, tag: null },
        }),
      },
    })
    expect(shown).toBe(false)
    expect(FakeNotification.instances).toHaveLength(0)
  })

  it('leaves a host-only notice queued when the Desktop banner cannot be shown', async () => {
    installNotification('denied')
    let taken = 0
    const shown = await drainHostDesktopNotify({
      agentEnhancer: {
        runAlertTakeDesktopNotify: async () => {
          taken += 1
          return {
            ok: true,
            value: {
              title: '微信远程推送可能收不到',
              body: '离开电脑前给机器人发一条消息。',
              tag: 'remote-wechat-stale',
            },
          }
        },
      },
    })
    expect(shown).toBe(false)
    expect(taken).toBe(0)
    expect(FakeNotification.instances).toHaveLength(0)
  })
})
