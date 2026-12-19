/**
 * Structured batch collection for the dedicated browser agent.
 *
 * The agent supplies CSS selectors and pagination mode once; the host loops
 * through pages in one tool call and returns unique rows (plus an optional
 * workspace CSV/JSON file). No extra model turn is spent per page.
 */

import {
  BROWSER_AGENT_COLLECT,
  type CollectLimits,
} from '../../config.ts'

export const COLLECT_MAX_PAGES = BROWSER_AGENT_COLLECT.maxPages.default
export const COLLECT_MAX_ITEMS = BROWSER_AGENT_COLLECT.maxItems.default
export const COLLECT_DEFAULT_MAX_PAGES = BROWSER_AGENT_COLLECT.defaultPages.default
export const COLLECT_DEFAULT_MAX_ITEMS = BROWSER_AGENT_COLLECT.defaultItems.default
export const COLLECT_DEFAULT_WAIT_MS = 1500
export const COLLECT_MAX_WAIT_MS = 15_000
export const COLLECT_DEFAULT_DELAY_MS = 150
export const COLLECT_MAX_DELAY_MS = 5_000
export const COLLECT_MAX_FIELDS = BROWSER_AGENT_COLLECT.maxFields.default
/** Absolute safety ceilings matching the Settings inputs. */
export const COLLECT_ABSOLUTE_MAX_PAGES = BROWSER_AGENT_COLLECT.maxPages.max
export const COLLECT_ABSOLUTE_MAX_ITEMS = BROWSER_AGENT_COLLECT.maxItems.max
export const COLLECT_ABSOLUTE_MAX_FIELDS = BROWSER_AGENT_COLLECT.maxFields.max
export const COLLECT_TOOL_TIMEOUT_MS = 30 * 60_000
export const COLLECT_MAX_SAVE_BYTES = 64 * 1024 * 1024
export const COLLECT_PREVIEW_ROWS = 20
export const COLLECT_SAVE_PREVIEW_ROWS = 3
export const COLLECT_SAVE_FULL_LIMIT = 25
export const COLLECT_MAX_CONCURRENCY = 4
export const COLLECT_DEFAULT_RETRIES = 1
export const COLLECT_MAX_RETRIES = 3
export const COLLECT_MAX_RECIPE_NAME = 60

export const COLLECT_DEFAULT_LIMITS: CollectLimits = {
  defaultMaxPages: COLLECT_DEFAULT_MAX_PAGES,
  defaultMaxItems: COLLECT_DEFAULT_MAX_ITEMS,
  maxPages: COLLECT_MAX_PAGES,
  maxItems: COLLECT_MAX_ITEMS,
  maxFields: COLLECT_MAX_FIELDS,
}

export const COLLECT_ABSOLUTE_LIMITS: CollectLimits = {
  defaultMaxPages: COLLECT_DEFAULT_MAX_PAGES,
  defaultMaxItems: COLLECT_DEFAULT_MAX_ITEMS,
  maxPages: COLLECT_ABSOLUTE_MAX_PAGES,
  maxItems: COLLECT_ABSOLUTE_MAX_ITEMS,
  maxFields: COLLECT_ABSOLUTE_MAX_FIELDS,
}

export interface CollectField {
  readonly name: string
  readonly selector?: string
  readonly attr?: string
  readonly all?: boolean
  readonly absoluteUrl?: boolean
}

export type CollectValue = string | string[] | null

export interface CollectRequest {
  readonly item: string
  readonly fields: readonly CollectField[]
  readonly url?: string
  readonly urlTemplate?: string
  readonly startPage?: number
  readonly nextSelector?: string
  readonly scroll?: boolean
  readonly maxPages?: number
  readonly maxItems?: number
  readonly waitMs?: number
  readonly delayMs?: number
  readonly blockResources?: boolean
  readonly concurrency?: number
  readonly retries?: number
  readonly signal?: AbortSignal
}

export interface CollectArgs extends Omit<CollectRequest, 'signal'> {
  readonly saveTo?: string
  readonly recipe?: string
  readonly saveRecipe?: string
}

export interface CollectRecipeConfig extends Omit<CollectRequest, 'signal'> {
  readonly saveTo?: string
}

export interface CollectRecipeOverrides {
  readonly url?: string
  readonly startPage?: number
  readonly maxPages?: number
  readonly maxItems?: number
  readonly waitMs?: number
  readonly delayMs?: number
  readonly blockResources?: boolean
  readonly concurrency?: number
  readonly retries?: number
  readonly saveTo?: string
}

export type CollectStopReason =
  | 'single-page'
  | 'max-pages'
  | 'max-items'
  | 'no-next'
  | 'next-unchanged'
  | 'template-done'
  | 'scroll-settled'
  | 'empty'
  | 'page-error'
  | 'aborted'

export interface CollectFailedPage {
  readonly page: number
  readonly url?: string
  readonly error: string
}

export interface CollectResult {
  readonly url: string
  readonly title: string
  readonly columns: readonly string[]
  readonly rows: readonly Readonly<Record<string, CollectValue>>[]
  readonly pages: number
  readonly failedPages: readonly CollectFailedPage[]
  readonly stopReason: CollectStopReason
  readonly tabId?: number
  readonly startedAt: number
  readonly elapsedMs: number
}

/** Failure evidence handed to paired remote chats (screenshot where supported). */
export interface CollectEvidenceInput {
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

export interface CollectPagePayload {
  readonly item: string
  readonly fields: readonly CollectField[]
  readonly maxItems: number
  readonly nextSelector?: string
}

export interface CollectPageSnapshot {
  readonly url: string
  readonly title: string
  readonly rows: readonly Readonly<Record<string, CollectValue>>[]
  readonly itemCount: number
  readonly nextExists: boolean
  readonly nextHref: string | null
  readonly nextDisabled: boolean
  readonly signature: string
  readonly scrollHeight: number
  readonly viewportHeight: number
}

export interface CollectSavedInfo {
  readonly path: string
  readonly format: CollectFormat
  readonly bytes: number
}

export type CollectFormat = 'csv' | 'json' | 'jsonl' | 'markdown'

/**
 * Runs inside the page. Keep it a plain, self-contained JavaScript function
 * (Playwright serializes it); no TypeScript syntax or outer closures.
 */
export const COLLECT_PAGE_FUNCTION = String.raw`function (payload) {
  var clean = function (value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  };
  var nodes;
  try {
    nodes = Array.prototype.slice.call(document.querySelectorAll(payload.item));
  } catch (error) {
    throw new Error('Invalid item selector: ' + payload.item);
  }
  var rows = [];
  var limit = payload.maxItems > 0 ? payload.maxItems : nodes.length;
  for (var index = 0; index < nodes.length && rows.length < limit; index++) {
    var root = nodes[index];
    var row = {};
    for (var fieldIndex = 0; fieldIndex < payload.fields.length; fieldIndex++) {
      var field = payload.fields[fieldIndex];
      var matches;
      try {
        matches = field.selector
          ? Array.prototype.slice.call(root.querySelectorAll(field.selector))
          : [root];
      } catch (error) {
        throw new Error('Invalid field selector for "' + field.name + '": ' + field.selector);
      }
      if (field.all !== true) matches = matches.slice(0, 1);
      var values = [];
      for (var matchIndex = 0; matchIndex < matches.length; matchIndex++) {
        var element = matches[matchIndex];
        var value;
        if (field.attr) {
          value = element.getAttribute(field.attr);
        } else {
          value = clean(element.textContent);
        }
        if (value === null || value === undefined) continue;
        value = field.attr ? String(value).trim() : clean(value);
        if (value === '') continue;
        if (field.absoluteUrl === true) {
          try {
            value = new URL(value, document.baseURI).href;
          } catch (error) {
            // Keep the raw value when it is not a resolvable URL.
          }
        }
        values.push(value);
      }
      if (field.all === true) row[field.name] = values;
      else row[field.name] = values.length > 0 ? values[0] : null;
    }
    rows.push(row);
  }

  var nextExists = false;
  var nextHref = null;
  var nextDisabled = false;
  if (payload.nextSelector) {
    var nextElement = null;
    try {
      nextElement = document.querySelector(payload.nextSelector);
    } catch (error) {
      throw new Error('Invalid next selector: ' + payload.nextSelector);
    }
    if (nextElement) {
      nextExists = true;
      nextDisabled = nextElement.disabled === true
        || nextElement.getAttribute('aria-disabled') === 'true'
        || /\bdisabled\b/i.test(String(nextElement.className || ''));
      var href = nextElement.getAttribute('href');
      if (!href && typeof nextElement.closest === 'function') {
        var anchor = nextElement.closest('a[href]');
        if (anchor) href = anchor.getAttribute('href');
      }
      if (href) {
        try {
          var resolved = new URL(href, document.baseURI).href;
          if (/^https?:\/\//i.test(resolved)) nextHref = resolved;
        } catch (error) {
          // Ignore malformed hrefs.
        }
      }
    }
  }

  var firstText = nodes.length > 0 ? clean(nodes[0].textContent).slice(0, 120) : '';
  var lastText = nodes.length > 0 ? clean(nodes[nodes.length - 1].textContent).slice(0, 120) : '';
  return {
    url: location.href,
    title: document.title || '',
    rows: rows,
    itemCount: nodes.length,
    nextExists: nextExists,
    nextHref: nextHref,
    nextDisabled: nextDisabled,
    signature: nodes.length + '|' + firstText + '|' + lastText,
    scrollHeight: Math.max(
      document.documentElement ? document.documentElement.scrollHeight : 0,
      document.body ? document.body.scrollHeight : 0,
    ),
    viewportHeight: window.innerHeight || 0,
  };
}`

export function collectPageExpression(payload: CollectPagePayload): string {
  return `(${COLLECT_PAGE_FUNCTION})(${JSON.stringify(payload)})`
}

function textArg(value: unknown, field: string): string {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new Error(`${field} must be a string`)
  return value.trim()
}

function intArg(
  value: unknown,
  field: string,
  fallback: number,
  min: number,
  max: number,
): number {
  if (value === undefined || value === null || value === '') return fallback
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) throw new Error(`${field} must be a number`)
  return Math.min(max, Math.max(min, Math.trunc(number)))
}

function assertHttpUrl(value: string, field: string): void {
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new Error(`${field} must be an absolute http(s) URL`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${field} must be an absolute http(s) URL`)
  }
}

/** Validate and normalize model-supplied arguments for browser_collect. */
export function parseCollectArgs(
  args: Record<string, unknown>,
  limits: CollectLimits = COLLECT_DEFAULT_LIMITS,
): CollectArgs {
  const item = textArg(args.item, 'item')
  if (item === '') throw new Error('item is required: pass the CSS selector of each repeated row/item')

  if (!Array.isArray(args.fields) || args.fields.length === 0) {
    throw new Error('fields is required: pass an array of { name, selector?, attr? }')
  }
  if (args.fields.length > limits.maxFields) {
    throw new Error(`fields supports at most ${limits.maxFields} entries`)
  }
  const fields: CollectField[] = []
  const names = new Set<string>()
  for (let index = 0; index < args.fields.length; index++) {
    const raw = args.fields[index]
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error(`fields[${index}] must be an object`)
    }
    const record = raw as Record<string, unknown>
    const name = textArg(record.name, `fields[${index}].name`)
    if (name === '') throw new Error(`fields[${index}].name is required`)
    if (names.has(name)) throw new Error(`duplicate field name: ${name}`)
    names.add(name)
    const selector = textArg(record.selector, `fields[${index}].selector`)
    const attr = textArg(record.attr, `fields[${index}].attr`)
    fields.push({
      name,
      ...(selector === '' ? {} : { selector }),
      ...(attr === '' ? {} : { attr }),
      ...(record.all === true ? { all: true } : {}),
      ...(record.absoluteUrl === true ? { absoluteUrl: true } : {}),
    })
  }

  const url = textArg(args.url, 'url')
  if (url !== '') assertHttpUrl(url, 'url')
  const urlTemplate = textArg(args.urlTemplate, 'urlTemplate')
  if (urlTemplate !== '') {
    if (!urlTemplate.includes('{page}')) throw new Error('urlTemplate must contain {page}')
    assertHttpUrl(urlTemplate.split('{page}').join('1'), 'urlTemplate')
  }
  const nextSelector = textArg(args.nextSelector, 'nextSelector')
  const scroll = args.scroll === true
  const modes = (urlTemplate === '' ? 0 : 1) + (nextSelector === '' ? 0 : 1) + (scroll ? 1 : 0)
  if (modes > 1) {
    throw new Error('use only one pagination mode: nextSelector, urlTemplate, or scroll')
  }

  const startPage = intArg(args.startPage, 'startPage', 1, 1, 1_000_000)
  const maxPages = intArg(
    args.maxPages,
    'maxPages',
    modes > 0 ? limits.defaultMaxPages : 1,
    1,
    limits.maxPages,
  )
  if (maxPages > 1 && modes === 0) {
    throw new Error('maxPages > 1 requires nextSelector, urlTemplate, or scroll=true')
  }
  const maxItems = intArg(args.maxItems, 'maxItems', limits.defaultMaxItems, 1, limits.maxItems)
  const waitMs = intArg(args.waitMs, 'waitMs', COLLECT_DEFAULT_WAIT_MS, 0, COLLECT_MAX_WAIT_MS)
  const delayMs = intArg(args.delayMs, 'delayMs', COLLECT_DEFAULT_DELAY_MS, 0, COLLECT_MAX_DELAY_MS)
  const concurrency = intArg(args.concurrency, 'concurrency', 1, 1, COLLECT_MAX_CONCURRENCY)
  if (concurrency > 1 && urlTemplate === '') {
    throw new Error('concurrency > 1 requires urlTemplate (nextSelector/scroll stay sequential)')
  }
  const retries = intArg(args.retries, 'retries', COLLECT_DEFAULT_RETRIES, 0, COLLECT_MAX_RETRIES)
  const saveTo = textArg(args.saveTo, 'saveTo')
  if (saveTo !== '' && (saveTo.includes('\0') || saveTo.length > 400)) {
    throw new Error('saveTo must be a workspace path without NUL characters')
  }
  const saveRecipe = textArg(args.saveRecipe, 'saveRecipe')
  if (saveRecipe.length > COLLECT_MAX_RECIPE_NAME) {
    throw new Error(`saveRecipe must be at most ${COLLECT_MAX_RECIPE_NAME} characters`)
  }

  return {
    item,
    fields,
    ...(url === '' ? {} : { url }),
    ...(urlTemplate === '' ? {} : { urlTemplate }),
    ...(urlTemplate === '' ? {} : { startPage }),
    ...(nextSelector === '' ? {} : { nextSelector }),
    ...(scroll ? { scroll: true } : {}),
    maxPages,
    maxItems,
    waitMs,
    delayMs,
    concurrency,
    retries,
    ...(args.blockResources === false ? { blockResources: false } : {}),
    ...(saveTo === '' ? {} : { saveTo }),
    ...(saveRecipe === '' ? {} : { saveRecipe }),
  }
}

/**
 * Parse a saved-recipe run. Item/fields come from the store; only runtime
 * overrides are accepted here.
 */
export function parseCollectRecipeArgs(
  args: Record<string, unknown>,
  limits: CollectLimits = COLLECT_DEFAULT_LIMITS,
): {
  readonly recipe: string
  readonly overrides: CollectRecipeOverrides
} {
  const recipe = textArg(args.recipe, 'recipe')
  if (recipe === '') throw new Error('recipe is required')
  if (recipe.length > COLLECT_MAX_RECIPE_NAME * 2) throw new Error('recipe name is too long')
  const saveRecipe = textArg(args.saveRecipe, 'saveRecipe')
  if (saveRecipe !== '') {
    throw new Error('use recipe to run a saved recipe or saveRecipe with a full config, not both')
  }
  const url = textArg(args.url, 'url')
  if (url !== '') assertHttpUrl(url, 'url')
  const saveTo = textArg(args.saveTo, 'saveTo')
  if (saveTo !== '' && (saveTo.includes('\0') || saveTo.length > 400)) {
    throw new Error('saveTo must be a workspace path without NUL characters')
  }
  const overrides: CollectRecipeOverrides = {
    ...(url === '' ? {} : { url }),
    ...(args.startPage === undefined || args.startPage === null || args.startPage === ''
      ? {}
      : { startPage: intArg(args.startPage, 'startPage', 1, 1, 1_000_000) }),
    ...(args.maxPages === undefined || args.maxPages === null || args.maxPages === ''
      ? {}
      : { maxPages: intArg(args.maxPages, 'maxPages', limits.defaultMaxPages, 1, limits.maxPages) }),
    ...(args.maxItems === undefined || args.maxItems === null || args.maxItems === ''
      ? {}
      : { maxItems: intArg(args.maxItems, 'maxItems', limits.defaultMaxItems, 1, limits.maxItems) }),
    ...(args.waitMs === undefined || args.waitMs === null || args.waitMs === ''
      ? {}
      : { waitMs: intArg(args.waitMs, 'waitMs', COLLECT_DEFAULT_WAIT_MS, 0, COLLECT_MAX_WAIT_MS) }),
    ...(args.delayMs === undefined || args.delayMs === null || args.delayMs === ''
      ? {}
      : { delayMs: intArg(args.delayMs, 'delayMs', COLLECT_DEFAULT_DELAY_MS, 0, COLLECT_MAX_DELAY_MS) }),
    ...(args.blockResources === false ? { blockResources: false } : {}),
    ...(args.blockResources === true ? { blockResources: true } : {}),
    ...(args.concurrency === undefined || args.concurrency === null || args.concurrency === ''
      ? {}
      : { concurrency: intArg(args.concurrency, 'concurrency', 1, 1, COLLECT_MAX_CONCURRENCY) }),
    ...(args.retries === undefined || args.retries === null || args.retries === ''
      ? {}
      : { retries: intArg(args.retries, 'retries', COLLECT_DEFAULT_RETRIES, 0, COLLECT_MAX_RETRIES) }),
    ...(saveTo === '' ? {} : { saveTo }),
  }
  return { recipe, overrides }
}

/** Merge runtime overrides onto a stored collection recipe and re-validate. */
export function applyCollectRecipeOverrides(
  config: CollectRecipeConfig,
  overrides: CollectRecipeOverrides,
  limits: CollectLimits = COLLECT_DEFAULT_LIMITS,
): CollectRecipeConfig {
  if (overrides.url !== undefined && config.urlTemplate !== undefined) {
    throw new Error('this recipe uses urlTemplate; override startPage (not url) when running it')
  }
  const merged: CollectRecipeConfig = {
    ...config,
    ...overrides,
    ...(overrides.blockResources === true ? { blockResources: true } : {}),
  }
  if (merged.fields.length > limits.maxFields) {
    throw new Error(`fields supports at most ${limits.maxFields} entries`)
  }
  const concurrency = merged.concurrency ?? 1
  if (concurrency > 1 && config.urlTemplate === undefined) {
    throw new Error('concurrency > 1 requires a urlTemplate recipe')
  }
  if (overrides.startPage !== undefined && config.urlTemplate === undefined) {
    throw new Error('startPage override requires a urlTemplate recipe')
  }
  return {
    ...merged,
    ...(merged.maxPages === undefined
      ? {}
      : { maxPages: Math.min(Math.max(Math.trunc(merged.maxPages), 1), limits.maxPages) }),
    ...(merged.maxItems === undefined
      ? {}
      : { maxItems: Math.min(Math.max(Math.trunc(merged.maxItems), 1), limits.maxItems) }),
  }
}

/** Normalize a raw stored/passed collection config; undefined when invalid. */
export function sanitizeCollectRecipeConfig(
  raw: unknown,
  limits: CollectLimits = COLLECT_ABSOLUTE_LIMITS,
): CollectRecipeConfig | undefined {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  try {
    const parsed = parseCollectArgs(raw as Record<string, unknown>, limits)
    const { saveRecipe: _saveRecipe, recipe: _recipe, ...config } = parsed
    return config
  } catch {
    return undefined
  }
}

/** Expand `{date}` and `{time}` placeholders in saveTo paths. */
export function resolveCollectSaveTo(path: string, now: Date = new Date()): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return path.split('{date}').join(date).split('{time}').join(time)
}

export function inferCollectFormat(path: string): CollectFormat {
  const lower = path.toLowerCase()
  if (lower.endsWith('.json')) return 'json'
  if (lower.endsWith('.jsonl') || lower.endsWith('.ndjson')) return 'jsonl'
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'markdown'
  return 'csv'
}

function csvCell(value: CollectValue | undefined): string {
  if (value === null || value === undefined) return ''
  const raw = Array.isArray(value) ? value.join('; ') : String(value)
  return /[",\r\n]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw
}

function markdownCell(value: CollectValue | undefined): string {
  if (value === null || value === undefined) return ''
  const raw = Array.isArray(value) ? value.join('; ') : String(value)
  return raw.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

export function renderCollectRows(columns: readonly string[], rows: readonly Readonly<Record<string, CollectValue>>[]) {
  return rows.map(row => Object.fromEntries(columns.map(column => [column, row[column] ?? null])))
}

export function renderCollectOutput(format: CollectFormat, result: CollectResult): string {
  const rows = renderCollectRows(result.columns, result.rows)
  switch (format) {
    case 'csv': {
      const lines = [result.columns.map(csvCell).join(',')]
      for (const row of rows) lines.push(result.columns.map(column => csvCell(row[column])).join(','))
      return `${lines.join('\n')}\n`
    }
    case 'json': {
      const document = {
        source: result.url,
        title: result.title,
        collectedAt: new Date(result.startedAt).toISOString(),
        pages: result.pages,
        columns: result.columns,
        rows,
        failedPages: result.failedPages,
        stopReason: result.stopReason,
      }
      return `${JSON.stringify(document, null, 2)}\n`
    }
    case 'jsonl':
      return rows.length === 0 ? '' : `${rows.map(row => JSON.stringify(row)).join('\n')}\n`
    case 'markdown': {
      const lines = [
        `# ${result.title || 'Collected data'}`,
        '',
        `- Source: ${result.url || '(none)'}`,
        `- Pages: ${result.pages}`,
        `- Rows: ${rows.length}`,
        '',
        `| ${result.columns.map(markdownCell).join(' | ')} |`,
        `| ${result.columns.map(() => '---').join(' | ')} |`,
      ]
      for (const row of rows) {
        lines.push(`| ${result.columns.map(column => markdownCell(row[column])).join(' | ')} |`)
      }
      return `${lines.join('\n')}\n`
    }
    default: {
      const _exhaustive: never = format
      return _exhaustive
    }
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 102.4) / 10} KB`
  return `${Math.round(bytes / 104857.6) / 10} MB`
}

/** Compact, model-facing summary. Full rows only come back when not saved. */
export function formatCollectSummary(
  result: CollectResult,
  options: {
    readonly saved?: CollectSavedInfo
    readonly previewRows?: number
    readonly recipeName?: string
  } = {},
): string {
  const lines = [
    `url: ${result.url || '(none)'}`,
    `title: ${result.title || '(no title)'}`,
    `pages: ${result.pages}`,
    `items: ${result.rows.length}`,
    `columns: ${result.columns.join(', ')}`,
    `stop_reason: ${result.stopReason}`,
    `elapsed_ms: ${result.elapsedMs}`,
  ]
  if (result.failedPages.length > 0) {
    const details = result.failedPages.slice(0, 3)
      .map(entry => `page ${entry.page}: ${entry.error.slice(0, 120)}`)
      .join('; ')
    lines.push(`failed_pages: ${result.failedPages.length} (${details})`)
  }
  if (options.recipeName !== undefined && options.recipeName !== '') {
    lines.push(`recipe: ${options.recipeName}`)
  }
  if (options.saved !== undefined) {
    lines.push(`saved: ${options.saved.path} (${options.saved.format}, ${result.rows.length} rows, ${formatBytes(options.saved.bytes)})`)
  }
  if (result.rows.length === 0) {
    lines.push('note: no items matched the item selector on any collected page. Check item/field selectors, waitMs, or whether the page requires login (browser_ask_user).')
    return lines.join('\n')
  }
  const limit = options.saved === undefined
    ? Math.max(1, options.previewRows ?? COLLECT_PREVIEW_ROWS)
    : result.rows.length <= COLLECT_SAVE_FULL_LIMIT
      ? result.rows.length
      : COLLECT_SAVE_PREVIEW_ROWS
  const sample = result.rows.slice(0, limit)
  lines.push(`sample (first ${sample.length} of ${result.rows.length} rows):`)
  for (const row of sample) {
    const text = JSON.stringify(row)
    lines.push(text.length > 1000 ? `${text.slice(0, 1000)}…` : text)
  }
  if (result.rows.length > sample.length) {
    lines.push(options.saved === undefined
      ? `... ${result.rows.length - sample.length} more rows; pass saveTo to write the full result to a workspace file`
      : `... ${result.rows.length - sample.length} more rows in ${options.saved.path}`)
  }
  return lines.join('\n')
}
