// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { shouldShowClearApprovalFloating } from '../src/client/clear-approval/floating.tsx'
import type { ClearApprovalSnapshot } from '../src/host/rpc.ts'

const snapshot: ClearApprovalSnapshot = {
  enabled: true,
  pending: {
    id: 'clear-approval-1',
    sessionId: 'session-b',
    toolName: 'pwsh',
    headline: '运行 PowerShell：执行一段命令',
    command: 'Write-Output hi',
    risk: 'fullAccess',
    raw: '{}',
    createdAt: 1,
  },
}

describe('shouldShowClearApprovalFloating', () => {
  it('shows the custom card for a background session while the user views another', () => {
    expect(shouldShowClearApprovalFloating(snapshot, id => id === 'session-a')?.id).toBe('clear-approval-1')
  })

  it('leaves the card to the owning session composer when that session is the main view', () => {
    expect(shouldShowClearApprovalFloating(snapshot, id => id === 'session-b')).toBeNull()
  })

  it('hides when disabled or when there is no pending approval', () => {
    expect(shouldShowClearApprovalFloating({ ...snapshot, enabled: false }, () => false)).toBeNull()
    expect(shouldShowClearApprovalFloating({ enabled: true, pending: null }, () => false)).toBeNull()
    expect(shouldShowClearApprovalFloating(null, () => false)).toBeNull()
  })
})
