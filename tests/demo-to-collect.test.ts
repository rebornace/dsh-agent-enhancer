// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  COLLECT_DETECT_FUNCTION,
  convertDemoToCollect,
  planDemoToCollect,
  type CollectDetection,
} from '../src/host/browser-agent/demo-to-collect.ts'
import { CollectRecipeStore } from '../src/host/browser-agent/collect-recipes.ts'
import type { CollectRequest, CollectResult } from '../src/host/browser-agent/collect.ts'
import type { CollectRecipeConfig } from '../src/host/browser-agent/collect.ts'
import type { DemoStep } from '../src/host/browser-agent/demo.ts'

function step(partial: Partial<DemoStep> & { kind: DemoStep['kind'] }): DemoStep {
  return { at: 1, ...partial } as DemoStep
}

describe('planDemoToCollect', () => {
  it('maps a pure page-open flow to a collect plan', () => {
    const result = planDemoToCollect([
      step({ kind: 'navigate', url: 'https://example.com/list?city=xiamen' }),
    ])
    expect(result).toEqual({
      ok: true,
      plan: { url: 'https://example.com/list?city=xiamen' },
      notes: ['起点：https://example.com/list?city=xiamen'],
    })
  })

  it('maps a next-page click and a scroll key to pagination modes', () => {
    const next = planDemoToCollect([
      step({ kind: 'navigate', url: 'https://example.com/list' }),
      step({ kind: 'click', role: 'link', name: '下一页', selector: 'a.next', at: 2 }),
    ])
    expect(next.ok && next.plan).toEqual({
      url: 'https://example.com/list',
      nextSelector: 'a.next',
    })
    const scroll = planDemoToCollect([
      step({ kind: 'navigate', url: 'https://example.com/list' }),
      step({ kind: 'press', key: 'PageDown', selector: 'body', at: 2 }),
    ])
    expect(scroll.ok && scroll.plan).toEqual({
      url: 'https://example.com/list',
      scroll: true,
    })
  })

  it('names the step when a flow contains filters, forms, or other clicks', () => {
    const click = planDemoToCollect([
      step({ kind: 'navigate', url: 'https://example.com/list' }),
      step({ kind: 'click', role: 'button', name: '筛选', selector: 'button.filter', at: 2 }),
    ])
    expect(click.ok).toBe(false)
    if (!click.ok) expect(click.error).toContain('第 2 步')
    const fill = planDemoToCollect([
      step({ kind: 'navigate', url: 'https://example.com/list' }),
      step({ kind: 'fill', role: 'textbox', name: '关键词', selector: '#q', field: 'q', value: '酒店', masked: false, at: 2 }),
    ])
    expect(fill.ok).toBe(false)
    if (!fill.ok) expect(fill.error).toContain('表单')
  })

  it('rejects multi-page navigation and conflicting pagination modes', () => {
    const twoPages = planDemoToCollect([
      step({ kind: 'navigate', url: 'https://example.com/a' }),
      step({ kind: 'navigate', url: 'https://example.com/b', at: 2 }),
    ])
    expect(twoPages.ok).toBe(false)
    const both = planDemoToCollect([
      step({ kind: 'navigate', url: 'https://example.com/list' }),
      step({ kind: 'click', role: 'button', name: '加载更多', selector: '.more', at: 2 }),
      step({ kind: 'press', key: 'End', selector: 'body', at: 3 }),
    ])
    expect(both.ok).toBe(false)
  })
})

describe('convertDemoToCollect', () => {
  const steps: DemoStep[] = [
    step({ kind: 'navigate', url: 'https://example.com/list' }),
    step({ kind: 'click', role: 'link', name: '下一页', selector: 'a.next', at: 2 }),
  ]

  it('probes the page, previews one page, and saves a collection recipe', async () => {
    const store = new CollectRecipeStore(null)
    const requests: CollectRequest[] = []
    const detection: CollectDetection = {
      url: 'https://example.com/list',
      title: 'List',
      item: 'article.card',
      count: 12,
      fields: [
        { name: 'title', selector: 'h2' },
        { name: 'url', selector: 'a[href]', attr: 'href', absoluteUrl: true },
        { name: 'text' },
      ],
    }
    const result = await convertDemoToCollect({
      name: '酒店列表',
      steps,
      store,
      now: 1000,
      driver: {
        detectCollect: async () => detection,
        collect: async (request: CollectRequest): Promise<CollectResult> => {
          requests.push(request)
          return {
            url: 'https://example.com/list',
            title: 'List',
            columns: request.fields.map(field => field.name),
            rows: [{ title: '厦门酒店', url: 'https://example.com/h/1', text: '厦门酒店 ¥500' }],
            pages: 1,
            failedPages: [],
            stopReason: 'single-page',
            startedAt: 1,
            elapsedMs: 10,
          }
        },
      },
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.previewRows).toBe(1)
    expect(result.previewColumns).toEqual(['title', 'url', 'text'])
    const saved = store.get('酒店列表')
    expect(saved).toBeDefined()
    const config: CollectRecipeConfig = saved!.config
    expect(config).toMatchObject({
      item: 'article.card',
      url: 'https://example.com/list',
      nextSelector: 'a.next',
    })
    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({ maxPages: 1, maxItems: 5 })
    expect(saved!.lastRun).toMatchObject({ status: 'ok', rows: 1, pages: 1 })
  })

  it('does not save when detection returns no items or the preview is empty', async () => {
    const store = new CollectRecipeStore(null)
    const emptyDetection = await convertDemoToCollect({
      name: 'x',
      steps,
      store,
      driver: {
        detectCollect: async () => ({ url: 'https://example.com/list', title: '', item: '', count: 0, fields: [] }),
      },
    })
    expect(emptyDetection.ok).toBe(false)
    expect(store.list()).toHaveLength(0)
    const emptyPreview = await convertDemoToCollect({
      name: 'x',
      steps,
      store,
      driver: {
        detectCollect: async () => ({
          url: 'https://example.com/list',
          title: '',
          item: 'article.card',
          count: 3,
          fields: [{ name: 'text' }],
        }),
        collect: async (request: CollectRequest): Promise<CollectResult> => ({
          url: 'https://example.com/list',
          title: '',
          columns: request.fields.map(field => field.name),
          rows: [],
          pages: 1,
          failedPages: [],
          stopReason: 'empty',
          startedAt: 1,
          elapsedMs: 5,
        }),
      },
    })
    expect(emptyPreview.ok).toBe(false)
    expect(store.list()).toHaveLength(0)
  })
})

describe('COLLECT_DETECT_FUNCTION', () => {
  it('finds repeated cards and common fields in a rendered page', () => {
    document.body.innerHTML = `
      <main>
        <div class="results">
          ${[1, 2, 3, 4].map(n => `
            <article class="result-card">
              <h3 class="name">酒店 ${n}</h3>
              <a href="/hotel/${n}">查看 ${n}</a>
              <span class="price">¥${500 + n * 10}</span>
              <span class="score">4.${n}</span>
            </article>
          `).join('')}
        </div>
      </main>
    `
    const detect = new Function(`return (${COLLECT_DETECT_FUNCTION})()`) as () => {
      item: string
      count: number
      fields: Array<{ name: string; selector?: string; attr?: string }>
    }
    const result = detect()
    expect(result.item).toBeTruthy()
    expect(result.count).toBe(4)
    expect(result.fields.map(field => field.name)).toEqual(expect.arrayContaining(['title', 'url', 'price', 'score', 'text']))
    expect(document.querySelectorAll(result.item)).toHaveLength(4)
  })
})
