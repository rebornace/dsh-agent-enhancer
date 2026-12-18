import { createServer, type Server } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { PlaywrightDriver } from '../src/host/browser-agent/playwright-driver.ts'
import { resolveBrowserExecutable } from '../src/host/browser-agent/launch.ts'

const hasSystemChromium = resolveBrowserExecutable('auto') !== null

function listPage(page: number): string {
  const cards: Record<number, Array<{ title: string; slug: string; tag: string }>> = {
    1: [
      { title: 'Alpha', slug: 'alpha', tag: 'new' },
      { title: 'Beta', slug: 'beta', tag: 'old' },
    ],
    2: [
      { title: 'Beta', slug: 'beta', tag: 'old' },
      { title: 'Gamma', slug: 'gamma', tag: 'new' },
    ],
    3: [
      { title: 'Delta', slug: 'delta', tag: 'sale' },
    ],
  }
  const items = (cards[page] ?? []).map(card => `
    <article class="card" data-slug="${card.slug}">
      <h2>${card.title}</h2>
      <a class="more" href="/item/${card.slug}">View</a>
      <span class="tag">${card.tag}</span>
    </article>`).join('')
  const next = page < 3
    ? `<a class="next" href="/list?page=${page + 1}">Next</a>`
    : ''
  return `<!doctype html><html><head><title>List ${page}</title></head><body>
    <main>
      <img src="/pixel.png" alt="">
      ${items}
      ${next}
    </main></body></html>`
}

function simplePage(title: string, first: string, last: string): string {
  const items = [first, last].map(text => `
    <article class="card"><h2>${text}</h2></article>`).join('')
  return `<!doctype html><html><head><title>${title}</title></head><body><main>${items}</main></body></html>`
}

const SCROLL_PAGE = `<!doctype html><html><head><title>Scroll</title></head><body>
  <main>
    <div id="items">
      <article class="card"><h2>S1</h2></article>
      <article class="card"><h2>S2</h2></article>
    </div>
    <div style="height:1400px"></div>
  </main>
  <script>
    var appended = 1;
    window.addEventListener('scroll', function () {
      if (window.innerHeight + window.scrollY < document.body.scrollHeight - 80) return;
      if (appended >= 3) return;
      appended += 1;
      var host = document.getElementById('items');
      for (var i = 1; i <= 2; i++) {
        var card = document.createElement('article');
        card.className = 'card';
        var title = document.createElement('h2');
        title.textContent = 'S' + ((appended - 1) * 2 + i);
        card.appendChild(title);
        host.appendChild(card);
      }
    });
  </script>
</body></html>`

interface Counts {
  pixel: number
  slowActive: number
  slowMaxActive: number
  flakyPage2: number
}

async function startServer(): Promise<{ server: Server; base: string; counts: Counts }> {
  const counts: Counts = { pixel: 0, slowActive: 0, slowMaxActive: 0, flakyPage2: 0 }
  const server = createServer((req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    if (url.pathname === '/pixel.png') {
      counts.pixel += 1
      res.setHeader('content-type', 'image/png')
      res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'))
      return
    }
    if (url.pathname === '/scroll') {
      res.setHeader('content-type', 'text/html; charset=utf-8')
      res.end(SCROLL_PAGE)
      return
    }
    if (url.pathname === '/list') {
      const page = Number(url.searchParams.get('page') ?? '1')
      res.setHeader('content-type', 'text/html; charset=utf-8')
      res.end(listPage(Number.isFinite(page) ? page : 1))
      return
    }
    if (url.pathname === '/slow') {
      const page = Number(url.searchParams.get('page') ?? '1')
      counts.slowActive += 1
      counts.slowMaxActive = Math.max(counts.slowMaxActive, counts.slowActive)
      setTimeout(() => {
        counts.slowActive -= 1
        res.setHeader('content-type', 'text/html; charset=utf-8')
        res.end(simplePage(`Slow ${page}`, `P${page}-A`, `P${page}-B`))
      }, 250)
      return
    }
    if (url.pathname === '/flaky') {
      const page = Number(url.searchParams.get('page') ?? '1')
      if (page === 2) {
        counts.flakyPage2 += 1
        if (counts.flakyPage2 === 1) {
          res.statusCode = 500
          res.end('temporary failure')
          return
        }
      }
      res.setHeader('content-type', 'text/html; charset=utf-8')
      res.end(simplePage(`Flaky ${page}`, `F${page}-A`, `F${page}-B`))
      return
    }
    res.statusCode = 404
    res.end('missing')
  })
  await new Promise<void>((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => resolve())
    server.on('error', reject)
  })
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('no listen address')
  return { server, base: `http://127.0.0.1:${address.port}`, counts }
}

const fields = [
  { name: 'title', selector: 'h2' },
  { name: 'link', selector: 'a.more', attr: 'href', absoluteUrl: true },
  { name: 'tag', selector: '.tag' },
  { name: 'slug', attr: 'data-slug' },
]

describe('PlaywrightDriver collect', () => {
  const dirs: string[] = []
  const servers: Server[] = []

  afterEach(async () => {
    while (servers.length > 0) {
      const server = servers.pop()
      if (server) await new Promise<void>(resolve => server.close(() => resolve()))
    }
    while (dirs.length > 0) {
      const dir = dirs.pop()
      if (dir) {
        try { rmSync(dir, { recursive: true, force: true }) } catch { /* ignore */ }
      }
    }
  })

  it.skipIf(!hasSystemChromium)('paginates by next link, dedupes rows and blocks images', async () => {
    const { server, base, counts } = await startServer()
    servers.push(server)
    const dir = mkdtempSync(join(tmpdir(), 'dsh-pw-collect-'))
    dirs.push(dir)
    const driver = new PlaywrightDriver({ profileDir: dir, headless: true })
    try {
      await driver.ensureReady()
      const result = await driver.collect({
        item: '.card',
        fields,
        url: `${base}/list?page=1`,
        nextSelector: 'a.next',
        maxPages: 5,
        maxItems: 50,
        waitMs: 1000,
        delayMs: 0,
      })
      expect(result.stopReason).toBe('no-next')
      expect(result.pages).toBe(3)
      expect(result.failedPages).toEqual([])
      expect(result.columns).toEqual(['title', 'link', 'tag', 'slug'])
      expect(result.rows).toEqual([
        { title: 'Alpha', link: `${base}/item/alpha`, tag: 'new', slug: 'alpha' },
        { title: 'Beta', link: `${base}/item/beta`, tag: 'old', slug: 'beta' },
        { title: 'Gamma', link: `${base}/item/gamma`, tag: 'new', slug: 'gamma' },
        { title: 'Delta', link: `${base}/item/delta`, tag: 'sale', slug: 'delta' },
      ])
      expect(result.tabId).toBeTypeOf('number')
      expect(result.elapsedMs).toBeGreaterThanOrEqual(0)
      expect(counts.pixel).toBe(0)
    } finally {
      await driver.dispose()
    }
  }, 120_000)

  it.skipIf(!hasSystemChromium)('walks a urlTemplate and stops at maxItems', async () => {
    const { server, base } = await startServer()
    servers.push(server)
    const dir = mkdtempSync(join(tmpdir(), 'dsh-pw-collect-template-'))
    dirs.push(dir)
    const driver = new PlaywrightDriver({ profileDir: dir, headless: true })
    try {
      await driver.ensureReady()
      const result = await driver.collect({
        item: '.card',
        fields,
        urlTemplate: `${base}/list?page={page}`,
        startPage: 1,
        maxPages: 5,
        maxItems: 3,
        waitMs: 1000,
        delayMs: 0,
        blockResources: false,
      })
      expect(result.stopReason).toBe('max-items')
      expect(result.pages).toBe(2)
      expect(result.rows.map(row => row.title)).toEqual(['Alpha', 'Beta', 'Gamma'])
      expect(result.url).toBe(`${base}/list?page=2`)
    } finally {
      await driver.dispose()
    }
  }, 120_000)

  it.skipIf(!hasSystemChromium)('fetches urlTemplate pages concurrently and merges in order', async () => {
    const { server, base, counts } = await startServer()
    servers.push(server)
    const dir = mkdtempSync(join(tmpdir(), 'dsh-pw-collect-concurrent-'))
    dirs.push(dir)
    const driver = new PlaywrightDriver({ profileDir: dir, headless: true })
    try {
      await driver.ensureReady()
      const result = await driver.collect({
        item: '.card',
        fields: [{ name: 'title', selector: 'h2' }],
        urlTemplate: `${base}/slow?page={page}`,
        startPage: 1,
        maxPages: 3,
        concurrency: 3,
        retries: 0,
        waitMs: 1000,
        delayMs: 0,
        blockResources: false,
      })
      expect(result.stopReason).toBe('template-done')
      expect(result.pages).toBe(3)
      expect(result.rows.map(row => row.title)).toEqual(['P1-A', 'P1-B', 'P2-A', 'P2-B', 'P3-A', 'P3-B'])
      expect(counts.slowMaxActive).toBeGreaterThanOrEqual(2)
      expect(result.failedPages).toEqual([])
    } finally {
      await driver.dispose()
    }
  }, 120_000)

  it.skipIf(!hasSystemChromium)('retries a failed page load once when retries is set', async () => {
    const { server, base, counts } = await startServer()
    servers.push(server)
    const dir = mkdtempSync(join(tmpdir(), 'dsh-pw-collect-retry-'))
    dirs.push(dir)
    const driver = new PlaywrightDriver({ profileDir: dir, headless: true })
    try {
      await driver.ensureReady()
      const result = await driver.collect({
        item: '.card',
        fields: [{ name: 'title', selector: 'h2' }],
        urlTemplate: `${base}/flaky?page={page}`,
        startPage: 1,
        maxPages: 2,
        concurrency: 1,
        retries: 1,
        waitMs: 1000,
        delayMs: 0,
        blockResources: false,
      })
      expect(result.stopReason).toBe('template-done')
      expect(result.pages).toBe(2)
      expect(result.rows.map(row => row.title)).toEqual(['F1-A', 'F1-B', 'F2-A', 'F2-B'])
      expect(result.failedPages).toEqual([])
      expect(counts.flakyPage2).toBe(2)
    } finally {
      await driver.dispose()
    }
  }, 120_000)

  it.skipIf(!hasSystemChromium)('collects newly appended items while scrolling an infinite list', async () => {
    const { server, base } = await startServer()
    servers.push(server)
    const dir = mkdtempSync(join(tmpdir(), 'dsh-pw-collect-scroll-'))
    dirs.push(dir)
    const driver = new PlaywrightDriver({ profileDir: dir, headless: true })
    try {
      await driver.ensureReady()
      const result = await driver.collect({
        item: '.card',
        fields: [{ name: 'title', selector: 'h2' }],
        url: `${base}/scroll`,
        scroll: true,
        maxPages: 6,
        maxItems: 50,
        waitMs: 600,
        delayMs: 0,
        blockResources: false,
      })
      expect(result.stopReason).toBe('scroll-settled')
      expect(result.rows.map(row => row.title)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5', 'S6'])
      expect(result.pages).toBeGreaterThanOrEqual(2)
      expect(result.pages).toBeLessThan(6)
    } finally {
      await driver.dispose()
    }
  }, 120_000)
})
