import { useEffect } from 'react'
import { drainHostDesktopNotify } from './deliver.ts'

export interface DesktopNotifyDrainProps {
  readonly getRemote?: () => unknown
}

/**
 * Always-on drain for host-only desktop notices. Independent of the run-alerts
 * switch: remote-control WeChat stale warnings still need a Mac banner.
 */
export function DesktopNotifyDrain(props: DesktopNotifyDrainProps) {
  useEffect(() => {
    const getRemote = props.getRemote
    if (getRemote === undefined) return
    let cancelled = false
    const tick = async () => {
      try {
        await drainHostDesktopNotify(getRemote(), () => {
          try {
            window.focus()
          } catch {
            // ignore
          }
        })
      } catch {
        // ignore drain errors
      }
      if (cancelled) return
    }
    void tick()
    const timer = setInterval(() => { void tick() }, 1_000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [props.getRemote])

  return null
}
