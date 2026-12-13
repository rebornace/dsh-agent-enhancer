import { describe, expect, it } from 'vitest'
import { installToolAlive } from '../src/host/tool-alive/install.ts'

describe('installToolAlive', () => {
  it('starts work elapsed from SessionEvent.time on tool/call', () => {
    const listeners = new Map<string, Array<(session: unknown, event: unknown) => void>>()
    const ctx = {
      on(
        name: string,
        listener: (...args: never[]) => unknown,
      ): () => void {
        const list = listeners.get(name) ?? []
        list.push(listener as (session: unknown, event: unknown) => void)
        listeners.set(name, list)
        return () => {}
      },
    }
    const installed = installToolAlive(ctx as never)
    const onEvent = listeners.get('session/event')?.[0]
    expect(onEvent).toBeTypeOf('function')

    onEvent?.(
      { id: 'sess-1' },
      { type: 'turn/start', time: 1_000 },
    )
    onEvent?.(
      { id: 'sess-1' },
      {
        type: 'tool/call',
        time: 1_250,
        data: {
          callId: 'c1',
          name: 'bash',
          arguments: JSON.stringify({ command: 'sleep 30' }),
        },
      },
    )

    const snap = installed.tracker.snapshot('sess-1')
    expect(snap.turnStartedAt).toBe(1_000)
    expect(snap.workStartedAt).toBe(1_250)
    expect(snap.running[0]?.startedAt).toBe(1_250)
    installed.dispose()
  })
})
