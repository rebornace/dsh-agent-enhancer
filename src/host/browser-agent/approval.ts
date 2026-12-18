import { originOfUrl, siteKeyOfUrl } from './protocol.ts'

export type BrowserApprovalDecision = 'allow-once' | 'allow-origin' | 'deny'

/**
 * How long one approval card waits for a person before timing out. Kept in
 * step with the browser human-wait budget (15 minutes) and separated from the
 * tool operation budget so the card never disappears on a 60s default tool
 * timeout while the user is away.
 */
export const BROWSER_APPROVAL_WAIT_MS = 15 * 60_000

/** Thrown when nobody answered an approval card before BROWSER_APPROVAL_WAIT_MS. */
export class BrowserApprovalTimeoutError extends Error {
  override readonly name = 'BrowserApprovalTimeoutError'
  readonly timeoutMs: number

  constructor(timeoutMs: number = BROWSER_APPROVAL_WAIT_MS) {
    const minutes = Math.max(1, Math.round(timeoutMs / 60_000))
    super(`等待批准超过 ${minutes} 分钟，本次浏览器操作未执行。`)
    this.timeoutMs = timeoutMs
  }
}

export interface BrowserApprovalRequest {
  readonly id: string
  readonly sessionId: string
  readonly tool: string
  readonly summary: string
  readonly url?: string
  readonly origin?: string
  /** JPEG crop of the control under discussion, for the card to show. */
  readonly thumbnail?: { readonly mime: string; readonly base64: string }
}

/** A time- and action-bounded grant for one session+origin (unattended flow runs). */
export interface BrowserOriginGrant {
  readonly sessionId: string
  readonly origin: string
  readonly expiresAt: number
  /** How many mutating calls it still covers. */
  remaining: number
}

type Pending = {
  readonly request: BrowserApprovalRequest
  readonly resolve: (decision: BrowserApprovalDecision) => void
  readonly reject: (error: Error) => void
  readonly cleanup: () => void
}

export interface BrowserApprovalGateOptions {
  /** Approval wait budget in ms; defaults to BROWSER_APPROVAL_WAIT_MS. */
  readonly timeoutMs?: number
}

/** In-memory approval gate for mutating browser tools (dialog-driven only). */
export class BrowserApprovalGate {
  private readonly pending = new Map<string, Pending>()
  /** Session-scoped "allow this site" keys (siteKeyOfUrl, subdomains share). */
  private readonly allowedOrigins = new Map<string, Set<string>>()
  private readonly grants = new Map<string, BrowserOriginGrant>()
  private readonly waitTimeoutMs: number
  private seq = 0
  private listener: ((request: BrowserApprovalRequest | null) => void) | undefined

  constructor(options: BrowserApprovalGateOptions = {}) {
    const configured = options.timeoutMs ?? BROWSER_APPROVAL_WAIT_MS
    this.waitTimeoutMs = Number.isFinite(configured) && configured > 0 ? configured : 0
  }

  setListener(listener: ((request: BrowserApprovalRequest | null) => void) | undefined): void {
    this.listener = listener
  }

  allowedOriginList(sessionId?: string): readonly string[] {
    if (sessionId !== undefined) {
      return [...(this.allowedOrigins.get(sessionId) ?? [])]
    }
    const all = new Set<string>()
    for (const set of this.allowedOrigins.values()) {
      for (const origin of set) all.add(origin)
    }
    return [...all]
  }

  /**
   * Allow mutations on one origin for a while, without a card. Used when the
   * user marked a saved flow "允许无人值守运行": the grant covers that run and
   * the repairs it needs, then expires on time or after N actions.
   */
  grantOrigin(input: {
    readonly sessionId: string
    readonly url: string
    readonly ttlMs: number
    readonly actions: number
  }): boolean {
    const site = siteKeyOfUrl(input.url)
    if (site === undefined || input.actions <= 0 || input.ttlMs <= 0) return false
    this.grants.set(this.grantKey(input.sessionId, site), {
      sessionId: input.sessionId,
      origin: site,
      expiresAt: Date.now() + input.ttlMs,
      remaining: input.actions,
    })
    return true
  }

  /** Drop the grant for one site, e.g. because its run was denied. */
  revokeOrigin(input: { readonly sessionId: string; readonly url: string }): boolean {
    const site = siteKeyOfUrl(input.url)
    if (site === undefined) return false
    return this.grants.delete(this.grantKey(input.sessionId, site))
  }

  /** Active grants, for the panel and for tests. */
  activeGrants(): readonly BrowserOriginGrant[] {
    this.pruneGrants()
    return [...this.grants.values()]
  }

  clearSession(sessionId: string): void {
    this.allowedOrigins.delete(sessionId)
    for (const [key, grant] of [...this.grants]) {
      if (grant.sessionId === sessionId) this.grants.delete(key)
    }
    for (const [id, entry] of [...this.pending]) {
      if (entry.request.sessionId !== sessionId) continue
      this.pending.delete(id)
      entry.cleanup()
      entry.reject(new Error('browser approval cancelled: session cleared'))
    }
    this.emitTop()
  }

  clearAll(): void {
    this.allowedOrigins.clear()
    for (const [, entry] of this.pending) {
      entry.cleanup()
      entry.reject(new Error('browser approval cancelled'))
    }
    this.pending.clear()
    this.emitTop()
  }

  current(): BrowserApprovalRequest | null {
    const first = this.pending.values().next().value as Pending | undefined
    return first?.request ?? null
  }

  /** Crop for one pending approval, or null when it is gone or had none. */
  thumbnailFor(id: string): { readonly mime: string; readonly base64: string } | null {
    return this.pending.get(id)?.request.thumbnail ?? null
  }

  /**
   * Returns true when the action may proceed without prompting.
   * Read-only tools should skip this gate entirely.
   */
  isPreauthorized(sessionId: string, url: string | undefined): boolean {
    const site = url === undefined ? undefined : siteKeyOfUrl(url)
    if (site === undefined) return false
    if (this.allowedOrigins.get(sessionId)?.has(site) === true) return true
    const key = this.grantKey(sessionId, site)
    const grant = this.grants.get(key)
    if (grant === undefined) return false
    if (grant.expiresAt <= Date.now() || grant.remaining <= 0) {
      this.grants.delete(key)
      return false
    }
    grant.remaining -= 1
    if (grant.remaining <= 0) this.grants.delete(key)
    return true
  }

  private grantKey(sessionId: string, origin: string): string {
    return sessionId + '\u0000' + origin
  }

  private pruneGrants(): void {
    const now = Date.now()
    for (const [key, grant] of [...this.grants]) {
      if (grant.expiresAt <= now || grant.remaining <= 0) this.grants.delete(key)
    }
  }

  async requestApproval(input: {
    readonly sessionId: string
    readonly tool: string
    readonly summary: string
    readonly url?: string
    readonly signal: AbortSignal
    /** When true, skip session-origin short-circuit (e.g. Alt+click while disconnected). */
    readonly forcePrompt?: boolean
    /** Crop of the control, captured before the card appears. */
    readonly thumbnail?: { readonly mime: string; readonly base64: string }
  }): Promise<'allow' | 'deny'> {
    if (!input.forcePrompt && this.isPreauthorized(input.sessionId, input.url)) return 'allow'
    if (input.signal.aborted) return 'deny'

    this.seq += 1
    const id = `ba-${this.seq}`
    const origin = input.url === undefined ? undefined : originOfUrl(input.url)
    const site = input.url === undefined ? undefined : siteKeyOfUrl(input.url)
    const request: BrowserApprovalRequest = {
      id,
      sessionId: input.sessionId,
      tool: input.tool,
      summary: input.summary,
      ...(input.url === undefined ? {} : { url: input.url }),
      ...(origin === undefined ? {} : { origin }),
      ...(input.thumbnail === undefined ? {} : { thumbnail: input.thumbnail }),
    }

    const decision = await new Promise<BrowserApprovalDecision>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      const cleanup = () => {
        input.signal.removeEventListener('abort', onAbort)
        if (timer !== undefined) {
          clearTimeout(timer)
          timer = undefined
        }
      }
      const onAbort = () => {
        const entry = this.pending.get(id)
        if (entry === undefined) return
        this.pending.delete(id)
        cleanup()
        reject(new Error('browser approval aborted'))
        this.emitTop()
      }
      const onTimeout = () => {
        const entry = this.pending.get(id)
        if (entry === undefined) return
        this.pending.delete(id)
        cleanup()
        reject(new BrowserApprovalTimeoutError(this.waitTimeoutMs))
        this.emitTop()
      }
      this.pending.set(id, {
        request,
        resolve,
        reject,
        cleanup,
      })
      if (this.waitTimeoutMs > 0) {
        timer = setTimeout(onTimeout, this.waitTimeoutMs)
        ;(timer as { unref?: () => void }).unref?.()
      }
      input.signal.addEventListener('abort', onAbort, { once: true })
      this.emitTop()
    })

    if (decision === 'deny') return 'deny'
    if (decision === 'allow-origin' && site !== undefined) {
      let set = this.allowedOrigins.get(input.sessionId)
      if (set === undefined) {
        set = new Set()
        this.allowedOrigins.set(input.sessionId, set)
      }
      set.add(site)
    }
    return 'allow'
  }

  resolve(id: string, decision: BrowserApprovalDecision): boolean {
    const entry = this.pending.get(id)
    if (entry === undefined) return false
    this.pending.delete(id)
    entry.cleanup()
    entry.resolve(decision)
    this.emitTop()
    return true
  }

  private emitTop(): void {
    this.listener?.(this.current())
  }
}
