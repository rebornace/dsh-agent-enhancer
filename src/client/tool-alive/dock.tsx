import { createElement, useEffect, useState } from 'react'
import type { PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { StateDot } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { agentEnhancerToolAliveSnapshot } from '../remote.ts'
import styles from '../styles.module.css'
import { formatElapsed } from './clock.ts'

const TICK_MS = 1_000
const POLL_MS = 800
/** After this long on the current work step, mention that output may be quiet. */
const KEEPALIVE_AFTER_MS = 30_000

export interface ToolAliveDockProps {
  readonly t: TranslateNS<'agent-enhancer'>
  readonly getRemote: () => unknown
  readonly sessionId: SessionId | undefined
}

type DockPulse = {
  readonly headline: string
  readonly startedAt: number
}

/**
 * Keepalive strip above the composer (`conversation.input.dock`) — companion
 * to official RunningStatus. Shows the live step plus elapsed since that step
 * began (SessionEvent.time), not the turn clock and not wall clock.
 */
export function ToolAliveDock(props: ToolAliveDockProps) {
  const [pulse, setPulse] = useState<DockPulse | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    let cancelled = false
    const tick = async () => {
      if (props.sessionId === undefined) {
        if (!cancelled) setPulse(null)
        return
      }
      try {
        const snap = await agentEnhancerToolAliveSnapshot.invoke(props.getRemote(), {
          sessionId: String(props.sessionId),
        })
        const open = snap.running[snap.running.length - 1]
        const startedAt = snap.workStartedAt
        const busy = startedAt !== null || open !== undefined || snap.turnStartedAt !== null
        if (!busy || startedAt === null) {
          if (!cancelled) setPulse(null)
          return
        }
        const headline = open?.headline
          ?? (snap.lastHeadline !== null && snap.lastHeadline !== ''
            ? snap.lastHeadline
            : props.t('toolAliveTurnWorking'))
        if (!cancelled) setPulse({ headline, startedAt })
      } catch {
        if (!cancelled) setPulse(null)
      }
    }
    void tick()
    const poll = setInterval(() => { void tick() }, POLL_MS)
    const clock = setInterval(() => { setNow(Date.now()) }, TICK_MS)
    return () => {
      cancelled = true
      clearInterval(poll)
      clearInterval(clock)
    }
  }, [props.getRemote, props.sessionId, props.t])

  if (pulse === null) return null
  const elapsedMs = Math.max(0, now - pulse.startedAt)
  const quiet = elapsedMs >= KEEPALIVE_AFTER_MS
  const time = formatElapsed(elapsedMs)
  const label = quiet
    ? props.t('toolAliveQuiet', { detail: pulse.headline, time })
    : props.t('toolAliveRunning', { detail: pulse.headline, time })

  return createElement(
    'div',
    {
      className: styles.toolAliveDock,
      'data-tool-alive': '',
      role: 'status',
      'aria-live': 'polite',
    },
    createElement(StateDot, { state: 'ongoing', size: 12 }),
    createElement('span', { className: styles.toolAliveText }, label),
  )
}

/** Adapter for conversation.input.dock (above the composer card). */
export function ToolAliveInputDock(
  props: PropsRuntime<'conversation.input.dock'> & {
    readonly t: TranslateNS<'agent-enhancer'>
    readonly getRemote: () => unknown
  },
) {
  return createElement(ToolAliveDock, {
    t: props.t,
    getRemote: props.getRemote,
    sessionId: props.sessionId,
  })
}
