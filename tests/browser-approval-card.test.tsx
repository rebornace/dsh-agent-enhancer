// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { BrowserApprovalComposer } from '../src/client/browser-agent/approval-composer.tsx'
import { browserPendingFromSnapshot } from '../src/client/browser-agent/pending.ts'
import type { BrowserAgentSnapshot } from '../src/host/rpc.ts'

const snapshot: BrowserAgentSnapshot = {
  enabled: true,
  demo: { enabled: false, recording: false, lastSteps: 0, recipesVersion: 0 },
  collect: { enabled: true, recipesVersion: 0 },
  pending: {
    id: 'ba-1',
    sessionId: 'session-c',
    tool: 'browser_navigate',
    summary: 'Navigate to https://hotel.example.com/',
    url: 'https://hotel.example.com/',
    origin: 'https://hotel.example.com',
  },
  needsHuman: null,
  tabConflict: null,
  boundTabId: null,
  tabs: [],
  audit: [],
} as unknown as BrowserAgentSnapshot

afterEach(() => { cleanup() })

describe('browserPendingFromSnapshot', () => {
  it('moves a background browser approval into the currently viewed session card', () => {
    const pending = browserPendingFromSnapshot(snapshot, {
      activeSessionId: 'session-b' as SessionId,
      sourceSessionTitle: '后台采集',
    })
    expect(pending?.sessionId).toBe('session-b')
    expect(pending?.id).toBe('ba-1')
    expect(pending?.key).toBe('browser-approval:ba-1')
    expect(pending?.sourceSessionId).toBe('session-c')
    expect(pending?.sourceSessionTitle).toBe('后台采集')
  })

  it('keeps the owning session when active and avoids masking another pending interaction', () => {
    const own = browserPendingFromSnapshot(snapshot, { activeSessionId: 'session-c' as SessionId })
    expect(own?.sessionId).toBe('session-c')
    expect(own?.sourceSessionId).toBeUndefined()
    const blocked = browserPendingFromSnapshot(snapshot, {
      activeSessionId: 'session-b' as SessionId,
      sourceSessionTitle: '后台采集',
      hasActiveSessionOtherPending: true,
    })
    expect(blocked?.sessionId).toBe('session-c')
    expect(blocked?.sourceSessionId).toBeUndefined()
    expect(browserPendingFromSnapshot({ ...snapshot, pending: null } as BrowserAgentSnapshot)).toBeNull()
  })
})

describe('BrowserApprovalComposer', () => {
  const t = ((key: string, params?: Record<string, unknown>) => {
    const map: Record<string, string> = {
      clearApprovalWaiting: '等待审批',
      clearApprovalDetailAria: '审批详情',
      clearApprovalFromSession: '来自会话：{name}',
      clearApprovalOpenSession: '打开会话',
      browserAgentApproveTitle: '浏览器操作待批准',
      browserAgentDeny: '拒绝',
      browserAgentAllowOnce: '允许本次',
      browserAgentAllowOrigin: '允许本站本次会话',
      browserAgentApproveThumbAlt: '目标控件预览',
    }
    let text = map[key] ?? key
    for (const [name, value] of Object.entries(params ?? {})) {
      text = text.replace(`{${name}}`, String(value))
    }
    return text
  }) as never

  it('uses the same composer approval card layout with browser actions', () => {
    const pending = browserPendingFromSnapshot(snapshot, {
      activeSessionId: 'session-b' as SessionId,
      sourceSessionTitle: '后台采集',
    })!
    const onOpenSession = vi.fn()
    const { container } = render(
      <BrowserApprovalComposer
        t={t}
        getRemote={() => null}
        matched={pending}
        onOpenSession={onOpenSession}
      />,
    )
    expect(container.querySelector('[data-browser-approval-key="ba-1"]')).toBeTruthy()
    expect(screen.getByText('等待审批')).toBeTruthy()
    expect(screen.getByText('来自会话：后台采集')).toBeTruthy()
    expect(screen.getByText('Navigate to https://hotel.example.com/')).toBeTruthy()
    expect(screen.getByRole('button', { name: '拒绝' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '允许本站本次会话' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '允许本次' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '打开会话' }))
    expect(onOpenSession).toHaveBeenCalledWith('session-c')
  })
})
