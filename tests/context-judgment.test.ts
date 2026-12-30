import { describe, expect, it } from 'vitest'
import {
  contextJudgment,
  occupancyPercent,
} from '../src/client/context/judgment.ts'
import type { ContextInspectOverview } from '../src/host/context-inspect.ts'

function overview(partial: Partial<ContextInspectOverview> = {}): ContextInspectOverview {
  return {
    percent: 20,
    usedTokens: 213_000,
    contextWindow: 1_000_000,
    systemTokens: 3_200,
    toolsTokens: 12_700,
    messageTokens: 148_000,
    messageCount: 636,
    largestItemTokens: 12_500,
    compactableCount: 600,
    compactableTokens: 120_000,
    summaryTokens: 0,
    userTokens: 20_000,
    injectTokens: 0,
    assistantTokens: 80_000,
    toolResultTokens: 48_000,
    developerTokens: 0,
    topMessages: [{
      id: 'seq:10',
      title: 'bash',
      detail: '=== 3/6 uv 缓存 ===',
      body: '=== 3/6 uv 缓存 ===\nfull',
      tokens: 12_500,
      kind: 'tool',
      replaced: false,
    }],
    ...partial,
  }
}

describe('occupancyPercent', () => {
  it('matches the official meter rounding', () => {
    expect(occupancyPercent({ projectedTokens: 213_000, contextWindow: 1_000_000 })).toBe(21)
    expect(occupancyPercent({ projectedTokens: 200_000, contextWindow: 1_000_000 })).toBe(20)
  })
})

describe('contextJudgment', () => {
  it('treats a 20% window as comfortable and still offers compact', () => {
    const judgment = contextJudgment(overview())
    expect(judgment.level).toBe('comfortable')
    expect(judgment.nearFull).toBe(false)
    expect(judgment.showDetails).toBe(false)
    expect(judgment.offerCompact).toBe(true)
  })

  it('asks for details and compact when the window is tight', () => {
    const judgment = contextJudgment(overview({
      percent: 82,
      usedTokens: 820_000,
      messageTokens: 780_000,
      largestItemTokens: 40_000,
    }))
    expect(judgment.level).toBe('tight')
    expect(judgment.nearFull).toBe(true)
    expect(judgment.showDetails).toBe(true)
    expect(judgment.offerCompact).toBe(true)
  })

  it('shows details when one item is large even if occupancy is still moderate', () => {
    const judgment = contextJudgment(overview({
      percent: 28,
      usedTokens: 280_000,
      messageTokens: 240_000,
      largestItemTokens: 90_000,
    }))
    expect(judgment.level).toBe('heavy-item')
    expect(judgment.showDetails).toBe(true)
    expect(judgment.offerCompact).toBe(true)
  })

  it('keeps compact visible and reports when older history cannot be summarized', () => {
    const judgment = contextJudgment(overview({
      percent: 20,
      compactableCount: 0,
      compactableTokens: 0,
    }))
    expect(judgment.offerCompact).toBe(false)
    expect(judgment.compactBlocked).toBe(true)
  })
})
