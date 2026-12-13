import { describe, expect, it } from 'vitest'
import { userMessageText } from '../src/host/run-alerts/conversation-snippet.ts'

describe('userMessageText', () => {
  it('reads human user text blocks', () => {
    expect(userMessageText({
      role: 'user',
      source: { kind: 'user' },
      content: [{ type: 'text', text: '有什么开源项目能替代 qq 管家' }],
    })).toBe('有什么开源项目能替代 qq 管家')
  })

  it('skips inject / checkpoint markers', () => {
    expect(userMessageText({
      role: 'user',
      source: { kind: 'checkpoint-rollback' },
      content: [{ type: 'text', text: 'hidden' }],
    })).toBeUndefined()
    expect(userMessageText({
      role: 'user',
      source: { kind: 'inject' },
      content: [{ type: 'text', text: 'hidden' }],
    })).toBeUndefined()
  })
})
