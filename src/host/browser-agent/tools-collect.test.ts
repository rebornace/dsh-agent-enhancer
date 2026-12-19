import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { BrowserDriver } from './driver.ts'
import { parseCollectArgs, resolveCollectSaveTo, type CollectRecipeConfig, type CollectRequest, type CollectResult } from './collect.ts'
import type { CollectLimits } from '../../config.ts'
import { CollectRecipeStore } from './collect-recipes.ts'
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

type CollectEvidenceCall = {
  readonly sessionId: string
  readonly url: string
  readonly title: string
  readonly stopReason: string
  readonly rows: number
  readonly pages: number
  readonly failedPages?: number
  readonly recipe?: string
  readonly error?: string
  readonly image?: { readonly mime: string; readonly base64: string }
}

function harness(options: {
  readonly collect?: boolean
  readonly enabled?: boolean
  readonly permission?: 'full' | 'ask' | 'read-only'
  readonly readOnly?: boolean
  readonly result?: CollectResult
  readonly collectImpl?: (input: CollectRequest) => Promise<CollectResult>
  readonly recipes?: CollectRecipeStore
  readonly onCollectEvidence?: (input: CollectEvidenceCall) => Promise<number | void> | number | void
  readonly screenshot?: () => Promise<{ readonly mime: string; readonly base64: string }>
  readonly collectLimits?: () => CollectLimits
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
    screenshot: vi.fn(async () => (options.screenshot === undefined
      ? { mime: 'image/png', base64: 'cG5n' }
      : options.screenshot())),
  } as unknown as BrowserDriver

  const sessions = new BrowserSessionState()
  const tabScope = new TabScopeStore()
  const collectRecipes = options.recipes ?? new CollectRecipeStore(null)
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
    collectRecipes,
    ...(options.onCollectEvidence === undefined ? {} : { onCollectEvidence: options.onCollectEvidence }),
    ...(options.permission === undefined ? {} : { permission: () => options.permission }),
    ...(options.collectLimits === undefined ? {} : { collectLimits: options.collectLimits }),
  })

  const exec = { agent: { session }, signal: new AbortController().signal }
  const runTool = (name: string, args: Record<string, unknown>) => {
    const tool = tools.get(name)
    if (tool === undefined) throw new Error(`${name} is not registered`)
    return tool.execute(args, exec)
  }
  const run = (args: Record<string, unknown>) => runTool('browser_collect', args)
  return { run, runTool, calls, approvals, files, workspace, tools, sessions, tabScope, collectRecipes }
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

  it('saves a recipe, runs it with overrides, and records lastRun', async () => {
    const store = new CollectRecipeStore(null)
    const first = harness({ recipes: store })
    const savedOut = await first.run({
      ...baseArgs,
      saveRecipe: '每日商品',
      saveTo: 'out/{date}.csv',
    }) as string
    expect(savedOut).toContain('recipe: 每日商品')
    expect(savedOut).toContain('recipe_saved: 每日商品 (')
    expect(savedOut).toContain('saved: out/')
    expect(store.list()).toHaveLength(1)
    const saved = store.get('每日商品')
    expect(saved?.config).toMatchObject({
      item: '.card',
      nextSelector: 'a.next',
      maxPages: 2,
      saveTo: 'out/{date}.csv',
    })
    expect(saved?.lastRun).toMatchObject({ status: 'ok', rows: 2, pages: 2 })
    const expanded = resolveCollectSaveTo('out/{date}.csv')
    expect([...first.files.keys()]).toEqual([resolve(first.workspace, expanded)])

    const second = harness({ recipes: store })
    const out = await second.run({
      recipe: '每日商品',
      maxPages: 3,
      saveTo: 'out/report.json',
    }) as string
    expect(second.calls).toHaveLength(1)
    expect(second.calls[0]).toMatchObject({
      item: '.card',
      nextSelector: 'a.next',
      maxPages: 3,
    })
    expect(out).toContain('recipe: 每日商品')
    expect(out).toContain('saved: out/report.json (json, 2 rows, ')
    expect(store.get('每日商品')?.lastRun?.savedPath).toBe('out/report.json')

    await expect(second.run({ recipe: '不存在' }))
      .rejects.toThrow(/Saved recipes: 每日商品/)
  })

  it('lists, renames and deletes recipes through browser_collect_recipes', async () => {
    const store = new CollectRecipeStore(null)
    const parsed = parseCollectArgs(baseArgs)
    const { saveRecipe: _saveRecipe, recipe: _recipe, ...config } = parsed
    store.save({ name: '商品列表', config: config as CollectRecipeConfig })
    const h = harness({ recipes: store })
    const list = await h.runTool('browser_collect_recipes', {}) as string
    expect(list).toContain('saved collect recipes: 1')
    expect(list).toContain('- 商品列表 [id c-')
    expect(list).toContain('fields: title, price')
    expect(list).toContain('pagination: nextSelector a.next')
    expect(list).toContain('limits: pages=2 items=10')

    const renamed = await h.runTool('browser_collect_recipes', {
      action: 'rename',
      id: '商品列表',
      name: '每日商品',
    }) as string
    expect(renamed).toContain('每日商品')
    expect(store.get('每日商品')).toBeDefined()

    const deleted = await h.runTool('browser_collect_recipes', {
      action: 'delete',
      id: '每日商品',
    }) as string
    expect(deleted).toContain('deleted collect recipe')
    expect(store.list()).toHaveLength(0)
    await expect(h.runTool('browser_collect_recipes', { action: 'delete', id: '每日商品' }))
      .rejects.toThrow(/was not found/)
  })

  it('uses settings-backed collection limits', async () => {
    const h = harness({
      collectLimits: () => ({
        defaultMaxPages: 3,
        defaultMaxItems: 5,
        maxPages: 4,
        maxItems: 6,
        maxFields: 1,
      }),
    })
    await expect(h.run({
      item: '.card',
      fields: [{ name: 'a' }, { name: 'b' }],
      url: 'https://example.com/list',
    })).rejects.toThrow(/at most 1 entries/)
    await h.run({
      item: '.card',
      fields: [{ name: 'a' }],
      url: 'https://example.com/list',
      nextSelector: 'a.next',
      maxPages: 99,
      maxItems: 99,
    })
    expect(h.calls[0]).toMatchObject({ maxPages: 4, maxItems: 6 })
    await h.run({
      item: '.card',
      fields: [{ name: 'a' }],
      url: 'https://example.com/list',
      nextSelector: 'a.next',
    })
    expect(h.calls[1]).toMatchObject({ maxPages: 3, maxItems: 5 })
  })

  it('passes concurrency and retries through to the driver', async () => {
    const h = harness()
    await h.run({
      item: '.card',
      fields: [{ name: 'title', selector: 'h2' }],
      urlTemplate: 'https://example.com/list?page={page}',
      maxPages: 3,
      concurrency: 3,
      retries: 2,
    })
    expect(h.calls[0]).toMatchObject({ concurrency: 3, retries: 2 })
    await expect(h.run({
      item: '.card',
      fields: [{ name: 'title' }],
      nextSelector: 'a.next',
      concurrency: 2,
    })).rejects.toThrow(/requires urlTemplate/)
  })

  it('pushes a screenshot only when collection fails and reports the evidence line', async () => {
    const onCollectEvidence = vi.fn(async (_input: CollectEvidenceCall) => 2)
    const empty = harness({
      result: fixtureResult({ rows: [], pages: 1, stopReason: 'empty' }),
      onCollectEvidence,
    })
    const out = await empty.run({
      item: baseArgs.item,
      fields: baseArgs.fields,
      url: baseArgs.url,
    }) as string
    expect(out).toContain('evidence: screenshot sent to 2 paired chat(s)')
    expect(onCollectEvidence).toHaveBeenCalledTimes(1)
    expect(onCollectEvidence.mock.calls[0]?.[0]).toMatchObject({
      sessionId: 's1',
      url: 'https://example.com/list?page=2',
      title: '产品列表',
      stopReason: 'empty',
      rows: 0,
      pages: 1,
      image: { mime: 'image/png', base64: 'cG5n' },
    })

    const ok = harness({ onCollectEvidence })
    const successOut = await ok.run(baseArgs) as string
    expect(successOut).not.toContain('evidence:')
    expect(onCollectEvidence).toHaveBeenCalledTimes(1)
  })

  it('pushes partial-failure evidence and falls back to a summary when screenshot fails', async () => {
    const onCollectEvidence = vi.fn(async (_input: CollectEvidenceCall) => 1)
    const h = harness({
      result: fixtureResult({
        stopReason: 'max-pages',
        failedPages: [{ page: 2, url: 'https://example.com/list?page=2', error: 'timeout' }],
      }),
      onCollectEvidence,
      screenshot: async () => { throw new Error('page busy') },
    })
    const out = await h.run(baseArgs) as string
    expect(out).toContain('evidence: failure summary sent to 1 paired chat(s)')
    expect(onCollectEvidence.mock.calls[0]?.[0]).toMatchObject({
      stopReason: 'max-pages',
      rows: 2,
      pages: 2,
      failedPages: 1,
      error: 'page 2: timeout',
    })
    expect(onCollectEvidence.mock.calls[0]?.[0]?.image).toBeUndefined()
  })

  it('pushes evidence for a first-page load error and throttles repeats per session', async () => {
    const onCollectEvidence = vi.fn(async (_input: CollectEvidenceCall) => 1)
    const h = harness({
      collectImpl: async () => { throw new Error('HTTP 500 loading https://example.com/list') },
      onCollectEvidence,
    })
    await expect(h.run(baseArgs)).rejects.toThrow(/HTTP 500/)
    expect(onCollectEvidence).toHaveBeenCalledTimes(1)
    expect(onCollectEvidence.mock.calls[0]?.[0]).toMatchObject({
      sessionId: 's1',
      stopReason: 'error',
      rows: 0,
      pages: 0,
      error: 'HTTP 500 loading https://example.com/list',
      url: 'https://example.com/list',
    })
    await expect(h.run(baseArgs)).rejects.toThrow(/HTTP 500/)
    expect(onCollectEvidence).toHaveBeenCalledTimes(1)

    const denied = harness({
      collectImpl: async () => { throw new Error('User denied this browser action.') },
      onCollectEvidence,
    })
    await expect(denied.run(baseArgs)).rejects.toThrow(/denied/)
    expect(onCollectEvidence).toHaveBeenCalledTimes(1)
  })
})
