import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseCollectArgs, type CollectRecipeConfig } from './collect.ts'
import { CollectRecipeStore, MAX_COLLECT_RECIPES } from './collect-recipes.ts'

function config(overrides: Record<string, unknown> = {}): CollectRecipeConfig {
  const parsed = parseCollectArgs({
    item: '.card',
    fields: [{ name: 'title', selector: 'h2' }],
    url: 'https://example.com/list',
    nextSelector: 'a.next',
    maxPages: 2,
    ...overrides,
  })
  const { saveRecipe: _saveRecipe, recipe: _recipe, ...rest } = parsed
  return rest
}

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('CollectRecipeStore', () => {
  it('saves, updates, renames, records runs and deletes recipes', () => {
    const store = new CollectRecipeStore(null)
    const first = store.save({ name: ' 商品   列表 ', config: config(), now: 100 })
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.recipe.name).toBe('商品 列表')
    expect(first.recipe.createdAt).toBe(100)
    expect(first.recipe.config.item).toBe('.card')

    // Same name (case-insensitive) replaces config and keeps the id.
    const updated = store.save({
      name: '商品 列表',
      config: config({ item: '.product', maxPages: 5 }),
      now: 200,
    })
    expect(updated.ok).toBe(true)
    if (!updated.ok) return
    expect(updated.recipe.id).toBe(first.recipe.id)
    expect(updated.recipe.createdAt).toBe(100)
    expect(updated.recipe.updatedAt).toBe(200)
    expect(updated.recipe.config.item).toBe('.product')
    expect(updated.recipe.lastRun).toBeUndefined()

    const recorded = store.recordRun('商品 列表', {
      at: 300,
      status: 'ok',
      rows: 42,
      pages: 3,
      savedPath: 'out/items.csv',
      reason: 'max-pages',
    })
    expect(recorded?.lastRun).toMatchObject({
      at: 300,
      status: 'ok',
      rows: 42,
      pages: 3,
      savedPath: 'out/items.csv',
      reason: 'max-pages',
    })
    expect(store.get('商品 列表')?.lastRun?.rows).toBe(42)
    expect(store.get(first.recipe.id)?.name).toBe('商品 列表')

    const renamed = store.rename({ id: first.recipe.id, name: '每日商品', now: 400 })
    expect(renamed.ok).toBe(true)
    if (renamed.ok) {
      expect(renamed.recipe.name).toBe('每日商品')
      expect(renamed.recipe.updatedAt).toBe(400)
    }
    expect(store.rename({ id: first.recipe.id, name: ' ' }).ok).toBe(false)

    expect(store.remove(first.recipe.id)).toBe(true)
    expect(store.remove(first.recipe.id)).toBe(false)
    expect(store.list()).toEqual([])
  })

  it('rejects empty/long names, duplicate renames and overflow', () => {
    const store = new CollectRecipeStore(null)
    expect(store.save({ name: ' ', config: config() }).ok).toBe(false)
    expect(store.save({ name: 'x'.repeat(61), config: config() }).ok).toBe(false)
    expect(store.save({ name: 'a', config: config() }).ok).toBe(true)
    const b = store.save({ name: 'b', config: config() })
    expect(b.ok).toBe(true)
    if (b.ok) expect(store.rename({ id: b.recipe.id, name: 'A' }).ok).toBe(false)

    const many = new CollectRecipeStore(null)
    for (let index = 0; index < MAX_COLLECT_RECIPES; index++) {
      expect(many.save({ name: `r${index}`, config: config() }).ok).toBe(true)
    }
    expect(many.save({ name: 'overflow', config: config() })).toMatchObject({
      ok: false,
      error: expect.stringContaining(String(MAX_COLLECT_RECIPES)),
    })
  })

  it('persists to disk and drops invalid stored entries', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dsh-collect-recipes-'))
    dirs.push(dir)
    const file = join(dir, 'collect-recipes.json')
    const store = new CollectRecipeStore(file)
    const saved = store.save({ name: '价格', config: config(), now: 500 })
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    store.recordRun(saved.recipe.id, { at: 600, status: 'ok', rows: 7, pages: 1 })
    const raw = JSON.parse(readFileSync(file, 'utf8')) as { version: number; recipes: unknown[] }
    expect(raw.version).toBe(1)
    expect(raw.recipes).toHaveLength(1)

    const reloaded = new CollectRecipeStore(file)
    expect(reloaded.list()).toHaveLength(1)
    expect(reloaded.list()[0]).toMatchObject({
      name: '价格',
      lastRun: { status: 'ok', rows: 7, pages: 1 },
    })

    // Corrupt / invalid entries are ignored rather than crashing the store.
    writeFileSync(file, JSON.stringify({
      version: 1,
      recipes: [
        raw.recipes[0],
        { id: 'bad', name: 'bad', createdAt: 1, updatedAt: 1, config: { item: '' } },
        null,
      ],
    }), 'utf8')
    expect(new CollectRecipeStore(file).list().map(recipe => recipe.name)).toEqual(['价格'])

    writeFileSync(file, '{not json', 'utf8')
    expect(new CollectRecipeStore(file).list()).toEqual([])
  })
})
