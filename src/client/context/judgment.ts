import type { ContextInspectOverview, ContextInspectPressure, ContextInspectResult } from '../../host/context-inspect.ts'

export const COMFORTABLE_PERCENT = 50
export const NEAR_FULL_PERCENT = 80
export const LARGE_MESSAGE_SHARE = 0.3
export const LARGE_ITEM_SHARE = 0.08

export type ContextJudgmentLevel = 'comfortable' | 'tight' | 'heavy-item'

export interface ContextJudgment {
  readonly level: ContextJudgmentLevel
  readonly percent?: number
  readonly nearFull: boolean
  readonly showDetails: boolean
  readonly offerCompact: boolean
  readonly compactBlocked: boolean
}

export function occupancyPercent(pressure: ContextInspectPressure): number | undefined {
  if (pressure.projectedTokens === undefined || pressure.contextWindow === undefined) return undefined
  return Math.min(100, Math.round(pressure.projectedTokens / pressure.contextWindow * 100))
}

export function overviewFromResult(result: ContextInspectResult): ContextInspectOverview {
  if (result.overview !== undefined) return result.overview
  const percent = occupancyPercent(result.pressure)
  const topMessages = result.category === 'messages' ? result.items.slice(0, 5) : []
  return {
    ...percent === undefined ? {} : { percent },
    ...result.pressure.projectedTokens === undefined ? {} : { usedTokens: result.pressure.projectedTokens },
    ...result.pressure.contextWindow === undefined ? {} : { contextWindow: result.pressure.contextWindow },
    systemTokens: result.category === 'system' ? result.totalTokens : 0,
    toolsTokens: result.category === 'tools' ? result.totalTokens : 0,
    messageTokens: result.category === 'messages' ? result.totalTokens : 0,
    messageCount: result.category === 'messages' ? result.items.length : 0,
    largestItemTokens: topMessages[0]?.tokens ?? 0,
    compactableCount: 0,
    compactableTokens: 0,
    summaryTokens: 0,
    userTokens: 0,
    injectTokens: 0,
    assistantTokens: 0,
    toolResultTokens: 0,
    developerTokens: 0,
    topMessages,
  }
}

export function contextJudgment(overview: ContextInspectOverview): ContextJudgment {
  const percent = overview.percent
  const window = overview.contextWindow ?? 0
  const messagesLarge = window > 0 && overview.messageTokens / window >= LARGE_MESSAGE_SHARE
  const itemLarge = window > 0 && overview.largestItemTokens / window >= LARGE_ITEM_SHARE
  const tight = percent !== undefined && percent >= COMFORTABLE_PERCENT
  const level: ContextJudgmentLevel = tight ? 'tight' : itemLarge || messagesLarge ? 'heavy-item' : 'comfortable'
  const showDetails = level !== 'comfortable'
  const canCompact = overview.compactableCount > 0 && overview.compactableTokens > 0
  return {
    level,
    ...percent === undefined ? {} : { percent },
    nearFull: percent !== undefined && percent >= NEAR_FULL_PERCENT,
    showDetails,
    offerCompact: canCompact,
    compactBlocked: !canCompact,
  }
}
