import { createElement, useEffect, useRef, useState } from 'react'
import { Toast } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RunAlertsLevel } from '../../config.ts'
import type { BrowserAgentSnapshot } from '../../host/rpc.ts'
import {
  agentEnhancerBrowserAgentSnapshot,
  agentEnhancerClearApprovalSnapshot,
  agentEnhancerRunAlertConversationSnippet,
  agentEnhancerRunAlertTakeFocus,
} from '../remote.ts'
import { runAlertCopy } from './copy.ts'
import { RunAlertDedupe } from './dedupe.ts'
import { detectSessionError, detectStatusEdges } from './detect.ts'
import { ensureNotificationPermission, showSystemNotification } from './deliver.ts'
import { deliverChannel, isAway, shouldDeliverAlert } from './gate.ts'
import type { RunAlertEvent, SessionStatusFace, SessionStatusMap } from './types.ts'

export interface RunAlertsHostProps {
  readonly t: TranslateNS<'agent-enhancer'>
  /** Cordis client context — typed loosely so Desktop Context assigns cleanly. */
  readonly ctx?: { get?: (key: string) => unknown; remote?: unknown }
  readonly useSessionStatus?: PropsRuntime<'shell.overlay'>['useSessionStatus']
  /** Latest level from settings (read on each deliver). */
  readonly getLevel: () => RunAlertsLevel
  /** Host remote for Electron / Windows OS notifications. */
  readonly getRemote?: () => unknown
  /** When true, also synthesize alerts from browser-agent pending / needsHuman. */
  readonly browserAgentEnabled?: () => boolean
}

interface ToastBanner {
  readonly key: number
  readonly text: string
  readonly tone?: 'success'
}

function asStatusMap(snapshot: unknown): SessionStatusMap {
  if (snapshot instanceof Map) {
    return snapshot as SessionStatusMap
  }
  const map = new Map<SessionId, SessionStatusFace>()
  if (snapshot !== null && typeof snapshot === 'object') {
    for (const [key, value] of Object.entries(snapshot as Record<string, SessionStatusFace>)) {
      map.set(key as SessionId, value)
    }
  }
  return map
}

function sessionListSnapshot(ctx: RunAlertsHostProps['ctx']): {
  byId?: Record<string, { retainedBy?: { mainView?: number } }>
} | undefined {
  try {
    const sessions = ctx?.get?.('sessions') as {
      list?: {
        getSnapshot?: () => unknown
        value?: unknown
      }
    } | undefined
    const snap = sessions?.list?.getSnapshot?.() ?? sessions?.list?.value
    if (snap !== null && typeof snap === 'object') {
      return snap as {
        byId?: Record<string, { retainedBy?: { mainView?: number } }>
      }
    }
  } catch {
    // ignore
  }
  return undefined
}

function isMainViewSession(ctx: RunAlertsHostProps['ctx'], sessionId: SessionId): boolean {
  try {
    const sessions = ctx?.get?.('sessions') as {
      retainInfo?: (id: string) => { getSnapshot?: () => { retainedBy?: { mainView?: number } } }
    } | undefined
    const info = sessions?.retainInfo?.(sessionId)?.getSnapshot?.()
    if (info !== undefined) return (info.retainedBy?.mainView ?? 0) > 0
  } catch {
    // fall through to list row
  }
  const row = sessionListSnapshot(ctx)?.byId?.[sessionId]
  return (row?.retainedBy?.mainView ?? 0) > 0
}

function readWindowFocused(): boolean {
  try {
    return typeof document !== 'undefined' && document.hasFocus()
  } catch {
    return true
  }
}

function openAlertSession(ctx: RunAlertsHostProps['ctx'], sessionId?: string): void {
  if (sessionId !== undefined && sessionId !== '') {
    try {
      const uiWorkspace = ctx?.get?.('uiWorkspace') as {
        openSession?: (id: string) => void
      } | undefined
      uiWorkspace?.openSession?.(sessionId)
    } catch {
      // ignore
    }
  }
  try {
    window.focus()
  } catch {
    // ignore
  }
}

export function RunAlertsHost(props: RunAlertsHostProps) {
  const previousRef = useRef<SessionStatusMap | undefined>(undefined)
  const dedupeRef = useRef(new RunAlertDedupe())
  const toastSeq = useRef(0)
  const propsRef = useRef(props)
  propsRef.current = props
  const hiddenRef = useRef(
    typeof document !== 'undefined' && document.visibilityState === 'hidden',
  )
  const focusedRef = useRef(readWindowFocused())
  const pendingToastRef = useRef<ToastBanner | null>(null)
  const [toast, setToast] = useState<ToastBanner | null>(null)
  const [awayTick, setAwayTick] = useState(0)

  const statusSnapshot = typeof props.useSessionStatus === 'function'
    ? props.useSessionStatus(snapshot => snapshot)
    : undefined

  const syncAway = () => {
    hiddenRef.current = document.visibilityState === 'hidden'
    focusedRef.current = readWindowFocused()
    setAwayTick(value => value + 1)
    if (focusedRef.current && !hiddenRef.current && pendingToastRef.current !== null) {
      const pending = pendingToastRef.current
      pendingToastRef.current = null
      setToast(pending)
    }
  }

  useEffect(() => {
    void ensureNotificationPermission()
  }, [])

  useEffect(() => {
    const onVisibility = () => { syncAway() }
    const onFocus = () => { syncAway() }
    const onBlur = () => { syncAway() }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  const showToast = (banner: Omit<ToastBanner, 'key'>) => {
    toastSeq.current += 1
    const next = { key: toastSeq.current, ...banner }
    if (!focusedRef.current || hiddenRef.current) {
      pendingToastRef.current = next
      return
    }
    setToast(next)
  }

  const deliver = (event: RunAlertEvent) => {
    const current = propsRef.current
    const hidden = hiddenRef.current
    const focused = focusedRef.current
    const level = current.getLevel()
    if (!dedupeRef.current.accept(event)) return
    if (!shouldDeliverAlert({
      level,
      documentHidden: hidden,
      windowFocused: focused,
      isMainView: isMainViewSession(current.ctx, event.sessionId),
    })) return

    const channel = deliverChannel({ documentHidden: hidden, windowFocused: focused })
    const tone = event.kind === 'finished' ? 'success' as const : undefined
    const remote = current.getRemote?.()

    const finish = (copy: { readonly title: string; readonly body: string }, extras?: {
      readonly approvalId?: string
      readonly actions?: Array<{ id: 'allow-once' | 'allow-session' | 'deny'; label: string }>
      readonly hasReply?: boolean
      readonly replyPlaceholder?: string
    }) => {
      if (channel === 'notification') {
        void showSystemNotification({
          // Title = status; body = this turn's user prompt (never session/project title).
          title: copy.title,
          body: copy.body,
          tag: `agent-enhancer-run-alert:${event.sessionId}:${event.kind}:${event.pendingKind ?? ''}`,
          sessionId: String(event.sessionId),
          remote,
          onOpen: sessionId => {
            openAlertSession(propsRef.current.ctx, sessionId)
          },
          ...(extras?.approvalId === undefined ? {} : { approvalId: extras.approvalId }),
          ...(extras?.actions === undefined ? {} : { actions: extras.actions }),
          ...(extras?.hasReply === true ? { hasReply: true } : {}),
          ...(extras?.replyPlaceholder === undefined ? {} : { replyPlaceholder: extras.replyPlaceholder }),
        }).then(ok => {
          if (ok) return
          showToast({ text: `${copy.title} · ${copy.body}`, tone })
        })
        return
      }
      showToast({ text: `${copy.title} · ${copy.body}`, tone })
    }

    const withConversation = async (
      detail: string | undefined,
      extras?: {
        readonly approvalId?: string
        readonly actions?: Array<{ id: 'allow-once' | 'allow-session' | 'deny'; label: string }>
        readonly hasReply?: boolean
        readonly replyPlaceholder?: string
      },
    ) => {
      // Never fall back to displayTitle / project task name — empty → sessionId in copy.
      let conversation = ''
      if (remote !== undefined) {
        try {
          const snippet = await agentEnhancerRunAlertConversationSnippet.invoke(remote, {
            sessionId: String(event.sessionId),
          })
          if (typeof snippet.text === 'string' && snippet.text.trim() !== '') {
            conversation = snippet.text.trim()
          }
        } catch {
          // leave empty; copy uses sessionId rather than a misleading task title
        }
      }
      finish(runAlertCopy(current.t, event, conversation, detail), extras)
    }

    if (event.kind === 'pending' && event.pendingKind === 'approval' && remote !== undefined) {
      void agentEnhancerClearApprovalSnapshot.invoke(remote).then(snap => {
        const pending = snap.pending
        const match = pending !== null && pending.sessionId === String(event.sessionId)
        const detail = match ? pending.headline : undefined
        void withConversation(detail, match
          ? {
            approvalId: pending.id,
            actions: [
              { id: 'allow-once', label: current.t('runAlertsAllowOnce') },
              { id: 'allow-session', label: current.t('runAlertsAllowSession') },
              { id: 'deny', label: current.t('runAlertsDeny') },
            ],
          }
          : undefined)
      }).catch(() => {
        void withConversation(undefined)
      })
      return
    }

    if (event.kind === 'pending' && event.pendingKind === 'question') {
      void withConversation(undefined, {
        hasReply: true,
        replyPlaceholder: current.t('runAlertsReplyPlaceholder'),
      })
      return
    }

    void withConversation(undefined)
  }

  useEffect(() => {
    if (statusSnapshot === undefined) return
    const next = asStatusMap(statusSnapshot)
    const edges = detectStatusEdges(previousRef.current, next, {
      away: isAway(hiddenRef.current, focusedRef.current),
    })
    previousRef.current = next
    for (const event of edges) deliver(event)
  }, [statusSnapshot, awayTick])

  useEffect(() => {
    const remote = props.ctx?.remote as {
      $on?: (event: string, handler: (...args: unknown[]) => void) => (() => void) | void
    } | undefined
    if (remote === undefined || typeof remote.$on !== 'function') return
    const off = remote.$on('api-session/error', (sessionId: unknown, message: unknown) => {
      if (typeof sessionId !== 'string' || sessionId === '') return
      const text = typeof message === 'string' ? message : String(message ?? '')
      deliver(detectSessionError(sessionId as SessionId, text))
    })
    return () => {
      if (typeof off === 'function') off()
    }
  }, [props.ctx?.remote])

  const browserPrevRef = useRef<{
    pendingId: string | null
    needsHumanKey: string | null
    conflictKey: string | null
  }>({ pendingId: null, needsHumanKey: null, conflictKey: null })
  // Clear-approval holds the Host waterfall, so official pendingInteraction never
  // rises — poll the plugin gate so Windows/OS toasts still fire for approvals.
  const clearApprovalPrevIdRef = useRef<string | null>(null)

  useEffect(() => {
    const getRemote = props.getRemote
    if (getRemote === undefined) return
    let cancelled = false
    const tick = async () => {
      try {
        const focus = await agentEnhancerRunAlertTakeFocus.invoke(getRemote())
        if (!cancelled && focus.sessionId !== null && focus.sessionId !== '') {
          openAlertSession(propsRef.current.ctx, focus.sessionId)
        }
      } catch {
        // ignore focus poll errors
      }

      try {
        const clearSnap = await agentEnhancerClearApprovalSnapshot.invoke(getRemote())
        if (!cancelled) {
          const clearId = clearSnap.enabled && clearSnap.pending !== null
            ? clearSnap.pending.id
            : null
          if (
            clearId !== null
            && clearId !== clearApprovalPrevIdRef.current
            && clearSnap.pending !== null
          ) {
            deliver({
              sessionId: clearSnap.pending.sessionId as SessionId,
              kind: 'pending',
              pendingKind: 'approval',
            })
          }
          clearApprovalPrevIdRef.current = clearId
        }
      } catch {
        if (!cancelled) clearApprovalPrevIdRef.current = null
      }

      if (props.browserAgentEnabled?.() !== true) {
        browserPrevRef.current = { pendingId: null, needsHumanKey: null, conflictKey: null }
        return
      }
      let snap: BrowserAgentSnapshot
      try {
        snap = await agentEnhancerBrowserAgentSnapshot.invoke(getRemote())
      } catch {
        return
      }
      if (cancelled || !snap.enabled) return
      const prev = browserPrevRef.current
      const pendingId = snap.pending?.id ?? null
      if (pendingId !== null && pendingId !== prev.pendingId && snap.pending !== null) {
        deliver({
          sessionId: snap.pending.sessionId as SessionId,
          kind: 'pending',
          pendingKind: 'approval',
        })
      }
      const needsKey = snap.needsHuman === null
        ? null
        : `${snap.needsHuman.sessionId}:${snap.needsHuman.detail}`
      if (needsKey !== null && needsKey !== prev.needsHumanKey && snap.needsHuman !== null) {
        deliver({
          sessionId: snap.needsHuman.sessionId as SessionId,
          kind: 'pending',
          pendingKind: 'browser-human',
        })
      }
      const conflictKey = snap.tabConflict === null
        ? null
        : `${snap.tabConflict.sessionId}:${snap.tabConflict.boundTabId}:${snap.tabConflict.activeTabId}`
      if (conflictKey !== null && conflictKey !== prev.conflictKey && snap.tabConflict !== null) {
        deliver({
          sessionId: snap.tabConflict.sessionId as SessionId,
          kind: 'pending',
          pendingKind: 'approval',
        })
      }
      browserPrevRef.current = {
        pendingId,
        needsHumanKey: needsKey,
        conflictKey,
      }
    }
    void tick()
    const timer = setInterval(() => { void tick() }, 1_000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [props.getRemote, props.browserAgentEnabled])

  if (toast === null) return null
  return createElement(Toast, {
    key: toast.key,
    text: toast.text,
    tone: toast.tone,
    onDone: () => setToast(current => (current?.key === toast.key ? null : current)),
  })
}
