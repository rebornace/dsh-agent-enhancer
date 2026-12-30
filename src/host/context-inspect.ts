import type { ContextPressureProjection, TokenMeter } from '@deepseek-ai/dsh-token-meter'
import type { Session, SessionEvent } from '@deepseek-ai/dsh-session'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

export type ContextInspectCategory = 'system' | 'tools' | 'messages'

/** Finer row kind inside the official system / tools / messages buckets. */
export type ContextInspectKind =
  | 'system'
  | 'tools'
  | 'user'
  | 'inject'
  | 'assistant'
  | 'tool'
  | 'developer'

export interface ContextInspectItem {
  readonly id: string
  readonly title: string
  /** Short list preview. */
  readonly detail: string
  /** Longer text for the in-pane secondary detail. */
  readonly body: string
  readonly tokens: number
  readonly kind: ContextInspectKind
  /** True when this surface node arrived via a replace (compaction / prune / rewrite). */
  readonly replaced: boolean
  /** True when this surviving node is the compact checkpoint the model now sees. */
  readonly checkpoint?: boolean
}

export interface ContextInspectPressure {
  readonly projectedTokens?: number
  readonly contextWindow?: number
}

export type ContextInspectEventKind = 'compact' | 'prune' | 'replace'

export interface ContextInspectEventMark {
  readonly id: string
  readonly kind: ContextInspectEventKind
  readonly seq: number
  readonly shadowed: number
  readonly title: string
}

export interface ContextInspectRequest {
  readonly sessionId: SessionId
  readonly category: ContextInspectCategory
}

export interface ContextInspectCompaction {
  readonly summarySeq: number
  readonly items: number
  readonly tokens: number
}

export interface ContextInspectOverview {
  readonly percent?: number
  readonly usedTokens?: number
  readonly contextWindow?: number
  readonly systemTokens: number
  readonly toolsTokens: number
  readonly messageTokens: number
  readonly messageCount: number
  readonly largestItemTokens: number
  readonly compactableCount: number
  readonly compactableTokens: number
  /** Current occupancy of the surviving compaction checkpoint, not tokens reclaimed. */
  readonly summaryTokens: number
  readonly userTokens: number
  readonly injectTokens: number
  readonly assistantTokens: number
  readonly toolResultTokens: number
  readonly developerTokens: number
  readonly topMessages: readonly ContextInspectItem[]
  readonly compaction?: ContextInspectCompaction
}

export interface ContextCompactSummaryRequest {
  readonly sessionId: SessionId
}

export interface ContextCompactSummaryResult {
  readonly sessionId: SessionId
  readonly summarySeq: number
  readonly markdown: string
}

export interface ContextInspectResult {
  readonly sessionId: SessionId
  readonly category: ContextInspectCategory
  readonly totalTokens: number
  readonly approximate: true
  readonly items: readonly ContextInspectItem[]
  readonly pressure: ContextInspectPressure
  readonly events: readonly ContextInspectEventMark[]
  readonly overview?: ContextInspectOverview
}

const CHARS_PER_TOKEN = 4
const BLOCK_OVERHEAD = 4
const PREVIEW_LIMIT = 160
const BODY_LIMIT = 80_000
const MAX_EVENT_MARKS = 12
const TOP_MESSAGES = 5
const KEEP_RECENT_MESSAGES = 8

/** Official `contextBreakdown` category totals, when the projection has published them. */
export interface ContextInspectOfficialTotals {
  readonly systemTokens?: number
  readonly toolsTokens?: number
  readonly messageTokens?: number
}

function collectText(value: unknown, parts: string[]): void {
  if (value === null || value === undefined) return
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed !== '') parts.push(trimmed)
    return
  }
  if (Array.isArray(value)) {
    for (const entry of value) collectText(entry, parts)
    return
  }
  if (typeof value !== 'object') return
  const record = value as { type?: string, text?: string, content?: unknown }
  if (typeof record.text === 'string' && record.text.trim() !== '') {
    parts.push(record.text.trim())
  }
  if (record.content !== undefined) collectText(record.content, parts)
}

function textBlocks(blocks: readonly unknown[]): string[] {
  const parts: string[] = []
  for (const block of blocks) {
    if (block !== null && typeof block === 'object' && (block as { type?: string }).type === 'text') {
      const text = (block as { text?: string }).text
      if (typeof text === 'string' && text.trim() !== '') parts.push(text.trim())
    }
  }
  return parts
}

function textFromBlocks(blocks: readonly unknown[]): string {
  const nested: string[] = []
  collectText(blocks, nested)
  if (nested.length > 0) return nested.join('\n\n')
  return textBlocks(blocks).join('\n\n')
}

function firstLineTitle(text: string, fallback: string): string {
  const line = text.split(/\r?\n/, 1)[0]?.trim() ?? ''
  if (line === '' || line === '(empty)') return fallback
  return clip(line, 48)
}

function allocateTokens(total: number, weights: readonly number[]): number[] {
  if (weights.length === 0) return []
  if (weights.length === 1) return [total]
  const sum = weights.reduce((acc, weight) => acc + weight, 0)
  if (sum <= 0) {
    const even = Math.floor(total / weights.length)
    const parts = weights.map(() => even)
    parts[parts.length - 1] = total - even * (weights.length - 1)
    return parts
  }
  const raw = weights.map(weight => (total * weight) / sum)
  const floored = raw.map(value => Math.floor(value))
  let remain = total - floored.reduce((acc, value) => acc + value, 0)
  const order = raw
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac)
  for (const entry of order) {
    if (remain <= 0) break
    floored[entry.index] = (floored[entry.index] ?? 0) + 1
    remain -= 1
  }
  return floored
}

function systemTitle(text: string, index: number, total: number): string {
  return firstLineTitle(text, total <= 1 ? 'System' : `System · ${index + 1}`)
}

function clip(text: string, limit: number): string {
  const compact = text.replace(/\s+/g, ' ').trim()
  if (compact.length <= limit) return compact
  return `${compact.slice(0, Math.max(0, limit - 1))}…`
}

function preserveBody(text: string, limit = BODY_LIMIT): string {
  const trimmed = text.trim()
  if (trimmed.length <= limit) return trimmed
  return `${trimmed.slice(0, Math.max(0, limit - 1))}…`
}

function isReplaced(event: SessionEvent): boolean {
  const op = event.surfaceOp
  return typeof op === 'object' && op !== null && op.op === 'replace'
}

function shadowedCount(event: SessionEvent): number {
  const op = event.surfaceOp
  if (typeof op !== 'object' || op === null || op.op !== 'replace') return 0
  return Math.max(0, Number(op.endSeq) - Number(op.startSeq) + 1)
}

function classifyReplace(event: SessionEvent): ContextInspectEventKind {
  const type = String(event.type)
  if (type.includes('prune')) return 'prune'
  if (type.includes('compact')) return 'compact'
  const shadowed = shadowedCount(event)
  if (shadowed >= 3) return 'compact'
  if (event.type === 'tool/result' && shadowed >= 2) return 'prune'
  return 'replace'
}

function collectEventMarks(events: readonly SessionEvent[]): ContextInspectEventMark[] {
  const marks: ContextInspectEventMark[] = []
  for (const event of events) {
    if (!isReplaced(event)) continue
    const kind = classifyReplace(event)
    const shadowed = shadowedCount(event)
    marks.push({
      id: `evt:${event.seq}`,
      kind,
      seq: Number(event.seq),
      shadowed,
      title: `${kind} · seq ${event.seq}`,
    })
  }
  if (marks.length <= MAX_EVENT_MARKS) return marks
  return marks.slice(marks.length - MAX_EVENT_MARKS)
}

function compactionIdOf(event: SessionEvent): string | undefined {
  if (event.type === 'compaction/summary') {
    const id = (event.data as { compactionId?: unknown }).compactionId
    return typeof id === 'string' && id !== '' ? id : undefined
  }
  if (event.type !== 'user/message') return undefined
  const source = (event.data as { source?: { kind?: string, compactionId?: unknown } }).source
  if (source?.kind !== 'compact-checkpoint') return undefined
  return typeof source.compactionId === 'string' && source.compactionId !== ''
    ? source.compactionId
    : undefined
}

function summaryMarkdownOf(event: SessionEvent): string | undefined {
  if (event.type !== 'compaction/summary') return undefined
  const summary = (event.data as { summary?: unknown }).summary
  if (!Array.isArray(summary)) return undefined
  const parts: string[] = []
  for (const block of summary) {
    if (block === null || typeof block !== 'object') return undefined
    const record = block as { type?: unknown, text?: unknown }
    if (record.type !== 'text') continue
    if (typeof record.text !== 'string') return undefined
    parts.push(record.text)
  }
  const markdown = parts.join('')
  return markdown.trim() === '' ? undefined : markdown
}

function surfaceSeqs(session: Session, tokenMeter: TokenMeter): Set<number> {
  return new Set(tokenMeter.measure(session).nodes.map(node => Number(node.seq)))
}

/** Latest compaction whose checkpoint is still on the model surface. */
export function latestCompactionSummary(
  session: Session,
  tokenMeter: TokenMeter,
): ContextInspectCompaction | undefined {
  const events = session.snapshotEvents()
  const live = surfaceSeqs(session, tokenMeter)
  let checkpointId: string | undefined
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event === undefined || !live.has(Number(event.seq))) continue
    const id = compactionIdOf(event)
    if (id === undefined || event.type !== 'user/message') continue
    checkpointId = id
    break
  }
  if (checkpointId === undefined) return undefined
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type !== 'compaction/summary' || compactionIdOf(event) !== checkpointId) continue
    if (summaryMarkdownOf(event) === undefined) return undefined
    const data = event.data as { shadowedSeqs?: unknown, shadowedTokenCount?: unknown }
    const items = Array.isArray(data.shadowedSeqs) ? data.shadowedSeqs.length : 0
    const tokens = typeof data.shadowedTokenCount === 'number' && Number.isFinite(data.shadowedTokenCount)
      ? Math.max(0, Math.trunc(data.shadowedTokenCount))
      : 0
    return { summarySeq: Number(event.seq), items, tokens }
  }
  return undefined
}

/** Official Markdown summary for the surviving compaction, if one is still current. */
export function readCompactionSummary(
  session: Session,
  tokenMeter: TokenMeter,
): { readonly summarySeq: number, readonly markdown: string } | undefined {
  const meta = latestCompactionSummary(session, tokenMeter)
  if (meta === undefined) return undefined
  const event = session.snapshotEvents().find(entry => Number(entry.seq) === meta.summarySeq)
  const markdown = event === undefined ? undefined : summaryMarkdownOf(event)
  if (markdown === undefined) return undefined
  return { summarySeq: meta.summarySeq, markdown }
}

function sourceKind(event: SessionEvent): string | undefined {
  if (event.type === 'user/message') {
    const source = (event.data as { source?: { kind?: string } }).source
    return typeof source?.kind === 'string' ? source.kind : undefined
  }
  if (event.type === 'assistant/message' || event.type === 'tool/result'
    || event.type === 'system/message' || event.type === 'developer/message') {
    const source = (event.data as { message?: { source?: { kind?: string } } }).message?.source
    return typeof source?.kind === 'string' ? source.kind : undefined
  }
  return undefined
}

function toolNamesByCallId(events: readonly SessionEvent[]): Map<string, string> {
  const names = new Map<string, string>()
  for (const event of events) {
    if (event.type !== 'tool/call') continue
    const callId = (event.data as { callId?: string }).callId
    const name = (event.data as { name?: string }).name
    if (typeof callId === 'string' && callId !== '' && typeof name === 'string' && name !== '') {
      names.set(callId, name)
    }
  }
  return names
}

function messageMeta(
  event: SessionEvent,
  toolNames: ReadonlyMap<string, string>,
  preview: string,
): { kind: ContextInspectKind, title: string } {
  switch (event.type) {
    case 'system/message':
      return { kind: 'system', title: firstLineTitle(preview, 'System') }
    case 'developer/message':
      return { kind: 'developer', title: firstLineTitle(preview, 'Developer') }
    case 'user/message': {
      const kind = sourceKind(event)
      if (kind === undefined || kind === 'user') {
        return { kind: 'user', title: firstLineTitle(preview, 'User') }
      }
      return { kind: 'inject', title: `Inject · ${kind}` }
    }
    case 'assistant/message':
      return { kind: 'assistant', title: firstLineTitle(preview, 'Assistant') }
    case 'tool/result': {
      const message = event.data.message as { toolCallId?: string, name?: string, id?: string }
      const named = typeof message.toolCallId === 'string' ? toolNames.get(message.toolCallId) : undefined
      return {
        kind: 'tool',
        title: named ?? message.name ?? 'tool',
      }
    }
    default:
      return { kind: 'developer', title: event.type }
  }
}

function blocksOf(event: SessionEvent): readonly unknown[] {
  switch (event.type) {
    case 'user/message':
      return event.data.content as never
    case 'system/message':
    case 'developer/message':
    case 'assistant/message':
    case 'tool/result':
      return event.data.message.content as never
    default:
      return []
  }
}

function eventTexts(event: SessionEvent): { preview: string, body: string } {
  const raw = textFromBlocks(blocksOf(event)) || '(empty)'
  return {
    preview: clip(raw, PREVIEW_LIMIT),
    body: preserveBody(raw),
  }
}

function eventBySeq(events: readonly SessionEvent[]): Map<number, SessionEvent> {
  const map = new Map<number, SessionEvent>()
  for (const event of events) map.set(event.seq, event)
  return map
}

function latestRequestHeader(events: readonly SessionEvent[]): unknown {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event?.type === 'request/header') return event.data.header
  }
  return undefined
}

function toolParameterKeys(parameters: unknown): string {
  if (parameters === null || typeof parameters !== 'object') return ''
  const props = (parameters as { properties?: Record<string, unknown> }).properties
  if (props === undefined || typeof props !== 'object') return ''
  const keys = Object.keys(props)
  if (keys.length === 0) return ''
  return `parameters: ${keys.slice(0, 24).join(', ')}${keys.length > 24 ? '…' : ''}`
}

function toolItems(header: unknown): ContextInspectItem[] {
  const tools = (header as { tools?: readonly unknown[] } | undefined)?.tools
  if (!Array.isArray(tools) || tools.length === 0) return []
  const items: ContextInspectItem[] = []
  for (let index = 0; index < tools.length; index += 1) {
    const tool = tools[index] as {
      name?: string
      description?: string
      parameters?: unknown
    } | undefined
    const encoded = JSON.stringify(tool ?? {})
    const tokens = Math.ceil(encoded.length / CHARS_PER_TOKEN) + BLOCK_OVERHEAD
    const name = typeof tool?.name === 'string' && tool.name !== '' ? tool.name : `tool-${index + 1}`
    const description = typeof tool?.description === 'string' ? tool.description.trim() : ''
    const paramKeys = toolParameterKeys(tool?.parameters)
    const bodyParts = [description || 'Tool schema', paramKeys].filter(part => part !== '')
    const body = preserveBody(bodyParts.join('\n\n'))
    items.push({
      id: `tool:${name}:${index}`,
      title: name,
      detail: clip(description || paramKeys || 'Tool schema', PREVIEW_LIMIT),
      body,
      tokens,
      kind: 'tools',
      replaced: false,
    })
  }
  return items
}

function officialTotalOf(
  category: ContextInspectCategory,
  official: ContextInspectOfficialTotals | undefined,
): number | undefined {
  if (official === undefined) return undefined
  switch (category) {
    case 'system':
      return official.systemTokens
    case 'tools':
      return official.toolsTokens
    case 'messages':
      return official.messageTokens
    default: {
      const _exhaustive: never = category
      return _exhaustive
    }
  }
}

function finishCategory(
  category: ContextInspectCategory,
  items: ContextInspectItem[],
  events: readonly ContextInspectEventMark[],
  official: ContextInspectOfficialTotals | undefined,
): Omit<ContextInspectResult, 'sessionId' | 'pressure'> {
  const rawTotal = items.reduce((sum, item) => sum + item.tokens, 0)
  const officialTotal = officialTotalOf(category, official)
  const totalTokens = officialTotal ?? rawTotal
  const scaled = officialTotal === undefined || rawTotal <= 0
    ? items
    : items.map((item, index) => ({
      ...item,
      tokens: allocateTokens(officialTotal, items.map(entry => entry.tokens))[index] ?? 0,
    }))
  const ranked = [...scaled].sort((left, right) => right.tokens - left.tokens || left.title.localeCompare(right.title))
  return {
    category,
    approximate: true,
    totalTokens,
    items: ranked,
    events,
  }
}

export function pressureFromProjection(value: ContextPressureProjection | undefined): ContextInspectPressure {
  if (value === undefined) return {}
  return {
    projectedTokens: value.projectedTokens,
    contextWindow: value.contextWindow,
  }
}

function occupancyPercentOf(pressure: ContextInspectPressure): number | undefined {
  if (pressure.projectedTokens === undefined || pressure.contextWindow === undefined) return undefined
  return Math.min(100, Math.round(pressure.projectedTokens / pressure.contextWindow * 100))
}

function seqOfItem(item: ContextInspectItem): number {
  const match = /^seq:(\d+)/.exec(item.id)
  return match === null ? 0 : Number(match[1])
}

/** Occupancy judgment inputs: official totals, top messages, and older compactable history. */
export function buildContextOverview(
  session: Session,
  tokenMeter: TokenMeter,
  official: ContextInspectOfficialTotals | undefined,
  pressure: ContextInspectPressure,
): ContextInspectOverview {
  const system = inspectContextCategory(session, 'system', tokenMeter, official)
  const tools = inspectContextCategory(session, 'tools', tokenMeter, official)
  const messages = inspectContextCategory(session, 'messages', tokenMeter, official)
  const chronological = [...messages.items].sort((left, right) => seqOfItem(left) - seqOfItem(right))
  const older = chronological.slice(0, Math.max(0, chronological.length - KEEP_RECENT_MESSAGES))
  const topMessages = messages.items.slice(0, TOP_MESSAGES)
  const composition = messageComposition(messages.items, messages.totalTokens)
  return {
    ...occupancyPercentOf(pressure) === undefined ? {} : { percent: occupancyPercentOf(pressure) },
    ...pressure.projectedTokens === undefined ? {} : { usedTokens: pressure.projectedTokens },
    ...pressure.contextWindow === undefined ? {} : { contextWindow: pressure.contextWindow },
    systemTokens: system.totalTokens,
    toolsTokens: tools.totalTokens,
    messageTokens: messages.totalTokens,
    messageCount: messages.items.length,
    largestItemTokens: topMessages[0]?.tokens ?? 0,
    compactableCount: older.length,
    compactableTokens: older.reduce((sum, item) => sum + item.tokens, 0),
    ...composition,
    topMessages,
    ...(() => {
      const compaction = latestCompactionSummary(session, tokenMeter)
      return compaction === undefined ? {} : { compaction }
    })(),
  }
}

function messageComposition(
  items: readonly ContextInspectItem[],
  messageTokens: number,
): Pick<
  ContextInspectOverview,
  'summaryTokens' | 'userTokens' | 'injectTokens' | 'assistantTokens' | 'toolResultTokens' | 'developerTokens'
> {
  const summaryTokens = Math.min(
    messageTokens,
    items.filter(item => item.checkpoint === true).reduce((sum, item) => sum + item.tokens, 0),
  )
  const live = items.filter(item => item.checkpoint !== true)
  const raw = {
    userTokens: sumKind(live, 'user'),
    injectTokens: sumKind(live, 'inject'),
    assistantTokens: sumKind(live, 'assistant'),
    toolResultTokens: sumKind(live, 'tool'),
    developerTokens: sumKind(live, 'developer'),
  }
  const liveTotal = raw.userTokens + raw.injectTokens + raw.assistantTokens + raw.toolResultTokens + raw.developerTokens
  const liveBudget = Math.max(0, messageTokens - summaryTokens)
  const scaled = liveTotal <= 0 || liveTotal === liveBudget
    ? raw
    : {
        userTokens: Math.round(raw.userTokens * liveBudget / liveTotal),
        injectTokens: Math.round(raw.injectTokens * liveBudget / liveTotal),
        assistantTokens: Math.round(raw.assistantTokens * liveBudget / liveTotal),
        toolResultTokens: Math.round(raw.toolResultTokens * liveBudget / liveTotal),
        developerTokens: Math.round(raw.developerTokens * liveBudget / liveTotal),
      }
  return { summaryTokens, ...scaled }
}

function sumKind(items: readonly ContextInspectItem[], kind: ContextInspectKind): number {
  return items.filter(item => item.kind === kind).reduce((sum, item) => sum + item.tokens, 0)
}

export function inspectContextCategory(
  session: Session,
  category: ContextInspectCategory,
  tokenMeter: TokenMeter,
  official?: ContextInspectOfficialTotals,
): Omit<ContextInspectResult, 'sessionId' | 'pressure'> {
  const events = session.snapshotEvents()
  const bySeq = eventBySeq(events)
  const marks = collectEventMarks(events)
  const toolNames = toolNamesByCallId(events)

  if (category === 'tools') {
    return finishCategory(category, toolItems(latestRequestHeader(events)), marks, official)
  }

  const measurement = tokenMeter.measure(session)
  const items: ContextInspectItem[] = []
  for (const node of measurement.nodes) {
    const event = bySeq.get(node.seq)
    if (event === undefined) continue
    const isSystem = event.type === 'system/message'
    if (category === 'system' && !isSystem) continue
    if (category === 'messages' && isSystem) continue

    const replaced = isReplaced(event)
    const checkpoint = sourceKind(event) === 'compact-checkpoint'

    // Official meter keeps one surviving system/message node; when that node
    // carries multiple text blocks, expose each block as its own list row.
    if (category === 'system') {
      const parts = textBlocks(blocksOf(event))
      if (parts.length > 1) {
        const tokenParts = allocateTokens(node.heuristicTokens, parts.map(part => part.length))
        for (let index = 0; index < parts.length; index += 1) {
          const part = parts[index]!
          items.push({
            id: `seq:${node.seq}:b${index}`,
            title: systemTitle(part, index, parts.length),
            detail: clip(part, PREVIEW_LIMIT),
            body: preserveBody(part),
            tokens: tokenParts[index] ?? 0,
            kind: 'system',
            replaced,
            checkpoint: false,
          })
        }
        continue
      }
    }

    const texts = eventTexts(event)
    const meta = messageMeta(event, toolNames, texts.preview)
    items.push({
      id: `seq:${node.seq}`,
      title: meta.title,
      detail: texts.preview,
      body: texts.body,
      tokens: node.heuristicTokens,
      kind: meta.kind,
      replaced,
      checkpoint,
    })
  }

  return finishCategory(category, items, marks, official)
}
