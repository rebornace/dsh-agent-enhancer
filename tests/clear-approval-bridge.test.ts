import { describe, expect, it, vi } from 'vitest'
import { installClearApprovalBridge } from '../src/host/clear-approval/bridge.ts'
import { ClearApprovalGate } from '../src/host/clear-approval/gate.ts'

function createCtx(handlers: {
  onSessionEvent?: (session: unknown, event: unknown) => void
  onApproval?: (
    request: unknown,
    next: () => Promise<string>,
  ) => Promise<unknown>
}) {
  const disposers: Array<() => void> = []
  return {
    on(
      name: string,
      listener: (...args: never[]) => unknown,
      _options?: { prepend?: boolean; global?: boolean },
    ) {
      if (name === 'session/event') {
        handlers.onSessionEvent = listener as typeof handlers.onSessionEvent
      }
      if (name === 'approval/request') {
        handlers.onApproval = listener as typeof handlers.onApproval
      }
      const dispose = () => undefined
      disposers.push(dispose)
      return dispose
    },
    disposers,
  }
}

describe('installClearApprovalBridge', () => {
  it('returns allowed-once when the client gate resolves', async () => {
    const handlers: Parameters<typeof createCtx>[0] = {}
    const ctx = createCtx(handlers)
    const decided = vi.fn()
    const bridge = installClearApprovalBridge(ctx as never, {
      enabled: () => true,
      locale: () => 'zh',
      timeoutMs: 5_000,
      onDecided: decided,
    })

    handlers.onSessionEvent?.(null, {
      type: 'tool/call',
      data: {
        callId: 'c1',
        name: 'pwsh',
        arguments: JSON.stringify({ command: 'echo hi', permission: 'danger-full-access' }),
      },
    })

    const next = vi.fn(async () => 'from-official')
    const pending = new Promise(resolve => {
      void handlers.onApproval?.(
        {
          agent: { session: { id: 's1' } },
          toolName: 'pwsh',
          callId: 'c1',
          reason: 'needs approval',
        },
        next,
      ).then(resolve)
    })

    await vi.waitFor(() => {
      expect(bridge.gate.current()?.toolName).toBe('pwsh')
    })
    expect(bridge.gate.current()?.command).toBe('echo hi')
    expect(bridge.gate.current()?.headline).toContain('PowerShell')
    expect(bridge.gate.current()?.risk).toBe('fullAccess')

    expect(bridge.gate.resolve(bridge.gate.current()!.id, 'allowed-once')).toBe(true)
    await expect(pending).resolves.toBe('allowed-once')
    expect(next).not.toHaveBeenCalled()
    expect(decided).toHaveBeenCalledWith({ sessionId: 's1', decision: 'approve' })
    bridge.dispose()
  })

  it('falls through to next() after timeout', async () => {
    const handlers: Parameters<typeof createCtx>[0] = {}
    const ctx = createCtx(handlers)
    const bridge = installClearApprovalBridge(ctx as never, {
      enabled: () => true,
      locale: () => 'en',
      timeoutMs: 20,
    })

    const next = vi.fn(async () => 'official-card')
    const outcome = handlers.onApproval?.(
      {
        agent: { session: { id: 's2' } },
        toolName: 'write',
        callId: 'c2',
      },
      next,
    )

    await expect(outcome).resolves.toBe('official-card')
    expect(next).toHaveBeenCalledOnce()
    expect(bridge.gate.current()).toBeNull()
    bridge.dispose()
  })

  it('skips when disabled', async () => {
    const handlers: Parameters<typeof createCtx>[0] = {}
    const ctx = createCtx(handlers)
    const bridge = installClearApprovalBridge(ctx as never, {
      enabled: () => false,
      locale: () => 'zh',
    })
    const next = vi.fn(async () => 'skip')
    await expect(handlers.onApproval?.(
      { agent: { session: { id: 's3' } }, toolName: 'x' },
      next,
    )).resolves.toBe('skip')
    expect(next).toHaveBeenCalledOnce()
    expect(bridge.gate.current()).toBeNull()
    bridge.dispose()
  })

  it('uses request.sessionId when agent.session.id is missing', async () => {
    const handlers: Parameters<typeof createCtx>[0] = {}
    const ctx = createCtx(handlers)
    const bridge = installClearApprovalBridge(ctx as never, {
      enabled: () => true,
      locale: () => 'zh',
      timeoutMs: 5_000,
    })
    const next = vi.fn(async () => 'from-official')
    const pending = new Promise(resolve => {
      void handlers.onApproval?.(
        { sessionId: 's-fallback', toolName: 'bash', callId: 'c-f' },
        next,
      ).then(resolve)
    })
    await vi.waitFor(() => {
      expect(bridge.gate.current()?.sessionId).toBe('s-fallback')
    })
    expect(bridge.gate.resolve(bridge.gate.current()!.id, 'allowed-once')).toBe(true)
    await expect(pending).resolves.toBe('allowed-once')
    expect(next).not.toHaveBeenCalled()
    bridge.dispose()
  })

  it('does not call next() when a replaced ask times out', async () => {
    const handlers: Parameters<typeof createCtx>[0] = {}
    const ctx = createCtx(handlers)
    const bridge = installClearApprovalBridge(ctx as never, {
      enabled: () => true,
      locale: () => 'zh',
      timeoutMs: 30,
    })
    const nextFirst = vi.fn(async () => 'official-first')
    const nextSecond = vi.fn(async () => 'official-second')
    const first = handlers.onApproval?.(
      { agent: { session: { id: 's-race' } }, toolName: 'a', callId: 'c1' },
      nextFirst,
    )
    await vi.waitFor(() => {
      expect(bridge.gate.current()?.toolName).toBe('a')
    })
    const second = new Promise(resolve => {
      void handlers.onApproval?.(
        { agent: { session: { id: 's-race' } }, toolName: 'b', callId: 'c2' },
        nextSecond,
      ).then(resolve)
    })
    await vi.waitFor(() => {
      expect(bridge.gate.current()?.toolName).toBe('b')
    })
    // First ask was replaced — must settle without resurrecting the official card.
    await expect(first).resolves.toBe('cancelled')
    expect(nextFirst).not.toHaveBeenCalled()
    expect(bridge.gate.resolve(bridge.gate.current()!.id, 'allowed-once')).toBe(true)
    await expect(second).resolves.toBe('allowed-once')
    expect(nextSecond).not.toHaveBeenCalled()
    bridge.dispose()
  })

  it('maps allowed-session to host allowed-once and grants the session', async () => {
    const handlers: Parameters<typeof createCtx>[0] = {}
    const ctx = createCtx(handlers)
    const bridge = installClearApprovalBridge(ctx as never, {
      enabled: () => true,
      locale: () => 'zh',
      timeoutMs: 5_000,
    })

    const next = vi.fn(async () => 'from-official')
    const first = new Promise(resolve => {
      void handlers.onApproval?.(
        { agent: { session: { id: 's-session' } }, toolName: 'bash', callId: 'c-s' },
        next,
      ).then(resolve)
    })
    await vi.waitFor(() => {
      expect(bridge.gate.current()?.sessionId).toBe('s-session')
    })
    expect(bridge.gate.resolve(bridge.gate.current()!.id, 'allowed-session')).toBe(true)
    await expect(first).resolves.toBe('allowed-once')
    expect(bridge.grants.has('s-session')).toBe(true)

    // Later asks in the same session skip the card.
    await expect(handlers.onApproval?.(
      { agent: { session: { id: 's-session' } }, toolName: 'bash', callId: 'c-s2' },
      next,
    )).resolves.toBe('allowed-once')
    expect(bridge.gate.current()).toBeNull()
    expect(next).not.toHaveBeenCalled()
    bridge.dispose()
  })
})

describe('ClearApprovalGate', () => {
  it('rejects a stale resolve id', () => {
    const gate = new ClearApprovalGate()
    const first = gate.ask({
      sessionId: 's',
      summary: { toolName: 'a', headline: 'h', command: '', risk: 'other', raw: '' },
    })
    expect(gate.resolve('clear-approval-999', 'rejected')).toBe(false)
    expect(gate.resolve(first.id, 'rejected')).toBe(true)
  })
})

describe('toHostApprovalOutcome', () => {
  it('maps plugin session grant onto the Host vocabulary', async () => {
    const { toHostApprovalOutcome } = await import('../src/host/clear-approval/gate.ts')
    expect(toHostApprovalOutcome('allowed-once')).toBe('allowed-once')
    expect(toHostApprovalOutcome('allowed-session')).toBe('allowed-once')
    expect(toHostApprovalOutcome('rejected')).toBe('rejected')
  })
})
