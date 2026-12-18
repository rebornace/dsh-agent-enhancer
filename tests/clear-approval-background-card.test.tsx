// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { ClearApprovalComposer } from '../src/client/clear-approval/overlay.tsx'
import { pendingFromSnapshot } from '../src/client/clear-approval/pending.ts'
import type { ClearApprovalSnapshot } from '../src/host/rpc.ts'

const snapshot: ClearApprovalSnapshot = {
  enabled: true,
  pending: {
    id: 'clear-approval-1',
    sessionId: 'session-c',
    toolName: 'pwsh',
    headline: '运行 PowerShell：执行一段命令',
    command: 'Write-Output hi',
    risk: 'fullAccess',
    raw: '{}',
    createdAt: 1,
  },
}

afterEach(() => { cleanup() })

describe('pendingFromSnapshot background presentation', () => {
  it('moves a background approval into the currently viewed session composer', () => {
    const pending = pendingFromSnapshot(snapshot, {
      activeSessionId: 'session-b' as SessionId,
      sourceSessionTitle: '任务 C',
    })
    expect(pending?.sessionId).toBe('session-b')
    expect(pending?.id).toBe('clear-approval-1')
    expect(pending?.key).toBe('clear-approval:clear-approval-1')
    expect(pending?.sourceSessionId).toBe('session-c')
    expect(pending?.sourceSessionTitle).toBe('任务 C')
  })

  it('keeps the card in the owning session when it is the active view', () => {
    const pending = pendingFromSnapshot(snapshot, {
      activeSessionId: 'session-c' as SessionId,
      sourceSessionTitle: '任务 C',
    })
    expect(pending?.sessionId).toBe('session-c')
    expect(pending?.sourceSessionId).toBeUndefined()
    expect(pending?.sourceSessionTitle).toBeUndefined()
  })

  it('does not mask another pending interaction of the active session', () => {
    const pending = pendingFromSnapshot(snapshot, {
      activeSessionId: 'session-b' as SessionId,
      sourceSessionTitle: '任务 C',
      hasActiveSessionOtherPending: true,
    })
    expect(pending?.sessionId).toBe('session-c')
    expect(pending?.sourceSessionId).toBeUndefined()
  })

  it('hides when disabled or resolved', () => {
    expect(pendingFromSnapshot({ ...snapshot, enabled: false })).toBeNull()
    expect(pendingFromSnapshot({ enabled: true, pending: null })).toBeNull()
    expect(pendingFromSnapshot(snapshot)?.sessionId).toBe('session-c')
  })
})

describe('ClearApprovalComposer background context', () => {
  const t = ((key: string, params?: Record<string, unknown>) => {
    const map: Record<string, string> = {
      clearApprovalWaiting: 'Waiting for approval',
      clearApprovalFromSession: 'From session: {name}',
      clearApprovalOpenSession: 'Open session',
      clearApprovalDeny: 'Reject',
      clearApprovalAllowOnce: 'Allow once',
      clearApprovalAllowSession: 'Allow for this conversation',
      clearApprovalShowRaw: 'Show raw arguments',
      clearApprovalHideRaw: 'Hide raw arguments',
    }
    let text = map[key] ?? key
    for (const [name, value] of Object.entries(params ?? {})) {
      text = text.replace(`{${name}}`, String(value))
    }
    return text
  }) as never

  it('renders the same composer card with the source session and opens it', () => {
    const pending = pendingFromSnapshot(snapshot, {
      activeSessionId: 'session-b' as SessionId,
      sourceSessionTitle: '任务 C',
    })!
    const onOpenSession = vi.fn()
    render(
      <ClearApprovalComposer
        t={t}
        getRemote={() => null}
        matched={pending}
        onOpenSession={onOpenSession}
      />,
    )
    expect(screen.getByText('Waiting for approval')).toBeTruthy()
    expect(screen.getByText('From session: 任务 C')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Allow once' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Allow for this conversation' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Reject' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Open session' }))
    expect(onOpenSession).toHaveBeenCalledWith('session-c')
  })

  it('shows no source row when the approval belongs to the current session', () => {
    const pending = pendingFromSnapshot(snapshot, {
      activeSessionId: 'session-c' as SessionId,
    })!
    render(<ClearApprovalComposer t={t} getRemote={() => null} matched={pending} />)
    expect(screen.queryByText(/From session:/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Open session' })).toBeNull()
  })
})
