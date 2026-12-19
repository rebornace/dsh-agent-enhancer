/**
 * Playwright-core driver for Desktop Browser Agent (sole shipping path).
 */

import { existsSync, mkdirSync } from 'node:fs'
import type { BrowserContext, Page } from 'playwright-core'
import type {
  BrowserActResult,
  BrowserDriver,
  BrowserDriverStatus,
  EmulateResult,
} from './driver.ts'
import {
  BROWSER_AGENT_PROFILE_SLOTS,
  browserAgentProfileDirFor,
  browserAgentProfileSlotDir,
  playwrightChannelOrder,
  playwrightChannelSatisfiesPreference,
  resolveBrowserExecutable,
  stopAgentBrowserProcesses,
  type BrowserPreference,
  type PlaywrightChannel,
} from './launch.ts'
import type {
  ExtractBody,
  SnapshotBody,
  StatusBody,
  TabListBody,
} from './protocol.ts'
import {
  capturePlaywrightSnapshot,
  PLAYWRIGHT_DRIVER_VERSION,
  PLAYWRIGHT_REF_ATTR,
  type PlaywrightRefRecord,
} from './playwright-snapshot.ts'
import {
  attachDemoTab,
  DEMO_RECORDER_SOURCE,
  DEMO_STOP_SOURCE,
  mergeDemoSteps,
  pushDemoStep,
  sanitizeDemoSteps,
  type DemoStep,
  type DemoStepSite,
} from './demo.ts'
import { CaptureBuffer, redactText, redactUrl, type CaptureEntry, type CaptureKind } from './capture.ts'
import { pathsDiffer } from './auto-nav.ts'
import {
  COLLECT_DEFAULT_DELAY_MS,
  COLLECT_DEFAULT_MAX_ITEMS,
  COLLECT_DEFAULT_MAX_PAGES,
  COLLECT_DEFAULT_RETRIES,
  COLLECT_DEFAULT_WAIT_MS,
  COLLECT_ABSOLUTE_MAX_ITEMS,
  COLLECT_ABSOLUTE_MAX_PAGES,
  COLLECT_MAX_CONCURRENCY,
  COLLECT_MAX_DELAY_MS,
  COLLECT_MAX_RETRIES,
  COLLECT_MAX_WAIT_MS,
  collectPageExpression,
  type CollectFailedPage,
  type CollectPagePayload,
  type CollectPageSnapshot,
  type CollectRequest,
  type CollectResult,
  type CollectStopReason,
  type CollectValue,
} from './collect.ts'
import { TabRegistry } from './tab-registry.ts'
import { clampThumbnailClip, keepThumbnail } from './approval-thumbnail.ts'
import { samePage } from './demo-replay.ts'
import {
  COLLECT_DETECT_FUNCTION,
  type CollectDetection,
} from './demo-to-collect.ts'

type PlaywrightModule = typeof import('playwright-core')

let playwrightModule: PlaywrightModule | null = null

/**
 * Load playwright-core on first launch rather than at plugin import.
 * A static import made every Desktop boot pay ~350 ms of module evaluation,
 * even with the browser feature switched off. See
 * docs/architecture/browser-agent-browse-parity.md (D6).
 */
async function loadPlaywright(): Promise<PlaywrightModule> {
  playwrightModule ??= await import('playwright-core')
  return playwrightModule
}

/**
 * Chromium flags for the dedicated window.
 *
 * `--disable-blink-features=AutomationControlled` clears `navigator.webdriver`,
 * which some login gates read before anything else. It is
 * the one signal we can remove honestly: the user is logging into their own
 * account in their own dedicated browser. Do not grow this into a stealth
 * toolkit (patched plugins, canvas noise); those break on the next Chrome.
 */
export const AGENT_CHROMIUM_ARGS: readonly string[] = [
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-default-apps',
]

/**
 * Clear `navigator.webdriver` from the page instead of the `--disable-blink-features`
 * command-line flag: Chrome paints an "unsupported command-line flag" warning bar
 * for that flag, and the bar is worse than the problem. This runs before any page
 * script in every frame of the dedicated context.
 */
export function hideWebdriver(): void {
  try {
    Object.defineProperty(Navigator.prototype, 'webdriver', {
      configurable: true,
      get: () => false,
    })
  } catch {
    // A page with an exotic Navigator still loads; it just keeps the flag.
  }
}

export interface PlaywrightDriverOptions {
  /** Static dir, or live getter so Chrome↔Edge switches pick the right profile. */
  readonly profileDir: string | (() => string)
  /** Static preference, or live getter so ensureReady always honors current settings. */
  readonly preference?: BrowserPreference | (() => BrowserPreference)
  /** Plugin data root — used to kill leftover processes across preference slots. */
  readonly profileRoot?: string
  /** Tests may set true; product default is headed for real login UX. */
  readonly headless?: boolean
}

export class PlaywrightDriver implements BrowserDriver {
  readonly kind = 'playwright' as const
  private readonly profileDirOption: string | (() => string)
  private readonly preferenceOption: BrowserPreference | (() => BrowserPreference)
  private readonly profileRoot: string | undefined
  private readonly headless: boolean
  private context: BrowserContext | null = null
  private page: Page | null = null
  private lastError: string | null = null
  private channel: PlaywrightChannel | null = null
  private launchedProfileDir: string | null = null
  private readonly tabs = new TabRegistry<PlaywrightRefRecord>()
  private readonly trackedPages = new WeakSet<Page>()
  /** Monotonic per-driver ref counter, so refs never collide across tabs. */
  private nextRef = 1
  /** Null until the debug tools ask for capture; stays on for the driver lifetime. */
  private capture: CaptureBuffer | null = null
  private readonly captureStartedPages = new WeakSet<Page>()
  private readonly requestStart = new WeakMap<object, number>()
  /** Last applied emulation per tab, echoed in snapshot so the agent can see it. */
  private readonly emulationByTab = new Map<number, {
    colorScheme?: string
    reducedMotion?: string
    viewport?: { readonly width: number; readonly height: number }
  }>()
  /** Active "show me" recording: bound page plus navigations seen meanwhile. */
  private demoPage: Page | null = null
  private demoNavSteps: DemoStep[] = []
  private demoPageSteps: DemoStep[] = []
  private demoTrackedPages = new WeakSet<Page>()
  private demoPageHandler: ((page: Page) => void) | null = null
  private demoBindingReady = false
  /** Last agent/UI use per page; a page's clock starts when it is first seen. */
  private readonly lastUse = new WeakMap<Page, number>()

  constructor(options: PlaywrightDriverOptions) {
    this.profileDirOption = options.profileDir
    this.preferenceOption = options.preference ?? 'auto'
    this.profileRoot = options.profileRoot
    this.headless = options.headless === true
  }

  private currentPreference(): BrowserPreference {
    return typeof this.preferenceOption === 'function' ? this.preferenceOption() : this.preferenceOption
  }

  private currentProfileDir(): string {
    return typeof this.profileDirOption === 'function' ? this.profileDirOption() : this.profileDirOption
  }

  /** Resolve the on-disk profile for a preference (+ auto channel isolation). */
  private profileDirFor(
    preference: BrowserPreference,
    channel?: PlaywrightChannel,
  ): string {
    if (this.profileRoot !== undefined) {
      return browserAgentProfileDirFor(this.profileRoot, preference, channel)
    }
    return this.currentProfileDir()
  }

  /**
   * Stable id for a page, and the place its refs live. Ids survive other tabs
   * opening/closing and are never reused; refs stay with the tab that captured
   * them, so switching tabs no longer invalidates the snapshot you came from.
   */
  private tabIdFor(page: Page): number {
    const tabId = this.tabs.idOf(page)
    if (!this.lastUse.has(page)) this.lastUse.set(page, Date.now())
    if (!this.trackedPages.has(page)) {
      this.trackedPages.add(page)
      page.on('close', () => {
        this.tabs.release(page)
        this.emulationByTab.delete(tabId)
        this.trackedPages.delete(page)
      })
    }
    return tabId
  }

  private clearRefs(page: Page): void {
    this.tabs.clearRefs(this.tabIdFor(page))
  }

  /** Any real use of a page resets its idle clock; sidebar listing does not. */
  private touch(page: Page): void {
    this.lastUse.set(page, Date.now())
  }

  async sweepIdleTabs(input: {
    readonly idleMs: number
    readonly keep?: readonly number[]
  }): Promise<readonly number[]> {
    const context = this.context
    if (context === null) return []
    const keep = new Set(input.keep ?? [])
    const pages = context.pages()
    const closed: number[] = []
    const now = Date.now()
    for (const page of pages) {
      // Keep at least one tab alive: closing it would quit the dedicated browser.
      if (pages.length - closed.length <= 1) break
      if (page === this.page || page.isClosed()) continue
      const tabId = this.tabIdFor(page)
      if (keep.has(tabId)) continue
      const last = this.lastUse.get(page) ?? now
      if (now - last < input.idleMs) continue
      await page.close().catch(() => undefined)
      if (page.isClosed()) closed.push(tabId)
    }
    return closed
  }

  /** Page still attached to this context and not closed. */
  private isLivePage(page: unknown): page is Page {
    if (page === null || typeof page !== 'object') return false
    const candidate = page as Page
    if (typeof candidate.isClosed !== 'function' || candidate.isClosed()) return false
    return this.context?.pages().includes(candidate) === true
  }

  status(): BrowserDriverStatus {
    const ready = this.context !== null && this.page !== null && !this.page.isClosed()
    const preference = this.currentPreference()
    return {
      kind: 'playwright',
      ready,
      listening: this.context !== null,
      lastError: this.lastError,
      endpoint: this.channel !== null
        ? `playwright:${this.channel}`
        : `playwright:unlaunched:${preference}`,
    }
  }

  async ensureReady(startUrl?: string): Promise<void> {
    const preference = this.currentPreference()
    const order = [...playwrightChannelOrder(preference, process.platform)]
    // Keep a successful auto fallback (e.g. Chrome after WebKit miss). Requiring
    // only the first channel caused open/close flaps on every Agent tool call.
    const runningOk = this.context !== null
      && this.page !== null
      && !this.page.isClosed()
      && playwrightChannelSatisfiesPreference(this.channel, preference, process.platform)
      && this.launchedProfileDir !== null
      && this.channel !== null
      && this.launchedProfileDir === this.profileDirFor(preference, this.channel)

    if (runningOk) {
      if (typeof startUrl === 'string' && /^https?:\/\//i.test(startUrl)) {
        const current = this.page!.url()
        if (current === 'about:blank' || current === '') {
          await this.page!.goto(startUrl, { waitUntil: 'domcontentloaded' }).catch(() => undefined)
        }
      }
      return
    }

    // Preference / profile changed, or previous window closed — tear down before relaunch.
    if (this.context !== null) {
      await this.dispose().catch(() => undefined)
    }
    this.stopPreferenceProfiles(this.profileDirFor(preference))

    let lastDetail = ''
    for (const channel of order) {
      const profileDir = this.profileDirFor(preference, channel)
      mkdirSync(profileDir, { recursive: true })
      // Only kill siblings / stale holders of THIS channel profile — never the
      // other auto-* slot we may fall back to in the same ensureReady pass.
      stopAgentBrowserProcesses(profileDir)
      try {
        const context = channel === 'webkit'
          ? await this.launchWebkit(profileDir, preference)
          : await this.launchChromium(profileDir, preference, channel)
        if (context === null) {
          lastDetail = this.lastError ?? `${channel} is not available`
          continue
        }
        this.context = context
        this.channel = channel
        this.launchedProfileDir = profileDir
        this.lastError = null
        this.page = context.pages()[0] ?? await context.newPage()
        if (typeof startUrl === 'string' && /^https?:\/\//i.test(startUrl)) {
          await this.page.goto(startUrl, { waitUntil: 'domcontentloaded' }).catch(() => undefined)
        }
        context.on('close', () => {
          this.context = null
          this.page = null
          this.launchedProfileDir = null
          this.capture = null
        })
        return
      } catch (error) {
        lastDetail = error instanceof Error ? error.message : String(error)
        this.lastError = lastDetail
      }
    }
    const hint = preference === 'chrome' || preference === 'edge' || preference === 'safari'
      ? ` Preference is locked to ${preference} (no silent fallback).`
      : ''
    throw new Error(
      `Playwright could not launch a persistent browser (tried ${order.join(', ')}): ${lastDetail}.${hint}`,
    )
  }

  /**
   * Safari preference uses Playwright WebKit (Safari engine). Branded Safari.app
   * cannot be driven by Playwright; require system Safari to be present as a
   * platform gate, then launch the WebKit automation build.
   */
  private async launchWebkit(
    profileDir: string,
    preference: BrowserPreference,
  ): Promise<BrowserContext | null> {
    if (preference === 'safari') {
      const safari = resolveBrowserExecutable('safari', {
        platform: process.platform,
      })
      if (safari === null) {
        this.lastError = 'Safari is not installed'
        return null
      }
    }
    let webkitExe: string
    const { webkit } = await loadPlaywright()
    try {
      webkitExe = webkit.executablePath()
    } catch (error) {
      this.lastError = error instanceof Error
        ? error.message
        : 'Playwright WebKit is unavailable'
      return null
    }
    if (!existsSync(webkitExe)) {
      // Stable token for client locale mapping (Mac Safari / Auto WebKit).
      this.lastError =
        'WEBKIT_MISSING: Playwright WebKit is not installed. Run: npx playwright install webkit'
      return null
    }
    const context = await webkit.launchPersistentContext(profileDir, {
      headless: this.headless,
      viewport: this.headless ? { width: 1280, height: 800 } : null,
    })
    await context.addInitScript(hideWebdriver)
    return context
  }

  private async launchChromium(
    profileDir: string,
    preference: BrowserPreference,
    channel: Exclude<PlaywrightChannel, 'webkit'>,
  ): Promise<BrowserContext | null> {
    const kind = channel === 'msedge' ? 'edge' : 'chrome'
    // Prefer explicit exe so channel name never silently picks the wrong browser.
    const resolved = resolveBrowserExecutable(kind)
    if (preference === 'chrome' || preference === 'edge') {
      if (resolved === null || resolved.kind !== preference) {
        this.lastError = `${preference} is not installed or not found on PATH`
        return null
      }
    } else if (resolved === null) {
      this.lastError = `${kind} is not installed or not found on PATH`
      return null
    }

    const { chromium } = await loadPlaywright()
    const context = await chromium.launchPersistentContext(profileDir, {
      executablePath: resolved!.executable,
      headless: this.headless,
      // Avoid Edge/Chrome infobar: "unsupported command-line flag: --no-sandbox".
      chromiumSandbox: true,
      ignoreDefaultArgs: ['--no-sandbox'],
      viewport: this.headless ? { width: 1280, height: 800 } : null,
      args: [...AGENT_CHROMIUM_ARGS],
    })
    await context.addInitScript(hideWebdriver)
    return context
  }

  private stopPreferenceProfiles(activeProfileDir: string): void {
    stopAgentBrowserProcesses(activeProfileDir)
    if (this.launchedProfileDir !== null && this.launchedProfileDir !== activeProfileDir) {
      stopAgentBrowserProcesses(this.launchedProfileDir)
    }
    if (this.profileRoot !== undefined) {
      for (const slot of BROWSER_AGENT_PROFILE_SLOTS) {
        const dir = browserAgentProfileSlotDir(this.profileRoot, slot)
        if (dir !== activeProfileDir) stopAgentBrowserProcesses(dir)
      }
    }
  }

  private async requirePage(): Promise<Page> {
    await this.ensureReady()
    if (this.page === null || this.page.isClosed()) {
      throw new Error('Playwright page is not available')
    }
    this.touch(this.page)
    return this.page
  }

  async pageStatus(): Promise<StatusBody> {
    const page = await this.requirePage()
    return {
      connected: true,
      url: page.url(),
      title: await page.title().catch(() => ''),
      tabId: this.tabIdFor(page),
      bound: true,
    }
  }

  async navigate(
    url: string,
    options: { readonly newTab?: boolean } = {},
  ): Promise<{ readonly url: string; readonly title: string; readonly tabId?: number }> {
    await this.ensureReady()
    const context = this.context
    if (context === null) throw new Error('Playwright context is not available')

    let page = this.page
    if (options.newTab === true || page === null || page.isClosed()) {
      page = await context.newPage()
      this.page = page
    }

    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await settlePage(page)
    this.touch(page)
    this.clearRefs(page)
    return {
      url: page.url(),
      title: await page.title().catch(() => ''),
      tabId: this.tabIdFor(page),
    }
  }

  async snapshot(): Promise<SnapshotBody> {
    const page = await this.requirePage()
    const tabId = this.tabIdFor(page)
    const { body, refs } = await capturePlaywrightSnapshot(page, { startRef: this.nextRef })
    this.nextRef += body.nodes.length
    // Refs belong to this tab only; other tabs keep theirs.
    this.tabs.setRefs(tabId, refs)
    const emulation = this.emulationByTab.get(tabId)
    return { ...body, ...(emulation === undefined ? {} : { emulation }), tabId }
  }

  async extract(input: { readonly focus?: string; readonly maxChars?: number } = {}): Promise<ExtractBody> {
    const page = await this.requirePage()
    const maxChars = Math.min(Math.max(input.maxChars ?? 8_000, 500), 50_000)
    const text = await page.locator('main, article, [role="main"], body').first().innerText().catch(() => '')
    const clipped = text.replace(/\s+/g, ' ').trim()
    return {
      url: page.url(),
      title: await page.title().catch(() => ''),
      text: clipped.slice(0, maxChars),
      truncated: clipped.length > maxChars,
      ...(input.focus === undefined || input.focus.trim() === '' ? {} : { focus: input.focus.trim() }),
      tabId: this.tabIdFor(page),
    }
  }

  async collect(input: CollectRequest): Promise<CollectResult> {
    await this.ensureReady()
    const page = await this.requirePage()
    const tabId = this.tabIdFor(page)
    const context = page.context()
    const startedAt = Date.now()
    const columns = input.fields.map(field => field.name)
    const rows: Array<Record<string, CollectValue>> = []
    const seen = new Set<string>()
    const failedPages: CollectFailedPage[] = []
    const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))
    const paginated = input.urlTemplate !== undefined || input.nextSelector !== undefined || input.scroll === true
    const maxPages = Math.min(
      Math.max(Math.trunc(input.maxPages ?? (paginated ? COLLECT_DEFAULT_MAX_PAGES : 1)), 1),
      COLLECT_ABSOLUTE_MAX_PAGES,
    )
    const maxItems = Math.min(Math.max(Math.trunc(input.maxItems ?? COLLECT_DEFAULT_MAX_ITEMS), 1), COLLECT_ABSOLUTE_MAX_ITEMS)
    const waitMs = Math.min(Math.max(Math.trunc(input.waitMs ?? COLLECT_DEFAULT_WAIT_MS), 0), COLLECT_MAX_WAIT_MS)
    const delayMs = Math.min(Math.max(Math.trunc(input.delayMs ?? COLLECT_DEFAULT_DELAY_MS), 0), COLLECT_MAX_DELAY_MS)
    const concurrency = Math.min(Math.max(Math.trunc(input.concurrency ?? 1), 1), COLLECT_MAX_CONCURRENCY)
    const retries = Math.min(Math.max(Math.trunc(input.retries ?? COLLECT_DEFAULT_RETRIES), 0), COLLECT_MAX_RETRIES)
    const nextSelector = input.nextSelector?.trim()
    const next = nextSelector === undefined || nextSelector === '' ? undefined : nextSelector
    const template = input.urlTemplate?.trim()
    const scroll = input.scroll === true
    const startPage = Math.max(1, Math.trunc(input.startPage ?? 1))
    const signal = input.signal
    const checkAbort = (): void => {
      if (signal?.aborted === true) throw new Error('browser_collect aborted')
    }
    const sleepUnlessAborted = async (ms: number): Promise<void> => {
      const deadline = Date.now() + ms
      do {
        checkAbort()
        const remaining = deadline - Date.now()
        if (remaining <= 0) break
        await sleep(Math.min(100, remaining))
      } while (Date.now() < deadline)
    }
    let latestUrl = page.url()
    let latestTitle = ''
    let pages = 0
    let stopReason: CollectStopReason = 'single-page'
    const routed = new WeakSet<Page>()

    const installRoute = async (target: Page): Promise<void> => {
      if (input.blockResources === false) return
      try {
        await target.route('**/*', route => {
          const type = route.request().resourceType()
          if (type === 'image' || type === 'font' || type === 'media') return route.abort()
          return route.continue()
        })
        routed.add(target)
      } catch {
        // Request interception is a speed optimization; collection still works without it.
      }
    }

    const waitItemsOn = async (target: Page): Promise<void> => {
      if (waitMs <= 0) return
      await target.waitForSelector(input.item, { state: 'attached', timeout: waitMs }).catch(() => undefined)
    }
    const readPageFrom = async (target: Page): Promise<CollectPageSnapshot> => {
      const payload: CollectPagePayload = {
        item: input.item,
        fields: input.fields,
        maxItems,
        ...(next === undefined ? {} : { nextSelector: next }),
      }
      const snapshot = await target.evaluate(collectPageExpression(payload)) as CollectPageSnapshot
      if (snapshot === null || typeof snapshot !== 'object') {
        throw new Error('browser_collect: page extraction returned no data')
      }
      return {
        ...snapshot,
        url: typeof snapshot.url === 'string' && /^https?:\/\//i.test(snapshot.url) ? snapshot.url : target.url(),
        title: typeof snapshot.title === 'string' ? snapshot.title : '',
      }
    }
    const notePage = (snapshot: CollectPageSnapshot, fallbackUrl: string): void => {
      latestUrl = typeof snapshot.url === 'string' && /^https?:\/\//i.test(snapshot.url) ? snapshot.url : fallbackUrl
      latestTitle = typeof snapshot.title === 'string' ? snapshot.title : ''
    }
    const loadUrlOn = async (target: Page, url: string): Promise<void> => {
      let lastError: unknown
      for (let attempt = 0; attempt <= retries; attempt++) {
        checkAbort()
        try {
          const response = await target.goto(url, { waitUntil: 'domcontentloaded', timeout: 20_000 })
          const status = response?.status()
          if (status !== undefined && (status >= 500 || status === 408 || status === 429)) {
            throw new Error(`HTTP ${status} loading ${url}`)
          }
          await waitItemsOn(target)
          await sleep(50)
          return
        } catch (error) {
          lastError = error
          if (signal?.aborted === true) throw error
          if (attempt < retries) await sleepUnlessAborted(250 * (attempt + 1))
        }
      }
      throw lastError
    }
    const merge = (snapshot: CollectPageSnapshot): number => {
      let added = 0
      for (const rawRow of snapshot.rows) {
        if (rows.length >= maxItems) break
        const key = JSON.stringify(rawRow)
        if (seen.has(key)) continue
        seen.add(key)
        rows.push(rawRow)
        added += 1
      }
      if (rows.length >= maxItems) stopReason = 'max-items'
      return added
    }

    await installRoute(page)
    try {
      if (template !== undefined && template !== '') {
        if (concurrency > 1) {
          // Concurrent template pages run in helper tabs in the same context and
          // are closed after each batch; rows still merge in page order.
          for (let offset = 0; offset < maxPages; offset += concurrency) {
            checkAbort()
            const requests = Array.from(
              { length: Math.min(concurrency, maxPages - offset) },
              (_, position) => {
                const index = offset + position
                const pageNumber = startPage + index
                const target = template.split('{page}').join(String(pageNumber))
                return { index, pageNumber, target }
              },
            )
            const results = await Promise.all(requests.map(async request => {
              const helper = await context.newPage()
              try {
                await installRoute(helper)
                await loadUrlOn(helper, request.target)
                const snapshot = await readPageFrom(helper)
                return { ...request, snapshot }
              } catch (error) {
                return { ...request, error: messageOf(error) }
              } finally {
                await helper.close().catch(() => undefined)
              }
            }))
            checkAbort()
            let stop = false
            let batchFailed = false
            for (const entry of results) {
              if ('error' in entry) {
                if (entry.index === 0) throw new Error(entry.error)
                failedPages.push({ page: entry.pageNumber, url: entry.target, error: entry.error })
                batchFailed = true
                continue
              }
              const snapshot = entry.snapshot
              pages += 1
              notePage(snapshot, entry.target)
              const added = merge(snapshot)
              if (snapshot.itemCount === 0 && added === 0) {
                stopReason = 'empty'
                stop = true
                break
              }
              if (rows.length >= maxItems) {
                stopReason = 'max-items'
                stop = true
                break
              }
              if (entry.index === maxPages - 1) {
                stopReason = 'template-done'
                stop = true
                break
              }
            }
            if (stop) break
            if (batchFailed) {
              stopReason = 'page-error'
              break
            }
            if (delayMs > 0 && offset + requests.length < maxPages) await sleepUnlessAborted(delayMs)
          }
          if (stopReason === 'single-page') stopReason = 'template-done'
        } else {
          for (let index = 0; index < maxPages; index++) {
            checkAbort()
            const pageNumber = startPage + index
            const target = template.split('{page}').join(String(pageNumber))
            try {
              await loadUrlOn(page, target)
            } catch (error) {
              if (index === 0) throw error
              failedPages.push({ page: pageNumber, url: target, error: messageOf(error) })
              stopReason = 'page-error'
              break
            }
            pages += 1
            const snapshot = await readPageFrom(page)
            notePage(snapshot, page.url())
            const added = merge(snapshot)
            if (snapshot.itemCount === 0 && added === 0) {
              stopReason = 'empty'
              break
            }
            if (rows.length >= maxItems) {
              stopReason = 'max-items'
              break
            }
            if (index === maxPages - 1) {
              stopReason = 'template-done'
              break
            }
            if (delayMs > 0) await sleepUnlessAborted(delayMs)
          }
          if (stopReason === 'single-page') stopReason = 'template-done'
        }
      } else {
        if (input.url !== undefined && input.url !== '') {
          await loadUrlOn(page, input.url)
        } else if (!/^https?:\/\//i.test(page.url())) {
          throw new Error('browser_collect: the bound tab is not on an http(s) page. Pass url or navigate the tab first.')
        }
        const first = await readPageFrom(page)
        notePage(first, page.url())
        pages = 1
        merge(first)
        if (first.itemCount === 0 && rows.length === 0) {
          stopReason = 'empty'
        } else if (rows.length >= maxItems) {
          stopReason = 'max-items'
        } else if (scroll) {
          stopReason = maxPages <= 1 ? 'single-page' : 'max-pages'
          let previousHeight = first.scrollHeight
          let staleRounds = 0
          while (pages < maxPages && rows.length < maxItems) {
            checkAbort()
            if (delayMs > 0) await sleepUnlessAborted(delayMs)
            try {
              const scrollScript = `(() => { var nodes = document.querySelectorAll(${JSON.stringify(input.item)}); var last = nodes[nodes.length - 1]; if (last && typeof last.scrollIntoView === 'function') last.scrollIntoView({ block: 'end' }); var height = Math.max(document.documentElement ? document.documentElement.scrollHeight : 0, document.body ? document.body.scrollHeight : 0); window.scrollTo(0, height); })()`
              await page.evaluate(scrollScript)
            } catch (error) {
              failedPages.push({ page: pages + 1, url: page.url(), error: messageOf(error) })
              stopReason = 'page-error'
              break
            }
            await sleepUnlessAborted(Math.max(waitMs, 300))
            pages += 1
            try {
              const snapshot = await readPageFrom(page)
              notePage(snapshot, page.url())
              const added = merge(snapshot)
              if (rows.length >= maxItems) {
                stopReason = 'max-items'
                break
              }
              if (added === 0) staleRounds += 1
              else staleRounds = 0
              if (staleRounds >= 2 || (added === 0 && snapshot.scrollHeight <= previousHeight)) {
                stopReason = 'scroll-settled'
                break
              }
              previousHeight = Math.max(previousHeight, snapshot.scrollHeight)
              if (pages >= maxPages) {
                stopReason = 'max-pages'
                break
              }
            } catch (error) {
              failedPages.push({ page: pages, url: page.url(), error: messageOf(error) })
              stopReason = 'page-error'
              break
            }
          }
        } else if (next !== undefined) {
          stopReason = 'max-pages'
          let previous = first
          while (pages < maxPages && rows.length < maxItems) {
            checkAbort()
            if (previous.nextDisabled) {
              stopReason = 'no-next'
              break
            }
            if (previous.nextHref !== null && previous.nextHref !== page.url()) {
              try {
                await loadUrlOn(page, previous.nextHref)
              } catch (error) {
                failedPages.push({ page: pages + 1, url: previous.nextHref, error: messageOf(error) })
                stopReason = 'page-error'
                break
              }
            } else {
              const locator = page.locator(next).first()
              const count = await locator.count().catch(() => 0)
              if (count === 0) {
                stopReason = 'no-next'
                break
              }
              try {
                await locator.scrollIntoViewIfNeeded({ timeout: 2_000 }).catch(() => undefined)
                await locator.click({ timeout: 5_000 })
              } catch {
                stopReason = 'no-next'
                break
              }
              await page.waitForLoadState('domcontentloaded', { timeout: 8_000 }).catch(() => undefined)
              await waitItemsOn(page)
              await sleep(120)
            }
            pages += 1
            try {
              const snapshot = await readPageFrom(page)
              notePage(snapshot, page.url())
              if (snapshot.url === previous.url && snapshot.signature === previous.signature) {
                stopReason = 'next-unchanged'
                break
              }
              const added = merge(snapshot)
              if (rows.length >= maxItems) {
                stopReason = 'max-items'
                break
              }
              if (snapshot.itemCount === 0 && added === 0) {
                stopReason = 'empty'
                break
              }
              previous = snapshot
            } catch (error) {
              failedPages.push({ page: pages, url: page.url(), error: messageOf(error) })
              stopReason = 'page-error'
              break
            }
            if (pages >= maxPages) {
              stopReason = 'max-pages'
              break
            }
            if (delayMs > 0) await sleepUnlessAborted(delayMs)
          }
        }
      }
    } finally {
      if (routed.has(page)) await page.unroute('**/*').catch(() => undefined)
      this.touch(page)
      this.clearRefs(page)
    }

    return {
      url: latestUrl,
      title: latestTitle,
      columns,
      rows,
      pages,
      failedPages,
      stopReason: signal?.aborted === true ? 'aborted' : stopReason,
      tabId,
      startedAt,
      elapsedMs: Date.now() - startedAt,
    }
  }

  /**
   * Probe the current (or recorded start) page for repeated list items and
   * consistent fields. Used when converting a demonstrated flow into a saved
   * collection recipe without a model call.
   */
  async detectCollect(input?: {
    readonly url?: string
    readonly signal?: AbortSignal
  }): Promise<CollectDetection> {
    await this.ensureReady()
    const page = await this.requirePage()
    const wanted = input?.url?.trim() ?? ''
    const aborted = (): boolean => input?.signal?.aborted === true
    if (aborted()) throw new Error('collection detection aborted')
    if (wanted !== '' && /^https?:\/\//i.test(wanted) && !samePage(page.url(), wanted)) {
      const response = await page.goto(wanted, { waitUntil: 'domcontentloaded', timeout: 20_000 })
      const status = response?.status()
      if (status !== undefined && (status >= 500 || status === 408 || status === 429)) {
        throw new Error(`HTTP ${status} loading ${wanted}`)
      }
      await settlePage(page)
    }
    if (aborted()) throw new Error('collection detection aborted')
    if (!/^https?:\/\//i.test(page.url())) {
      throw new Error('the browser is not on an http(s) page')
    }
    const result = await page.evaluate(`(${COLLECT_DETECT_FUNCTION})()`) as Partial<CollectDetection> & { readonly error?: string }
    if (result === null || typeof result !== 'object') {
      throw new Error('collection detection returned no data')
    }
    const item = typeof result.item === 'string' ? result.item.trim() : ''
    if (item === '') throw new Error(result.error ?? 'no repeated list items found on the page')
    return {
      url: typeof result.url === 'string' && /^https?:\/\//i.test(result.url) ? result.url : page.url(),
      title: typeof result.title === 'string' ? result.title : await page.title().catch(() => ''),
      item,
      count: Number.isFinite(result.count) ? Number(result.count) : 0,
      fields: Array.isArray(result.fields) ? result.fields : [],
    }
  }

  async click(ref: number): Promise<BrowserActResult> {
    const page = await this.requirePage()
    const tabId = this.tabIdFor(page)
    const record = this.tabs.ref(tabId, ref)
    if (record === undefined) {
      throw new Error(this.tabs.unknownRefMessage(ref, tabId))
    }
    const beforeUrl = page.url()
    const href = /^https?:\/\//i.test(record.href) ? record.href : ''
    const locator = page.locator(`[${PLAYWRIGHT_REF_ATTR}="${ref}"]`).first()
    const count = await locator.count().catch(() => 0)
    if (count === 0) {
      // Fallback: click by last known coordinates from snapshot.
      return this.clickAtPoint(page, beforeUrl, href, record)
    }

    const context = page.context()
    const popupWait = context.waitForEvent('page', { timeout: 5_000 }).catch(() => null)

    await locator.hover({ timeout: 3_000 }).catch(() => undefined)
    await sleep(180)

    // Prefer direct goto when snapshot already bound a cross-path href (SPA cards).
    if (href !== '' && pathsDiffer(beforeUrl, href)) {
      await page.goto(href, { waitUntil: 'domcontentloaded' })
      await settlePage(page)
      this.clearRefs(page)
      const after = page.url()
      return {
        url: after,
        title: await page.title().catch(() => ''),
        changed: pathsDiffer(beforeUrl, after),
        href,
        tabId: this.tabIdFor(page),
        warning: "Opened this ref's href after snapshot bound a nearby document link.",
      }
    }

    const navWait = page.waitForURL(url => pathsDiffer(beforeUrl, url.toString()), { timeout: 5_000 }).catch(() => null)
    await locator.click({ timeout: 5_000 })
    await Promise.race([navWait, sleep(800)])

    const popup = await popupWait
    if (popup !== null && !popup.isClosed()) {
      const adopted = await adoptPopup(popup, beforeUrl)
      if (adopted) {
        this.page = popup
        this.clearRefs(page)
        await settlePage(popup)
        return {
          url: popup.url(),
          title: await popup.title().catch(() => ''),
          changed: true,
          ...(href !== '' ? { href } : {}),
          tabId: this.tabIdFor(popup),
          warning: 'Click opened a new tab; rebound the browser-agent session to it.',
        }
      }
    }

    await settlePage(page)
    let afterUrl = page.url()
    let changed = pathsDiffer(beforeUrl, afterUrl)

    // SPA pushState often lags the click — poll briefly (site-agnostic).
    if (!changed) {
      const deadline = Date.now() + 3_000
      while (Date.now() < deadline && !changed) {
        await sleep(300)
        afterUrl = page.url()
        changed = pathsDiffer(beforeUrl, afterUrl)
      }
    }

    let followedHref = false
    if (!changed && href !== '' && pathsDiffer(beforeUrl, href)) {
      await page.goto(href, { waitUntil: 'domcontentloaded' })
      await settlePage(page)
      afterUrl = page.url()
      changed = pathsDiffer(beforeUrl, afterUrl)
      followedHref = changed
    }

    this.clearRefs(page)

    let pageLinks: Array<{ href: string; name: string }> = []
    if (!changed && href === '') {
      pageLinks = await listHttpAnchors(page)
    }

    return {
      url: afterUrl,
      title: await page.title().catch(() => ''),
      changed,
      tabId: this.tabIdFor(page),
      ...(href !== '' ? { href } : {}),
      ...(pageLinks.length > 0 ? { pageLinks: pageLinks.slice(0, 8) } : {}),
      ...(followedHref
        ? { warning: "Click missed; opened this ref's own href via navigation." }
        : (!changed
          ? {
            warning: href !== ''
              ? "Pathname unchanged; could not open this ref's href. browser_navigate to this ref's href or pick another ref with href=."
              : (pageLinks.length > 0
                ? 'Pathname unchanged and this ref has no href (common for SPA cards). Prefer a snapshot ref that lists href=, or browser_navigate once to a page_links URL below — do NOT re-click this ref.'
                : 'Pathname unchanged and this ref has no href. browser_snapshot again, pick a ref with href=, or browser_navigate to a known URL. Do NOT re-click this ref.'),
          }
          : {})),
    }
  }

  private async clickAtPoint(
    page: Page,
    beforeUrl: string,
    href: string,
    record: PlaywrightRefRecord,
  ): Promise<BrowserActResult> {
    if (href !== '' && pathsDiffer(beforeUrl, href)) {
      await page.goto(href, { waitUntil: 'domcontentloaded' })
      await settlePage(page)
      this.clearRefs(page)
      const after = page.url()
      return {
        url: after,
        title: await page.title().catch(() => ''),
        changed: pathsDiffer(beforeUrl, after),
        href,
        tabId: this.tabIdFor(page),
        warning: "Ref stamp missing; opened this ref's href directly.",
      }
    }
    await page.mouse.move(record.x, record.y)
    await sleep(120)
    await page.mouse.click(record.x, record.y)
    await settlePage(page)
    const afterUrl = page.url()
    const changed = pathsDiffer(beforeUrl, afterUrl)
    this.clearRefs(page)
    return {
      url: afterUrl,
      title: await page.title().catch(() => ''),
      changed,
      tabId: this.tabIdFor(page),
      ...(href !== '' ? { href } : {}),
      ...(!changed
        ? {
          warning: 'Pathname unchanged after coordinate click. browser_snapshot again or browser_navigate by href.',
        }
        : {}),
    }
  }

  async type(ref: number, text: string): Promise<BrowserActResult> {
    const page = await this.requirePage()
    const tabId = this.tabIdFor(page)
    if (this.tabs.ref(tabId, ref) === undefined) {
      throw new Error(this.tabs.unknownRefMessage(ref, tabId))
    }
    const locator = page.locator(`[${PLAYWRIGHT_REF_ATTR}="${ref}"]`).first()
    const count = await locator.count().catch(() => 0)
    if (count === 0) {
      throw new Error(`Ref ${ref} is not stamped in the DOM; call browser_snapshot again`)
    }
    await locator.click({ timeout: 3_000 }).catch(() => undefined)
    const tag = await locator.evaluate(el => el.tagName.toLowerCase()).catch(() => '')
    if (tag === 'input' || tag === 'textarea' || tag === 'select') {
      await locator.fill(text, { timeout: 5_000 })
    } else {
      await locator.pressSequentially(text, { delay: 10 })
    }
    await settlePage(page)
    this.clearRefs(page)
    return {
      url: page.url(),
      title: await page.title().catch(() => ''),
      changed: false,
      tabId: this.tabIdFor(page),
    }
  }

  async select(ref: number, value: string): Promise<BrowserActResult> {
    const page = await this.requirePage()
    const locator = page.locator(`[${PLAYWRIGHT_REF_ATTR}="${ref}"]`).first()
    if (await locator.count().catch(() => 0) === 0) {
      throw new Error(`Ref ${ref} is not stamped in the DOM; call browser_snapshot again`)
    }
    await locator.selectOption({ label: value }, { timeout: 5_000 }).catch(async () => {
      await locator.selectOption(value, { timeout: 5_000 })
    })
    return {
      url: page.url(),
      title: await page.title().catch(() => ''),
      changed: false,
      tabId: this.tabIdFor(page),
    }
  }

  async check(ref: number, checked: boolean): Promise<BrowserActResult> {
    const page = await this.requirePage()
    const locator = page.locator(`[${PLAYWRIGHT_REF_ATTR}="${ref}"]`).first()
    if (await locator.count().catch(() => 0) === 0) {
      throw new Error(`Ref ${ref} is not stamped in the DOM; call browser_snapshot again`)
    }
    const tag = await locator.evaluate(el => el.tagName.toLowerCase()).catch(() => '')
    if (tag === 'input' && checked) await locator.check({ timeout: 3_000 }).catch(() => locator.click({ timeout: 3_000 }))
    else if (tag === 'input') await locator.uncheck({ timeout: 3_000 }).catch(() => locator.click({ timeout: 3_000 }))
    else {
      // Custom checkbox: only click when the readable state differs.
      const state = await locator.getAttribute('aria-checked').catch(() => null)
      if (state === null || (state === 'true') !== checked) await locator.click({ timeout: 3_000 })
    }
    return {
      url: page.url(),
      title: await page.title().catch(() => ''),
      changed: false,
      tabId: this.tabIdFor(page),
    }
  }

  async resolveRefBySelector(selector: string): Promise<number | null> {
    const page = await this.requirePage()
    const raw = await page.evaluate(({ sel, attr }) => {
      try {
        const el = document.querySelector(sel)
        if (el === null) return null
        return el.getAttribute(attr)
      } catch {
        return null
      }
    }, { sel: selector, attr: PLAYWRIGHT_REF_ATTR }).catch(() => null)
    if (raw === null) return null
    const ref = Number(raw)
    return Number.isFinite(ref) ? ref : null
  }

  /**
   * Role, accessible name and a readable CSS path for a ref, so a repair can
   * record how the control was found this time. Best-effort: a stale ref or a
   * detached node yields an empty selector rather than failing the tool call.
   */
  async refInfo(ref: number): Promise<{
    readonly role: string
    readonly name: string
    readonly selector: string
    readonly href: string
  } | null> {
    const page = this.page
    if (page === null || page.isClosed()) return null
    const record = this.tabs.ref(this.tabIdFor(page), ref)
    if (record === undefined) return null
    const selector = await page.evaluate(({ wanted, attr }) => {
      const element = document.querySelector(`[${attr}="${wanted}"]`)
      if (element === null) return ''
      const escaped = (value: string): string => (
        typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
          ? CSS.escape(value)
          : value.replace(/[^a-zA-Z0-9_-]/gu, '\\$&')
      )
      const quote = (value: string): string => `"${value.replace(/"/gu, '\\"')}"`
      if (element.id !== '') return `#${escaped(element.id)}`
      const parts: string[] = []
      let cursor: Element | null = element
      for (let depth = 0; depth < 6 && cursor !== null; depth += 1) {
        const node: Element = cursor
        const tag = node.tagName.toLowerCase()
        const testId = node.getAttribute('data-testid')
        if (testId !== null && testId !== '') {
          parts.unshift(`${tag}[data-testid=${quote(testId)}]`)
          break
        }
        const name = node.getAttribute('name')
        if (name !== null && name !== '' && /^(input|select|textarea|button|form)$/u.test(tag)) {
          parts.unshift(`${tag}[name=${quote(name)}]`)
          break
        }
        let part = tag
        const parent = node.parentElement
        if (parent !== null) {
          const sameTag = Array.from(parent.children).filter(child => child.tagName === node.tagName)
          if (sameTag.length > 1) part += `:nth-of-type(${sameTag.indexOf(node) + 1})`
        }
        parts.unshift(part)
        if (node === document.body) break
        cursor = parent
      }
      return parts.join(' > ').slice(0, 240)
    }, { wanted: String(ref), attr: PLAYWRIGHT_REF_ATTR }).catch(() => '')
    return {
      role: record.role,
      name: record.name,
      selector,
      href: record.href,
    }
  }

  async press(key: string): Promise<BrowserActResult> {    const page = await this.requirePage()
    await page.keyboard.press(key)
    await sleep(120)
    return {
      url: page.url(),
      title: await page.title().catch(() => ''),
      changed: false,
      tabId: this.tabIdFor(page),
    }
  }

  async scroll(dy: number): Promise<BrowserActResult> {    const page = await this.requirePage()
    await page.mouse.wheel(0, dy)
    await sleep(80)
    return {
      url: page.url(),
      title: await page.title().catch(() => ''),
      changed: false,
      tabId: this.tabIdFor(page),
    }
  }

  async wait(input: { readonly timeoutMs?: number; readonly text?: string } = {}): Promise<{
    readonly url: string
    readonly title: string
    readonly matched: boolean
    readonly tabId?: number
  }> {
    const page = await this.requirePage()
    const timeoutMs = Math.min(Math.max(input.timeoutMs ?? 8_000, 200), 60_000)
    let matched = true
    if (typeof input.text === 'string' && input.text.trim() !== '') {
      try {
        await page.getByText(input.text.trim()).first().waitFor({ timeout: timeoutMs })
        matched = true
      } catch {
        matched = false
      }
    } else {
      await settlePage(page, timeoutMs)
    }
    return {
      url: page.url(),
      title: await page.title().catch(() => ''),
      matched,
      tabId: this.tabIdFor(page),
    }
  }

  async screenshot(): Promise<{ readonly mime: string; readonly base64: string; readonly tabId?: number }> {
    const page = await this.requirePage()
    const buf = await page.screenshot({ type: 'png', fullPage: false })
    return {
      mime: 'image/png',
      base64: buf.toString('base64'),
      tabId: this.tabIdFor(page),
    }
  }

  /** Small crop around the control a pending approval is about. */
  async thumbnail(ref: number): Promise<{ readonly mime: string; readonly base64: string } | null> {
    const page = await this.requirePage()
    // No registry lookup: the DOM stamp is what matters, and a ref can be
    // dropped from the session map while the element is still on the page.
    const locator = page.locator(`[${PLAYWRIGHT_REF_ATTR}="${ref}"]`).first()
    const count = await locator.count().catch(() => 0)
    if (count === 0) return null
    const box = await locator.boundingBox().catch(() => null)
    if (box === null) return null
    const viewport = page.viewportSize() ?? { width: 1280, height: 800 }
    const clip = clampThumbnailClip(box, viewport)
    if (clip === null) return null
    const buffer = await page.screenshot({
      clip,
      type: 'jpeg',
      quality: 60,
      scale: 'css',
      timeout: 5_000,
    }).catch(() => null)
    if (buffer === null) return null
    const base64 = buffer.toString('base64')
    return keepThumbnail(base64) ? { mime: 'image/jpeg', base64 } : null
  }

  async listTabs(): Promise<TabListBody> {
    // Do not ensureReady here — sidebar polls listTabs and must not auto-launch.
    // Agent tool path calls ensureConnected / ensureReady before listTabs.
    const pages = this.context?.pages() ?? []
    if (pages.length === 0) {
      return { tabs: [], boundTabId: null }
    }
    return {
      tabs: await Promise.all(pages.map(async p => ({
        tabId: this.tabIdFor(p),
        title: await p.title().catch(() => ''),
        url: p.url(),
        active: p === this.page,
        // Session bind and read-only scope are layered in install.listTabs.
        bound: p === this.page,
        readOnly: false,
      }))),
      boundTabId: this.page === null ? null : this.tabIdFor(this.page),
    }
  }

  startCapture(): void {
    if (this.capture !== null) return
    const context = this.context
    if (context === null) return
    this.capture = new CaptureBuffer(300)
    for (const page of context.pages()) this.attachCapture(page)
    context.on('page', page => this.attachCapture(page))
  }

  /**
   * Stop recording and drop the buffer. Listeners stay attached (they close over
   * the old buffer), so each one checks that it is still the live buffer.
   */
  stopCapture(): void {
    this.capture = null
  }

  private attachCapture(page: Page): void {
    if (this.capture === null || this.captureStartedPages.has(page)) return
    this.captureStartedPages.add(page)
    const tabId = this.tabIdFor(page)
    const stamp = () => Date.now()
    // Listeners cannot be detached from a live page, so they always read the
    // current buffer: stopCapture() nulls it, and a later startCapture() picks the
    // same listeners back up without attaching duplicates.
    const record = (entry: CaptureEntry): void => {
      this.capture?.push(entry)
    }
    page.on('console', message => {
      if (this.capture === null) return
      try {
        record({
          kind: 'console',
          at: stamp(),
          tabId,
          level: message.type(),
          // Console text can embed a request URL, so it gets the same masking as
          // the network layer; otherwise a failed fetch leaks its query string.
          text: clipText(redactText(message.text()), 500),
          ...(message.location().url === ''
            ? {}
            : { location: redactText(`${message.location().url}:${message.location().lineNumber}`) }),
        })
      } catch {
        // Page went away mid-event; captured data is best-effort.
      }
    })
    page.on('pageerror', error => {
      if (this.capture === null) return
      record({
        kind: 'console',
        at: stamp(),
        tabId,
        level: 'pageerror',
        text: clipText(redactText(error instanceof Error ? error.message : String(error)), 500),
      })
    })
    page.on('request', request => {
      if (this.capture === null) return
      this.requestStart.set(request, performance.now())
    })
    page.on('response', response => {
      if (this.capture === null) return
      const request = response.request()
      const started = this.requestStart.get(request)
      record({
        kind: 'request',
        at: stamp(),
        tabId,
        method: request.method(),
        url: redactUrl(response.url()),
        resourceType: request.resourceType(),
        status: response.status(),
        ...(started === undefined ? {} : { durationMs: Math.round(performance.now() - started) }),
      })
    })
    page.on('requestfailed', request => {
      if (this.capture === null) return
      const started = this.requestStart.get(request)
      record({
        kind: 'request',
        at: stamp(),
        tabId,
        method: request.method(),
        url: redactUrl(request.url()),
        resourceType: request.resourceType(),
        ...(started === undefined ? {} : { durationMs: Math.round(performance.now() - started) }),
        failure: clipText(request.failure()?.errorText ?? 'request failed', 160),
      })
    })
  }

  readCapture(input: {
    readonly kind: CaptureKind
    readonly limit?: number
    readonly clear?: boolean
    readonly tabId?: number
  }): { readonly entries: readonly CaptureEntry[]; readonly dropped: number; readonly skipped: number } {
    if (this.capture === null) return { entries: [], dropped: 0, skipped: 0 }
    return this.capture.read(input.kind, {
      ...(input.limit === undefined ? {} : { limit: input.limit }),
      ...(input.clear === undefined ? {} : { clear: input.clear }),
      ...(input.tabId === undefined ? {} : { tabId: input.tabId }),
    })
  }

  async emulate(input: {
    readonly colorScheme?: 'light' | 'dark' | 'no-preference' | 'reset'
    readonly reducedMotion?: 'reduce' | 'no-preference' | 'reset'
    readonly viewport?: { readonly width: number; readonly height: number }
  }): Promise<EmulateResult> {
    const page = await this.requirePage()
    const applied: string[] = []
    const media: {
      colorScheme?: 'light' | 'dark' | 'no-preference' | null
      reducedMotion?: 'reduce' | 'no-preference' | null
    } = {}
    if (input.colorScheme !== undefined) {
      media.colorScheme = input.colorScheme === 'reset' ? null : input.colorScheme
      applied.push(`colorScheme=${input.colorScheme}`)
    }
    if (input.reducedMotion !== undefined) {
      media.reducedMotion = input.reducedMotion === 'reset' ? null : input.reducedMotion
      applied.push(`reducedMotion=${input.reducedMotion}`)
    }
    if (Object.keys(media).length > 0) await page.emulateMedia(media)
    if (input.viewport !== undefined) {
      const width = Math.min(Math.max(Math.trunc(input.viewport.width), 320), 3840)
      const height = Math.min(Math.max(Math.trunc(input.viewport.height), 240), 2160)
      await page.setViewportSize({ width, height })
      applied.push(`viewport=${width}x${height}`)
    }
    const tabId = this.tabIdFor(page)
    this.rememberEmulation(tabId, input)
    return {
      url: page.url(),
      title: await page.title().catch(() => ''),
      applied,
      tabId: this.tabIdFor(page),
    }
  }

  /** Record a user demonstration across every tab of the dedicated browser. */
  async startDemonstration(): Promise<void> {
    const page = await this.requirePage()
    if (this.demoPage !== null) await this.stopDemonstration().catch(() => undefined)
    this.demoPage = page
    this.demoNavSteps = []
    this.demoPageSteps = []
    const context = page.context()
    if (!this.demoBindingReady) {
      // Steps cross into Node as they happen, so a navigation cannot lose them.
      try {
        await context.exposeBinding('__dshDemoPush', (source, step: DemoStep) => {
          if (this.demoPage === null) return
          const from = (source as { page?: Page }).page
          pushDemoStep(
            this.demoPageSteps,
            from === undefined || from.isClosed() ? step : attachDemoTab(step, this.demoSite(from)),
          )
        })
        this.demoBindingReady = true
      } catch {
        // Already exposed by an earlier demonstration; the recorder keeps sending.
        this.demoBindingReady = true
      }
    }
    // Every open tab, not just the bound one: the user may carry the flow into
    // a tab they opened earlier (docs, admin console, a second account).
    for (const open of context.pages()) this.armDemoPage(open)
    if (this.demoPageHandler === null) {
      this.demoPageHandler = (opened: Page) => {
        if (this.demoPage === null) return
        this.armDemoPage(opened)
      }
      context.on('page', this.demoPageHandler)
    }
  }

  /** Tab id plus the redacted URL of a page, for tagging a step. */
  private demoSite(page: Page): DemoStepSite {
    let raw = ''
    try {
      raw = page.url()
    } catch {
      raw = ''
    }
    return {
      tabId: this.tabIdFor(page),
      ...(/^https?:\/\//i.test(raw) ? { tabUrl: redactUrl(raw) } : {}),
    }
  }

  /**
   * Wire one tab for recording: a navigation watcher (attached once per page)
   * plus the page-side recorder, which is re-injected every call so a second
   * demonstration in the same browser does not silently record nothing.
   */
  private armDemoPage(page: Page): void {
    if (!this.demoTrackedPages.has(page)) {
      this.demoTrackedPages.add(page)
      page.on('framenavigated', frame => {
        if (this.demoPage === null || frame !== page.mainFrame()) return
        const url = frame.url()
        if (!/^https?:\/\//i.test(url)) return
        const safe = redactUrl(url)
        this.demoNavSteps.push({
          kind: 'navigate',
          at: Date.now(),
          url: safe,
          tabId: this.tabIdFor(page),
          tabUrl: safe,
        })
        void frame.page().evaluate(demoRecorderScript()).catch(() => undefined)
      })
    }
    void page.evaluate(demoRecorderScript()).catch(() => undefined)
  }

  /** Stop recording and return the flow, secrets masked, repeats dropped. */
  demonstrationActive(): boolean {
    return this.demoPage !== null
  }

  async stopDemonstration(): Promise<readonly DemoStep[]> {
    const page = this.demoPage
    this.demoPage = null
    if (this.demoPageHandler !== null) {
      this.context?.off('page', this.demoPageHandler)
      this.demoPageHandler = null
    }
    if (page !== null && !page.isClosed()) {
      await page.evaluate(DEMO_STOP_SOURCE).catch(() => undefined)
    }
    for (const other of this.context?.pages() ?? []) {
      if (other === page || other.isClosed()) continue
      await other.evaluate(DEMO_STOP_SOURCE).catch(() => undefined)
    }
    const steps = sanitizeDemoSteps(mergeDemoSteps(this.demoPageSteps, this.demoNavSteps))
    this.demoNavSteps = []
    this.demoPageSteps = []
    return steps
  }

  /** Record what is now emulated on this tab, so snapshot can echo it. */
  private rememberEmulation(
    tabId: number,
    input: {
      readonly colorScheme?: 'light' | 'dark' | 'no-preference' | 'reset'
      readonly reducedMotion?: 'reduce' | 'no-preference' | 'reset'
      readonly viewport?: { readonly width: number; readonly height: number }
    },
  ): void {
    const next = { ...(this.emulationByTab.get(tabId) ?? {}) }
    if (input.colorScheme !== undefined) {
      if (input.colorScheme === 'reset') delete next.colorScheme
      else next.colorScheme = input.colorScheme
    }
    if (input.reducedMotion !== undefined) {
      if (input.reducedMotion === 'reset') delete next.reducedMotion
      else next.reducedMotion = input.reducedMotion
    }
    if (input.viewport !== undefined) {
      next.viewport = {
        width: Math.min(Math.max(Math.trunc(input.viewport.width), 320), 3840),
        height: Math.min(Math.max(Math.trunc(input.viewport.height), 240), 2160),
      }
    }
    if (Object.keys(next).length === 0) this.emulationByTab.delete(tabId)
    else this.emulationByTab.set(tabId, next)
  }

  async followTab(tabId: number, _activate = false): Promise<{
    readonly tabId: number
    readonly url: string
    readonly title: string
  }> {
    await this.ensureReady()
    const candidate = this.tabs.page(tabId)
    if (!this.isLivePage(candidate)) {
      throw new Error(`No running browser tab for tabId ${tabId} (it may have been closed); call browser_list_tabs for current ids`)
    }
    // Refs are kept per tab, so switching back does not force a re-snapshot.
    this.page = candidate
    this.touch(candidate)
    return { tabId, url: candidate.url(), title: await candidate.title().catch(() => '') }
  }

  async bind(tabId: number, _sessionId?: string): Promise<{
    readonly tabId: number
    readonly url: string
    readonly title: string
  }> {
    return this.followTab(tabId, true)
  }

  async dispose(): Promise<void> {
    const ctx = this.context
    const profileDir = this.launchedProfileDir
    this.context = null
    this.page = null
    this.channel = null
    this.launchedProfileDir = null
    this.capture = null
    if (ctx !== null) {
      await ctx.close().catch(() => undefined)
    }
    if (profileDir !== null) {
      stopAgentBrowserProcesses(profileDir)
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => {
    setTimeout(resolve, ms)
  })
}

/** Evaluate expression that installs the page-side demonstration recorder. */
function demoRecorderScript(): string {
  return `(() => { ${DEMO_RECORDER_SOURCE} })()`
}

function clipText(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > max ? `${flat.slice(0, max)}…` : flat
}

/** domcontentloaded + short network quiet (capped) for SPA hydration. */
async function settlePage(page: Page, quietMs = 800): Promise<void> {
  await page.waitForLoadState('domcontentloaded').catch(() => undefined)
  await Promise.race([
    page.waitForLoadState('networkidle').catch(() => undefined),
    sleep(Math.min(Math.max(quietMs, 100), 3_000)),
  ])
  await sleep(50)
}

async function adoptPopup(popup: Page, beforeUrl: string): Promise<boolean> {
  const deadline = Date.now() + 4_000
  while (Date.now() < deadline) {
    if (popup.isClosed()) return false
    const url = popup.url()
    if (/^https?:\/\//i.test(url) && pathsDiffer(beforeUrl, url)) return true
    await sleep(250)
  }
  const url = popup.isClosed() ? '' : popup.url()
  return /^https?:\/\//i.test(url) && pathsDiffer(beforeUrl, url)
}

async function listHttpAnchors(page: Page): Promise<Array<{ href: string; name: string }>> {
  // Keep the evaluate body free of TypeScript syntax (Playwright serializes it).
  return page.evaluate(`(() => {
    var out = [];
    var seen = {};
    var nodes = document.querySelectorAll("a[href], area[href]");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var href = "";
      try {
        href = String(el.href || el.getAttribute("href") || "");
        if (href.indexOf("//") === 0) href = location.protocol + href;
        if (href.charAt(0) === "/") href = new URL(href, location.href).href;
      } catch (e) {
        continue;
      }
      if (!/^https?:\\/\\//i.test(href) || seen[href]) continue;
      seen[href] = true;
      var name = (el.getAttribute("aria-label") || el.innerText || "")
        .replace(/\\s+/g, " ")
        .trim()
        .slice(0, 120);
      out.push({ href: href, name: name || href });
      if (out.length >= 24) break;
    }
    return out;
  })()`) as Promise<Array<{ href: string; name: string }>>
}

// Keep version export discoverable next to driver.
void PLAYWRIGHT_DRIVER_VERSION
