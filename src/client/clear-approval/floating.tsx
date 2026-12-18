import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { Button, StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEffect, useState } from 'react'
import type { ClearApprovalSnapshot } from '../../host/rpc.ts'
import {
  agentEnhancerClearApprovalResolve,
  agentEnhancerClearApprovalSnapshot,
} from '../remote.ts'
import styles from '../styles.module.css'
import type { ClearApprovalUiDecision } from './pending.ts'

export interface ClearApprovalFloatingProps {
  readonly t: TranslateNS<'agent-enhancer'>
  readonly getRemote: () => unknown
  readonly ctx?: { get?: (key: string) => unknown }
}

type PendingWire = NonNullable<ClearApprovalSnapshot['pending']>

/**
 * When an approval belongs to a Session the user is not looking at, the
 * composer card sits in that Session's composer and is invisible here. Show
 * the same card as a floating surface so the custom approval UI never
 * degrades to a Windows notification alone. The owning Session's composer
 * keeps it once the user opens that Session.
 */
export function shouldShowClearApprovalFloating(
  snapshot: ClearApprovalSnapshot | null,
  isMainView: (sessionId: string) => boolean,
): PendingWire | null {
  if (snapshot === null || !snapshot.enabled || snapshot.pending === null) return null
  if (isMainView(snapshot.pending.sessionId)) return null
  return snapshot.pending
}

function sessionListSnapshot(
  ctx: ClearApprovalFloatingProps['ctx'],
): { byId?: Record<string, { displayTitle?: string; title?: string; retainedBy?: { mainView?: number } }> } | undefined {
  try {
    const sessions = ctx?.get?.('sessions') as {
      list?: {
        getSnapshot?: () => unknown
        value?: unknown
      }
    } | undefined
    const snap = sessions?.list?.getSnapshot?.() ?? sessions?.list?.value
    if (snap !== null && typeof snap === 'object') {
      return snap as { byId?: Record<string, { displayTitle?: string; title?: string; retainedBy?: { mainView?: number } }> }
    }
  } catch {
    // Fall through: no Session list available.
  }
  return undefined
}

function isMainViewSession(ctx: ClearApprovalFloatingProps['ctx'], sessionId: string): boolean {
  try {
    const sessions = ctx?.get?.('sessions') as {
      retainInfo?: (id: string) => { getSnapshot?: () => { retainedBy?: { mainView?: number } } }
    } | undefined
    const info = sessions?.retainInfo?.(sessionId)?.getSnapshot?.()
    if (info !== undefined) return (info.retainedBy?.mainView ?? 0) > 0
  } catch {
    // Fall through to the list row.
  }
  const row = sessionListSnapshot(ctx)?.byId?.[sessionId]
  return (row?.retainedBy?.mainView ?? 0) > 0
}

function sessionTitleOf(ctx: ClearApprovalFloatingProps['ctx'], sessionId: string): string {
  const row = sessionListSnapshot(ctx)?.byId?.[sessionId]
  const title = row?.displayTitle ?? row?.title ?? ''
  return title.trim()
}

export function ClearApprovalFloating(props: ClearApprovalFloatingProps) {
  const [snapshot, setSnapshot] = useState<ClearApprovalSnapshot | null>(null)
  const [busy, setBusy] = useState(false)
  const [showRaw, setShowRaw] = useState(false)

  useEffect(() => {
    let cancelled = false
    const tick = async () => {
      try {
        const next = await agentEnhancerClearApprovalSnapshot.invoke(props.getRemote())
        if (!cancelled) setSnapshot(next)
      } catch {
        // Host unreachable: hide the card rather than show a stale ask.
        if (!cancelled) setSnapshot(null)
      }
    }
    void tick()
    const timer = setInterval(() => { void tick() }, 400)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [props.getRemote])

  const pending = shouldShowClearApprovalFloating(
    snapshot,
    sessionId => isMainViewSession(props.ctx, sessionId),
  )

  useEffect(() => {
    setShowRaw(false)
    setBusy(false)
  }, [pending?.id])

  if (pending === null) return null

  const resolve = async (decision: ClearApprovalUiDecision) => {
    if (busy) return
    setBusy(true)
    try {
      const result = await agentEnhancerClearApprovalResolve.invoke(props.getRemote(), {
        id: pending.id,
        decision,
      })
      if (result.snapshot !== undefined) setSnapshot(result.snapshot)
    } finally {
      setBusy(false)
    }
  }

  const openSession = () => {
    try {
      const workspace = props.ctx?.get?.('uiWorkspace') as {
        openSession?: (sessionId: string) => void
      } | undefined
      workspace?.openSession?.(pending.sessionId)
    } catch {
      // The floating card still resolves without navigation.
    }
    try {
      window.focus()
    } catch {
      // ignore
    }
  }

  const headline = pending.headline.trim() === ''
    ? props.t('clearApprovalEscalation', { toolName: pending.toolName })
    : pending.headline
  const command = pending.command.trim()
  const title = sessionTitleOf(props.ctx, pending.sessionId)

  return (
    <div
      className={styles.clearApprovalFloating}
      data-clear-approval-floating={pending.id}
      role="status"
      aria-live="polite"
    >
      <div className={styles.clearApprovalCard}>
        <div className={styles.clearApprovalStrip}>
          <StateDot state={busy ? 'ongoing' : 'warning'} />
          <span className={styles.clearApprovalFloatingTitle}>
            {props.t('clearApprovalWaiting')}
            {title === '' ? '' : ` · ${title}`}
          </span>
          <button
            type="button"
            className={styles.clearApprovalFloatingOpen}
            onClick={openSession}
          >
            {props.t('clearApprovalOpenSession')}
          </button>
        </div>
        <div className={styles.clearApprovalBody}>
          <div className={styles.clearApprovalHeadline}>{headline}</div>
          {command === '' ? null : (
            <div className={styles.clearApprovalCommand}>{command}</div>
          )}
          <div className={styles.clearApprovalMeta}>
            {pending.toolName}
            {pending.raw.trim() === '' ? null : (
              <>
                {' · '}
                <button
                  type="button"
                  className={styles.clearApprovalRawToggle}
                  disabled={busy}
                  onClick={() => { setShowRaw(value => !value) }}
                >
                  {showRaw ? props.t('clearApprovalHideRaw') : props.t('clearApprovalShowRaw')}
                </button>
              </>
            )}
          </div>
          {showRaw && pending.raw.trim() !== '' ? (
            <pre className={styles.clearApprovalRaw}>{pending.raw}</pre>
          ) : null}
        </div>
        <div className={styles.clearApprovalActionRow}>
          <div className={styles.clearApprovalActions}>
            <Button
              variant="outline"
              className={styles.clearApprovalReject}
              disabled={busy}
              onClick={() => { void resolve('rejected') }}
            >
              {props.t('clearApprovalDeny')}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => { void resolve('allowed-session') }}
            >
              {props.t('clearApprovalAllowSession')}
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => { void resolve('allowed-once') }}
            >
              {props.t('clearApprovalAllowOnce')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
