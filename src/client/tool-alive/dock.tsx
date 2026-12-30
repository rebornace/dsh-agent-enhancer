import {
  Button,
  IconPauseOutlineRegular,
  IconPlayOutlineRegular,
  StateDot,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { agentEnhancerToolAliveSnapshot } from '../remote.ts'
import type { SoftPauseController } from '../soft-pause/controller.ts'
import { runProgressDockVisible } from '../soft-pause/visibility.ts'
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
  readonly softPause: SoftPauseController
  readonly running?: boolean
  readonly useSession?: (selector: (state: { running: boolean }) => unknown) => unknown
}

type DockPulse = {
  readonly headline: string
  readonly startedAt: number | null
}

/**
 * Run-progress strip above the composer (`conversation.input.dock`).
 * Shows the live step, elapsed time, and pause / resume for later model calls.
 */
export function ToolAliveDock(props: ToolAliveDockProps) {
  const pause = useSyncExternalStore(props.softPause.subscribe, props.softPause.getSnapshot)
  const sessionRunning = props.useSession === undefined
    ? false
    : props.useSession(state => state.running) === true
  const running = props.running ?? sessionRunning
  const [pulse, setPulse] = useState<DockPulse | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const visible = runProgressDockVisible({
    enabled: pause.enabled,
    running,
    engaged: pause.engaged,
    treeRunning: pause.treeRunning,
  })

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
        const startedAt = snap.workStartedAt ?? snap.turnStartedAt
        const busy = startedAt !== null || open !== undefined || snap.turnStartedAt !== null
        if (!busy) {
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

  if (!visible) return null

  const elapsedMs = pulse?.startedAt === null || pulse?.startedAt === undefined
    ? null
    : Math.max(0, now - pulse.startedAt)
  const quiet = elapsedMs !== null && elapsedMs >= KEEPALIVE_AFTER_MS
  const time = elapsedMs === null ? '' : formatElapsed(elapsedMs)
  const headline = pulse?.headline ?? props.t('toolAliveTurnWorking')
  const runningLabel = elapsedMs === null
    ? headline
    : quiet
      ? props.t('toolAliveQuiet', { detail: headline, time })
      : props.t('toolAliveRunning', { detail: headline, time })
  const label = pause.engaged ? props.t('softPausePaused') : runningLabel
  const action = pause.engaged ? props.t('softPauseResume') : props.t('softPausePause')
  const tooltip = !pause.engaged && pause.treeRunning && !running
    ? props.t('softPauseDescriptionTree')
    : props.t('softPauseDescription')

  return <div
    className={styles.toolAliveDock}
    data-tool-alive=""
    role="status"
    aria-live="polite"
  >
    <StateDot state={pause.engaged ? 'idle' : 'ongoing'} size={12} />
    <span className={styles.toolAliveText}>{label}</span>
    {/* portal + top: the in-tree bubble sits in the composer stack, where a
        transformed overflow ancestor can grow a scrollbar and jitter on hover. */}
    <Tooltip label={tooltip} side="top" portal>
      <Button
        variant="ghost"
        size="sm"
        className={styles.toolbarIcon}
        aria-label={action}
        disabled={pause.busy}
        data-action={pause.engaged ? 'soft-pause-resume' : 'soft-pause-pause'}
        data-engaged={pause.engaged || undefined}
        onClick={() => { void props.softPause.toggle() }}
      >
        {pause.engaged ? <IconPlayOutlineRegular /> : <IconPauseOutlineRegular />}
      </Button>
    </Tooltip>
  </div>
}

/** Adapter for conversation.input.dock (above the composer card). */
export function ToolAliveInputDock(
  props: PropsRuntime<'conversation.input.dock'> & {
    readonly t: TranslateNS<'agent-enhancer'>
    readonly getRemote: () => unknown
    readonly softPauseFor: (sessionId: SessionId) => SoftPauseController
  },
) {
  if (props.sessionId === undefined) return null
  return <ToolAliveDock
    t={props.t}
    getRemote={props.getRemote}
    sessionId={props.sessionId}
    softPause={props.softPauseFor(props.sessionId)}
    useSession={props.useSession}
  />
}
