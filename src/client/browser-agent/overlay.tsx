import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { useEffect, useId, useRef, useState } from 'react'
import { BANNER_GAP, bannerRightInset } from './banner-geometry.ts'
import type { BrowserAgentSnapshot } from '../../host/rpc.ts'
import {
  agentEnhancerBrowserAgentAcknowledgeHuman,
  agentEnhancerBrowserAgentResolveTabConflict,
  agentEnhancerBrowserAgentSnapshot,
} from '../remote.ts'
import styles from '../styles.module.css'

export interface BrowserAgentOverlayProps {
  readonly t: TranslateNS<'agent-enhancer'>
  readonly getRemote: () => unknown
}

function panelKey(snapshot: BrowserAgentSnapshot): string | null {
  if (snapshot.tabConflict !== null) {
    const conflict = snapshot.tabConflict
    return `conflict:${conflict.sessionId}:${conflict.boundTabId}:${conflict.activeTabId}`
  }
  // Mutation approvals render in the composer takeover card (same style as
  // clear approval), not as a floating popup here.
  if (snapshot.needsHuman !== null) {
    return `human:${snapshot.needsHuman.sessionId}:${snapshot.needsHuman.detail}`
  }
  return null
}

export function BrowserAgentOverlay(props: BrowserAgentOverlayProps) {
  const [snapshot, setSnapshot] = useState<BrowserAgentSnapshot | null>(null)
  const [busy, setBusy] = useState(false)
  const [dismissedKey, setDismissedKey] = useState<string | null>(null)
  const [rightInset, setRightInset] = useState(BANNER_GAP)
  const humanContinueRef = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const bodyId = useId()

  useEffect(() => {
    let cancelled = false
    const tick = async () => {
      try {
        const next = await agentEnhancerBrowserAgentSnapshot.invoke(props.getRemote())
        if (!cancelled) setSnapshot(next)
      } catch {
        if (!cancelled) setSnapshot(null)
      }
    }
    void tick()
    const timer = setInterval(() => { void tick() }, 800)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [props.getRemote])

  useEffect(() => {
    // Keep the card clear of the right sidebar: it is a layout column, so a
    // viewport-fixed card would otherwise sit on top of it.
    const measure = () => {
      const panel = document.querySelector('[data-sidebar-right-open]')
      const width = panel instanceof HTMLElement ? panel.getBoundingClientRect().width : 0
      setRightInset(bannerRightInset(width, window.innerWidth))
    }
    measure()
    const timer = setInterval(measure, 500)
    return () => {
      clearInterval(timer)
    }
  }, [])

  if (snapshot === null || !snapshot.enabled) return null

  const key = panelKey(snapshot)
  if (key === null || dismissedKey === key) return null

  const dismiss = () => {
    setDismissedKey(key)
  }

  const conflict = snapshot.tabConflict
  if (conflict !== null) {
    const resolveConflict = async (decision: 'follow' | 'stay') => {
      setBusy(true)
      try {
        const result = await agentEnhancerBrowserAgentResolveTabConflict.invoke(props.getRemote(), {
          decision,
        })
        setSnapshot(result.snapshot)
      } finally {
        setBusy(false)
      }
    }
    return (
      <div className={styles.browserAgentBanner} role="status" aria-live="polite" style={{ right: rightInset }}>
        <div className={styles.browserAgentHeader}>
          <div className={styles.browserAgentTitle} id={titleId}>{props.t('browserAgentTabConflictTitle')}</div>
          <button
            type="button"
            className={styles.browserAgentClose}
            aria-label={props.t('browserAgentClose')}
            title={props.t('browserAgentClose')}
            onClick={dismiss}
          >
            ×
          </button>
        </div>
        <p className={styles.browserAgentBody}>
          {props.t('browserAgentTabConflictBody')
            .replace('{bound}', String(conflict.boundTabId))
            .replace('{active}', String(conflict.activeTabId))}
        </p>
        <div className={styles.browserAgentActions}>
          <button type="button" className={styles.browserAgentButton} disabled={busy} onClick={() => { void resolveConflict('follow') }}>
            {props.t('browserAgentTabFollow')}
          </button>
          <button type="button" className={styles.browserAgentButton} disabled={busy} onClick={() => { void resolveConflict('stay') }}>
            {props.t('browserAgentTabStay')}
          </button>
        </div>
      </div>
    )
  }

  if (snapshot.needsHuman !== null) {
    const needsHuman = snapshot.needsHuman
    const acknowledge = async () => {
      setBusy(true)
      try {
        const result = await agentEnhancerBrowserAgentAcknowledgeHuman.invoke(props.getRemote(), {
          sessionId: needsHuman.sessionId,
        })
        setSnapshot(result.snapshot)
      } finally {
        setBusy(false)
      }
    }
    // Login/captcha gets the wall-specific wording; anything else the agent asked
    // for (close a tab, toggle a switch) shows only that instruction.
    const asksHuman = needsHuman.kind === 'human'
    return (
      <NeedsHumanBanner
        titleId={titleId}
        rightInset={rightInset}
        bodyId={bodyId}
        title={asksHuman ? props.t('browserAgentNeedsHumanTitle') : props.t('browserAgentAskTitle')}
        body={asksHuman ? props.t('browserAgentNeedsHumanBody') : needsHuman.detail}
        detail={asksHuman ? needsHuman.detail : ''}
        continueLabel={asksHuman
          ? props.t('browserAgentNeedsHumanContinue')
          : props.t('browserAgentAskContinue')}
        closeLabel={props.t('browserAgentClose')}
        busy={busy}
        continueRef={humanContinueRef}
        onDismiss={dismiss}
        onContinue={() => { void acknowledge() }}
      />
    )
  }

  return null
}

function NeedsHumanBanner(props: {
  readonly titleId: string
  readonly rightInset: number
  readonly bodyId: string
  readonly title: string
  readonly body: string
  readonly detail: string
  readonly continueLabel: string
  readonly closeLabel: string
  readonly busy: boolean
  readonly continueRef: { readonly current: HTMLButtonElement | null }
  readonly onDismiss: () => void
  readonly onContinue: () => void
}) {
  useEffect(() => {
    props.continueRef.current?.focus()
  }, [props.continueRef, props.detail])

  return (
    <div
      className={styles.browserAgentBanner}
      role="alertdialog"
      aria-modal="true"
      style={{ right: props.rightInset }}
      aria-labelledby={props.titleId}
      aria-describedby={props.bodyId}
      aria-live="assertive"
    >
      <div className={styles.browserAgentHeader}>
        <div className={styles.browserAgentTitle} id={props.titleId}>{props.title}</div>
        <button
          type="button"
          className={styles.browserAgentClose}
          aria-label={props.closeLabel}
          title={props.closeLabel}
          onClick={props.onDismiss}
        >
          ×
        </button>
      </div>
      <p className={styles.browserAgentBody} id={props.bodyId}>{props.body}</p>
      <p className={styles.browserAgentMeta}>{props.detail}</p>
      <div className={styles.browserAgentActions}>
        <button
          ref={props.continueRef}
          type="button"
          className={styles.browserAgentButton}
          disabled={props.busy}
          onClick={props.onContinue}
        >
          {props.continueLabel}
        </button>
      </div>
    </div>
  )
}
