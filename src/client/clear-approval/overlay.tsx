import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { ComposerChainProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { Button, StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useEffect, useRef, useState } from 'react'
import { approvalKeyDecision } from '../browser-agent/approval-keys.ts'
import {
  agentEnhancerClearApprovalResolve,
} from '../remote.ts'
import styles from '../styles.module.css'
import type { ClearApprovalPending, ClearApprovalUiDecision } from './pending.ts'

export type { ClearApprovalUiDecision } from './pending.ts'

export interface ClearApprovalComposerProps {
  readonly t: TranslateNS<'agent-enhancer'>
  readonly getRemote: () => unknown
  readonly matched: ClearApprovalPending
  /** Jump to the Session that owns a background approval shown here. */
  readonly onOpenSession?: (sessionId: string) => void
}

/**
 * Composer takeover card — structure / tokens from official
 * `@deepseek-ai/dsh-client-ui-approval` ApprovalCard (warn strip + body +
 * action row). Adds「此次对话都允许」beside allow-once / reject.
 */
export function ClearApprovalComposer(props: ClearApprovalComposerProps) {
  const pending = props.matched
  const [busy, setBusy] = useState(false)
  const [showRaw, setShowRaw] = useState(false)

  useEffect(() => {
    setShowRaw(false)
    setBusy(false)
  }, [pending.key])

  const resolve = async (decision: ClearApprovalUiDecision) => {
    if (busy || !pending.answerable) return
    setBusy(true)
    try {
      await agentEnhancerClearApprovalResolve.invoke(props.getRemote(), {
        id: pending.id,
        decision,
      })
      pending.settle()
    } finally {
      setBusy(false)
    }
  }

  const headline = pending.headline.trim() === ''
    ? props.t('clearApprovalEscalation', { toolName: pending.toolName })
    : pending.headline
  const command = pending.command.trim()

  return (
    <div
      className={styles.clearApprovalRoot}
      data-approval-key={pending.key}
      aria-busy={busy}
    >
      <ApprovalKeys
        busy={busy}
        onAllow={() => { void resolve('allowed-once') }}
        onDeny={() => { void resolve('rejected') }}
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

/** @deprecated Use ClearApprovalComposer — kept for import paths during rename. */
export const ClearApprovalOverlay = ClearApprovalComposer

export function selectClearApproval(
  props: ComposerChainProps,
): ClearApprovalPending | null {
  const pending = props.pendingInteraction
  if (pending === undefined || pending === null) return null
  if (pending.kind !== 'clear-approval') return null
  return pending as ClearApprovalPending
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
