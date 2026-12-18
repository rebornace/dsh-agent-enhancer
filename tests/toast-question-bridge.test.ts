import type { Context } from '@deepseek-ai/cordis'
import { describe, expect, it, vi } from 'vitest'
import { installToastQuestionBridge } from '../src/host/run-alerts/toast-question-bridge.ts'

type QuestionHandler = (request: unknown, next: () => Promise<unknown>) => Promise<unknown>

function harness() {
  let handler: QuestionHandler | undefined
  const ctx = {
    on: (name: string, listener: QuestionHandler) => {
      if (name === 'user-questions/request') handler = listener
      return () => {
        handler = undefined
      }
    },
  } as unknown as Context
  const bridge = installToastQuestionBridge(ctx)
  return { bridge, handler: () => handler }
}

describe('installToastQuestionBridge', () => {
  it('clears the toast pending entry when a timed question is aborted', async () => {
    const { bridge, handler } = harness()
    const abort = new AbortController()
    const pending = handler()!({
      agent: { session: { id: 's1' } },
      questions: [{ id: 'q1', header: '允许系统输入？', options: [{ label: '允许' }, { label: '拒绝' }] }],
      signal: abort.signal,
      timeout: { id: 'timeout-1' },
    }, vi.fn(() => new Promise(() => {})))

    await Promise.resolve()
    expect(bridge.hub.current('s1')?.questionId).toBe('q1')
    abort.abort(Object.assign(new Error('user question timed out'), { code: 'ASK_TIMED_OUT' }))
    await expect(pending).rejects.toMatchObject({ code: 'ASK_TIMED_OUT' })
    expect(bridge.hub.current('s1')).toBeNull()
    bridge.dispose()
  })

  it('does not show a toast for an already-aborted question', async () => {
    const { bridge, handler } = harness()
    const abort = new AbortController()
    abort.abort()
    const next = vi.fn(async () => 'desktop')
    const result = await handler()!({
      agent: { session: { id: 's1' } },
      questions: [{ id: 'q1', header: '选哪个模板？' }],
      signal: abort.signal,
    }, next)
    expect(next).toHaveBeenCalledOnce()
    expect(result).toBe('desktop')
    expect(bridge.hub.current('s1')).toBeNull()
    bridge.dispose()
  })
})
