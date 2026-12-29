import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { describe, expect, it, vi } from 'vitest'
import type { AuxiliaryRequest, AuxiliaryResult, RecentExchange } from '../src/host/types.ts'
import { PromptSession } from '../src/client/prompt/session.ts'
import type { PromptInput } from '../src/client/prompt/coordinator.ts'
import type { DraftWriter } from '../src/client/prompt/types.ts'

const sessionId = 'session-1' as SessionId
const exchange: RecentExchange = { turn: 1, prompt: 'first prompt', response: 'first response' }

async function flush() {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
}

function writer(): DraftWriter {
  return {
    replace: () => false,
    setDraft: () => {},
  }
}

function input(overrides: Partial<PromptInput> = {}): PromptInput {
  return {
    sessionId,
    draft: '',
    draftRev: 1,
    selection: { start: 0, end: 0 },
    occurrences: [],
    running: false,
    ...overrides,
  }
}

function session(generate: (request: AuxiliaryRequest, signal: AbortSignal) => Promise<AuxiliaryResult | null>) {
  const switches = { history: true, optimize: true, predict: true }
  const composer = new PromptSession({
    history: () => switches.history,
    optimize: () => switches.optimize,
    predict: () => switches.predict,
  }, generate, generate)
  return { composer, switches }
}

describe('PromptSession prediction lifetime', () => {
  it('keeps a generated suggestion after the composer detaches and settings refresh', async () => {
    const generate = vi.fn(async (request: AuxiliaryRequest): Promise<AuxiliaryResult> => ({
      requestId: request.requestId,
      text: 'next prompt',
      route: { provider: 'p', model: 'm' },
    }))
    const { composer } = session(generate)
    const detach = composer.attach(writer())
    composer.sync(input(), [exchange], false)
    await flush()
    expect(composer.coordinator.predictionSnapshot()).toBe('next prompt')

    detach()
    composer.refreshSettings()

    expect(composer.coordinator.predictionSnapshot()).toBe('next prompt')
    expect(generate).toHaveBeenCalledTimes(1)
    composer.dispose()
  })

  it('shows an in-flight suggestion after the composer detaches and does not request again', async () => {
    let resolve!: (value: AuxiliaryResult) => void
    const generate = vi.fn((_request: AuxiliaryRequest) => new Promise<AuxiliaryResult>(accept => {
      resolve = accept
    }))
    const { composer } = session(generate)
    const detach = composer.attach(writer())
    composer.sync(input(), [exchange], false)
    expect(generate).toHaveBeenCalledTimes(1)
    const requestId = generate.mock.calls[0]![0].requestId

    detach()
    resolve({ requestId, text: 'next prompt', route: { provider: 'p', model: 'm' } })
    await flush()
    expect(composer.coordinator.predictionSnapshot()).toBe('next prompt')

    composer.attach(writer())
    composer.coordinator.registerHistory({ load: () => [] })
    composer.sync(input(), [exchange], false)
    await flush()

    expect(composer.coordinator.predictionSnapshot()).toBe('next prompt')
    expect(generate).toHaveBeenCalledTimes(1)
    composer.dispose()
  })

  it('drops a detached suggestion when prediction is turned off', async () => {
    const generate = vi.fn(async (request: AuxiliaryRequest): Promise<AuxiliaryResult> => ({
      requestId: request.requestId,
      text: 'next prompt',
      route: { provider: 'p', model: 'm' },
    }))
    const { composer, switches } = session(generate)
    const detach = composer.attach(writer())
    composer.sync(input(), [exchange], false)
    await flush()
    detach()

    switches.predict = false
    composer.refreshSettings()

    expect(composer.coordinator.predictionSnapshot()).toBeNull()
    composer.dispose()
  })
})
