/** Default localhost port for the MV3 extension WebSocket bridge. */
export const BROWSER_AGENT_DEFAULT_PORT = 38_473

export type BrowserBridgeClientMessage =
  | { readonly type: 'hello'; readonly extensionVersion?: string }
  | { readonly type: 'pong'; readonly id: string }
  | {
    readonly type: 'result'
    readonly id: string
    readonly ok: true
    readonly body: unknown
  }
  | {
    readonly type: 'result'
    readonly id: string
    readonly ok: false
    readonly error: string
    readonly needsHuman?: boolean
  }
  | {
    readonly type: 'event'
    readonly name: 'tab-focus-conflict'
    readonly boundTabId: number
    readonly activeTabId: number
  }
  | {
    readonly type: 'event'
    readonly name: 'tab-closed'
    readonly tabId: number
  }

export type BrowserBridgeHostMessage =
  | { readonly type: 'ping'; readonly id: string }
  | { readonly type: 'navigate'; readonly id: string; readonly url: string }
  | { readonly type: 'snapshot'; readonly id: string }
  | {
    readonly type: 'act'
    readonly id: string
    readonly action: 'click' | 'type' | 'scroll'
    readonly ref?: number
    readonly text?: string
    readonly dy?: number
  }
  | { readonly type: 'screenshot'; readonly id: string }
  | { readonly type: 'status'; readonly id: string }
  | {
    readonly type: 'bind'
    readonly id: string
    readonly tabId: number
    readonly sessionId?: string
  }
  | {
    readonly type: 'resolve-conflict'
    readonly id: string
    readonly decision: 'follow' | 'stay'
  }
  | { readonly type: 'list-tabs'; readonly id: string }
  | {
    readonly type: 'follow-tab'
    readonly id: string
    readonly tabId: number
    readonly activate?: boolean
  }
  | {
    readonly type: 'wait'
    readonly id: string
    readonly timeoutMs?: number
    readonly text?: string
  }
  | {
    readonly type: 'extract'
    readonly id: string
    /** Optional focus hint returned to the model; never used for site matching. */
    readonly focus?: string
    readonly maxChars?: number
  }

export interface SnapshotNode {
  readonly ref: number
  readonly role: string
  readonly name: string
  readonly tag?: string
  /** Absolute http(s) href when the control is (or is inside) a link — prefer browser_navigate when click is a no-op. */
  readonly href?: string
  /** True when the node is a password (or similar) field — value never exposed. */
  readonly sensitive?: boolean
}

export interface SnapshotBody {
  readonly url: string
  readonly title: string
  readonly nodes: readonly SnapshotNode[]
  readonly textPreview: string
  readonly needsHuman?: boolean
  readonly tabId?: number
  readonly rebound?: boolean
  readonly conflict?: boolean
  /** How the snapshot was built (accessibility / accessibility+anchors / dom-fallback). */
  readonly source?: string
  /** Optional guidance when the page exposes no navigable hrefs on refs. */
  readonly note?: string
  /** Applied emulation for this tab, when the agent used browser_emulate. */
  readonly emulation?: {
    readonly colorScheme?: string
    readonly reducedMotion?: string
    readonly viewport?: { readonly width: number; readonly height: number }
  }
  /** Page-side harvest counters: how many interactive elements the page had. */
  readonly harvest?: {
    readonly interactive: number
    readonly controls: number
    readonly anchors: number
  }
  /** MV3 extension build id — use to verify desktop:link + browser relaunch. */
  readonly extensionVersion?: string
  /** Live document anchors harvested during snapshot (0 ⇒ harvest failed or page empty). */
  readonly anchorCount?: number
}

export interface ExtractBody {
  readonly url: string
  readonly title: string
  readonly text: string
  readonly truncated: boolean
  readonly focus?: string
  readonly tabId?: number
}

export interface StatusBody {
  readonly connected: true
  readonly url: string
  readonly title: string
  readonly tabId: number
  readonly bound?: boolean
  readonly rebound?: boolean
  readonly conflict?: boolean
}

export interface TabListEntry {
  readonly tabId: number
  readonly title: string
  readonly url: string
  readonly active: boolean
  readonly bound: boolean
  /** User marked the tab read-only: mutating tools fail fast there. Filled by the host layer. */
  readonly readOnly: boolean
}

export interface TabListBody {
  readonly tabs: readonly TabListEntry[]
  readonly boundTabId: number | null
}

export function originOfUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined
    return parsed.origin
  } catch {
    return undefined
  }
}

/**
 * Common two-label public suffixes so two different `*.com.cn` registrable
 * domains are not grouped as one site. Unknown TLDs fall back to the last two labels.
 */
const MULTI_LABEL_PUBLIC_SUFFIXES = new Set([
  'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn', 'ac.cn', 'mil.cn',
  'com.hk', 'net.hk', 'org.hk', 'gov.hk', 'edu.hk', 'idv.hk',
  'com.tw', 'net.tw', 'org.tw', 'gov.tw', 'edu.tw', 'idv.tw',
  'com.mo', 'net.mo', 'org.mo', 'gov.mo', 'edu.mo',
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'ltd.uk', 'plc.uk', 'net.uk', 'sch.uk',
  'co.jp', 'ne.jp', 'or.jp', 'go.jp', 'ac.jp', 'ed.jp', 'gr.jp', 'lg.jp',
  'co.kr', 'or.kr', 'go.kr', 'ac.kr', 'ne.kr', 're.kr',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'asn.au', 'id.au',
  'co.nz', 'net.nz', 'org.nz', 'govt.nz', 'ac.nz', 'school.nz',
  'com.sg', 'net.sg', 'org.sg', 'gov.sg', 'edu.sg',
  'com.my', 'net.my', 'org.my', 'gov.my', 'edu.my',
  'co.in', 'net.in', 'org.in', 'gen.in', 'firm.in', 'ind.in', 'gov.in', 'ac.in', 'edu.in', 'res.in',
  'co.id', 'or.id', 'web.id', 'ac.id', 'go.id', 'mil.id', 'net.id', 'sch.id',
  'co.th', 'or.th', 'ac.th', 'go.th', 'in.th', 'net.th',
  'com.vn', 'net.vn', 'org.vn', 'gov.vn', 'edu.vn', 'info.vn', 'biz.vn',
  'com.ph', 'net.ph', 'org.ph', 'gov.ph', 'edu.ph',
  'com.br', 'net.br', 'org.br', 'gov.br', 'edu.br', 'mil.br',
  'com.mx', 'org.mx', 'gob.mx', 'edu.mx', 'net.mx',
  'com.ar', 'net.ar', 'org.ar', 'gov.ar', 'edu.ar',
  'co.il', 'org.il', 'net.il', 'ac.il', 'gov.il', 'muni.il',
  'com.tr', 'net.tr', 'org.tr', 'gov.tr', 'edu.tr', 'av.tr', 'biz.tr',
  'com.sa', 'net.sa', 'org.sa', 'gov.sa', 'edu.sa',
  'com.eg', 'net.eg', 'org.eg', 'gov.eg', 'edu.eg',
  'co.za', 'org.za', 'net.za', 'gov.za', 'ac.za', 'edu.za',
  'com.ng', 'org.ng', 'gov.ng', 'edu.ng',
  'com.pk', 'net.pk', 'org.pk', 'gov.pk', 'edu.pk',
  'com.ua', 'net.ua', 'org.ua', 'gov.ua', 'edu.ua',
  'com.ru', 'net.ru', 'org.ru', 'pp.ru',
  'co.at', 'or.at', 'ac.at', 'gv.at',
  'com.es', 'nom.es', 'org.es', 'gob.es', 'edu.es',
  'com.pt', 'org.pt', 'gov.pt', 'edu.pt',
  'com.gr', 'net.gr', 'org.gr', 'gov.gr', 'edu.gr',
  'com.co', 'net.co', 'org.co', 'gov.co', 'edu.co',
  'com.pe', 'net.pe', 'org.pe', 'gob.pe', 'edu.pe',
  'com.ve', 'net.ve', 'org.ve', 'gob.ve', 'edu.ve',
  'com.ec', 'org.ec', 'gov.ec', 'edu.ec',
  'com.uy', 'net.uy', 'org.uy', 'gub.uy', 'edu.uy',
])

/**
 * Site key for "允许本站本次会话" and unattended grants: same scheme +
 * registrable domain, so hotel.example.com / www.example.com / example.com share
 * one grant, while unrelated domains and different multi-label public
 * suffixes stay separate. localhost, IP literals and single-label hosts keep
 * their origin (including port).
 */
export function siteKeyOfUrl(url: string): string | undefined {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined
    const host = parsed.hostname.toLowerCase().replace(/\.+$/u, '')
    if (host === '') return undefined
    if (
      host === 'localhost'
      || host.includes(':')
      || /^\d{1,3}(?:\.\d{1,3}){3}$/u.test(host)
      || !host.includes('.')
    ) {
      return parsed.origin
    }
    const labels = host.split('.').filter(label => label !== '')
    if (labels.length <= 2) return `${parsed.protocol}//${host}`
    const lastTwo = labels.slice(-2).join('.')
    const registrable = MULTI_LABEL_PUBLIC_SUFFIXES.has(lastTwo) && labels.length >= 3
      ? labels.slice(-3).join('.')
      : lastTwo
    return `${parsed.protocol}//${registrable}`
  } catch {
    return undefined
  }
}

