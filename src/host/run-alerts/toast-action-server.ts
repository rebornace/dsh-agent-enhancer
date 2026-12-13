/**
 * Localhost catcher for Windows toast action buttons.
 *
 * Host often cannot use Electron Notification (plugin runs outside the
 * Electron main process). PowerShell WinRT toasts can still show buttons when
 * each action opens http://127.0.0.1:<port>/… — we handle that GET, fire the
 * decision callback, and return a tiny “done” page.
 */

import { createServer } from 'node:http'
import type { Server } from 'node:http'
import { randomBytes } from 'node:crypto'

/** Mirrors OsNotificationActionId — kept local to avoid a notify.ts cycle. */
export type ToastActionId = 'allow-once' | 'allow-session' | 'deny' | 'reply' | 'open'

export interface ToastActionTicket {
  readonly token: string
  readonly baseUrl: string
  actionUrl(actionId: ToastActionId): string
  dispose(): void
}

interface PendingTicket {
  readonly actions: ReadonlySet<ToastActionId>
  readonly onAction: (actionId: ToastActionId) => void
  readonly expiresAt: number
}

let server: Server | null = null
let listenPromise: Promise<number> | null = null
const pending = new Map<string, PendingTicket>()

const TTL_MS = 30 * 60 * 1_000
/** Tiny auto-close page — WinRT protocol activation still opens a tab; keep it blank. */
const DONE_HTML = `<!doctype html><meta charset="utf-8"><title></title>
<script>try{window.close()}catch(e){}setTimeout(function(){try{window.close()}catch(e){}},50)</script>
<body></body>`

function pruneExpired(now = Date.now()): void {
  for (const [token, ticket] of pending) {
    if (ticket.expiresAt <= now) pending.delete(token)
  }
}

async function ensureServer(): Promise<number> {
  if (server !== null) {
    const address = server.address()
    if (address !== null && typeof address === 'object') return address.port
  }
  if (listenPromise !== null) return listenPromise
  listenPromise = new Promise<number>((resolve, reject) => {
    const next = createServer((req, res) => {
      try {
        const host = req.headers.host ?? '127.0.0.1'
        const url = new URL(req.url ?? '/', `http://${host}`)
        if (url.pathname !== '/toast-action') {
          res.writeHead(404).end('not found')
          return
        }
        pruneExpired()
        const token = url.searchParams.get('t') ?? ''
        const actionRaw = url.searchParams.get('a')
        const action = actionRaw !== null && isActionId(actionRaw) ? actionRaw : null
        const ticket = pending.get(token)
        const ok = ticket !== undefined
          && action !== null
          && ticket.actions.has(action)
        if (ok && action !== null) {
          pending.delete(token)
          try {
            ticket.onAction(action)
          } catch {
            // decision handlers must not crash the toast server
          }
        }
        res.writeHead(ok ? 200 : 410, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(DONE_HTML)
      } catch {
        res.writeHead(500).end('error')
      }
    })
    next.once('error', error => {
      listenPromise = null
      server = null
      reject(error)
    })
    next.listen(0, '127.0.0.1', () => {
      server = next
      const address = next.address()
      if (address === null || typeof address === 'string') {
        reject(new Error('toast action server has no port'))
        return
      }
      resolve(address.port)
    })
  })
  return listenPromise
}

const ACTION_IDS: readonly ToastActionId[] = [
  'allow-once',
  'allow-session',
  'deny',
  'reply',
  'open',
]

function isActionId(value: string): value is ToastActionId {
  return (ACTION_IDS as readonly string[]).includes(value)
}

/**
 * Reserve a one-shot toast action endpoint. Caller must dispose() if the toast
 * is abandoned without a click (we also TTL-prune).
 */
export async function issueToastActionTicket(input: {
  readonly actionIds: readonly ToastActionId[]
  readonly onAction: (actionId: ToastActionId) => void
  readonly locale?: 'zh' | 'en'
}): Promise<ToastActionTicket> {
  const port = await ensureServer()
  const token = randomBytes(16).toString('hex')
  const allowed = new Set(input.actionIds.filter(isActionId))
  pending.set(token, {
    actions: allowed,
    onAction: input.onAction,
    expiresAt: Date.now() + TTL_MS,
  })
  const baseUrl = `http://127.0.0.1:${port}`
  const lang = input.locale === 'en' ? 'en' : 'zh'
  return {
    token,
    baseUrl,
    actionUrl(actionId) {
      return `${baseUrl}/toast-action?t=${token}&a=${encodeURIComponent(actionId)}&lang=${lang}`
    },
    dispose() {
      pending.delete(token)
    },
  }
}

/** Test helper — wipe in-memory tickets between cases. */
export function resetToastActionServerForTests(): void {
  pending.clear()
}
