import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DESKTOP_WINDOWS_APP_USER_MODEL_ID,
  buildElectronNotificationOptions,
  buildWindowsToastXml,
  resolveWindowsAppId,
  showOsNotificationNow,
  showViaElectron,
} from '../src/host/run-alerts/notify.ts'
import {
  issueToastActionTicket,
  resetToastActionServerForTests,
} from '../src/host/run-alerts/toast-action-server.ts'
import { ToastQuestionHub } from '../src/host/run-alerts/toast-question-hub.ts'
import { FocusSessionStore } from '../src/host/run-alerts/focus-session.ts'
import { runAlertCopy } from '../src/client/run-alerts/copy.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

describe('resolveWindowsAppId', () => {
  const previous = process.env.DSH_TOAST_APP_ID

  afterEach(() => {
    if (previous === undefined) delete process.env.DSH_TOAST_APP_ID
    else process.env.DSH_TOAST_APP_ID = previous
  })

  it('uses DSH_TOAST_APP_ID when set', () => {
    process.env.DSH_TOAST_APP_ID = 'com.example.Custom'
    expect(resolveWindowsAppId(undefined)).toBe('com.example.Custom')
  })

  it('uses Electron getAppUserModelId when available', () => {
    delete process.env.DSH_TOAST_APP_ID
    expect(resolveWindowsAppId({
      app: { getAppUserModelId: () => 'electron.app.FromApi' },
    })).toBe('electron.app.FromApi')
  })

  it('derives electron.app.<name> from app.getName', () => {
    delete process.env.DSH_TOAST_APP_ID
    expect(resolveWindowsAppId({
      app: { getName: () => 'DeepSeek Harness' },
    })).toBe('electron.app.DeepSeek Harness')
  })

  it('falls back to Desktop AUMID — never PowerShell', () => {
    delete process.env.DSH_TOAST_APP_ID
    const id = resolveWindowsAppId(undefined)
    expect(id).toBe(DESKTOP_WINDOWS_APP_USER_MODEL_ID)
    expect(id.toLowerCase()).not.toContain('powershell')
  })
})

describe('buildWindowsToastXml', () => {
  it('embeds protocol action buttons for http tickets', () => {
    const xml = buildWindowsToastXml({
      title: 'Task',
      body: 'Need approval',
      activationType: 'protocol',
      actions: [
        { content: '允许一次', arguments: 'http://127.0.0.1:9/toast-action?t=a&a=allow-once' },
        { content: '拒绝', arguments: 'http://127.0.0.1:9/toast-action?t=a&a=deny' },
      ],
    })
    expect(xml).toContain('ToastGeneric')
    expect(xml).toContain('允许一次')
    expect(xml).toContain('activationType="protocol"')
    expect(xml).toContain('http://127.0.0.1:9/toast-action')
  })

  it('embeds foreground action buttons without opening a URL', () => {
    const xml = buildWindowsToastXml({
      title: 'Task',
      body: 'Need approval',
      activationType: 'foreground',
      actions: [
        { content: '允许一次', arguments: 'action=allow-once' },
        { content: '拒绝', arguments: 'action=deny' },
      ],
    })
    expect(xml).toContain('activationType="foreground"')
    expect(xml).toContain('action=allow-once')
    expect(xml).not.toContain('http://')
  })
})

describe('buildElectronNotificationOptions', () => {
  it('strips actions and hasReply when not interactive', () => {
    expect(buildElectronNotificationOptions({
      title: 't',
      body: 'b',
      hasReply: true,
      replyPlaceholder: '…',
      actions: [{ id: 'allow-once', label: 'Allow' }],
    }, false)).toEqual({
      title: 't',
      body: 'b',
      silent: false,
    })
  })

  it('uses toastXml on Windows when interactive with foreground actions', () => {
    const platform = process.platform
    Object.defineProperty(process, 'platform', { value: 'win32' })
    try {
      const options = buildElectronNotificationOptions({
        title: 't',
        body: 'b',
        actions: [
          { id: 'allow-once', label: 'Allow once' },
          { id: 'deny', label: 'Deny' },
        ],
      }, true)
      expect(options).toHaveProperty('toastXml')
      expect(String(options.toastXml)).toContain('Allow once')
      expect(String(options.toastXml)).toContain('action=allow-once')
      expect(String(options.toastXml)).toContain('activationType="foreground"')
      expect(String(options.toastXml)).not.toContain('http://')
    } finally {
      Object.defineProperty(process, 'platform', { value: platform })
    }
  })

  it('keeps protocol activation when http ticket URLs are supplied', () => {
    const platform = process.platform
    Object.defineProperty(process, 'platform', { value: 'win32' })
    try {
      const options = buildElectronNotificationOptions({
        title: 't',
        body: 'b',
        actions: [
          { id: 'allow-once', label: 'Allow once' },
          { id: 'deny', label: 'Deny' },
        ],
      }, true, [
        'http://127.0.0.1:9/a',
        'http://127.0.0.1:9/b',
      ])
      expect(String(options.toastXml)).toContain('http://127.0.0.1:9/a')
      expect(String(options.toastXml)).toContain('activationType="protocol"')
    } finally {
      Object.defineProperty(process, 'platform', { value: platform })
    }
  })
})

describe('toast action server', () => {
  afterEach(() => {
    resetToastActionServerForTests()
  })

  it('fires onAction when the localhost ticket URL is hit', async () => {
    const onAction = vi.fn()
    const ticket = await issueToastActionTicket({
      actionIds: ['allow-once', 'deny'],
      onAction,
    })
    const response = await fetch(ticket.actionUrl('allow-once'))
    expect(response.status).toBe(200)
    expect(onAction).toHaveBeenCalledWith('allow-once')
    const again = await fetch(ticket.actionUrl('allow-once'))
    expect(again.status).toBe(410)
  })
})

describe('showViaElectron interactive wiring', () => {
  it('fires onAction for the matching button index', () => {
    const platform = process.platform
    Object.defineProperty(process, 'platform', { value: 'win32' })
    try {
      const listeners = new Map<string, Array<(...args: unknown[]) => void>>()
      const note = {
        show: vi.fn(),
        close: vi.fn(),
        on: (event: string, listener: (...args: never[]) => void) => {
          const list = listeners.get(event) ?? []
          list.push(listener as (...args: unknown[]) => void)
          listeners.set(event, list)
        },
      }
      const Notification = Object.assign(
        function NotificationCtor(this: unknown) {
          return note
        },
        { isSupported: () => true },
      )
      const onAction = vi.fn()
      const result = showViaElectron(
        {
          title: 'Run',
          body: 'Need approval',
          tag: 'test-tag',
          actions: [
            { id: 'allow-once', label: 'Allow once' },
            { id: 'deny', label: 'Deny' },
          ],
        },
        { onAction },
        { Notification: Notification as never },
      )
      expect(result).toEqual({ shown: true, interactive: true })
      expect(note.show).toHaveBeenCalledOnce()
      listeners.get('action')?.[0]?.(1)
      expect(onAction).toHaveBeenCalledWith('deny')
    } finally {
      Object.defineProperty(process, 'platform', { value: platform })
    }
  })
})

describe('showOsNotificationNow', () => {
  it('returns none for blank title or body', async () => {
    expect(await showOsNotificationNow({ title: ' ', body: 'x' })).toEqual({
      shown: false,
      channel: 'none',
      interactive: false,
    })
    expect(await showOsNotificationNow({ title: 'x', body: '  ' })).toEqual({
      shown: false,
      channel: 'none',
      interactive: false,
    })
  })

  it('does not post a real OS toast from the test process', async () => {
    const result = await showOsNotificationNow({
      title: '运行提醒',
      body: '测试通知（单元测试）',
      actions: [{ id: 'allow-once', label: 'Allow' }],
    })
    expect(result).toEqual({ shown: false, channel: 'none', interactive: false })
  })
})

describe('ToastQuestionHub', () => {
  it('answers one pending question and rejects a second answer', async () => {
    const hub = new ToastQuestionHub()
    const wait = hub.begin({
      sessionId: 's1',
      questionId: 'q1',
      prompt: 'Which?',
      options: ['A', 'B'],
    }).wait
    expect(hub.current('s1')?.questionId).toBe('q1')
    expect(hub.answer('s1', 'B')).toBe(true)
    await expect(wait).resolves.toBe('B')
    expect(hub.answer('s1', 'A')).toBe(false)
    expect(hub.current()).toBeNull()
  })
})

describe('FocusSessionStore', () => {
  it('hands off a session id once', () => {
    const store = new FocusSessionStore()
    store.request('sess-1')
    expect(store.peek()).toBe('sess-1')
    expect(store.take()).toBe('sess-1')
    expect(store.take()).toBeNull()
  })
})

describe('runAlertCopy layout', () => {
  const t = ((key: string) => {
    const map: Record<string, string> = {
      runAlertsWaitingApproval: 'Waiting for approval',
      runAlertsWaitingApprovalDetail: 'Waiting for approval — {detail}',
      runAlertsWaitingQuestion: 'Waiting for your answer',
      runAlertsWaitingQuestionDetail: 'Waiting for your answer — {detail}',
      runAlertsFinished: 'Finished',
      runAlertsWaitingPlanReview: 'Waiting for plan review',
      runAlertsWaitingBrowserHuman: 'Browser needs login',
      runAlertsWaiting: 'Waiting',
      runAlertsError: 'Error — {message}',
    }
    return map[key] ?? key
  }) as never

  it('uses status as title and the conversation prompt as body', () => {
    expect(runAlertCopy(
      t,
      { sessionId: 's' as SessionId, kind: 'finished' },
      '有什么开源项目能替代 qq 管家',
    )).toEqual({
      title: 'Finished',
      body: '有什么开源项目能替代 qq 管家',
    })
  })

  it('puts the approval headline in the title and conversation in the body', () => {
    expect(runAlertCopy(
      t,
      { sessionId: 's' as SessionId, kind: 'pending', pendingKind: 'approval' },
      '有什么开源项目能替代 qq 管家',
      '检查路径是否存在',
    )).toEqual({
      title: 'Waiting for approval — 检查路径是否存在',
      body: '有什么开源项目能替代 qq 管家',
    })
  })
})
