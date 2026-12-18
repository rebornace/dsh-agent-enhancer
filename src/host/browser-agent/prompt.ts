import type { Context } from '@deepseek-ai/cordis'

type SystemPromptService = {
  readonly section: (section: {
    readonly name: string
    readonly order: number
    readonly text: string | ((context: unknown) => string)
    readonly interpolate?: boolean
  }) => () => void
  readonly getSectionOrder?: (name: string) => number
}

const SECTION_NAME = 'agent-enhancer:browser-agent'

/** Site-agnostic guidance (Playwright MCP / browser-use style). No per-site scrapers. */
const GUIDANCE = [
  '## Browser agent (Desktop dedicated browser: Safari/Chrome on Mac, Chrome/Edge on Windows)',
  'When the user asks to open a website, browse the web, click pages, fill forms, read on-page content, log into a site, or verify UI in a real browser, you MUST use the browser_* tools — do not only describe steps or ask the user to open a browser manually.',
  'Do NOT require the words 浏览器/打开/访问. A request that names a website or URL and asks to look up, check, compare, list, count, collect, extract, or save live page data (e.g. “查一下携程厦门集美区的五星级酒店，统计并保存 CSV”, “看看某站今天的榜单”, “把搜索结果整理出来”) is a website task and MUST start with browser_navigate to that URL, then browser_collect / browser_snapshot / browser_extract. Reserve web_search / web_fetch for raw facts when no page interaction or structured list collection is needed.',
  'Do NOT open the system default browser via shell (Start-Process, open, xdg-open, cmd start). That bypasses the dedicated browser agent. Use browser_navigate (and then snapshot/click) instead. web_fetch / web_search are fine for raw HTTP/API reads, not as a substitute for interactive browsing. For website tasks, browser_* / browser_collect are the primary tools — do not route webpage visits through cua_run_code, PowerShell Invoke-WebRequest, or ad-hoc Playwright scripts when the browser agent is enabled and available.',
  'Goal phases: (1) reach the target page once, (2) stay and observe/extract, (3) answer the user. Do not keep navigating without a new user goal.',
  'Preferred loop: browser_navigate (or reuse a tab) → browser_wait if slow → browser_snapshot → click/type/scroll using listed refs → browser_snapshot or browser_extract again.',
  'browser_navigate replaces the current tab by default. When the user asks to open another site without closing the current one, compare two pages, or keep a previous page (search results, docs, etc.), call browser_navigate with newTab=true. Then browser_list_tabs / browser_follow_tab (or the Desktop sidebar tab list) to switch.',
  'Perception is accessibility-tree based (Playwright MCP style): prefer refs that show href=…. browser_screenshot exists but is optional — do not wait for screenshots; dead clicks are usually missing hrefs on SPA cards, not missing vision.',
  'If browser_click leaves pathname unchanged and that ref has an http(s) href, the host may open that same href once. If the tool says the ref has no href / lists page_links: do NOT re-click the same ref — browser_navigate once to a page_links URL or pick another ref that lists href=. Never invent URLs.',
  'Below-the-fold or long content: browser_scroll → browser_wait → browser_extract. Report what extract returns; do not hop to unrelated pages.',
  'Structured list scraping (many rows: products, search results, tables, articles, pagination, infinite scroll): use browser_collect with item + fields selectors and nextSelector/urlTemplate/scroll. Let the host collect in one call and prefer saveTo to write CSV/JSON (supports {date}/{time}) into the workspace; do not loop browser_snapshot/browser_extract per row. For repeated jobs save the config with saveRecipe:"<name>" and later run browser_collect { recipe:"<name>", maxPages?, maxItems?, saveTo? }; manage saved recipes with browser_collect_recipes. Use concurrency (2-4) only with urlTemplate and retries for flaky pages. If you already have the page open or its http(s) URL, collect with browser_collect instead of fetching raw HTML via shell curl/Invoke-WebRequest or ad-hoc Playwright scripts. If you do not know the CSS selectors yet, probe sparingly with browser_collect on a plausible container (article, li, [class*=card], [class*=item]) or read browser_snapshot/browser_extract, then reuse the class names it reveals; stop probing once a field set returns real rows. Small saved results (<=25 rows) include every row in the preview; for larger results read the saved file before counting or summarizing.',
  'The dedicated browser can run in background/headless mode (no visible window) when enabled in 设置 → 浏览器控制 → 浏览器与运行方式 → 后台静默运行; browser_screenshot still works.',
  'The dedicated browser auto-launches when needed; never tell the user to click “Launch browser agent” unless the tool error says so.',
  'Mutation tools may pause for an in-app Allow card — wait for allow/deny.',
  'When the user says they will show you how something works (演示 / 示范 / 我操作你看), or you cannot work out a flow after a couple of attempts, call browser_demonstrate with one short instruction instead of guessing. It blocks until the user presses Continue and returns numbered steps.',
  'browser_demonstrate returns click/fill/Enter/navigation steps with role + name. Replay them with browser_snapshot, then act by role and name; the selectors in the steps are for humans, and refs change between runs. If the tool reports that demonstration recording is off, ask the user to enable 设置 → 浏览器控制 → 工具与采集 → 演示录制.',
  'A saved flow that only opens a list page and paginates (next-page click or scroll) can be converted in the sidebar (流程 → ⋯ → 转为快速采集) into a deterministic browser_collect recipe with no model calls per page; after conversion run it with browser_collect { recipe } and list recipes with browser_collect_recipes. If conversion is refused because the flow contains filters/forms/other clicks, keep replaying the saved flow (also model-free step replay) or write a browser_collect recipe once with saveRecipe after reaching the list.',
  'Pass replay: true when the user wants you to just do it ("然后你来"), not to read a list. Replay runs the recorded steps unattended and stops at the first step it cannot reproduce (a masked secret, a <select>, a control that moved). When it stops, do the remaining steps yourself and never say the flow completed.',
  'Login / captcha / 2FA: NEVER type passwords. When needs_human appears, call browser_ask_user and STOP until the user finishes in the dedicated window. A bare “Log in” chip on a normal page is not a wall.',
  'Do not invent page content or refs. Prefer finishing the user task over exploring more pages.',
].join('\n')

/**
 * Soft-register system-prompt guidance while Browser agent is enabled.
 * Uses ctx.get('systemPrompt') so missing inject does not hard-fail the plugin.
 */
export function registerBrowserAgentPrompt(ctx: Context): () => void {
  let disposeSection: (() => void) | undefined
  try {
    const service = ctx.get('systemPrompt') as SystemPromptService | undefined
    if (service === undefined || typeof service.section !== 'function') {
      return () => undefined
    }
    const order = typeof service.getSectionOrder === 'function'
      ? service.getSectionOrder('TOOL_COMPUTER_USE') + 10
      : 3010
    disposeSection = service.section({
      name: SECTION_NAME,
      order,
      text: GUIDANCE,
      interpolate: false,
    })
  } catch {
    return () => undefined
  }
  return () => {
    try {
      disposeSection?.()
    } catch {
      // ignore
    }
  }
}
