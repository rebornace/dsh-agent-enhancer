import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { BrowserDriver } from './driver.ts'
import type { CollectRequest, CollectResult } from './collect.ts'
import { BrowserHumanGate } from './human-gate.ts'
import { BrowserSessionState } from './session-state.ts'
import { TabScopeStore } from './tab-scope.ts'
import { registerBrowserTools } from './tools.ts'

interface RegisteredTool {
  readonly name: string
  execute(args: Record<string, unknown>, exec: unknown): Promise<unknown>
}

function fixtureResult(overrides: Partial<CollectResult> = {}): CollectResult {
  return {
    url: 'https://example.com/list?page=2',
    title: '产品列表',
    columns: ['title', 'price'],
    rows: [
      { title: '甲, "A"', price: '¥10' },
      { title: '乙', price: '¥20' },
    ],
    pages: 2,
    failedPages: [],
    stopReason: 'max-pages',
    tabId: 1,
    startedAt: 1_700_000_000_000,
    elapsedMs: 420,
    ...overrides,
  }
}

function harness(options: {
  readonly collect?: boolean
  readonly enabled?: boolean
  readonly permission?: 'full' | 'ask' | 'read-only'
  readonly readOnly?: boolean
  readonly result?: CollectResult
  readonly collectImpl?: (input: CollectRequest) => Promise<CollectResult>
} = {}) {
  const tools = new Map<string, RegisteredTool>()
  const calls: CollectRequest[] = []
  const approvals: string[] = []
  const files = new Map<string, string>()
  const workspace = join(tmpdir(), 'dsh-collect-agent-test')
  const fs = {
    resolve: async (path: string, opts?: { cwd?: string }) => ({
      key: resolve(opts?.cwd ?? workspace, path),
      version: 'v1',
    }),
    writeText: async (target: { key: string }, content: string) => {
      files.set(target.key, content)
      return { version: 'v2' }
    },
  }
  const session = { id: 's1', header: { cwd: workspace } }
  const agent = { session }
  const ctx = {
    tools: {
      register(tool: RegisteredTool) {
        tools.set(tool.name, tool)
        return () => { tools.delete(tool.name) }
      },
    },
    agents: { get: (id: string) => (id === 's1' ? agent : undefined) },
    get: (name: string) => (name === 'fs' ? fs : undefined),
  } as unknown as Context

  const driver = {
    kind: 'playwright',
    status: () => ({ kind: 'playwright', ready: true, listening: true }),
    ensureReady: async () => undefined,
    pageStatus: async () => ({ connected: true, url: 'https://example.com/list', title: '列表', tabId: 1, bound: true }),
    bind: async (tabId: number) => ({ tabId, url: 'https://example.com/list', title: '列表' }),
    followTab: async (tabId: number) => ({ tabId, url: 'https://example.com/list', title: '列表' }),
    collect: vi.fn(async (input: CollectRequest) => {
      calls.push(input)
      if (options.collectImpl !== undefined) return options.collectImpl(input)
      return options.result ?? fixtureResult()
    }),
  } as unknown as BrowserDriver

  const sessions = new BrowserSessionState()
  const tabScope = new TabScopeStore()
  if (options.readOnly === true) {
    sessions.bind('s1', 1)
    tabScope.setReadOnly(1, true)
  }
  registerBrowserTools(ctx, {
    driver,
    approval: {
      requestApproval: async (request: { summary: string }) => {
        approvals.push(request.summary)
        return 'allow'
      },
      current: () => null,
      isPreauthorized: () => false,
    } as never,
    human: new BrowserHumanGate(),
    sessions,
    tabScope,
    enabled: () => options.enabled !== false,
    ...(options.collect === false ? { collect: () => false } : { collect: () => true }),
    ...(options.permission === undefined ? {} : { permission: () => options.permission }),
  })

  const exec = { agent: { session }, signal: new AbortController().signal }
  const run = (args: Record<string, unknown>) => {
    const tool = tools.get('browser_collect')
    if (tool === undefined) throw new Error('browser_collect is not registered')
    return tool.execute(args, exec)
  }
  return { run, calls, approvals, files, workspace, tools, sessions, tabScope }
}

const baseArgs = {
  item: '.card',
  fields: [
    { name: 'title', selector: 'h2' },
    { name: 'price', selector: '.price' },
  ],
  url: 'https://example.com/list',
  nextSelector: 'a.next',
  maxPages: 2,
  maxItems: 10,
  waitMs: 100,
  delayMs: 0,
}

describe('browser_collect tool', () => {
  it('requires the browser agent and the collection switch', async () => {
    await expect(harness({ enabled: false }).run(baseArgs))
      .rejects.toThrow(/Browser agent is disabled/)
    const off = harness({ collect: false })
    await expect(off.run(baseArgs)).rejects.toThrow(/collection mode is off/)
    expect(off.calls).toHaveLength(0)
  })

  it('refuses read-only tabs and read-only session presets', async () => {
    const tab = harness({ readOnly: true })
    await expect(tab.run(baseArgs)).rejects.toThrow(/tab_read_only/)
    expect(tab.calls).toHaveLength(0)

    const preset = harness({ permission: 'read-only' })
    await expect(preset.run(baseArgs)).rejects.toThrow(/仅可查看/)
    expect(preset.calls).toHaveLength(0)
    expect(preset.approvals).toHaveLength(0)
  })

  it('asks once, passes parsed input + signal, and returns a compact summary', async () => {
    const h = harness()
    const out = await h.run(baseArgs) as string
    expect(h.approvals).toHaveLength(1)
    expect(h.approvals[0]).toContain('https://example.com/list')
    expect(h.approvals[0]).toContain('title, price')
    expect(h.calls).toHaveLength(1)
    expect(h.calls[0]).toMatchObject({
      item: '.card',
      fields: [{ name: 'title', selector: 'h2' }, { name: 'price', selector: '.price' }],
      url: 'https://example.com/list',
      nextSelector: 'a.next',
      maxPages: 2,
      maxItems: 10,
      waitMs: 100,
      delayMs: 0,
    })
    expect(h.calls[0]?.signal).toBeInstanceOf(AbortSignal)
    expect(out).toContain('items: 2')
    expect(out).toContain('columns: title, price')
    expect(out).toContain('stop_reason: max-pages')
    expect(out).toContain('sample (first 2 of 2 rows):')
    expect(out).toContain('{"title":"甲, \\"A\\"","price":"¥10"}')
    expect(out).not.toContain('saved:')
  })

  it('skips the approval card when the session has full access', async () => {
    const h = harness({ permission: 'full' })
    await h.run(baseArgs)
    expect(h.approvals).toHaveLength(0)
    expect(h.calls).toHaveLength(1)
  })

  it('writes CSV by extension into the workspace and returns a short preview', async () => {
    const h = harness()
    const out = await h.run({ ...baseArgs, saveTo: 'out/items.csv' }) as string
    const writtenPath = resolve(h.workspace, 'out/items.csv')
    expect([...h.files.keys()]).toEqual([writtenPath])
    expect(h.files.get(writtenPath)).toBe(
      'title,price\n'
      + '"甲, ""A""",¥10\n'
      + '乙,¥20\n',
    )
    expect(out).toContain('saved: out/items.csv (csv, 2 rows, ')
    expect(out).toContain('sample (first 2 of 2 rows):')
  })

  it('infers JSON output and reports empty results with a fix hint', async () => {
    const json = harness()
    await json.run({ ...baseArgs, saveTo: 'out/items.json' })
    const content = json.files.get(resolve(json.workspace, 'out/items.json'))
    expect(content).toBeTruthy()
    expect(JSON.parse(content!).rows).toHaveLength(2)

    const empty = harness({
      result: fixtureResult({ rows: [], pages: 1, stopReason: 'empty' }),
    })
    const out = await empty.run({
      item: baseArgs.item,
      fields: baseArgs.fields,
      url: baseArgs.url,
    }) as string
    expect(out).toContain('items: 0')
    expect(out).toContain('no items matched the item selector')
    expect(out).toContain('browser_ask_user')
  })

  it('rejects invalid arguments before touching the browser', async () => {
    const h = harness()
    await expect(h.run({ item: '.card', fields: [] })).rejects.toThrow(/fields is required/)
    expect(h.calls).toHaveLength(0)
    expect(h.approvals).toHaveLength(0)
  })
})
