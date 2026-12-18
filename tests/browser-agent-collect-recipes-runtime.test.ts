import { describe, expect, it, vi } from 'vitest'
import { installBrowserAgent } from '../src/host/browser-agent/install.ts'
import { CollectRecipeStore } from '../src/host/browser-agent/collect-recipes.ts'
import { parseCollectArgs } from '../src/host/browser-agent/collect.ts'
import type { SoftPauseGate } from '../src/host/soft-pause/gate.ts'

vi.mock('../src/host/browser-agent/playwright-driver.ts', () => {
  class MockPlaywrightDriver {
    readonly kind = 'playwright' as const
    status() {
      return {
        kind: 'playwright' as const,
        ready: false,
        listening: false,
        lastError: null,
        endpoint: 'playwright:unlaunched:auto',
      }
    }
    async ensureReady() {}
    async dispose() {}
  }
  return { PlaywrightDriver: MockPlaywrightDriver }
})

vi.mock('../src/host/browser-agent/tools.ts', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/host/browser-agent/tools.ts')>()
  return { ...actual, registerBrowserTools: () => () => undefined }
})

vi.mock('../src/host/browser-agent/prompt.ts', () => ({
  registerBrowserAgentPrompt: () => () => undefined,
}))

vi.mock('../src/host/browser-agent/launch.ts', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/host/browser-agent/launch.ts')>()
  return { ...actual, stopAgentBrowserProcesses: () => undefined }
})

function mockCtx() {
  return { logger: { warn: vi.fn(), info: vi.fn(), debug: vi.fn() } } as never
}

function makeStore() {
  const store = new CollectRecipeStore(null)
  const parsed = parseCollectArgs({
    item: '.card',
    fields: [{ name: 'title', selector: 'h2' }],
    urlTemplate: 'https://example.com/list?page={page}',
    maxPages: 2,
    concurrency: 2,
  })
  const { saveRecipe: _saveRecipe, recipe: _recipe, ...config } = parsed
  store.save({ name: '每日商品', config })
  return store
}

describe('collect recipe runtime management', () => {
  it('lists, renames and deletes saved collection recipes with revision updates', async () => {
    const store = makeStore()
    const revisionBefore = store.revision()
    const runtime = installBrowserAgent(mockCtx(), {
      enabled: () => true,
      browserPreference: () => 'auto',
      collect: () => true,
      collectRecipes: store,
      profileRoot: 'C:\\plugin-data',
      softPause: { release: () => undefined } as unknown as SoftPauseGate,
      softPauseEnabled: () => false,
    })
    expect(runtime.collectRecipesRevision()).toBe(revisionBefore)

    const listed = await runtime.collectRecipes({ action: 'list' })
    expect(listed.ok).toBe(true)
    expect(listed.recipes?.map(recipe => recipe.name)).toEqual(['每日商品'])
    expect(listed.recipes?.[0]?.config).toMatchObject({
      item: '.card',
      urlTemplate: 'https://example.com/list?page={page}',
      concurrency: 2,
    })

    const renamed = await runtime.collectRecipes({ action: 'rename', id: '每日商品', name: '商品列表' })
    expect(renamed.ok).toBe(true)
    expect(renamed.recipe?.name).toBe('商品列表')
    expect(store.revision()).toBeGreaterThan(revisionBefore)

    const deleted = await runtime.collectRecipes({ action: 'delete', id: '商品列表' })
    expect(deleted.ok).toBe(true)
    expect(store.list()).toEqual([])

    const missing = await runtime.collectRecipes({ action: 'delete', id: '不存在' })
    expect(missing).toMatchObject({ ok: false, error: 'Collection recipe not found' })
    await runtime.dispose()
  })

  it('refuses management while the browser agent or collection mode is off', async () => {
    const store = makeStore()
    let enabled = true
    let collect = true
    const runtime = installBrowserAgent(mockCtx(), {
      enabled: () => enabled,
      browserPreference: () => 'auto',
      collect: () => collect,
      collectRecipes: store,
      profileRoot: 'C:\\plugin-data',
      softPause: { release: () => undefined } as unknown as SoftPauseGate,
      softPauseEnabled: () => false,
    })
    collect = false
    await expect(runtime.collectRecipes({ action: 'list' })).resolves.toMatchObject({
      ok: false,
      error: expect.stringContaining('Collection mode is off'),
    })
    enabled = false
    await expect(runtime.collectRecipes({ action: 'list' })).resolves.toMatchObject({
      ok: false,
      error: 'Browser agent disabled',
    })
    await runtime.dispose()
  })
})
