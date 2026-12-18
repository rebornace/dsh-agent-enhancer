import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { Button, StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEffect, useRef, useState } from 'react'
import { approvalKeyDecision } from './approval-keys.ts'
import type { BrowserApprovalPending } from './pending.ts'
import {
  agentEnhancerBrowserAgentResolve,
  agentEnhancerBrowserAgentThumbnail,
} from '../remote.ts'
import styles from '../styles.module.css'

export interface BrowserApprovalComposerProps {
  readonly t: TranslateNS<'agent-enhancer'>
  readonly getRemote: () => unknown
  readonly matched: BrowserApprovalPending
  readonly onOpenSession?: (sessionId: string) => void
}

type BrowserApprovalDecisionUi = 'allow-once' | 'allow-origin' | 'deny'

/**
 * Browser mutation approval in the same composer takeover card as clear
 * approval: same warn strip / body / action row, with an optional target
 * thumbnail and 拒绝 / 允许本站本次会话 / 允许本次.
 */
export function BrowserApprovalComposer(props: BrowserApprovalComposerProps) {
  const pending = props.matched
  const [busy, setBusy] = useState(false)
  const [thumb, setThumb] = useState<{ readonly mime: string; readonly base64: string } | null>(null)

  useEffect(() => {
    setBusy(false)
  }, [pending.key])

  useEffect(() => {
    if (pending.hasThumbnail !== true) {
      setThumb(null)
      return
    }
    let cancelled = false
    setThumb(null)
    void agentEnhancerBrowserAgentThumbnail.invoke(props.getRemote(), { id: pending.id }).then(result => {
      if (cancelled) return
      setThumb(result.ok && result.base64 !== undefined && result.base64 !== ''
        ? { mime: result.mime ?? 'image/jpeg', base64: result.base64 }
        : null)
    }).catch(() => {
      if (!cancelled) setThumb(null)
    })
    return () => { cancelled = true }
  }, [pending.id, pending.hasThumbnail, props.getRemote])

  const resolve = async (decision: BrowserApprovalDecisionUi) => {
    if (busy || !pending.answerable) return
    setBusy(true)
    try {
      await agentEnhancerBrowserAgentResolve.invoke(props.getRemote(), {
        id: pending.id,
        decision,
      })
      pending.settle()
    } finally {
      setBusy(false)
    }
  }

  const headline = pending.summary.trim() === ''
    ? props.t('browserAgentApproveTitle')
    : pending.summary
  const url = pending.url?.trim() ?? ''
  const command = url !== '' && !headline.includes(url) ? url : ''

  return (
    <div
      className={styles.clearApprovalRoot}
      data-browser-approval-key={pending.id}
      aria-busy={busy}
    >
      <ApprovalKeys
        busy={busy}
        onAllow={() => { void resolve('allow-once') }}
        onDeny={() => { void resolve('deny') }}
      />
      <div className={styles.clearApprovalCard}>
        <div className={styles.clearApprovalStrip}>
          <StateDot state={busy ? 'ongoing' : 'warning'} />
          <span className={styles.clearApprovalStripLabel}>{props.t('clearApprovalWaiting')}</span>
          {pending.sourceSessionId === undefined ? null : (
            <>
              <span className={styles.clearApprovalSource}>
                {props.t('clearApprovalFromSession').replace(
                  '{name}',
                  pending.sourceSessionTitle ?? pending.sourceSessionId,
                )}
              </span>
              {props.onOpenSession === undefined ? null : (
                <button
                  type="button"
                  className={styles.clearApprovalOpenSession}
                  onClick={() => { props.onOpenSession?.(pending.sourceSessionId!) }}
                >
                  {props.t('clearApprovalOpenSession')}
                </button>
              )}
            </>
          )}
        </div>
        <div
          className={styles.clearApprovalBody}
          data-approval-scroll=""
          tabIndex={0}
          role="group"
          aria-label={props.t('clearApprovalDetailAria')}
        >
          {thumb === null ? null : (
            <img
              className={styles.browserAgentThumb}
              src={`data:${thumb.mime};base64,${thumb.base64}`}
              alt={props.t('browserAgentApproveThumbAlt')}
            />
          )}
          <div className={styles.clearApprovalHeadline}>{headline}</div>
          {command === '' ? null : (
            <div className={styles.clearApprovalCommand}>{command}</div>
          )}
          <div className={styles.clearApprovalMeta}>{pending.tool}</div>
        </div>
        <div className={styles.clearApprovalActionRow}>
          <div className={styles.clearApprovalActions}>
            <Button
              variant="outline"
              className={styles.clearApprovalReject}
              disabled={busy}
              onClick={() => { void resolve('deny') }}
            >
              {props.t('browserAgentDeny')}
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => { void resolve('allow-origin') }}
            >
              {props.t('browserAgentAllowOrigin')}
            </Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => { void resolve('allow-once') }}
            >
              {props.t('browserAgentAllowOnce')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

function ApprovalKeys(props: {
  readonly busy: boolean
  readonly onAllow: () => void
  readonly onDeny: () => void
}) {
  const handlers = useRef(props)
  handlers.current = props
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const decision = approvalKeyDecision({
        key: event.key,
        ...(target?.tagName === undefined ? {} : { tagName: target.tagName }),
        ...(target?.isContentEditable === true ? { contentEditable: true } : {}),
        busy: handlers.current.busy,
        defaultPrevented: event.defaultPrevented,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
      })
      if (decision === null) return
      event.preventDefault()
      event.stopPropagation()
      if (decision === 'deny') handlers.current.onDeny()
      else handlers.current.onAllow()
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [])
  return null
}
