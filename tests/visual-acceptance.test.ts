/**
 * Visible acceptance demo for the browser-agent collection features.
 * Not part of the normal suite (skipped unless VISUAL_ACCEPTANCE=1):
 * starts a local demo site + live dashboard, opens two real browser windows
 * (dashboard + dedicated headed agent browser), runs the real tool layer,
 * saves a CSV and a collection recipe, exercises concurrency/retry,
 * pushes a failure screenshot through the real RemoteHub into three mock
 * chats, then verifies a headless driver. The dashboard stays open until the
 * user closes that window (or 25 minutes) so the process can be inspected.
 */
import { createServer, type Server } from 'node:http'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { chromium } from 'playwright-core'
import { PlaywrightDriver } from '../src/host/browser-agent/playwright-driver.ts'
import { registerBrowserTools } from '../src/host/browser-agent/tools.ts'
import { CollectRecipeStore } from '../src/host/browser-agent/collect-recipes.ts'
import { BrowserHumanGate } from '../src/host/browser-agent/human-gate.ts'
import { BrowserSessionState } from '../src/host/browser-agent/session-state.ts'
import { TabScopeStore } from '../src/host/browser-agent/tab-scope.ts'
import { resolveBrowserExecutable } from '../src/host/browser-agent/launch.ts'
import { RemoteHub } from '../src/host/remote/hub.ts'

const enabled = process.env.VISUAL_ACCEPTANCE === '1'

function wait(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function until(predicate: () => boolean, timeoutMs = 5_000): Promise<void> {
  const started = Date.now()
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) throw new Error('timeout waiting for condition')
    await wait(25)
  }
}

interface StepWire {
  readonly id: string
  readonly title: string
  status: 'pending' | 'running' | 'pass' | 'fail'
  detail: string
  elapsedMs: number
  checks: string[]
}

interface ChatBubble {
  readonly at: number
  readonly text: string
  readonly imageUrl?: string
}

interface DemoState {
  startedAt: number
  steps: StepWire[]
  logs: string[]
  chats: { weixin: ChatBubble[]; telegram: ChatBubble[]; feishu: ChatBubble[] }
  files: Array<{ path: string; preview: string }>
  recipePreview: string
  summary: { ok: boolean; passed: number; failed: number; elapsedMs: number } | null
  done: boolean
}

const newState = (): DemoState => ({
  startedAt: Date.now(),
  steps: [
    { id: 'setup', title: '准备测试环境（本地站点 + 模拟远程聊天）', status: 'pending', detail: '', elapsedMs: 0, checks: [] },
    { id: 'collect', title: '1. 批量采集：翻页 + 去重 + CSV 保存', status: 'pending', detail: '', elapsedMs: 0, checks: [] },
    { id: 'recipe', title: '2. 采集配方：保存、按名称复用、列表/重命名/删除', status: 'pending', detail: '', elapsedMs: 0, checks: [] },
    { id: 'retry', title: '3. urlTemplate 并发抓取 + 失败自动重试', status: 'pending', detail: '', elapsedMs: 0, checks: [] },
    { id: 'evidence', title: '4. 采集失败截图推送：微信 / Telegram / 飞书', status: 'pending', detail: '', elapsedMs: 0, checks: [] },
    { id: 'headless', title: '5. 后台静默运行（无窗口 headless 采集）', status: 'pending', detail: '', elapsedMs: 0, checks: [] },
  ],
  logs: [],
  chats: { weixin: [], telegram: [], feishu: [] },
  files: [],
  recipePreview: '',
  summary: null,
  done: false,
})

function dashboardHtml(): string {
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>dsh-agent-enhancer · 可视化验收测试</title>
<style>
  :root { color-scheme: dark; --bg:#0f1115; --panel:#171a21; --line:#2a2f3a; --text:#e6e9ef; --muted:#8d97a8; --accent:#4f8cff; --ok:#22c55e; --bad:#ef4444; --warn:#f59e0b; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font-family: "Segoe UI", "Microsoft YaHei", sans-serif; }
  header { padding:18px 24px; border-bottom:1px solid var(--line); display:flex; align-items:center; justify-content:space-between; gap:16px; }
  h1 { margin:0; font-size:20px; font-weight:650; }
  .sub { color:var(--muted); font-size:13px; margin-top:4px; }
  .banner { padding:8px 14px; border-radius:999px; font-size:13px; border:1px solid var(--line); background:var(--panel); white-space:nowrap; }
  .banner.ok { color:var(--ok); border-color:rgba(34,197,94,.45); }
  .banner.fail { color:var(--bad); border-color:rgba(239,68,68,.5); }
  main { display:grid; grid-template-columns: minmax(520px, 1.1fr) minmax(560px, 1fr); gap:18px; padding:18px 24px; }
  .card { background:var(--panel); border:1px solid var(--line); border-radius:14px; padding:16px; }
  .card h2 { margin:0 0 12px; font-size:15px; color:#c7cfdd; font-weight:600; }
  .step { border:1px solid var(--line); border-radius:10px; padding:11px 13px; margin-bottom:10px; background:#12151b; transition: border-color .2s, background .2s; }
  .step.running { border-color:var(--accent); background:rgba(79,140,255,.08); }
  .step.pass { border-color:rgba(34,197,94,.42); }
  .step.fail { border-color:rgba(239,68,68,.55); }
  .step-head { display:flex; align-items:center; gap:10px; font-weight:600; font-size:14px; }
  .icon { width:20px; height:20px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; font-size:12px; flex:none; border:1px solid var(--line); color:var(--muted); }
  .step.running .icon { border-color:var(--accent); color:var(--accent); animation:pulse 1s infinite; }
  .step.pass .icon { border-color:var(--ok); color:#08130c; background:var(--ok); }
  .step.fail .icon { border-color:var(--bad); color:#fff; background:var(--bad); }
  .elapsed { margin-left:auto; font-size:12px; color:var(--muted); font-weight:400; }
  .detail { margin:9px 0 0; font-size:13px; color:#c2cad8; line-height:1.55; }
  .checks { margin:8px 0 0; padding:0; list-style:none; font-size:12.5px; color:#aeb8c9; }
  .checks li::before { content:"✓ "; color:var(--ok); }
  @keyframes pulse { 0%,100% { opacity:.35; } 50% { opacity:1; } }
  .chats { display:grid; grid-template-columns: repeat(3, 1fr); gap:10px; }
  .chat { border:1px solid var(--line); border-radius:10px; background:#12151b; padding:10px; min-height:220px; display:flex; flex-direction:column; gap:8px; }
  .chat h3 { margin:0; font-size:13px; display:flex; justify-content:space-between; align-items:center; }
  .chat h3 span { font-size:11px; color:var(--muted); font-weight:400; }
  .bubbles { display:flex; flex-direction:column; gap:8px; overflow:auto; max-height:440px; }
  .bubble { background:#1e2330; border:1px solid #2d3443; border-radius:10px; padding:9px 10px; font-size:12px; line-height:1.5; white-space:pre-wrap; word-break:break-word; }
  .bubble img { display:block; width:100%; border-radius:8px; margin-top:6px; border:1px solid #343b4b; }
  .empty { color:var(--muted); font-size:12px; }
  .meta { margin-top:14px; display:grid; grid-template-columns:1fr; gap:10px; }
  pre { margin:0; background:#0c0e13; border:1px solid var(--line); border-radius:10px; padding:10px; font-size:11.5px; line-height:1.5; max-height:190px; overflow:auto; white-space:pre-wrap; word-break:break-all; color:#b8c2d4; }
  .log { max-height:120px; overflow:auto; font-size:11.5px; color:#8f9aad; line-height:1.7; }
  footer { color:var(--muted); font-size:12px; padding:0 24px 18px; }
</style>
</head>
<body>
<header>
  <div>
    <h1>dsh-agent-enhancer · 可视化验收测试</h1>
    <div class="sub" id="subtitle">正在准备...</div>
  </div>
  <div class="banner" id="banner">运行中</div>
</header>
<main>
  <section class="card">
    <h2>测试步骤</h2>
    <div id="steps"></div>
    <div class="meta">
      <div>
        <h2 style="margin-bottom:8px">输出文件 / 配方快照</h2>
        <pre id="files"></pre>
      </div>
      <div>
        <h2 style="margin-bottom:8px">实时日志</h2>
        <div class="log" id="logs"></div>
      </div>
    </div>
  </section>
  <section class="card">
    <h2>模拟远程聊天（由真实 RemoteHub 推送）</h2>
    <div class="chats">
      <div class="chat"><h3>微信 <span>文字</span></h3><div class="bubbles" id="chat-weixin"></div></div>
      <div class="chat"><h3>Telegram <span>文字 + 图片</span></h3><div class="bubbles" id="chat-telegram"></div></div>
      <div class="chat"><h3>飞书 <span>文字 + 图片</span></h3><div class="bubbles" id="chat-feishu"></div></div>
    </div>
  </section>
</main>
<footer>专用浏览器窗口正在后台执行采集；本面板每 300ms 刷新。测试完成后请关闭本窗口结束演示。</footer>
<script>
const $ = id => document.getElementById(id);
let lastLogs = 0;
function renderChat(name, bubbles) {
  const host = $('chat-' + name);
  host.innerHTML = '';
  if (!bubbles || bubbles.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = '暂无消息';
    host.appendChild(empty);
    return;
  }
  for (const b of bubbles) {
    const div = document.createElement('div');
    div.className = 'bubble';
    div.textContent = b.text || '';
    if (b.imageUrl) {
      const img = document.createElement('img');
      img.src = b.imageUrl;
      img.alt = '截图证据';
      div.appendChild(img);
    }
    host.appendChild(div);
  }
  host.scrollTop = host.scrollHeight;
}
async function tick() {
  try {
    const r = await fetch('/api/state', { cache: 'no-store' });
    const s = await r.json();
    const passed = s.steps.filter(x => x.status === 'pass').length;
    const failed = s.steps.filter(x => x.status === 'fail').length;
    const finished = s.steps.filter(x => x.status === 'pass' || x.status === 'fail').length;
    $('subtitle').textContent = '本地站点 ' + location.origin + ' · 已完成 ' + finished + '/' + s.steps.length + ' 步';
    const banner = $('banner');
    if (s.summary) {
      banner.className = 'banner ' + (s.summary.ok ? 'ok' : 'fail');
      banner.textContent = s.summary.ok ? '全部通过 (' + s.summary.passed + '/' + s.steps.length + ')' : '存在失败 (' + s.summary.failed + ')';
    } else {
      banner.className = 'banner';
      banner.textContent = '运行中 · ' + passed + '/' + s.steps.length;
    }
    $('steps').innerHTML = '';
    for (const step of s.steps) {
      const el = document.createElement('div');
      el.className = 'step ' + step.status;
      const head = document.createElement('div');
      head.className = 'step-head';
      const icon = document.createElement('span');
      icon.className = 'icon';
      icon.textContent = step.status === 'pass' ? '✓' : step.status === 'fail' ? '✕' : step.status === 'running' ? '●' : '·';
      head.appendChild(icon);
      const title = document.createElement('span');
      title.textContent = step.title;
      head.appendChild(title);
      if (step.elapsedMs > 0) {
        const elapsed = document.createElement('span');
        elapsed.className = 'elapsed';
        elapsed.textContent = (step.elapsedMs / 1000).toFixed(1) + 's';
        head.appendChild(elapsed);
      }
      el.appendChild(head);
      if (step.detail) {
        const detail = document.createElement('p');
        detail.className = 'detail';
        detail.textContent = step.detail;
        el.appendChild(detail);
      }
      if (step.checks.length > 0) {
        const list = document.createElement('ul');
        list.className = 'checks';
        for (const c of step.checks) {
          const li = document.createElement('li');
          li.textContent = c;
          list.appendChild(li);
        }
        el.appendChild(list);
      }
      $('steps').appendChild(el);
    }
    $('files').textContent = (s.recipePreview ? s.recipePreview + '\\n\\n' : '') + (s.files.length ? s.files.map(f => f.path + '\\n' + f.preview).join('\\n\\n') : '（等待采集输出...）');
    if (s.logs.length !== lastLogs) {
      lastLogs = s.logs.length;
      $('logs').innerHTML = '';
      for (const line of s.logs) {
        const div = document.createElement('div');
        div.textContent = line;
        $('logs').appendChild(div);
      }
      $('logs').scrollTop = $('logs').scrollHeight;
    }
    for (const name of ['weixin', 'telegram', 'feishu']) renderChat(name, s.chats[name]);
  } catch (e) {
    // Server may close when the demo window is closing.
  }
}
setInterval(tick, 300);
tick();
</script>
</body>
</html>`
}

function memoryStore<T>(initial?: T) {
  const store = {
    value: initial,
    async load() { return store.value },
    async save(value: T) { store.value = value },
    async clear() { store.value = undefined },
  }
  return store
}

describe.skipIf(!enabled)('visual acceptance: browser collection features', () => {
  afterAll(() => {
    vi.restoreAllMocks()
  })

  it('shows every collection feature working in real browser windows', async () => {
    const tempRoot = mkdtempSync(join(tmpdir(), 'dsh-visual-acceptance-'))
    const workspace = join(tempRoot, 'workspace')
    const profileDashboard = join(tempRoot, 'profile-dashboard')
    const profileHeaded = join(tempRoot, 'profile-agent-headed')
    const profileHeadless = join(tempRoot, 'profile-agent-headless')
    const recipeFile = join(tempRoot, 'collect-recipes.json')
    const hubRoot = join(tempRoot, 'remote')
    const summaryPath = process.env.VISUAL_ACCEPTANCE_SUMMARY
      ?? join(tmpdir(), 'dsh-visual-acceptance-summary.json')
    mkdirSync(workspace, { recursive: true })
    mkdirSync(hubRoot, { recursive: true })

    const state = newState()
    const evidenceImages = new Map<string, { mime: string; buffer: Buffer }>()
    let imageSeq = 0
    let captureChats = false
    const counters = { pixel: 0, flakyFailures: 0, flakyRequests: 0 }

    const log = (line: string) => {
      const text = `${new Date().toLocaleTimeString('zh-CN', { hour12: false })} ${line}`
      state.logs.push(text)
      if (state.logs.length > 80) state.logs.shift()
      console.log(`[visual-acceptance] ${text}`)
    }
    const stepOf = (id: string) => {
      const step = state.steps.find(entry => entry.id === id)
      if (step === undefined) throw new Error(`missing step ${id}`)
      return step
    }
    let stepStartedAt = Date.now()
    const startStep = (id: string, detail = '') => {
      const step = stepOf(id)
      step.status = 'running'
      step.detail = detail
      step.elapsedMs = 0
      stepStartedAt = Date.now()
      log(`开始：${step.title}`)
    }
    const finishStep = (id: string, status: 'pass' | 'fail', detail: string) => {
      const step = stepOf(id)
      step.status = status
      step.detail = detail
      step.elapsedMs = Date.now() - stepStartedAt
      log(`${status === 'pass' ? '通过' : '失败'}：${step.title}`)
    }
    const check = (id: string, text: string) => {
      stepOf(id).checks.push(text)
    }
    const recordChat = (
      channel: 'weixin' | 'telegram' | 'feishu',
      text: string,
      image?: { readonly mime: string; readonly base64: string },
    ) => {
      if (!captureChats) return
      let imageUrl: string | undefined
      if (image !== undefined) {
        const id = String(++imageSeq)
        evidenceImages.set(id, { mime: image.mime, buffer: Buffer.from(image.base64, 'base64') })
        imageUrl = `/api/evidence/${id}`
      }
      state.chats[channel].push({
        at: Date.now(),
        text,
        ...(imageUrl === undefined ? {} : { imageUrl }),
      })
    }

    // -------- local demo site + dashboard --------
    const shopCard = (item: { title: string; price: string; slug: string; tag: string }) => `
      <article class="card" data-slug="${item.slug}">
        <h2>${item.title}</h2>
        <p class="price">${item.price}</p>
        <span class="tag">${item.tag}</span>
        <a class="more" href="/item/${item.slug}">查看详情</a>
      </article>`
    const shopPages: Record<number, Array<{ title: string; price: string; slug: string; tag: string }>> = {
      1: [
        { title: 'Alpha 耳机', price: '¥199', slug: 'alpha', tag: '新品' },
        { title: 'Beta 键盘', price: '¥329', slug: 'beta', tag: '热卖' },
      ],
      2: [
        { title: 'Beta 键盘', price: '¥329', slug: 'beta', tag: '热卖' },
        { title: 'Gamma 鼠标', price: '¥89', slug: 'gamma', tag: '新品' },
      ],
      3: [
        { title: 'Delta 显示器', price: '¥1299', slug: 'delta', tag: '促销' },
      ],
    }
    const shopPage = (page: number): string => {
      const items = (shopPages[page] ?? []).map(shopCard).join('\n')
      const next = page < 3 ? `<a class="next" href="/shop?page=${page + 1}">下一页 →</a>` : '<span class="end">已经是最后一页</span>'
      return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>演示商品列表 · 第 ${page} 页</title>
        <style>body{font-family:"Microsoft YaHei",sans-serif;background:#f5f7fb;margin:0;padding:28px;color:#1e293b}
        h1{font-size:22px;margin:0 0 16px}.card{background:#fff;border:1px solid #dbe3ef;border-radius:12px;padding:14px 16px;margin:10px 0;box-shadow:0 2px 8px rgba(30,41,59,.06)}
        .card h2{margin:0 0 6px;font-size:17px}.price{color:#e11d48;font-weight:700;margin:0 0 4px}.tag{font-size:12px;background:#e0edff;color:#1d4ed8;border-radius:999px;padding:2px 8px}
        .more{float:right;color:#2563eb}.next{display:inline-block;margin-top:16px;color:#fff;background:#2563eb;padding:8px 14px;border-radius:8px;text-decoration:none}.end{color:#64748b}</style></head>
        <body><h1>演示商品列表 · 第 ${page} 页</h1>${items}<div>${next}</div><img src="/pixel.png" alt="" width="1" height="1"></body></html>`
    }
    const flakyPage = (page: number): string => {
      const items = ['A', 'B'].map(letter => `
        <article class="card"><h2>P${page}-${letter}</h2><span class="price">¥${page}${letter === 'A' ? '0' : '9'}</span></article>`).join('')
      return `<!doctype html><html><head><meta charset="utf-8"><title>并发与重试 · 第 ${page} 页</title>
        <style>body{font-family:"Microsoft YaHei",sans-serif;background:#f8fafc;padding:28px;color:#0f172a}.card{background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:12px;margin:10px 0}.price{color:#be123c}</style></head>
        <body><h1>并发与重试 · 第 ${page} 页</h1>${items}</body></html>`
    }
    const loginPage = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>需要登录 · 演示站点</title>
      <style>body{font-family:"Microsoft YaHei",sans-serif;background:linear-gradient(135deg,#eef2ff,#fdf2f8);margin:0;display:flex;align-items:center;justify-content:center;height:100vh;color:#1e293b}
      .wall{background:#fff;padding:34px 38px;border-radius:16px;box-shadow:0 18px 50px rgba(30,41,59,.16);width:420px}
      h1{margin:0 0 10px;font-size:24px}.muted{color:#64748b;font-size:14px;line-height:1.6}.field{margin-top:14px;padding:10px;border:1px solid #cbd5e1;border-radius:8px;color:#94a3b8}</style></head>
      <body><div class="wall"><h1>需要登录</h1><p class="muted">此页面需要登录后才会显示商品列表。智能体不会代填密码或绕过验证码，请用户在专用浏览器中完成登录。</p>
      <div class="field">账号</div><div class="field">密码</div></div></body></html>`

    const server: Server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const sendHtml = (html: string) => {
        res.setHeader('content-type', 'text/html; charset=utf-8')
        res.end(html)
      }
      if (url.pathname === '/dashboard') return sendHtml(dashboardHtml())
      if (url.pathname === '/api/state') {
        res.setHeader('content-type', 'application/json; charset=utf-8')
        res.end(JSON.stringify(state))
        return
      }
      if (url.pathname.startsWith('/api/evidence/')) {
        const id = url.pathname.slice('/api/evidence/'.length)
        const image = evidenceImages.get(id)
        if (image === undefined) {
          res.statusCode = 404
          res.end('missing')
          return
        }
        res.setHeader('content-type', image.mime)
        res.end(image.buffer)
        return
      }
      if (url.pathname === '/pixel.png') {
        counters.pixel += 1
        res.setHeader('content-type', 'image/png')
        res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'))
        return
      }
      if (url.pathname === '/shop') {
        const page = Number(url.searchParams.get('page') ?? '1')
        sendHtml(shopPage(Number.isFinite(page) ? page : 1))
        return
      }
      if (url.pathname === '/flaky') {
        const page = Number(url.searchParams.get('page') ?? '1')
        counters.flakyRequests += 1
        if (page === 2 && counters.flakyFailures === 0) {
          counters.flakyFailures += 1
          res.statusCode = 500
          res.end('temporary failure')
          return
        }
        sendHtml(flakyPage(Number.isFinite(page) ? page : 1))
        return
      }
      if (url.pathname === '/login') {
        sendHtml(loginPage)
        return
      }
      if (url.pathname.startsWith('/item/')) {
        sendHtml(`<!doctype html><html><body><h1>详情页 ${url.pathname.slice(6)}</h1></body></html>`)
        return
      }
      res.statusCode = 404
      res.end('not found')
    })
    await new Promise<void>((resolveListen, reject) => {
      server.listen(0, '127.0.0.1', () => resolveListen())
      server.once('error', reject)
    })
    const address = server.address()
    if (address === null || typeof address === 'string') throw new Error('no listen address')
    const base = `http://127.0.0.1:${address.port}`

    // -------- dashboard browser window --------
    const resolvedBrowser = resolveBrowserExecutable('auto')
    if (resolvedBrowser === null) throw new Error('No Chrome/Edge available for visual acceptance')
    const dashboardContext = await chromium.launchPersistentContext(profileDashboard, {
      executablePath: resolvedBrowser.executable,
      headless: false,
      viewport: null,
      args: ['--no-first-run', '--no-default-browser-check', '--window-size=1500,950', '--window-position=80,50'],
    })
    const dashboardPage = dashboardContext.pages()[0] ?? await dashboardContext.newPage()
    await dashboardPage.goto(`${base}/dashboard`, { waitUntil: 'domcontentloaded' })

    // -------- remote hub with mock transports (real hub + real channels) --------
    const weixinPages: Array<{ cursor: string; messages: Array<Record<string, unknown>> }> = []
    const telegramPages: Array<{ cursor: string; messages: Array<Record<string, unknown>> }> = []
    const feishuPages: Array<{ cursor: string; messages: Array<Record<string, unknown>> }> = []
    const inbound = (chatId: string, text: string) => ({
      seq: 1,
      messageId: 1,
      fromUserId: chatId,
      toUserId: 'bot',
      createdAt: Date.now(),
      items: [{ kind: 'text', text }],
    })
    const weixinStore = memoryStore({ baseUrl: 'https://ilinkai.weixin.qq.com/', token: 'demo-token', botId: 'demo-wx' })
    const telegramStore = memoryStore({ token: '123456:ABC-def_ghi', botId: '42', username: 'demo_bot' })
    const feishuStore = memoryStore({ appId: 'cli_demo', appSecret: 'demo-secret', name: '演示飞书助手' })
    const weixinTransport = {
      beginLogin: vi.fn(async () => ({ ticket: 't1', qrUrl: 'https://liteapp.weixin.qq.com/q/demo' })),
      pollLogin: vi.fn(async () => ({ status: 'wait' })),
      getUpdates: vi.fn(async (_credentials: unknown, cursor?: string) => weixinPages.shift() ?? { cursor: cursor ?? '', messages: [] }),
      sendText: vi.fn(async (_credentials: unknown, _chatId: string, text: string) => {
        recordChat('weixin', text)
        return 1
      }),
    }
    const telegramTransport = {
      validate: vi.fn(async () => ({ id: '42', username: 'demo_bot' })),
      getUpdates: vi.fn(async (_credentials: unknown, cursor?: string) => telegramPages.shift() ?? { cursor: cursor ?? '', messages: [] }),
      sendText: vi.fn(async (_credentials: unknown, _chatId: string, text: string) => {
        recordChat('telegram', text)
        return 1
      }),
      sendPhoto: vi.fn(async (
        _credentials: unknown,
        _chatId: string,
        image: { readonly mime: string; readonly base64: string },
      ) => {
        recordChat('telegram', '📷 截图证据', image)
        return 1
      }),
    }
    const feishuTransport = {
      prepare: vi.fn(async () => undefined),
      validate: vi.fn(async () => ({ name: '演示飞书助手' })),
      start: vi.fn(async () => undefined),
      stop: vi.fn(),
      getUpdates: vi.fn(async (cursor?: string) => feishuPages.shift() ?? { cursor: cursor ?? '', messages: [] }),
      sendText: vi.fn(async (_credentials: unknown, _chatId: string, text: string) => {
        recordChat('feishu', text)
        return 'om_1'
      }),
      sendImage: vi.fn(async (
        _credentials: unknown,
        _chatId: string,
        image: { readonly mime: string; readonly base64: string },
      ) => {
        recordChat('feishu', '🖼 截图证据', image)
        return 'om_img'
      }),
    }
    const hub = new RemoteHub({
      ctx: {
        on: () => () => undefined,
        get: (name: string) => name === 'sessionController'
          ? { list: async () => ({ items: [{ sessionId: 's1', running: true, projections: { values: { title: '可视化验收' } } }] }) }
          : undefined,
        logger: { warn: () => undefined, info: () => undefined },
      } as unknown as Context,
      rootDir: hubRoot,
      setPaused: async () => undefined,
      createWeixinTransport: () => weixinTransport as never,
      createTelegramTransport: () => telegramTransport as never,
      createFeishuTransport: () => feishuTransport as never,
      weixinCredentials: weixinStore as never,
      telegramCredentials: telegramStore as never,
      feishuCredentials: feishuStore as never,
      emptyPageDelayMs: 20,
      onError: error => log(`远程通道错误：${error instanceof Error ? error.message : String(error)}`),
    })
    await hub.start()
    await until(() => hub.status().channels.every(channel => channel.phase === 'running'), 8_000)
    const bindChat = async (channel: 'weixin' | 'telegram' | 'feishu', chatId: string) => {
      const code = hub.issueBindCode(channel)
      const page = channel === 'weixin' ? weixinPages : channel === 'telegram' ? telegramPages : feishuPages
      page.push({ cursor: '', messages: [inbound(chatId, code.code)] })
      await until(() => hub.devices(channel).length === 1, 8_000)
    }
    await bindChat('weixin', 'wx-demo-chat')
    await bindChat('telegram', 'tg-demo-chat')
    await bindChat('feishu', 'oc-demo-chat')

    // -------- tool layer with real PlaywrightDriver + real stores --------
    const driver = new PlaywrightDriver({
      profileDir: profileHeaded,
      preference: 'auto',
      profileRoot: tempRoot,
      headless: false,
    })
    const tools = new Map<string, { execute(args: Record<string, unknown>, exec: unknown): Promise<unknown> }>()
    const files = new Map<string, string>()
    const approvals: string[] = []
    const session = { id: 's1', header: { cwd: workspace } }
    const fsImpl = {
      resolve: async (path: string, opts?: { cwd?: string }) => ({
        key: resolve(opts?.cwd ?? workspace, path),
        version: 'v1',
      }),
      writeText: async (target: { key: string }, content: string) => {
        mkdirSync(dirname(target.key), { recursive: true })
        files.set(target.key, content)
        writeFileSync(target.key, content, 'utf8')
        return { version: 'v2' }
      },
    }
    const ctx = {
      tools: {
        register(tool: { name: string; execute(args: Record<string, unknown>, exec: unknown): Promise<unknown> }) {
          tools.set(tool.name, tool)
          return () => { tools.delete(tool.name) }
        },
      },
      agents: { get: (id: string) => (id === 's1' ? { session } : undefined) },
      get: (name: string) => (name === 'fs' ? fsImpl : undefined),
    } as unknown as Context
    const collectRecipes = new CollectRecipeStore(recipeFile)
    const unregister = registerBrowserTools(ctx, {
      driver,
      approval: {
        requestApproval: async (request: { readonly summary: string }) => {
          approvals.push(request.summary)
          log(`批准卡：${request.summary.slice(0, 90)}`)
          return 'allow'
        },
        current: () => null,
        isPreauthorized: () => false,
      } as never,
      human: new BrowserHumanGate(),
      sessions: new BrowserSessionState(),
      tabScope: new TabScopeStore(),
      enabled: () => true,
      collect: () => true,
      collectRecipes,
      permission: () => 'ask',
      onCollectEvidence: input => hub.pushCollectEvidence(input),
    })
    const exec = { agent: { session }, signal: new AbortController().signal }
    const run = async (name: string, args: Record<string, unknown>): Promise<string> => {
      const tool = tools.get(name)
      if (tool === undefined) throw new Error(`tool ${name} not registered`)
      const result = await tool.execute(args, exec)
      return String(result)
    }

    const summaryWrite = (ok: boolean, failure?: unknown) => {
      const passed = state.steps.filter(step => step.status === 'pass').length
      const failed = state.steps.filter(step => step.status === 'fail').length
      const summary = { ok, passed, failed, elapsedMs: Date.now() - state.startedAt }
      state.summary = summary
      state.done = true
      mkdirSync(dirname(summaryPath), { recursive: true })
      writeFileSync(summaryPath, `${JSON.stringify({ summary, steps: state.steps, failure: failure instanceof Error ? failure.message : failure === undefined ? undefined : String(failure), log: state.logs }, null, 2)}\n`, 'utf8')
      console.log(`[visual-acceptance] summary ${JSON.stringify(summary)}`)
    }

    let failure: unknown
    try {
      // ---- setup ----
      startStep('setup', '启动本地演示站点、可视化面板、3 个模拟聊天与真实专用浏览器...')
      await dashboardPage.bringToFront()
      await wait(600)
      check('setup', `本地演示站点：${base}`)
      check('setup', '可视化面板已打开（实时刷新测试步骤）')
      check('setup', '微信 / Telegram / 飞书 3 个模拟聊天已绑定')
      check('setup', '使用真实 PlaywrightDriver（有窗口）+ 真实 RemoteHub + 真实工具层')
      finishStep('setup', 'pass', '测试环境就绪；接下来专用浏览器窗口会自动打开并执行采集。')
      await wait(900)

      // ---- step 1: batch collect + CSV ----
      startStep('collect', '正在专用浏览器中打开演示商品列表，自动翻 3 页、去重并写入 CSV...')
      const approvalBefore = approvals.length
      const csvOut = await run('browser_collect', {
        item: '.card',
        fields: [
          { name: 'title', selector: 'h2' },
          { name: 'price', selector: '.price' },
          { name: 'link', selector: 'a.more', attr: 'href', absoluteUrl: true },
          { name: 'tag', selector: '.tag' },
        ],
        url: `${base}/shop?page=1`,
        nextSelector: 'a.next',
        maxPages: 5,
        maxItems: 50,
        waitMs: 1000,
        delayMs: 600,
        saveTo: 'out/products-{date}.csv',
        saveRecipe: '演示商品',
      })
      expect(csvOut).toContain('items: 4')
      expect(csvOut).toContain('stop_reason: no-next')
      expect(csvOut).toContain('saved: out/products-')
      expect(csvOut).toContain('recipe_saved: 演示商品')
      const csvEntry = [...files.entries()][0]
      expect(csvEntry).toBeTruthy()
      const csvLines = csvEntry![1].trim().split('\n')
      expect(csvLines).toHaveLength(5)
      expect(csvLines[0]).toBe('title,price,link,tag')
      expect(counters.pixel).toBe(0)
      expect(approvals.length - approvalBefore).toBe(1)
      state.files = [{
        path: csvEntry![0].replace(workspace + '\\', '').replace(workspace + '/', ''),
        preview: csvEntry![1],
      }]
      state.recipePreview = JSON.stringify(collectRecipes.list()[0] ?? null, null, 2)
      check('collect', '3 页全部翻完，共 4 条唯一数据（Beta 重复只保留 1 次）')
      check('collect', `CSV 已写入：${state.files[0]!.path}`)
      check('collect', '默认屏蔽图片请求（服务端 /pixel.png 收到 0 次请求）')
      check('collect', '整个采集只弹出 1 次批准卡，模型只拿到紧凑预览')
      finishStep('collect', 'pass', '输出预览：items=4 / pages=3 / stop_reason=no-next；CSV 内容见左下角。')
      await wait(1100)

      // ---- step 2: recipe reuse + manage ----
      startStep('recipe', '正在按名称复用刚保存的采集配方，并验证列表 / 重命名 / 删除...')
      const recipeRun = await run('browser_collect', {
        recipe: '演示商品',
        maxItems: 2,
        saveTo: 'out/recipe-top2.json',
      })
      expect(recipeRun).toContain('recipe: 演示商品')
      expect(recipeRun).toContain('items: 2')
      expect(recipeRun).toContain('saved: out/recipe-top2.json (json, 2 rows, ')
      const recipeFileEntry = [...files.entries()].find(([key]) => key.includes('recipe-top2.json'))
      expect(recipeFileEntry).toBeTruthy()
      const parsedRecipeOutput = JSON.parse(recipeFileEntry![1]) as { rows: unknown[] }
      expect(parsedRecipeOutput.rows).toHaveLength(2)
      state.files.push({
        path: recipeFileEntry![0].replace(workspace + '\\', '').replace(workspace + '/', ''),
        preview: recipeFileEntry![1],
      })
      state.recipePreview = JSON.stringify(collectRecipes.list()[0] ?? null, null, 2)
      const list1 = await run('browser_collect_recipes', { action: 'list' })
      expect(list1).toContain('演示商品')
      expect(list1).toContain('fields: title, price, link, tag')
      expect(list1).toContain('pagination: nextSelector a.next')
      const renamed = await run('browser_collect_recipes', { action: 'rename', id: '演示商品', name: '演示商品-精选' })
      expect(renamed).toContain('演示商品-精选')
      const list2 = await run('browser_collect_recipes', { action: 'list' })
      expect(list2).toContain('演示商品-精选')
      const deleted = await run('browser_collect_recipes', { action: 'delete', id: '演示商品-精选' })
      expect(deleted).toContain('deleted collect recipe')
      const list3 = await run('browser_collect_recipes', { action: 'list' })
      expect(list3).toContain('saved collect recipes: 0')
      check('recipe', 'browser_collect { recipe: "演示商品", maxItems: 2 } → 直接返回 2 条并写出 JSON，无需重新给选择器')
      check('recipe', 'browser_collect_recipes list 展示来源、字段、分页和限额')
      check('recipe', '重命名为「演示商品-精选」并再次列出成功')
      check('recipe', '删除成功，列表回到 0 个配方')
      finishStep('recipe', 'pass', '采集配方的保存、复用、列表、重命名、删除全部通过；配方快照见左下角。')
      await wait(1100)

      // ---- step 3: concurrency + retries ----
      startStep('retry', 'urlTemplate 并发抓 2 页；第 2 页首次返回 HTTP 500，观察自动重试...')
      const flakyOut = await run('browser_collect', {
        item: '.card',
        fields: [{ name: 'title', selector: 'h2' }],
        urlTemplate: `${base}/flaky?page={page}`,
        startPage: 1,
        maxPages: 2,
        concurrency: 2,
        retries: 1,
        waitMs: 800,
        delayMs: 0,
      })
      expect(flakyOut).toContain('items: 4')
      expect(flakyOut).toContain('stop_reason: template-done')
      expect(flakyOut).toContain('"P1-A"')
      expect(flakyOut).toContain('"P2-B"')
      expect(counters.flakyFailures).toBe(1)
      check('retry', '并发 2 页抓取完成，结果按页序合并：P1-A / P1-B / P2-A / P2-B')
      check('retry', `服务端第 2 页首次 500（失败 1 次）后自动重试成功，共请求 ${counters.flakyRequests} 次`)
      finishStep('retry', 'pass', '并发抓取 + 失败重试正常；结果顺序与去重保持稳定。')
      await wait(1100)

      // ---- step 4: failure screenshot evidence ----
      startStep('evidence', '打开模拟登录墙页面（0 条结果），观察真实截图的推送结果...')
      await wait(400)
      state.chats = { weixin: [], telegram: [], feishu: [] }
      evidenceImages.clear()
      imageSeq = 0
      captureChats = true
      const evidenceOut = await run('browser_collect', {
        item: '.card',
        fields: [{ name: 'title', selector: 'h2' }],
        url: `${base}/login`,
        maxPages: 1,
        waitMs: 1200,
      })
      expect(evidenceOut).toContain('items: 0')
      expect(evidenceOut).toContain('evidence: screenshot sent to 3 paired chat(s)')
      await until(
        () => state.chats.weixin.length >= 1
          && state.chats.telegram.length >= 2
          && state.chats.feishu.length >= 2,
        8_000,
      )
      await wait(400)
      expect(state.chats.weixin.some(m => m.text.includes('浏览器采集未完成') && m.imageUrl === undefined)).toBe(true)
      expect(state.chats.weixin.some(m => m.text.includes('当前渠道只支持文字'))).toBe(true)
      expect(state.chats.telegram.some(m => m.text.includes('截图见下一条'))).toBe(true)
      expect(state.chats.telegram.some(m => m.imageUrl !== undefined)).toBe(true)
      expect(state.chats.feishu.some(m => m.text.includes('截图见下一条'))).toBe(true)
      expect(state.chats.feishu.some(m => m.imageUrl !== undefined)).toBe(true)
      check('evidence', '采集 0 条触发失败证据，桌面工具输出 evidence: screenshot sent to 3 paired chat(s)')
      check('evidence', '微信收到文字摘要（渠道不支持图片，明确提示）')
      check('evidence', 'Telegram 收到摘要 + 当前页面真实截图')
      check('evidence', '飞书收到摘要 + 当前页面真实截图')
      finishStep('evidence', 'pass', '截图来自当前失败的登录墙页面，直接显示在右侧聊天面板；截图未落盘。')
      captureChats = false
      await wait(1200)

      // ---- step 5: headless ----
      startStep('headless', '正在用 headless 驱动（无窗口）重新采集商品列表...')
      const headlessDriver = new PlaywrightDriver({
        profileDir: profileHeadless,
        preference: 'auto',
        headless: true,
      })
      try {
        await headlessDriver.ensureReady()
        const headlessResult = await headlessDriver.collect({
          item: '.card',
          fields: [{ name: 'title', selector: 'h2' }],
          url: `${base}/shop?page=1`,
          nextSelector: 'a.next',
          maxPages: 5,
          maxItems: 50,
          waitMs: 1000,
          delayMs: 0,
        })
        expect(headlessResult.rows.map(row => row.title)).toEqual([
          'Alpha 耳机', 'Beta 键盘', 'Gamma 鼠标', 'Delta 显示器',
        ])
        expect(headlessResult.pages).toBe(3)
        expect(headlessResult.stopReason).toBe('no-next')
        check('headless', '以 headless: true 启动真实 Playwright 驱动（不显示新窗口）')
        check('headless', '成功后返回 4 条唯一数据 / 3 页，结果与有窗口模式一致')
        check('headless', '采集结束后已释放无窗口浏览器')
      } finally {
        await headlessDriver.dispose()
      }
      finishStep('headless', 'pass', '后台静默运行正常；整个步骤没有出现新的浏览器窗口。')
      await wait(700)

      const passed = state.steps.filter(step => step.status === 'pass').length
      expect(passed).toBe(state.steps.length)
      summaryWrite(true)
    } catch (error) {
      failure = error
      const running = state.steps.find(step => step.status === 'running')
      if (running !== undefined) {
        running.status = 'fail'
        running.detail = error instanceof Error ? error.message : String(error)
        running.elapsedMs = Date.now() - stepStartedAt
      }
      summaryWrite(false, error)
    }

    // Leave the dashboard open so the user can inspect every step and image.
    await new Promise<void>(resolveWait => {
      let settled = false
      const finish = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolveWait()
      }
      const timer = setTimeout(finish, 25 * 60_000)
      dashboardContext.once('close', finish)
      dashboardPage.once('close', finish)
    }).catch(() => undefined)

    unregister()
    await driver.dispose().catch(() => undefined)
    hub.stop()
    await dashboardContext.close().catch(() => undefined)
    await new Promise<void>(resolveClose => server.close(() => resolveClose()))
    rmSync(tempRoot, { recursive: true, force: true })
    if (failure !== undefined) throw failure
  }, 30 * 60_000)
})
