import { execFile } from 'node:child_process'
import { createRequire } from 'node:module'
import { promisify } from 'node:util'
import { issueToastActionTicket } from './toast-action-server.ts'
import type { ToastActionTicket } from './toast-action-server.ts'

const execFileAsync = promisify(execFile)
const nodeRequire = createRequire(import.meta.url)

/** Electron's default Windows AUMID for this Desktop product (`Get-StartApps`). */
export const DESKTOP_WINDOWS_APP_USER_MODEL_ID = 'electron.app.DeepSeek Harness'

export type OsNotificationActionId = 'allow-once' | 'allow-session' | 'deny' | 'reply' | 'open'

export interface OsNotificationAction {
  readonly id: OsNotificationActionId
  readonly label: string
}

export interface OsNotificationRequest {
  readonly title: string
  readonly body: string
  readonly tag?: string
  readonly sessionId?: string
  /** Clear-approval pending id — allow/deny resolve against this. */
  readonly approvalId?: string
  readonly actions?: readonly OsNotificationAction[]
  readonly hasReply?: boolean
  readonly replyPlaceholder?: string
}

export interface OsNotificationResult {
  readonly shown: boolean
  readonly channel: 'electron' | 'windows' | 'none'
  /** True when Electron accepted actions / hasReply (events may fire). */
  readonly interactive: boolean
}

export interface OsNotificationHandlers {
  readonly onAction?: (actionId: OsNotificationActionId) => void
  readonly onReply?: (text: string) => void
  readonly onClick?: () => void
}

interface ElectronAppLike {
  readonly getAppUserModelId?: () => string
  readonly getName?: () => string
  readonly name?: string
  readonly focus?: () => void
}

interface ElectronBrowserWindowLike {
  readonly isDestroyed?: () => boolean
  readonly show?: () => void
  readonly focus?: () => void
}

interface ElectronNotificationInstance {
  show(): void
  close?: () => void
  on?: (event: string, listener: (...args: never[]) => void) => void
}

interface ElectronNotificationCtor {
  isSupported?: () => boolean
  new(options: Record<string, unknown>): ElectronNotificationInstance
}

interface ElectronLike {
  readonly app?: ElectronAppLike
  readonly Notification?: ElectronNotificationCtor
  readonly BrowserWindow?: {
    getAllWindows?: () => ElectronBrowserWindowLike[]
    getFocusedWindow?: () => ElectronBrowserWindowLike | null
  }
}

/** Keep interactive notifications alive so action/reply listeners are not GC'd. */
const liveNotes = new Map<string, ElectronNotificationInstance>()

function loadElectron(): ElectronLike | undefined {
  try {
    return nodeRequire('electron') as ElectronLike
  } catch {
    return undefined
  }
}

/**
 * Resolve the Windows toast AppUserModelID so Action Center attributes the
 * toast to DeepSeek Harness / DSH Desktop — never PowerShell.
 */
export function resolveWindowsAppId(
  electron: ElectronLike | undefined = loadElectron(),
): string {
  const fromEnv = process.env.DSH_TOAST_APP_ID?.trim()
  if (fromEnv) return fromEnv

  try {
    const id = electron?.app?.getAppUserModelId?.()
    if (typeof id === 'string' && id.trim() !== '') return id.trim()
  } catch {
    // ignore
  }

  try {
    const name = electron?.app?.getName?.() ?? electron?.app?.name
    if (typeof name === 'string' && name.trim() !== '') {
      return `electron.app.${name.trim()}`
    }
  } catch {
    // ignore
  }

  return DESKTOP_WINDOWS_APP_USER_MODEL_ID
}

/** Bring Desktop to the foreground (best-effort). */
export function focusDesktopWindow(
  electron: ElectronLike | undefined = loadElectron(),
): boolean {
  try {
    const focused = electron?.BrowserWindow?.getFocusedWindow?.()
    if (focused && focused.isDestroyed?.() !== true) {
      focused.show?.()
      focused.focus?.()
      return true
    }
    const windows = electron?.BrowserWindow?.getAllWindows?.() ?? []
    for (const win of windows) {
      if (win.isDestroyed?.() === true) continue
      win.show?.()
      win.focus?.()
      return true
    }
    electron?.app?.focus?.()
    return false
  } catch {
    return false
  }
}

export function electronSupportsInteractive(
  electron: ElectronLike | undefined = loadElectron(),
): boolean {
  if (process.platform !== 'win32') return false
  const NotificationCtor = electron?.Notification
  if (NotificationCtor === undefined) return false
  if (typeof NotificationCtor.isSupported === 'function' && !NotificationCtor.isSupported()) {
    return false
  }
  return true
}

/**
 * Windows Toast XML (ToastGeneric). Pure — unit-tested.
 * Action `arguments` are opaque tokens the activator maps back to decisions
 * (`action=<id>` for Electron foreground, or http://127.0.0.1 ticket URLs for
 * the PowerShell WinRT fallback). Prefer `foreground` with Electron so a click
 * does not open a browser tab.
 */
export function buildWindowsToastXml(input: {
  readonly title: string
  readonly body: string
  readonly launch?: string
  readonly actions?: readonly { readonly content: string; readonly arguments: string }[]
  readonly hasReply?: boolean
  readonly replyPlaceholder?: string
  /** `foreground` = Electron / app; `protocol` = open URI (WinRT http tickets). */
  readonly activationType?: 'foreground' | 'protocol'
}): string {
  const title = escapeXml(input.title.slice(0, 120))
  const body = escapeXml(input.body.slice(0, 240))
  const activation = input.activationType ?? 'protocol'
  const launch = escapeXml((input.launch ?? 'dsh://').slice(0, 500))
  const actionXml = (input.actions ?? [])
    .slice(0, 5)
    .map(action => (
      `<action content="${escapeXml(action.content.slice(0, 40))}" `
      + `arguments="${escapeXml(action.arguments.slice(0, 500))}" `
      + `activationType="${activation}"/>`
    ))
    .join('')
  const inputXml = input.hasReply === true
    ? `<input id="reply" type="text" placeHolderContent="${escapeXml((input.replyPlaceholder ?? '').slice(0, 40))}"/>`
      + `<action content="Reply" arguments="action=reply" activationType="${activation}" hint-inputId="reply"/>`
    : ''
  const actionsBlock = actionXml !== '' || inputXml !== ''
    ? `<actions>${inputXml}${actionXml}</actions>`
    : ''
  return (
    `<toast launch="${launch}" activationType="${activation}">`
    + '<visual><binding template="ToastGeneric">'
    + `<text>${title}</text><text>${body}</text>`
    + `</binding></visual>${actionsBlock}</toast>`
  )
}

/**
 * Build Electron Notification constructor options. Pure — unit-tested.
 * When `interactive` is false, strips actions / hasReply so old Electron stays safe.
 * On Windows interactive path prefer `toastXml` — plain `actions` often render as
 * a read-only toast without buttons.
 */
export function buildElectronNotificationOptions(
  input: OsNotificationRequest,
  interactive: boolean,
  actionArgs?: readonly string[],
): Record<string, unknown> {
  if (interactive && process.platform === 'win32') {
    const useProtocol = actionArgs !== undefined && actionArgs.some(arg => arg.startsWith('http://') || arg.startsWith('https://'))
    const actions = (input.actions ?? []).map((action, index) => ({
      content: action.label,
      arguments: actionArgs?.[index] ?? `action=${action.id}`,
    }))
    return {
      toastXml: buildWindowsToastXml({
        title: input.title,
        body: input.body,
        launch: 'dsh://',
        // Electron: foreground + action=<id> so buttons do not open a browser.
        // WinRT http tickets (rare fallback) still need protocol activation.
        activationType: useProtocol ? 'protocol' : 'foreground',
        ...(actions.length > 0 ? { actions } : {}),
        ...(input.hasReply === true ? { hasReply: true } : {}),
        ...(input.replyPlaceholder === undefined ? {} : { replyPlaceholder: input.replyPlaceholder }),
      }),
    }
  }
  const options: Record<string, unknown> = {
    title: input.title,
    body: input.body,
    silent: false,
  }
  if (input.tag !== undefined && input.tag.trim() !== '') {
    options.tag = input.tag
  }
  if (!interactive) return options
  if (input.hasReply === true) {
    options.hasReply = true
    if (input.replyPlaceholder !== undefined && input.replyPlaceholder.trim() !== '') {
      options.replyPlaceholder = input.replyPlaceholder
    }
  }
  if (input.actions !== undefined && input.actions.length > 0) {
    options.actions = input.actions.map(action => ({
      type: 'button',
      text: action.label,
    }))
  }
  return options
}

function actionIdAt(
  actions: readonly OsNotificationAction[] | undefined,
  index: number,
): OsNotificationActionId | null {
  if (actions === undefined) return null
  const action = actions[index]
  return action?.id ?? null
}

function rememberNote(tag: string | undefined, note: ElectronNotificationInstance): void {
  const key = tag !== undefined && tag.trim() !== '' ? tag : `anon-${Date.now()}`
  const previous = liveNotes.get(key)
  if (previous !== undefined && previous !== note) {
    try {
      previous.close?.()
    } catch {
      // ignore
    }
  }
  liveNotes.set(key, note)
}

function forgetNote(tag: string | undefined, note: ElectronNotificationInstance): void {
  if (tag !== undefined && tag.trim() !== '') {
    if (liveNotes.get(tag) === note) liveNotes.delete(tag)
    return
  }
  for (const [key, value] of liveNotes) {
    if (value === note) liveNotes.delete(key)
  }
}

export function showViaElectron(
  input: OsNotificationRequest,
  handlers: OsNotificationHandlers = {},
  electron: ElectronLike | undefined = loadElectron(),
  actionArgs?: readonly string[],
): { shown: boolean; interactive: boolean } {
  try {
    const NotificationCtor = electron?.Notification
    if (NotificationCtor === undefined) return { shown: false, interactive: false }
    if (typeof NotificationCtor.isSupported === 'function' && !NotificationCtor.isSupported()) {
      return { shown: false, interactive: false }
    }
    const wantInteractive = (input.actions !== undefined && input.actions.length > 0)
      || input.hasReply === true
    const interactive = wantInteractive && electronSupportsInteractive(electron)
    const options = buildElectronNotificationOptions(input, interactive, actionArgs)
    const note = new NotificationCtor(options)

    if (interactive && typeof note.on === 'function') {
      rememberNote(input.tag, note)
      const finish = () => {
        forgetNote(input.tag, note)
        try {
          note.close?.()
        } catch {
          // ignore
        }
      }
      note.on('click', (() => {
        handlers.onClick?.()
      }) as (...args: never[]) => void)
      note.on('action', ((...args: unknown[]) => {
        const index = typeof args[0] === 'number'
          ? args[0]
          : (typeof (args[0] as { actionIndex?: number } | undefined)?.actionIndex === 'number'
            ? (args[0] as { actionIndex: number }).actionIndex
            : typeof args[1] === 'number' ? args[1] : -1)
        const id = actionIdAt(input.actions, index)
        if (id !== null) handlers.onAction?.(id)
        finish()
      }) as (...args: never[]) => void)
      note.on('reply', ((...args: unknown[]) => {
        const text = typeof args[0] === 'string'
          ? args[0]
          : (typeof (args[0] as { reply?: string } | undefined)?.reply === 'string'
            ? (args[0] as { reply: string }).reply
            : typeof args[1] === 'string' ? args[1] : '')
        if (text.trim() !== '') handlers.onReply?.(text)
        finish()
      }) as (...args: never[]) => void)
      note.on('close', (() => {
        forgetNote(input.tag, note)
      }) as (...args: never[]) => void)
    } else if (typeof note.on === 'function' && handlers.onClick !== undefined) {
      note.on('click', (() => {
        handlers.onClick?.()
      }) as (...args: never[]) => void)
    }

    note.show()
    return { shown: true, interactive }
  } catch {
    return { shown: false, interactive: false }
  }
}

function escapeXml(value: string): string {
  return value
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
    .replace(/'/gu, '&apos;')
}

function escapePowerShellSingle(value: string): string {
  return value.replace(/'/gu, "''")
}

/**
 * Windows Action Center toast via PowerShell + WinRT, branded with Desktop AUMID.
 * When `toastXml` includes protocol actions, buttons open the localhost ticket URLs.
 */
async function showViaWindowsToast(
  toastXml: string,
  appId: string,
): Promise<boolean> {
  if (process.platform !== 'win32') return false
  const xml = escapePowerShellSingle(toastXml)
  const script = [
    "$ErrorActionPreference = 'Stop'",
    '[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null',
    '[Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null',
    `$xml = '${xml}'`,
    '$doc = New-Object Windows.Data.Xml.Dom.XmlDocument',
    '$doc.LoadXml($xml)',
    `$appId = '${escapePowerShellSingle(appId)}'`,
    '$toast = [Windows.UI.Notifications.ToastNotification]::new($doc)',
    '[Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId).Show($toast)',
  ].join('; ')
  try {
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true,
      timeout: 8_000,
      env: process.env,
    })
    return true
  } catch {
    return false
  }
}

/** Prefer Electron native notification; on Windows fall back to WinRT under Desktop AUMID. */
export async function showOsNotificationNow(
  input: OsNotificationRequest,
  handlers: OsNotificationHandlers = {},
): Promise<OsNotificationResult> {
  const title = input.title.trim()
  const body = input.body.trim()
  if (title === '' || body === '') {
    return { shown: false, channel: 'none', interactive: false }
  }
  // Vitest loads this module in Node, where Electron Notification is missing and
  // the Windows fallback would post a real Action Center toast. Never do that.
  if (process.env.VITEST === 'true') {
    return { shown: false, channel: 'none', interactive: false }
  }
  const payload: OsNotificationRequest = {
    title: title.slice(0, 120),
    body: body.slice(0, 240),
    ...(input.tag === undefined ? {} : { tag: input.tag }),
    ...(input.sessionId === undefined ? {} : { sessionId: input.sessionId }),
    ...(input.approvalId === undefined ? {} : { approvalId: input.approvalId }),
    ...(input.actions === undefined ? {} : { actions: input.actions }),
    ...(input.hasReply === true ? { hasReply: true } : {}),
    ...(input.replyPlaceholder === undefined ? {} : { replyPlaceholder: input.replyPlaceholder }),
  }

  const wantInteractive = (payload.actions !== undefined && payload.actions.length > 0)
    || payload.hasReply === true

  // Prefer Electron with opaque `action=<id>` arguments (foreground). Do not
  // attach http:// toast-action URLs here — those open a browser “已处理” tab.
  const electron = loadElectron()
  const electronResult = showViaElectron(payload, handlers, electron)
  if (electronResult.shown) {
    return {
      shown: true,
      channel: 'electron',
      interactive: electronResult.interactive,
    }
  }

  // PowerShell WinRT fallback (no Electron Notification): protocol http tickets.
  let ticket: ToastActionTicket | null = null
  let actionArgs: string[] | undefined
  if (wantInteractive && process.platform === 'win32' && payload.actions !== undefined) {
    try {
      ticket = await issueToastActionTicket({
        actionIds: payload.actions.map(action => action.id),
        onAction: actionId => {
          handlers.onAction?.(actionId)
        },
      })
      actionArgs = payload.actions.map(action => ticket!.actionUrl(action.id))
    } catch {
      ticket = null
      actionArgs = undefined
    }
  }

  if (process.platform === 'win32') {
    const toastXml = buildWindowsToastXml({
      title: payload.title,
      body: payload.body,
      launch: 'dsh://',
      activationType: actionArgs !== undefined ? 'protocol' : 'foreground',
      ...(payload.actions !== undefined && actionArgs !== undefined
        ? {
          actions: payload.actions.map((action, index) => ({
            content: action.label,
            arguments: actionArgs![index] ?? `action=${action.id}`,
          })),
        }
        : {}),
      ...(payload.hasReply === true ? { hasReply: true } : {}),
      ...(payload.replyPlaceholder === undefined ? {} : { replyPlaceholder: payload.replyPlaceholder }),
    })
    if (await showViaWindowsToast(toastXml, resolveWindowsAppId(electron))) {
      return {
        shown: true,
        channel: 'windows',
        interactive: ticket !== null,
      }
    }
  }

  ticket?.dispose()
  return { shown: false, channel: 'none', interactive: false }
}
