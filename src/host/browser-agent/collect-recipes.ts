/**
 * Saved browser collection recipes: selector/pagination configs the user (or
 * agent) can run again by name without re-deriving selectors. Stored JSON is
 * cross-session and contains only recipe config plus a small last-run summary
 * (no page data, screenshots, cookies or URLs with query tokens beyond what the
 * recipe itself needs).
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import {
  COLLECT_MAX_RECIPE_NAME,
  sanitizeCollectRecipeConfig,
  type CollectRecipeConfig,
} from './collect.ts'

export const MAX_COLLECT_RECIPES = 50
const FILE_VERSION = 1

export interface CollectRunResult {
  readonly at: number
  readonly status: 'ok' | 'stopped' | 'failed'
  readonly rows: number
  readonly pages: number
  readonly savedPath?: string
  readonly reason?: string
}

export interface CollectRecipe {
  readonly id: string
  readonly name: string
  readonly createdAt: number
  readonly updatedAt: number
  readonly config: CollectRecipeConfig
  readonly lastRun?: CollectRunResult
}

export interface CollectRecipeMeta {
  readonly id: string
  readonly name: string
  readonly createdAt: number
  readonly updatedAt: number
  readonly config: CollectRecipeConfig
  readonly lastRun?: CollectRunResult
}

interface FileShape {
  readonly version: number
  readonly recipes: readonly CollectRecipe[]
}

export type CollectRecipeSaveResult =
  | { readonly ok: true; readonly recipe: CollectRecipeMeta }
  | { readonly ok: false; readonly error: string }

function metaOf(recipe: CollectRecipe): CollectRecipeMeta {
  return {
    id: recipe.id,
    name: recipe.name,
    createdAt: recipe.createdAt,
    updatedAt: recipe.updatedAt,
    config: recipe.config,
    ...(recipe.lastRun === undefined ? {} : { lastRun: recipe.lastRun }),
  }
}

function sanitizeRunResult(raw: unknown): CollectRunResult | undefined {
  if (raw === null || typeof raw !== 'object') return undefined
  const entry = raw as Partial<CollectRunResult>
  if (entry.status !== 'ok' && entry.status !== 'stopped' && entry.status !== 'failed') return undefined
  const at = Number(entry.at)
  const rows = Number(entry.rows)
  const pages = Number(entry.pages)
  if (!Number.isFinite(at) || !Number.isFinite(rows) || !Number.isFinite(pages)) return undefined
  return {
    at,
    status: entry.status,
    rows: Math.max(0, Math.floor(rows)),
    pages: Math.max(0, Math.floor(pages)),
    ...(typeof entry.savedPath === 'string' && entry.savedPath !== ''
      ? { savedPath: entry.savedPath.slice(0, 400) }
      : {}),
    ...(typeof entry.reason === 'string' && entry.reason !== ''
      ? { reason: entry.reason.slice(0, 200) }
      : {}),
  }
}

function cleanName(raw: string): string {
  return raw.replace(/\s+/gu, ' ').trim()
}

export class CollectRecipeStore {
  private memory: CollectRecipe[] = []
  private revisionTick = 0

  constructor(private readonly filePath: string | null = null) {}

  list(): CollectRecipeMeta[] {
    return this.read().map(metaOf).sort((left, right) => right.updatedAt - left.updatedAt)
  }

  revision(): number {
    return this.revisionTick
  }

  /** Look up by id or case-insensitive name. */
  get(query: string): CollectRecipe | undefined {
    const key = query.trim().toLowerCase()
    if (key === '') return undefined
    return this.read().find(recipe => recipe.id === query.trim() || recipe.name.toLowerCase() === key)
  }

  save(input: {
    readonly name: string
    readonly config: CollectRecipeConfig
    readonly now?: number
  }): CollectRecipeSaveResult {
    const name = cleanName(input.name)
    if (name === '') return { ok: false, error: '采集配方名不能为空' }
    if (name.length > COLLECT_MAX_RECIPE_NAME) {
      return { ok: false, error: `采集配方名最长 ${COLLECT_MAX_RECIPE_NAME} 个字符` }
    }
    const config = sanitizeCollectRecipeConfig(input.config)
    if (config === undefined) return { ok: false, error: '采集配方配置无效' }
    const now = input.now ?? Date.now()
    const recipes = this.read()
    const existing = recipes.find(recipe => recipe.name.toLowerCase() === name.toLowerCase())
    let saved: CollectRecipe
    if (existing !== undefined) {
      saved = {
        id: existing.id,
        name,
        createdAt: existing.createdAt,
        updatedAt: now,
        config,
      }
    } else {
      if (recipes.length >= MAX_COLLECT_RECIPES) {
        return { ok: false, error: `最多保存 ${MAX_COLLECT_RECIPES} 个采集配方，先删掉一个` }
      }
      saved = {
        id: `c-${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        createdAt: now,
        updatedAt: now,
        config,
      }
    }
    const next = existing === undefined
      ? [...recipes, saved]
      : recipes.map(recipe => (recipe.id === saved.id ? saved : recipe))
    this.write(next)
    return { ok: true, recipe: metaOf(saved) }
  }

  remove(id: string): boolean {
    const recipes = this.read()
    const next = recipes.filter(recipe => recipe.id !== id)
    if (next.length === recipes.length) return false
    this.write(next)
    return true
  }

  rename(input: { readonly id: string; readonly name: string; readonly now?: number }): CollectRecipeSaveResult {
    const name = cleanName(input.name)
    if (name === '') return { ok: false, error: '采集配方名不能为空' }
    if (name.length > COLLECT_MAX_RECIPE_NAME) {
      return { ok: false, error: `采集配方名最长 ${COLLECT_MAX_RECIPE_NAME} 个字符` }
    }
    const recipes = this.read()
    const current = recipes.find(recipe => recipe.id === input.id)
    if (current === undefined) return { ok: false, error: '采集配方不存在' }
    const clash = recipes.find(recipe =>
      recipe.id !== current.id && recipe.name.toLowerCase() === name.toLowerCase())
    if (clash !== undefined) return { ok: false, error: `已有同名采集配方「${clash.name}」` }
    const next: CollectRecipe = {
      ...current,
      name,
      updatedAt: input.now ?? Date.now(),
    }
    this.write(recipes.map(recipe => (recipe.id === current.id ? next : recipe)))
    return { ok: true, recipe: metaOf(next) }
  }

  recordRun(idOrName: string, result: Omit<CollectRunResult, 'at'> & { readonly at?: number }): CollectRecipeMeta | undefined {
    const current = this.get(idOrName)
    if (current === undefined) return undefined
    const lastRun = sanitizeRunResult({ ...result, at: result.at ?? Date.now() })
    if (lastRun === undefined) return metaOf(current)
    const next: CollectRecipe = { ...current, lastRun }
    const recipes = this.read().map(recipe => (recipe.id === current.id ? next : recipe))
    this.write(recipes)
    return metaOf(next)
  }

  private read(): CollectRecipe[] {
    if (this.filePath === null) return this.memory
    try {
      const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<FileShape>
      if (parsed.version !== FILE_VERSION || !Array.isArray(parsed.recipes)) return []
      return parsed.recipes
        .filter((recipe): recipe is CollectRecipe => {
          if (recipe === null || typeof recipe !== 'object') return false
          return typeof recipe.id === 'string' && recipe.id !== ''
            && typeof recipe.name === 'string' && recipe.name.trim() !== ''
            && typeof recipe.createdAt === 'number'
            && typeof recipe.updatedAt === 'number'
        })
        .flatMap(recipe => {
          const config = sanitizeCollectRecipeConfig(recipe.config)
          if (config === undefined) return []
          const lastRun = sanitizeRunResult(recipe.lastRun)
          return [{
            id: recipe.id,
            name: recipe.name.replace(/\s+/gu, ' ').trim().slice(0, COLLECT_MAX_RECIPE_NAME),
            createdAt: recipe.createdAt,
            updatedAt: recipe.updatedAt,
            config,
            ...(lastRun === undefined ? {} : { lastRun }),
          }]
        })
        .slice(0, MAX_COLLECT_RECIPES)
    } catch {
      return []
    }
  }

  private write(recipes: readonly CollectRecipe[]): void {
    this.revisionTick += 1
    if (this.filePath === null) {
      this.memory = [...recipes]
      return
    }
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      const shape: FileShape = { version: FILE_VERSION, recipes }
      writeFileSync(this.filePath, `${JSON.stringify(shape, null, 2)}\n`, 'utf8')
    } catch {
      // Disk failures must not crash the browser panel/tool; memory stays previous.
    }
  }
}
