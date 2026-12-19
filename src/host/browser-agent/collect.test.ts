import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import {
  applyCollectRecipeOverrides,
  COLLECT_MAX_CONCURRENCY,
  COLLECT_MAX_FIELDS,
  COLLECT_MAX_ITEMS,
  COLLECT_MAX_PAGES,
  collectPageExpression,
  formatCollectSummary,
  inferCollectFormat,
  parseCollectArgs,
  parseCollectRecipeArgs,
  renderCollectOutput,
  resolveCollectSaveTo,
  type CollectPagePayload,
  type CollectResult,
} from './collect.ts'

function extract(
  html: string,
  payload: CollectPagePayload,
  url = 'https://example.com/list?page=1',
) {
  const dom = new JSDOM(html, { url, runScripts: 'outside-only' })
  return dom.window.eval(collectPageExpression(payload)) as ReturnType<typeof JSON.parse>
}

describe('parseCollectArgs', () => {
  it('applies safe defaults for a single-page collection', () => {
    const parsed = parseCollectArgs({
      item: '.card',
      fields: [
        { name: 'title', selector: 'h2' },
        { name: 'link', selector: 'a', attr: 'href', absoluteUrl: true },
      ],
    })
    expect(parsed).toEqual({
      item: '.card',
      fields: [
        { name: 'title', selector: 'h2' },
        { name: 'link', selector: 'a', attr: 'href', absoluteUrl: true },
      ],
      maxPages: 1,
      maxItems: 200,
      waitMs: 1500,
      delayMs: 150,
      concurrency: 1,
      retries: 1,
    })
  })

  it('validates concurrency and retries', () => {
    const template = {
      item: 'li',
      fields: [{ name: 'name' }],
      urlTemplate: 'https://example.com/list?page={page}',
    }
    expect(parseCollectArgs({ ...template, concurrency: 4, retries: 3 })).toMatchObject({
      concurrency: 4,
      retries: 3,
    })
    expect(() => parseCollectArgs({
      item: 'li',
      fields: [{ name: 'name' }],
      nextSelector: 'a.next',
      concurrency: 2,
    })).toThrow(/requires urlTemplate/)
    expect(parseCollectArgs({
      ...template,
      concurrency: 99,
      retries: 99,
    })).toMatchObject({
      concurrency: COLLECT_MAX_CONCURRENCY,
      retries: 3,
    })
  })

  it('parses recipe runs, merges overrides and expands saveTo placeholders', () => {
    expect(parseCollectRecipeArgs({
      recipe: '商品列表',
      maxPages: 3,
      saveTo: 'exports/{date}-items.csv',
      blockResources: true,
    })).toEqual({
      recipe: '商品列表',
      overrides: {
        maxPages: 3,
        blockResources: true,
        saveTo: 'exports/{date}-items.csv',
      },
    })
    expect(() => parseCollectRecipeArgs({ recipe: '' })).toThrow(/recipe is required/)
    expect(() => parseCollectRecipeArgs({ recipe: 'a', saveRecipe: 'b' })).toThrow(/not both/)

    const base = parseCollectArgs({
      item: '.card',
      fields: [{ name: 'title', selector: 'h2' }],
      url: 'https://example.com/list',
      nextSelector: 'a.next',
    })
    const { saveRecipe: _saveRecipe, ...config } = base
    expect(applyCollectRecipeOverrides(config, { maxPages: 2, saveTo: 'out/a.json' }))
      .toMatchObject({ maxPages: 2, saveTo: 'out/a.json', item: '.card' })
    expect(() => applyCollectRecipeOverrides(config, { startPage: 2 })).toThrow(/startPage override requires/)
    expect(() => applyCollectRecipeOverrides(config, { concurrency: 2 })).toThrow(/requires a urlTemplate recipe/)

    const template = parseCollectArgs({
      item: '.card',
      fields: [{ name: 'title' }],
      urlTemplate: 'https://example.com/list?page={page}',
      concurrency: 2,
    })
    const { saveRecipe: _templateSave, ...templateConfig } = template
    expect(() => applyCollectRecipeOverrides(templateConfig, { url: 'https://other.example/' }))
      .toThrow(/uses urlTemplate/)
    expect(applyCollectRecipeOverrides(templateConfig, { startPage: 4, concurrency: 3 }))
      .toMatchObject({ startPage: 4, concurrency: 3 })

    expect(resolveCollectSaveTo('out/{date}-{time}.csv', new Date(2026, 11, 18, 9, 5, 7)))
      .toBe('out/2026-12-18-090507.csv')
  })

  it('defaults pagination modes to 10 pages and clamps hard limits', () => {
    const parsed = parseCollectArgs({
      item: 'tr',
      fields: [{ name: 'name' }],
      nextSelector: 'a.next',
      maxPages: '999999',
      maxItems: '999999999',
      waitMs: '-5',
      delayMs: '999999',
      blockResources: false,
    })
    expect(parsed.maxPages).toBe(COLLECT_MAX_PAGES)
    expect(parsed.maxItems).toBe(COLLECT_MAX_ITEMS)
    expect(parsed.waitMs).toBe(0)
    expect(parsed.delayMs).toBe(5_000)
    expect(parsed.blockResources).toBe(false)
    expect(parseCollectArgs({
      item: 'tr',
      fields: [{ name: 'name' }],
      urlTemplate: 'https://example.com/list?page={page}',
    }).maxPages).toBe(10)
  })

  it('parses flags, template options and saveTo', () => {
    const parsed = parseCollectArgs({
      item: 'li',
      fields: [{ name: 'text', all: true }, { name: 'id', attr: 'data-id' }],
      urlTemplate: 'https://example.com/p/{page}/list',
      startPage: 3,
      maxPages: 4,
      saveTo: 'exports/list.csv',
      scroll: false,
    })
    expect(parsed).toMatchObject({
      urlTemplate: 'https://example.com/p/{page}/list',
      startPage: 3,
      maxPages: 4,
      saveTo: 'exports/list.csv',
      fields: [{ name: 'text', all: true }, { name: 'id', attr: 'data-id' }],
    })
  })

  it('rejects missing fields, duplicate names and invalid selectors/URLs', () => {
    expect(() => parseCollectArgs({ item: '', fields: [{ name: 'a' }] })).toThrow(/item is required/)
    expect(() => parseCollectArgs({ item: '.x', fields: [] })).toThrow(/fields is required/)
    expect(() => parseCollectArgs({
      item: '.x',
      fields: [{ name: 'a' }, { name: 'a' }],
    })).toThrow(/duplicate field name/)
    expect(() => parseCollectArgs({
      item: '.x',
      fields: [{ name: 'a' }],
      url: 'javascript:alert(1)',
    })).toThrow(/absolute http\(s\) URL/)
    expect(() => parseCollectArgs({
      item: '.x',
      fields: [{ name: 'a' }],
      urlTemplate: 'https://example.com/list',
    })).toThrow(/must contain \{page\}/)
  })

  it('rejects ambiguous pagination modes', () => {
    expect(() => parseCollectArgs({
      item: '.x',
      fields: [{ name: 'a' }],
      nextSelector: 'a.next',
      scroll: true,
    })).toThrow(/only one pagination mode/)
    expect(() => parseCollectArgs({
      item: '.x',
      fields: [{ name: 'a' }],
      urlTemplate: 'https://example.com/?page={page}',
      nextSelector: 'a.next',
    })).toThrow(/only one pagination mode/)
    expect(() => parseCollectArgs({
      item: '.x',
      fields: [{ name: 'a' }],
      maxPages: 3,
    })).toThrow(/requires nextSelector/)
  })

  it('accepts fields up to the raised cap and rejects beyond it', () => {
    const fields = Array.from({ length: COLLECT_MAX_FIELDS }, (_, index) => ({ name: `f${index}` }))
    expect(parseCollectArgs({ item: 'li', fields }).fields).toHaveLength(COLLECT_MAX_FIELDS)
    expect(() => parseCollectArgs({
      item: 'li',
      fields: [...fields, { name: 'extra' }],
    })).toThrow(`at most ${COLLECT_MAX_FIELDS} entries`)
  })

  it('clamps recipe overrides and config against custom limits', () => {
    const base = parseCollectArgs({
      item: '.card',
      fields: [{ name: 'title' }, { name: 'link' }],
      url: 'https://example.com/list',
      nextSelector: 'a.next',
    })
    const { saveRecipe: _save, recipe: _recipe, ...config } = base
    const limits = {
      defaultMaxPages: 5,
      defaultMaxItems: 100,
      maxPages: 20,
      maxItems: 500,
      maxFields: 2,
    }
    expect(applyCollectRecipeOverrides(config, { maxPages: 999, maxItems: 9999 }, limits))
      .toMatchObject({ maxPages: 20, maxItems: 500 })
    expect(() => applyCollectRecipeOverrides(
      { ...config, fields: [{ name: 'a' }, { name: 'b' }, { name: 'c' }] },
      {},
      limits,
    )).toThrow(/at most 2 entries/)
  })
})

describe('collectPageExpression', () => {
  const html = `<!doctype html>
    <html><head><title>List</title></head><body>
      <div class="card" data-id="a1">
        <h2>Alpha  <span>Pro</span></h2>
        <a class="more" href="/item/1">View</a>
        <span class="tag">x</span><span class="tag">y</span>
        <em class="missing"></em>
      </div>
      <div class="card" data-id="b2">
        <h2>Beta</h2>
        <a class="more" href="https://other.example/item/2">View</a>
        <span class="tag">z</span>
      </div>
      <a class="next" href="/list?page=2">Next</a>
    </body></html>`

  it('extracts text, attributes, arrays and absolute URLs', () => {
    const result = extract(html, {
      item: '.card',
      maxItems: 10,
      nextSelector: 'a.next',
      fields: [
        { name: 'title', selector: 'h2' },
        { name: 'link', selector: 'a.more', attr: 'href', absoluteUrl: true },
        { name: 'tags', selector: '.tag', all: true },
        { name: 'id', attr: 'data-id' },
        { name: 'missing', selector: '.missing' },
      ],
    })
    expect(result.url).toBe('https://example.com/list?page=1')
    expect(result.title).toBe('List')
    expect(result.itemCount).toBe(2)
    expect(result.rows).toEqual([
      {
        title: 'Alpha Pro',
        link: 'https://example.com/item/1',
        tags: ['x', 'y'],
        id: 'a1',
        missing: null,
      },
      {
        title: 'Beta',
        link: 'https://other.example/item/2',
        tags: ['z'],
        id: 'b2',
        missing: null,
      },
    ])
    expect(result.nextHref).toBe('https://example.com/list?page=2')
    expect(result.nextExists).toBe(true)
    expect(result.nextDisabled).toBe(false)
  })

  it('limits rows and reports disabled next controls', () => {
    const limited = extract(`<!doctype html><body>
      <div class="card">one</div><div class="card">two</div>
      <button class="next" aria-disabled="true">Next</button>
    </body>`, {
      item: '.card',
      maxItems: 1,
      nextSelector: 'button.next',
      fields: [{ name: 'text' }],
    })
    expect(limited.rows).toEqual([{ text: 'one' }])
    expect(limited.itemCount).toBe(2)
    expect(limited.nextExists).toBe(true)
    expect(limited.nextDisabled).toBe(true)
    expect(limited.nextHref).toBeNull()
  })

  it('throws clear errors for invalid CSS selectors', () => {
    expect(() => extract(html, {
      item: '[[[',
      maxItems: 10,
      fields: [{ name: 'text' }],
    })).toThrow(/Invalid item selector/)
    expect(() => extract(html, {
      item: '.card',
      maxItems: 10,
      fields: [{ name: 'bad', selector: ':::' }],
    })).toThrow(/Invalid field selector/)
    expect(() => extract(html, {
      item: '.card',
      maxItems: 10,
      fields: [{ name: 'text' }],
      nextSelector: ':::',
    })).toThrow(/Invalid next selector/)
  })
})

describe('collect output', () => {
  const result: CollectResult = {
    url: 'https://example.com/list',
    title: 'List | Demo',
    columns: ['title', 'tags', 'note'],
    rows: [
      { title: 'A, "quoted"', tags: ['x', 'y'], note: 'line1\nline2' },
      { title: 'B', tags: [], note: null },
    ],
    pages: 2,
    failedPages: [{ page: 3, url: 'https://example.com/list?page=3', error: 'timeout' }],
    stopReason: 'template-done',
    startedAt: 1_700_000_000_000,
    elapsedMs: 1234,
  }

  it('infers formats from extensions', () => {
    expect(inferCollectFormat('out.csv')).toBe('csv')
    expect(inferCollectFormat('out.JSON')).toBe('json')
    expect(inferCollectFormat('out.jsonl')).toBe('jsonl')
    expect(inferCollectFormat('out.ndjson')).toBe('jsonl')
    expect(inferCollectFormat('out.md')).toBe('markdown')
    expect(inferCollectFormat('out.data')).toBe('csv')
  })

  it('renders CSV with escaping and array joining', () => {
    expect(renderCollectOutput('csv', result)).toBe(
      'title,tags,note\n'
      + '"A, ""quoted""",x; y,"line1\nline2"\n'
      + 'B,,\n',
    )
  })

  it('renders JSON, JSONL and Markdown', () => {
    const parsed = JSON.parse(renderCollectOutput('json', result)) as {
      source: string
      columns: string[]
      rows: unknown[]
      failedPages: unknown[]
    }
    expect(parsed.source).toBe('https://example.com/list')
    expect(parsed.columns).toEqual(['title', 'tags', 'note'])
    expect(parsed.rows).toEqual(result.rows)
    expect(parsed.failedPages).toHaveLength(1)

    const lines = renderCollectOutput('jsonl', result).trim().split('\n')
    expect(lines).toHaveLength(2)
    expect(JSON.parse(lines[0]!)).toEqual(result.rows[0])

    const markdown = renderCollectOutput('markdown', result)
    expect(markdown).toContain('# List | Demo')
    expect(markdown).toContain('| title | tags | note |')
    expect(markdown).toContain('| B |  |  |')
  })

  it('summarizes saved, unsaved and empty results compactly', () => {
    const saved = formatCollectSummary(result, {
      saved: { path: 'out/list.csv', format: 'csv', bytes: 2048 },
    })
    expect(saved).toContain('items: 2')
    expect(saved).toContain('saved: out/list.csv (csv, 2 rows, 2 KB)')
    expect(saved).toContain('failed_pages: 1 (page 3: timeout)')
    expect(saved).toContain('sample (first 2 of 2 rows):')
    expect(saved).not.toContain('more rows')

    const many: CollectResult = {
      ...result,
      rows: Array.from({ length: 25 }, (_, index) => ({ title: `row ${index}`, tags: [], note: null })),
      failedPages: [],
    }
    const unsaved = formatCollectSummary(many)
    expect(unsaved).toContain('sample (first 20 of 25 rows):')
    expect(unsaved).toContain('5 more rows; pass saveTo')
    expect(unsaved.split('\n').filter(line => line.startsWith('{"title"')).length).toBe(20)

    const fifteen: CollectResult = {
      ...result,
      rows: Array.from({ length: 15 }, (_, index) => ({ title: `hotel ${index}`, tags: [], note: null })),
      failedPages: [],
    }
    const savedSmall = formatCollectSummary(fifteen, {
      saved: { path: 'out/hotels.csv', format: 'csv', bytes: 512 },
    })
    expect(savedSmall).toContain('sample (first 15 of 15 rows):')
    expect(savedSmall).toContain('hotel 14')
    expect(savedSmall).not.toContain('more rows')

    const thirty: CollectResult = {
      ...result,
      rows: Array.from({ length: 30 }, (_, index) => ({ title: `row ${index}`, tags: [], note: null })),
      failedPages: [],
    }
    const savedLarge = formatCollectSummary(thirty, {
      saved: { path: 'out/hotels.csv', format: 'csv', bytes: 1024 },
    })
    expect(savedLarge).toContain('sample (first 3 of 30 rows):')
    expect(savedLarge).toContain('27 more rows in out/hotels.csv')

    const empty = formatCollectSummary({ ...result, rows: [], failedPages: [] })
    expect(empty).toContain('items: 0')
    expect(empty).toContain('no items matched')
  })
})
