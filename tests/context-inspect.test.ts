import { describe, expect, it, vi } from 'vitest'
import {
  buildContextOverview,
  inspectContextCategory,
  pressureFromProjection,
  readCompactionSummary,
} from '../src/host/context-inspect.ts'
import type { TokenMeter } from '@deepseek-ai/dsh-token-meter'
import type { Session, SessionEvent } from '@deepseek-ai/dsh-session'

function event(partial: Partial<SessionEvent> & Pick<SessionEvent, 'type' | 'seq'>): SessionEvent {
  return {
    time: 0,
    data: {},
    ...partial,
  } as SessionEvent
}

function sessionWith(events: readonly SessionEvent[]): Session {
  return {
    snapshotEvents: () => events,
  } as Session
}

describe('inspectContextCategory', () => {
  it('lists system and message nodes from measure()', () => {
    const events = [
      event({
        type: 'system/message',
        seq: 1 as never,
        data: {
          turn: 0,
          step: 0,
          message: { role: 'system', content: [{ type: 'text', text: 'You are helpful.' }] },
        } as never,
      }),
      event({
        type: 'user/message',
        seq: 2 as never,
        data: {
          id: 'u1' as never,
          content: [{ type: 'text', text: 'Hello world' }],
          source: { kind: 'user' },
        } as never,
      }),
      event({
        type: 'assistant/message',
        seq: 3 as never,
        data: {
          message: {
            id: 'a1' as never,
            role: 'assistant',
            content: [{ type: 'text', text: 'Hi there' }],
          },
        } as never,
      }),
    ]
    const tokenMeter = {
      measure: vi.fn(() => ({
        nodes: [
          { seq: 1, tokens: 10, heuristicTokens: 10 },
          { seq: 2, tokens: 8, heuristicTokens: 8 },
          { seq: 3, tokens: 7, heuristicTokens: 7 },
        ],
      })),
    } as unknown as TokenMeter

    const system = inspectContextCategory(sessionWith(events), 'system', tokenMeter)
    expect(system.items).toHaveLength(1)
    expect(system.items[0]?.title).toBe('You are helpful.')
    expect(system.items[0]?.kind).toBe('system')
    expect(system.items[0]?.detail).toContain('helpful')
    expect(system.items[0]?.body).toContain('helpful')

    const messages = inspectContextCategory(sessionWith(events), 'messages', tokenMeter)
    expect(messages.items.map(item => item.title)).toEqual(['Hello world', 'Hi there'])
    expect(messages.items.map(item => item.kind)).toEqual(['user', 'assistant'])
    expect(messages.totalTokens).toBe(15)
  })

  it('names a tool result from the matching tool/call and aligns the category total', () => {
    const events = [
      event({
        type: 'tool/call',
        seq: 3 as never,
        data: {
          turn: 1,
          step: 1,
          callId: 'call-brew' as never,
          name: 'bash',
          arguments: '{"command":"brew list"}',
        } as never,
      }),
      event({
        type: 'tool/result',
        seq: 4 as never,
        data: {
          turn: 1,
          step: 1,
          message: {
            id: '355baa65-b557-46f1-9e28-d81b181680ae' as never,
            role: 'tool',
            toolCallId: 'call-brew' as never,
            content: [{ type: 'text', text: '=== 3/6 uv === Toolbox' }],
            source: { kind: 'tool' },
          },
        } as never,
      }),
    ]
    const tokenMeter = {
      measure: vi.fn(() => ({
        nodes: [{ seq: 4, tokens: 20, heuristicTokens: 20 }],
      })),
    } as unknown as TokenMeter

    const messages = inspectContextCategory(
      sessionWith(events),
      'messages',
      tokenMeter,
      { messageTokens: 148_000 },
    )
    expect(messages.items).toHaveLength(1)
    expect(messages.items[0]?.title).toBe('bash')
    expect(messages.items[0]?.detail).toContain('Toolbox')
    expect(messages.totalTokens).toBe(148_000)
    expect(messages.items[0]?.tokens).toBe(148_000)
  })

  it('lists every surface node and keeps the uncapped category total', () => {
    const events = Array.from({ length: 90 }, (_, index) => event({
      type: 'user/message',
      seq: (index + 1) as never,
      data: {
        id: `u${index}` as never,
        content: [{ type: 'text', text: `message ${index}` }],
        source: { kind: 'user' },
      } as never,
    }))
    const tokenMeter = {
      measure: vi.fn(() => ({
        nodes: events.map(entry => ({ seq: entry.seq, tokens: 10, heuristicTokens: 10 })),
      })),
    } as unknown as TokenMeter

    const messages = inspectContextCategory(sessionWith(events), 'messages', tokenMeter)
    expect(messages.totalTokens).toBe(900)
    expect(messages.items).toHaveLength(90)
  })

  it('labels injected user messages and replace marks', () => {
    const events = [
      event({
        type: 'user/message',
        seq: 2 as never,
        surfaceOp: 'append',
        data: {
          id: 'u1' as never,
          content: [{ type: 'text', text: 'AGENTS.md rules' }],
          source: { kind: 'skill' },
        } as never,
      }),
      event({
        type: 'assistant/message',
        seq: 5 as never,
        surfaceOp: { op: 'replace', startSeq: 3 as never, endSeq: 4 as never },
        data: {
          message: {
            id: 'a1' as never,
            role: 'assistant',
            content: [{ type: 'text', text: 'summary after compact' }],
          },
        } as never,
      }),
    ]
    const tokenMeter = {
      measure: vi.fn(() => ({
        nodes: [
          { seq: 2, tokens: 12, heuristicTokens: 12 },
          { seq: 5, tokens: 20, heuristicTokens: 20 },
        ],
      })),
    } as unknown as TokenMeter

    const messages = inspectContextCategory(sessionWith(events), 'messages', tokenMeter)
    const injected = messages.items.find(item => item.kind === 'inject')
    const replaced = messages.items.find(item => item.replaced)
    expect(injected?.title).toContain('skill')
    expect(replaced?.replaced).toBe(true)
    expect(messages.events.some(mark => mark.kind === 'compact' || mark.kind === 'replace')).toBe(true)
  })

  it('splits a system message into one row per text block', () => {
    const events = [
      event({
        type: 'system/message',
        seq: 1 as never,
        data: {
          turn: 0,
          step: 0,
          message: {
            role: 'system',
            content: [
              { type: 'text', text: 'Harness rules.' },
              { type: 'text', text: '## Browser agent (Desktop dedicated browser)\nUse browser_navigate first.' },
            ],
          },
        } as never,
      }),
    ]
    const tokenMeter = {
      measure: vi.fn(() => ({
        nodes: [{ seq: 1, tokens: 100, heuristicTokens: 100 }],
      })),
    } as unknown as TokenMeter

    const system = inspectContextCategory(sessionWith(events), 'system', tokenMeter)
    expect(system.items).toHaveLength(2)
    expect(system.items.some(item => item.title === 'Harness rules.')).toBe(true)
    expect(system.items.some(item => item.title === '## Browser agent (Desktop dedicated browser)')).toBe(true)
    expect(system.items.some(item => item.body.includes('browser_navigate'))).toBe(true)
    expect(system.items.reduce((sum, item) => sum + item.tokens, 0)).toBe(100)
    expect(system.items.every(item => item.tokens > 0)).toBe(true)
  })

  it('lists tools from the latest request header with schema body', () => {
    const events = [
      event({
        type: 'request/header',
        seq: 4 as never,
        data: {
          header: {
            tools: [
              {
                name: 'bash',
                description: 'Run a shell command',
                parameters: { type: 'object', properties: { command: { type: 'string' } } },
              },
              { name: 'read_file', description: 'Read a file', parameters: { type: 'object' } },
            ],
          },
        } as never,
      }),
    ]
    const tokenMeter = { measure: vi.fn() } as unknown as TokenMeter
    const tools = inspectContextCategory(sessionWith(events), 'tools', tokenMeter)
    expect(tokenMeter.measure).not.toHaveBeenCalled()
    expect(tools.items.map(item => item.title)).toEqual(['bash', 'read_file'])
    expect(tools.items.every(item => item.tokens > 0 && item.kind === 'tools')).toBe(true)
    expect(tools.items[0]?.body).toContain('command')
  })

  it('maps projection pressure fields', () => {
    expect(pressureFromProjection({ projectedTokens: 1200, contextWindow: 128000 })).toEqual({
      projectedTokens: 1200,
      contextWindow: 128000,
    })
    expect(pressureFromProjection(undefined)).toEqual({})
  })
})

describe('buildContextOverview', () => {
  it('summarizes occupancy, opening cost, top messages, and compactable older history', () => {
    const events = [
      event({
        type: 'system/message',
        seq: 1 as never,
        data: {
          turn: 0,
          step: 0,
          message: { role: 'system', content: [{ type: 'text', text: 'You are helpful.' }] },
        } as never,
      }),
      event({
        type: 'request/header',
        seq: 2 as never,
        data: {
          header: {
            tools: [{ name: 'bash', description: 'Run a shell command', parameters: { type: 'object' } }],
          },
        } as never,
      }),
      ...Array.from({ length: 10 }, (_, index) => event({
        type: 'user/message',
        seq: (index + 3) as never,
        data: {
          id: `u${index}` as never,
          content: [{ type: 'text', text: index === 9 ? 'huge tool dump '.repeat(20) : `turn ${index}` }],
          source: { kind: 'user' },
        } as never,
      })),
    ]
    const tokenMeter = {
      measure: vi.fn(() => ({
        nodes: [
          { seq: 1, tokens: 10, heuristicTokens: 10 },
          ...Array.from({ length: 10 }, (_, index) => ({
            seq: index + 3,
            tokens: index === 9 ? 80 : 10,
            heuristicTokens: index === 9 ? 80 : 10,
          })),
        ],
      })),
    } as unknown as TokenMeter

    const overview = buildContextOverview(
      sessionWith(events),
      tokenMeter,
      { systemTokens: 3_200, toolsTokens: 12_700, messageTokens: 148_000 },
      { projectedTokens: 200_000, contextWindow: 1_000_000 },
    )

    expect(overview.percent).toBe(20)
    expect(overview.systemTokens).toBe(3_200)
    expect(overview.toolsTokens).toBe(12_700)
    expect(overview.messageTokens).toBe(148_000)
    expect(overview.messageCount).toBe(10)
    expect(overview.topMessages[0]?.tokens).toBeGreaterThan(overview.topMessages[1]?.tokens ?? 0)
    expect(overview.largestItemTokens).toBe(overview.topMessages[0]?.tokens)
    expect(overview.compactableCount).toBe(2)
    expect(overview.compactableTokens).toBeGreaterThan(0)
    expect(overview.compaction).toBeUndefined()
    expect(overview.summaryTokens).toBe(0)
    expect(overview.userTokens).toBeGreaterThan(0)
  })

  it('clips expanded bodies at 80000 characters', () => {
    const long = `${'规则'.repeat(40_100)}结束`
    const events = [
      event({
        type: 'user/message',
        seq: 1 as never,
        data: {
          id: 'u1' as never,
          content: [{ type: 'text', text: long }],
          source: { kind: 'user' },
        } as never,
      }),
    ]
    const tokenMeter = {
      measure: vi.fn(() => ({
        nodes: [{ seq: 1, tokens: 40, heuristicTokens: 40 }],
      })),
    } as unknown as TokenMeter

    const messages = inspectContextCategory(sessionWith(events), 'messages', tokenMeter)
    expect(long.length).toBeGreaterThan(80_000)
    expect(messages.items[0]?.body.endsWith('…')).toBe(true)
    expect(messages.items[0]?.body.length).toBe(80_000)
    expect(messages.items[0]?.body).not.toContain('结束')
  })

  it('records the latest surviving compaction summary for the occupancy entry', () => {
    const events = [
      event({
        type: 'compaction/summary',
        seq: 10 as never,
        data: {
          compactionId: 'c1',
          summary: [{ type: 'text', text: 'First summary' }],
          shadowedSeqs: [1, 2],
          shadowedTokenCount: 800,
        } as never,
      }),
      event({
        type: 'user/message',
        seq: 11 as never,
        surfaceOp: { op: 'replace', startSeq: 1 as never, endSeq: 2 as never },
        data: {
          id: 'cp1' as never,
          content: [{ type: 'text', text: 'checkpoint one' }],
          source: { kind: 'compact-checkpoint', compactionId: 'c1' },
        } as never,
      }),
      event({
        type: 'compaction/summary',
        seq: 20 as never,
        data: {
          compactionId: 'c2',
          summary: [{ type: 'text', text: '## Task\nKeep the latest summary.' }],
          shadowedSeqs: [11, 12, 13],
          shadowedTokenCount: 263_613,
        } as never,
      }),
      event({
        type: 'user/message',
        seq: 21 as never,
        surfaceOp: { op: 'replace', startSeq: 11 as never, endSeq: 13 as never },
        data: {
          id: 'cp2' as never,
          content: [{ type: 'text', text: 'This is an automatically generated checkpoint' }],
          source: { kind: 'compact-checkpoint', compactionId: 'c2' },
        } as never,
      }),
    ]
    const tokenMeter = {
      measure: vi.fn(() => ({
        nodes: [{ seq: 21, tokens: 34_600, heuristicTokens: 34_600 }],
      })),
    } as unknown as TokenMeter

    const overview = buildContextOverview(
      sessionWith(events),
      tokenMeter,
      { messageTokens: 34_600 },
      { projectedTokens: 139_000, contextWindow: 1_000_000 },
    )
    expect(overview.compaction).toEqual({
      summarySeq: 20,
      items: 3,
      tokens: 263_613,
    })
    expect(overview.summaryTokens).toBe(34_600)

    const messages = inspectContextCategory(sessionWith(events), 'messages', tokenMeter)
    expect(messages.items[0]?.checkpoint).toBe(true)
    expect(messages.items[0]?.title).toBe('Inject · compact-checkpoint')

    expect(readCompactionSummary(sessionWith(events), tokenMeter)).toEqual({
      summarySeq: 20,
      markdown: '## Task\nKeep the latest summary.',
    })
  })
})
