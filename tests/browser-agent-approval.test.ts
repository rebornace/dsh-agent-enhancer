import { describe, expect, it } from 'vitest'
import { siteKeyOfUrl } from '../src/host/browser-agent/protocol.ts'
import {
  BROWSER_APPROVAL_WAIT_MS,
  BrowserApprovalGate,
  BrowserApprovalTimeoutError,
  type BrowserApprovalRequest,
} from '../src/host/browser-agent/approval.ts'

describe('BrowserApprovalGate', () => {
  it('keeps the target preview only while the request is pending', async () => {
    const gate = new BrowserApprovalGate()
    const request = gate.requestApproval({
      sessionId: 's1',
      tool: 'browser_click',
      summary: 'Click ref 3',
      url: 'https://example.com/a',
      signal: new AbortController().signal,
      thumbnail: { mime: 'image/jpeg', base64: 'abc123' },
    })
    const id = gate.current()!.id
    expect(gate.current()?.thumbnail).toEqual({ mime: 'image/jpeg', base64: 'abc123' })
    gate.resolve(id, 'deny')
    await expect(request).resolves.toBe('deny')
    expect(gate.thumbnailFor(id)).toBeNull()
  })

  it('reports no preview when the request had none', async () => {
    const gate = new BrowserApprovalGate()
    const request = gate.requestApproval({
      sessionId: 's1',
      tool: 'browser_navigate',
      summary: 'Navigate',
      url: 'https://example.com/',
      signal: new AbortController().signal,
    })
    const id = gate.current()!.id
    expect(gate.thumbnailFor(id)).toBeNull()
    gate.resolve(id, 'allow-once')
    await request
  })

  it('holds mutating actions until allow-once', async () => {
    const gate = new BrowserApprovalGate()
    const controller = new AbortController()
    const pending = gate.requestApproval({
      sessionId: 's1',
      tool: 'browser_click',
      summary: 'Click ref 1',
      url: 'https://example.com/a',
      signal: controller.signal,
    })
    expect(gate.current()?.tool).toBe('browser_click')
    expect(gate.resolve(gate.current()!.id, 'allow-once')).toBe(true)
    await expect(pending).resolves.toBe('allow')
    expect(gate.current()).toBeNull()
    expect(gate.isPreauthorized('s1', 'https://example.com/b')).toBe(false)
  })

  it('remembers origin for the session after allow-origin', async () => {
    const gate = new BrowserApprovalGate()
    const first = gate.requestApproval({
      sessionId: 's1',
      tool: 'browser_navigate',
      summary: 'Navigate',
      url: 'https://example.com/login',
      signal: new AbortController().signal,
    })
    gate.resolve(gate.current()!.id, 'allow-origin')
    await expect(first).resolves.toBe('allow')
    expect(gate.isPreauthorized('s1', 'https://example.com/home')).toBe(true)
    await expect(gate.requestApproval({
      sessionId: 's1',
      tool: 'browser_click',
      summary: 'Click',
      url: 'https://example.com/home',
      signal: new AbortController().signal,
    })).resolves.toBe('allow')
    expect(gate.isPreauthorized('s2', 'https://example.com/home')).toBe(false)
  })

  it('allow-origin covers subdomains of the same main domain', async () => {
    const gate = new BrowserApprovalGate()
    const first = gate.requestApproval({
      sessionId: 's1',
      tool: 'browser_navigate',
      summary: 'Navigate',
      url: 'https://hotel.example.com/',
      signal: new AbortController().signal,
    })
    expect(gate.current()?.origin).toBe('https://hotel.example.com')
    gate.resolve(gate.current()!.id, 'allow-origin')
    await expect(first).resolves.toBe('allow')
    expect(gate.isPreauthorized('s1', 'https://www.example.com/list')).toBe(true)
    expect(gate.isPreauthorized('s1', 'https://example.com/')).toBe(true)
    expect(gate.isPreauthorized('s1', 'https://touch.example.com/hotel')).toBe(true)
    expect(gate.isPreauthorized('s1', 'https://evil.example/')).toBe(false)
    expect(gate.isPreauthorized('s1', 'http://www.example.com/')).toBe(false)
    await expect(gate.requestApproval({
      sessionId: 's1',
      tool: 'browser_click',
      summary: 'Click',
      url: 'https://www.example.com/list',
      signal: new AbortController().signal,
    })).resolves.toBe('allow')
  })

  it('site keys group subdomains, keep multi-label public suffixes apart, and keep localhost/IP ports', () => {
    expect(siteKeyOfUrl('https://hotel.example.com/x')).toBe('https://example.com')
    expect(siteKeyOfUrl('https://www.example.com/y')).toBe('https://example.com')
    expect(siteKeyOfUrl('https://example.com/')).toBe('https://example.com')
    expect(siteKeyOfUrl('https://a.dsh-enhancer-test-9f3a.com.cn/x')).toBe('https://dsh-enhancer-test-9f3a.com.cn')
    expect(siteKeyOfUrl('https://b.dsh-enhancer-other-7b2c.com.cn/x')).toBe('https://dsh-enhancer-other-7b2c.com.cn')
    expect(siteKeyOfUrl('http://localhost:3000/x')).toBe('http://localhost:3000')
    expect(siteKeyOfUrl('https://127.0.0.1:8443/x')).toBe('https://127.0.0.1:8443')
    expect(siteKeyOfUrl('about:blank')).toBeUndefined()
  })

  it('allow-once does not remember the origin', async () => {
    const gate = new BrowserApprovalGate()
    const first = gate.requestApproval({
      sessionId: 's1',
      tool: 'browser_type',
      summary: 'Type',
      url: 'https://app.example.com/x',
      signal: new AbortController().signal,
    })
    gate.resolve(gate.current()!.id, 'allow-once')
    await expect(first).resolves.toBe('allow')
    expect(gate.isPreauthorized('s1', 'https://app.example.com/y')).toBe(false)
  })

  it('forcePrompt still prompts when origin is already allowed for the session', async () => {
    const gate = new BrowserApprovalGate()
    const first = gate.requestApproval({
      sessionId: 's1',
      tool: 'browser_navigate',
      summary: 'Navigate',
      url: 'https://trusted.example/path',
      signal: new AbortController().signal,
    })
    gate.resolve(gate.current()!.id, 'allow-origin')
    await expect(first).resolves.toBe('allow')

    const pending = gate.requestApproval({
      sessionId: 's1',
      tool: 'browser_open_url',
      summary: 'Open',
      url: 'https://trusted.example/x',
      signal: new AbortController().signal,
      forcePrompt: true,
    })
    expect(gate.current()?.tool).toBe('browser_open_url')
    expect(gate.resolve(gate.current()!.id, 'allow-once')).toBe(true)
    await expect(pending).resolves.toBe('allow')
  })

  it('deny rejects the action and clearSession cancels waiters', async () => {
    const gate = new BrowserApprovalGate()
    const denied = gate.requestApproval({
      sessionId: 's1',
      tool: 'browser_scroll',
      summary: 'Scroll',
      url: 'https://example.com',
      signal: new AbortController().signal,
    })
    gate.resolve(gate.current()!.id, 'deny')
    await expect(denied).resolves.toBe('deny')

    const cancelled = gate.requestApproval({
      sessionId: 's1',
      tool: 'browser_click',
      summary: 'Click',
      url: 'https://example.com',
      signal: new AbortController().signal,
    })
    gate.clearSession('s1')
    await expect(cancelled).rejects.toThrow(/session cleared/)
  })

  it('times out an unanswered card with a distinct error instead of a denial', async () => {
    expect(BROWSER_APPROVAL_WAIT_MS).toBe(15 * 60_000)
    const gate = new BrowserApprovalGate({ timeoutMs: 25 })
    const seen: Array<BrowserApprovalRequest | null> = []
    gate.setListener(request => { seen.push(request) })
    const pending = gate.requestApproval({
      sessionId: 's1',
      tool: 'browser_click',
      summary: 'Click ref 1',
      url: 'https://example.com',
      signal: new AbortController().signal,
    })
    const error = await pending.catch((cause: unknown) => cause)
    expect(error).toBeInstanceOf(BrowserApprovalTimeoutError)
    expect((error as Error).message).toContain('未执行')
    expect((error as Error).message).not.toContain('denied')
    expect(gate.current()).toBeNull()
    expect(seen[0]?.tool).toBe('browser_click')
    expect(seen[seen.length - 1]).toBeNull()
  })

  it('clears the approval timer when the user answers first', async () => {
    const gate = new BrowserApprovalGate({ timeoutMs: 30 })
    const pending = gate.requestApproval({
      sessionId: 's1',
      tool: 'browser_scroll',
      summary: 'Scroll',
      url: 'https://example.com',
      signal: new AbortController().signal,
    })
    expect(gate.resolve(gate.current()!.id, 'allow-once')).toBe(true)
    await expect(pending).resolves.toBe('allow')
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(gate.current()).toBeNull()
  })
})
