import type { Context } from '@deepseek-ai/cordis'
import { describe, expect, it } from 'vitest'
import { SoftPauseGate } from '../src/host/soft-pause/gate.ts'
import { installSoftPause } from '../src/host/soft-pause/live.ts'

interface Header {
  readonly id: string
  readonly origin?: 'subagent'
  readonly parentSession?: string
}

interface FakeSession {
  readonly id: string
  readonly header: Header
}

function session(id: string, header: Partial<Header> = {}): FakeSession {
  return { id, header: { id, ...header } }
}

function child(id: string, parentSession: string): FakeSession {
  return session(id, { origin: 'subagent', parentSession })
}

describe('soft pause idle release', () => {
  it('clears a leftover pause once the session tree is idle', () => {
    const parent = session('parent')
    const kid = child('child', 'parent')
    const store = new Map<string, FakeSession>([['parent', parent], ['child', kid]])
    const agents = [
      { status: 'idle', session: parent },
      { status: 'idle', session: kid },
    ]
    const listeners = new Map<string, Array<(payload: unknown) => void>>()
    const ctx = {
      on: (name: string, listener: (payload: unknown) => void) => {
        const bucket = listeners.get(name) ?? []
        bucket.push(listener)
        listeners.set(name, bucket)
        return () => {}
      },
      get: (name: string) => (name === 'sessions'
        ? { get: (id: string) => store.get(id) }
        : undefined),
      agents: { list: () => agents },
    } as unknown as Context
    const gate = new SoftPauseGate()
    installSoftPause(ctx, { gate, enabled: () => true })
    gate.engage('parent')

    for (const listener of listeners.get('agent/status') ?? []) {
      listener({ agent: { status: 'idle', session: kid }, status: 'idle' })
    }
    expect(gate.isEngaged('parent')).toBe(false)
  })

  it('keeps the parent pause while a subagent is still running', () => {
    const parent = session('parent')
    const kid = child('child', 'parent')
    const store = new Map<string, FakeSession>([['parent', parent], ['child', kid]])
    const agents = [
      { status: 'idle', session: parent },
      { status: 'running', session: kid },
    ]
    const listeners = new Map<string, Array<(payload: unknown) => void>>()
    const ctx = {
      on: (name: string, listener: (payload: unknown) => void) => {
        const bucket = listeners.get(name) ?? []
        bucket.push(listener)
        listeners.set(name, bucket)
        return () => {}
      },
      get: (name: string) => (name === 'sessions'
        ? { get: (id: string) => store.get(id) }
        : undefined),
      agents: { list: () => agents },
    } as unknown as Context
    const gate = new SoftPauseGate()
    installSoftPause(ctx, { gate, enabled: () => true })
    gate.engage('parent')

    for (const listener of listeners.get('agent/status') ?? []) {
      listener({ agent: { status: 'idle', session: parent }, status: 'idle' })
    }
    expect(gate.isEngaged('parent')).toBe(true)
  })
})
