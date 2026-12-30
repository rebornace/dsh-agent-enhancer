import { useEffect, useId, useMemo, useState } from 'react'
import {
  IconCheckOutlineRegular,
  IconChevronLeftOutlineRegular,
  IconCompactOutlineRegular,
  IconCopyOutlineRegular,
  IconSearchOutlineRegular,
  IconWarningTriangleOutlineRegular,
  Input,
  SegmentedControl,
  StateDot,
  Tooltip,
  writeClipboard,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ContextCompactResult } from '../../host/context-compact.ts'
import type {
  ContextInspectCategory,
  ContextInspectCompaction,
  ContextInspectItem,
  ContextInspectKind,
  ContextInspectOverview,
  ContextInspectPressure,
  ContextInspectResult,
} from '../../host/context-inspect.ts'
import { AuxiliaryError } from '../../errors.ts'
import styles from '../styles.module.css'
import {
  ContextOccupancyDonut,
  SUMMARY_COLOR,
  colorForCategory,
  colorForKind,
} from './chart.tsx'
import type { ChartSlice } from './chart.tsx'
import { formatTokens, sharePercent } from './format.ts'
import { contextJudgment, overviewFromResult } from './judgment.ts'
import type { ContextInspectTabParams } from './tab.ts'
import { localizeItemTitle } from './title.ts'

const CATEGORIES: readonly ContextInspectCategory[] = ['system', 'tools', 'messages']
const MESSAGE_KINDS: readonly ContextInspectKind[] = ['user', 'inject', 'assistant', 'tool', 'developer']

type ListFilter = 'all' | 'summary' | ContextInspectKind
type CopyStatus = 'idle' | 'copied' | 'failed'

export interface ContextInspectRightTabProps extends PropsRuntime<'sidebar.right.pane.tab'> {
  readonly inspect: (
    sessionId: SessionId,
    category: ContextInspectCategory,
    signal: AbortSignal,
  ) => Promise<ContextInspectResult>
  readonly compact: (
    sessionId: SessionId,
    signal: AbortSignal,
  ) => Promise<ContextCompactResult>
  readonly openSummary?: (
    sessionId: SessionId,
    signal: AbortSignal,
  ) => Promise<void>
  readonly t: TranslateNS<'agent-enhancer'>
}

function paramsOf(raw: unknown): Partial<ContextInspectTabParams> {
  if (raw === null || typeof raw !== 'object') return {}
  return raw as Partial<ContextInspectTabParams>
}

/** Prefer the live session-scoped slot id; restored tab params can be missing. */
export function resolveInspectSessionId(
  scopedSessionId: string | undefined,
  params: Partial<ContextInspectTabParams>,
): SessionId | undefined {
  if (typeof scopedSessionId === 'string' && scopedSessionId !== '') {
    return scopedSessionId as SessionId
  }
  if (typeof params.sessionId === 'string' && params.sessionId !== '') {
    return params.sessionId
  }
  return undefined
}

function eventLabelKey(kind: 'compact' | 'prune' | 'replace'): string {
  switch (kind) {
    case 'compact':
      return 'contextInspectEvent_compact'
    case 'prune':
      return 'contextInspectEvent_prune'
    case 'replace':
      return 'contextInspectEvent_replace'
    default: {
      const _exhaustive: never = kind
      return _exhaustive
    }
  }
}

function occupancyLabel(
  pressure: ContextInspectPressure,
  t: TranslateNS<'agent-enhancer'>,
): string | undefined {
  const projected = pressure.projectedTokens
  const window = pressure.contextWindow
  if (projected === undefined || window === undefined || window <= 0) return undefined
  const percent = Math.min(100, Math.round(projected / window * 100))
  return t('contextInspectOccupiedMeta', {
    percent,
    used: formatTokens(projected),
    window: formatTokens(window),
  })
}

function compactionOf(result: ContextInspectResult | null): ContextInspectCompaction | undefined {
  return result?.overview?.compaction
}

function kindTokens(overview: ContextInspectOverview, kind: ContextInspectKind): number {
  switch (kind) {
    case 'system':
      return overview.systemTokens ?? 0
    case 'tools':
      return overview.toolsTokens ?? 0
    case 'user':
      return overview.userTokens ?? 0
    case 'inject':
      return overview.injectTokens ?? 0
    case 'assistant':
      return overview.assistantTokens ?? 0
    case 'tool':
      return overview.toolResultTokens ?? 0
    case 'developer':
      return overview.developerTokens ?? 0
    default: {
      const _exhaustive: never = kind
      return _exhaustive
    }
  }
}

function isMessageKind(value: string): value is ContextInspectKind {
  return (MESSAGE_KINDS as readonly string[]).includes(value)
}

function compositionSlices(
  overview: ContextInspectOverview,
  t: TranslateNS<'agent-enhancer'>,
): ChartSlice[] {
  const slices: ChartSlice[] = [
    {
      id: 'system',
      label: t('contextInspectCategory_system'),
      tokens: overview.systemTokens,
      color: colorForCategory('system'),
    },
    {
      id: 'tools',
      label: t('contextInspectCategory_tools'),
      tokens: overview.toolsTokens,
      color: colorForCategory('tools'),
    },
  ]
  const summaryTokens = overview.summaryTokens ?? 0
  if (summaryTokens > 0) {
    slices.push({
      id: 'summary',
      label: t('contextInspectSummarized'),
      tokens: summaryTokens,
      color: SUMMARY_COLOR,
    })
  }
  const kinds = MESSAGE_KINDS
    .map(kind => ({
      id: kind,
      label: t(`contextInspectKind_${kind}` as never),
      tokens: kindTokens(overview, kind),
      color: colorForKind(kind),
    }))
    .filter(slice => slice.tokens > 0)
  if (kinds.length > 0) {
    slices.push(...kinds)
  } else {
    const live = Math.max(0, (overview.messageTokens ?? 0) - summaryTokens)
    if (live > 0) {
      slices.push({
        id: 'messages',
        label: t('contextInspectCategory_messages'),
        tokens: live,
        color: colorForCategory('messages'),
      })
    }
  }
  return slices.filter(slice => slice.tokens > 0)
}

function matchesFilter(item: ContextInspectItem, filter: ListFilter): boolean {
  if (filter === 'all') return true
  if (filter === 'summary') return item.checkpoint === true
  return item.kind === filter && item.checkpoint !== true
}

function matchesQuery(
  item: ContextInspectItem,
  query: string,
  t: TranslateNS<'agent-enhancer'>,
): boolean {
  if (query === '') return true
  const needle = query.toLowerCase()
  return localizeItemTitle(item, t).toLowerCase().includes(needle)
    || item.detail.toLowerCase().includes(needle)
    || item.body.toLowerCase().includes(needle)
}

export function ContextInspectRightTab(props: ContextInspectRightTabProps) {
  const info = props.useTabInfo()
  const nav = info.tab.navigation
  const params = paramsOf(nav.params)
  const sessionId = resolveInspectSessionId(
    typeof props.sessionId === 'string' ? props.sessionId : undefined,
    params,
  )
  const [category, setCategory] = useState<ContextInspectCategory>(params.category ?? 'messages')
  const [filter, setFilter] = useState<ListFilter>('all')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | undefined>(params.itemId)
  const [result, setResult] = useState<ContextInspectResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [refreshToken, setRefreshToken] = useState(0)
  const [compacting, setCompacting] = useState(false)
  const [compactNote, setCompactNote] = useState<string | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle')

  useEffect(() => {
    if (params.category !== undefined) {
      setCategory(params.category)
      setFilter('all')
    }
    if (params.itemId !== undefined) setSelectedId(params.itemId)
  }, [params.category, params.itemId, nav.revision])

  useEffect(() => {
    if (sessionId === undefined) {
      setResult(null)
      setError(props.t('contextInspectNoSession'))
      return
    }
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    void props.inspect(sessionId, category, controller.signal).then(
      value => {
        if (controller.signal.aborted) return
        setResult(value)
        setLoading(false)
        setSelectedId(current => {
          if (current !== undefined && value.items.some(item => item.id === current)) return current
          return params.itemId !== undefined && value.items.some(item => item.id === params.itemId)
            ? params.itemId
            : undefined
        })
      },
      () => {
        if (controller.signal.aborted) return
        setResult(null)
        setLoading(false)
        setError(props.t('contextInspectLoadFailed'))
      },
    )
    return () => controller.abort()
  }, [sessionId, category, nav.revision, refreshToken, props.inspect, props.t, params.itemId])

  async function runCompact() {
    if (sessionId === undefined || compacting) return
    setCompacting(true)
    setCompactNote(null)
    const controller = new AbortController()
    try {
      const value = await props.compact(sessionId, controller.signal)
      if (value.status === 'noop') {
        setCompactNote(props.t('contextInspectCompactNoop'))
      } else {
        setCompactNote(props.t('contextInspectCompactDone', {
          count: value.shadowedCount,
          tokens: formatTokens(value.shadowedTokens),
        }))
      }
      setRefreshToken(token => token + 1)
    } catch (error) {
      if (error instanceof AuxiliaryError) {
        switch (error.code) {
          case 'COMPACT_UNAVAILABLE':
            setCompactNote(props.t('contextInspectCompactUnavailable'))
            break
          case 'COMPACT_BUSY':
            setCompactNote(props.t('contextInspectCompactBusy'))
            break
          case 'COMPACT_SUMMARY':
            setCompactNote(props.t('contextInspectCompactSummary'))
            break
          case 'COMPACT_CHANGED':
            setCompactNote(props.t('contextInspectCompactChanged'))
            break
          case 'MODEL_UNAVAILABLE':
            setCompactNote(props.t('contextInspectCompactModel'))
            break
          case 'AUTO_ROUTE_UNCONFIGURED':
            setCompactNote(props.t('contextInspectCompactAutoUnconfigured'))
            break
          case 'COMPACT_FAILED':
          case 'SESSION_CHANGED':
          case 'MODEL_FAILED':
          case 'INVALID_OUTPUT':
          case 'ROLLBACK_FAILED':
          case 'SESSION_BUSY':
          case 'SESSION_DELETE_FAILED':
          case 'SESSION_MOVE_FAILED':
          case 'SESSION_OPEN':
          case 'FILE_NOT_FOUND':
          case 'FILE_NOT_TEXT':
          case 'FILE_TOO_LARGE':
          case 'FILE_DENIED':
          case 'FILE_EDIT_FAILED':
            setCompactNote(props.t('contextInspectCompactFailed'))
            break
          default: {
            const _exhaustive: never = error.code
            setCompactNote(_exhaustive)
          }
        }
      } else {
        setCompactNote(props.t('contextInspectCompactFailed'))
      }
    } finally {
      setCompacting(false)
    }
  }

  async function runOpenSummary() {
    if (sessionId === undefined || props.openSummary === undefined) return
    try {
      await props.openSummary(sessionId, new AbortController().signal)
    } catch {
      setCompactNote(props.t('contextInspectSummaryFailed'))
    }
  }

  function openCategory(next: ContextInspectCategory) {
    setCategory(next)
    setFilter('all')
    setQuery('')
    setSelectedId(undefined)
  }

  function openSlice(id: string) {
    if (id === 'system' || id === 'tools' || id === 'messages') {
      openCategory(id)
      return
    }
    if (id === 'summary') {
      setCategory('messages')
      setFilter('summary')
      setQuery('')
      setSelectedId(undefined)
      return
    }
    if (isMessageKind(id)) {
      setCategory('messages')
      setFilter(id)
      setQuery('')
      setSelectedId(undefined)
    }
  }

  const overview = result === null ? undefined : overviewFromResult(result)
  const pressure = result?.pressure ?? {}
  const compaction = compactionOf(result)
  const events = result?.events ?? []
  const groupedEvents = useMemo(() => {
    const groups = new Map<'compact' | 'prune' | 'replace', { count: number, shadowed: number }>()
    for (const event of events) {
      const current = groups.get(event.kind) ?? { count: 0, shadowed: 0 }
      groups.set(event.kind, {
        count: current.count + 1,
        shadowed: current.shadowed + event.shadowed,
      })
    }
    return (['compact', 'prune', 'replace'] as const)
      .filter(kind => groups.has(kind))
      .map(kind => ({ kind, ...groups.get(kind)! }))
  }, [events])

  const slices = useMemo(
    () => overview === undefined ? [] : compositionSlices(overview, props.t),
    [overview, props.t],
  )
  const usedTokens = overview?.usedTokens ?? pressure.projectedTokens
  const contextWindow = overview?.contextWindow ?? pressure.contextWindow
  const remaining = usedTokens !== undefined && contextWindow !== undefined
    ? Math.max(0, contextWindow - usedTokens)
    : undefined
  const usedTotal = slices.reduce((sum, slice) => sum + slice.tokens, 0)
  const judgment = overview === undefined ? undefined : contextJudgment(overview)
  const headerMeta = occupancyLabel(pressure, props.t)
    ?? (result === null
      ? props.t('contextInspectApproxBadge')
      : props.t('contextInspectApproxTotal', { tokens: formatTokens(result.totalTokens) }))
  const compactLabel = compacting ? props.t('contextInspectCompacting') : props.t('contextInspectCompact')
  const listReady = result !== null && result.category === category && error === null
  const sorted = useMemo(() => {
    if (!listReady || result === null) return [] as ContextInspectItem[]
    return [...result.items].sort((a, b) => b.tokens - a.tokens || a.title.localeCompare(b.title))
  }, [listReady, result])
  const filtered = useMemo(
    () => sorted.filter(item => matchesFilter(item, filter) && matchesQuery(item, query.trim(), props.t)),
    [sorted, filter, query, props.t],
  )
  const selected = selectedId === undefined ? undefined : sorted.find(item => item.id === selectedId)
  const shareBase = usedTotal > 0 ? usedTotal : (result?.totalTokens ?? 0)
  const presentKinds = useMemo(() => {
    const kinds = new Set<ContextInspectKind>()
    let hasSummary = false
    for (const item of sorted) {
      if (item.checkpoint === true) hasSummary = true
      else kinds.add(item.kind)
    }
    return { kinds: MESSAGE_KINDS.filter(kind => kinds.has(kind)), hasSummary }
  }, [sorted])
  const copyLabel = copyStatus === 'copied'
    ? props.t('contextInspectCopied')
    : copyStatus === 'failed'
      ? props.t('contextInspectCopyFailed')
      : props.t('contextInspectCopy')
  const categoryTabsId = useId()
  const categoryOptions = CATEGORIES.map(entry => ({
    value: entry,
    label: props.t(`contextInspectCategory_${entry}`),
  }))

  async function copyBody(body: string) {
    const ok = await writeClipboard(body)
    setCopyStatus(ok ? 'copied' : 'failed')
  }

  useEffect(() => {
    setCopyStatus('idle')
  }, [selectedId])

  return (
    <div
      className={selected === undefined ? styles.contextRightPanel : styles.contextRightPanelReading}
      aria-label={props.t('contextInspectDetailTitle')}
    >
      <header className={styles.contextRightHeader}>
        <div className={styles.contextRightTitleRow}>
          <h2 className={styles.contextRightTitle}>{props.t('contextInspectReport')}</h2>
          <div className={styles.contextRightTitleActions}>
            <span className={styles.contextRightMeta} aria-label={props.t('contextInspectOccupied')}>
              {headerMeta}
            </span>
            {sessionId !== undefined && error === null ? (
              <Tooltip label={compactLabel} side="bottom" portal>
                <button
                  type="button"
                  className={styles.contextCompactButton}
                  disabled={compacting || loading}
                  aria-label={compactLabel}
                  onClick={() => { void runCompact() }}
                >
                  {compacting ? <StateDot state="ongoing" size={16} /> : <IconCompactOutlineRegular />}
                </button>
              </Tooltip>
            ) : null}
          </div>
        </div>
      </header>

      {compactNote !== null ? (
        <p className={styles.contextCompactNote} role="status">{compactNote}</p>
      ) : null}

      {selected !== undefined ? (
        <section className={styles.contextRightReader} aria-label={props.t('contextInspectItemDetail')}>
          <div className={styles.contextRightReaderBar}>
            <Tooltip label={props.t('contextInspectBack')} side="bottom" portal>
              <button
                type="button"
                className={styles.contextRightIconBtn}
                aria-label={props.t('contextInspectBack')}
                onClick={() => setSelectedId(undefined)}
              >
                <IconChevronLeftOutlineRegular size={16} />
              </button>
            </Tooltip>
            <div className={styles.contextRightReaderTitle}>
              <span>{localizeItemTitle(selected, props.t)}</span>
              {selected.replaced ? (
                <span className={styles.contextRightBadge}>{props.t('contextInspectReplaced')}</span>
              ) : null}
            </div>
            <span className={styles.contextRightRowTokens}>~{formatTokens(selected.tokens)}</span>
            <Tooltip label={copyLabel} side="bottom" portal>
              <button
                type="button"
                className={styles.contextRightIconBtn}
                aria-label={copyLabel}
                onClick={() => { void copyBody(selected.body) }}
              >
                {copyStatus === 'copied'
                  ? <IconCheckOutlineRegular size={14} />
                  : <IconCopyOutlineRegular size={14} />}
              </button>
            </Tooltip>
          </div>
          <pre className={styles.contextRightReaderBody}>{selected.body}</pre>
        </section>
      ) : (
        <>
          <div className={styles.contextRightReport}>
          {error === null && overview !== undefined ? (
            <>
              <div className={styles.contextStatRow}>
                <div className={styles.contextStat}>
                  <span className={styles.contextStatLabel}>{props.t('contextInspectWindowSize')}</span>
                  <span className={styles.contextStatValue}>
                    {contextWindow !== undefined ? formatTokens(contextWindow) : '—'}
                  </span>
                </div>
                <div className={styles.contextStat}>
                  <span className={styles.contextStatLabel}>{props.t('contextInspectUsedTokens')}</span>
                  <span className={styles.contextStatValue}>
                    {usedTokens !== undefined ? `~${formatTokens(usedTokens)}` : '—'}
                  </span>
                </div>
                <div className={styles.contextStat}>
                  <span className={styles.contextStatLabel}>{props.t('contextInspectHeadroom')}</span>
                  <span className={styles.contextStatValue}>
                    {remaining !== undefined ? `~${formatTokens(remaining)}` : '—'}
                  </span>
                </div>
              </div>

              <p className={styles.contextExplain}>{props.t('contextInspectExplain')}</p>

              <ContextOccupancyDonut
                title={props.t('contextInspectChartOverview')}
                slices={slices}
                usedTokens={usedTokens}
                contextWindow={contextWindow}
                percent={overview.percent}
                usedLabel={props.t('contextInspectUsed')}
                hoveredId={hoveredId}
                onHover={setHoveredId}
              />

              {judgment?.nearFull === true ? (
                <div className={styles.contextNearFull} role="status">
                  <IconWarningTriangleOutlineRegular size={16} />
                  <div>
                    <strong>{props.t('contextInspectNearFull')}</strong>
                    <p>
                      {props.t('contextInspectNearFullBody', {
                        remaining: remaining !== undefined ? formatTokens(remaining) : '—',
                      })}
                    </p>
                  </div>
                </div>
              ) : judgment?.level === 'tight' ? (
                <p className={styles.contextTight} role="status">
                  {props.t('contextInspectTight', { percent: judgment.percent ?? overview.percent ?? 0 })}
                </p>
              ) : null}

              <div
                className={styles.contextRightCategories}
                aria-label={props.t('contextInspectCategories')}
                onMouseLeave={() => setHoveredId(null)}
              >
                {slices.map(slice => {
                  const active = hoveredId === null || hoveredId === slice.id
                  return (
                    <button
                      type="button"
                      key={slice.id}
                      className={active ? styles.contextRightCategory : styles.contextRightCategoryDim}
                      onMouseEnter={() => setHoveredId(slice.id)}
                      onClick={() => openSlice(slice.id)}
                    >
                      <span
                        className={styles.contextRightCategorySwatch}
                        style={{ background: slice.color }}
                        aria-hidden="true"
                      />
                      <span className={styles.contextRightCategoryLabel}>{slice.label}</span>
                      <span className={styles.contextRightCategoryTokens}>
                        ~{formatTokens(slice.tokens)}
                        {usedTotal > 0 ? ` · ${sharePercent(slice.tokens, usedTotal)}%` : ''}
                      </span>
                    </button>
                  )
                })}
              </div>
            </>
          ) : null}

          {error === null && compaction !== undefined && props.openSummary !== undefined && sessionId !== undefined ? (
            <button
              type="button"
              className={styles.contextRightSummary}
              aria-label={props.t('contextInspectSummaryOpen')}
              onClick={() => { void runOpenSummary() }}
            >
              <span className={styles.contextRightCategoryLabel}>{props.t('contextInspectSummary')}</span>
              <span className={styles.contextRightCategoryTokens}>
                {props.t('contextInspectSummaryMeta', {
                  items: compaction.items,
                  tokens: formatTokens(compaction.tokens),
                })}
              </span>
            </button>
          ) : null}

          {error === null && groupedEvents.length > 0 ? (
            <div className={styles.contextEventRow} aria-label={props.t('contextInspectEvents')}>
              {groupedEvents.map(event => (
                <span
                  key={event.kind}
                  className={
                    event.kind === 'compact' ? styles.contextEventChipCompact
                      : event.kind === 'prune' ? styles.contextEventChipPrune
                        : styles.contextEventChip
                  }
                >
                  {props.t(eventLabelKey(event.kind) as never)}
                  {` · ${event.count}`}
                </span>
              ))}
            </div>
          ) : null}
          </div>

          {error === null && sessionId !== undefined ? (
            <div className={styles.contextRightList}>
              <SegmentedControl
                id={categoryTabsId}
                className={styles.contextRightSegments}
                value={category}
                options={categoryOptions}
                onChange={openCategory}
                label={props.t('contextInspectCategories')}
              />

              {category === 'messages' && (presentKinds.kinds.length > 0 || presentKinds.hasSummary) ? (
                <div className={styles.contextRightFilters} aria-label={props.t('contextInspectChartMessages')}>
                  <button
                    type="button"
                    className={filter === 'all' ? styles.contextRightFilterActive : styles.contextRightFilter}
                    onClick={() => setFilter('all')}
                  >
                    {props.t('contextInspectFilterAll')}
                  </button>
                  {presentKinds.hasSummary ? (
                    <button
                      type="button"
                      className={filter === 'summary' ? styles.contextRightFilterActive : styles.contextRightFilter}
                      onClick={() => setFilter('summary')}
                    >
                      {props.t('contextInspectSummary')}
                    </button>
                  ) : null}
                  {presentKinds.kinds.map(kind => (
                    <button
                      key={kind}
                      type="button"
                      className={filter === kind ? styles.contextRightFilterActive : styles.contextRightFilter}
                      onClick={() => setFilter(kind)}
                    >
                      {props.t(`contextInspectKind_${kind}` as never)}
                    </button>
                  ))}
                </div>
              ) : null}

              <Input
                type="search"
                className={styles.contextRightSearch}
                icon={<IconSearchOutlineRegular size={14} />}
                aria-label={props.t('contextInspectSearch')}
                placeholder={props.t('contextInspectSearch')}
                value={query}
                onChange={event => setQuery(event.target.value)}
              />

              {loading || !listReady ? (
                <p className={styles.contextRightStatus} role="status">{props.t('contextInspectLoading')}</p>
              ) : null}

              {listReady && sorted.length === 0 ? (
                <p className={styles.contextRightStatus}>{props.t('contextInspectEmpty')}</p>
              ) : null}

              {listReady && sorted.length > 0 && filtered.length === 0 ? (
                <p className={styles.contextRightStatus}>{props.t('contextInspectSearchEmpty')}</p>
              ) : null}

              {listReady && filtered.length > 0 ? (
                <div
                  className={styles.contextRightScroll}
                  role="list"
                  aria-label={props.t(`contextInspectCategory_${category}`)}
                >
                  {filtered.map(item => {
                    const share = sharePercent(item.tokens, shareBase)
                    const color = item.checkpoint === true ? SUMMARY_COLOR : colorForKind(item.kind)
                    return (
                      <div key={item.id} className={styles.contextRightItem} role="listitem">
                        <button
                          type="button"
                          className={styles.contextRightRow}
                          aria-label={props.t('contextInspectReadItem', { title: localizeItemTitle(item, props.t) })}
                          onClick={() => setSelectedId(item.id)}
                        >
                          <span
                            className={styles.contextRightItemDot}
                            style={{ background: color }}
                            aria-hidden="true"
                          />
                          <div className={styles.contextRightRowMain}>
                            <div className={styles.contextRightRowTitle}>
                              <span>{localizeItemTitle(item, props.t)}</span>
                              {item.replaced ? (
                                <span className={styles.contextRightBadge}>{props.t('contextInspectReplaced')}</span>
                              ) : null}
                              {item.kind === 'inject' ? (
                                <span className={styles.contextRightBadgeMuted}>
                                  {props.t('contextInspectKind_inject')}
                                </span>
                              ) : null}
                            </div>
                            <div className={styles.contextRightRowPreview}>{item.detail}</div>
                            <div className={styles.contextRightBarTrack} aria-hidden="true">
                              <div
                                className={styles.contextRightBarFill}
                                style={{ width: `${share}%`, background: color }}
                              />
                            </div>
                          </div>
                          <div className={styles.contextRightRowTokens}>
                            ~{formatTokens(item.tokens)}
                            <span className={styles.contextRightShare}> · {share}%</span>
                          </div>
                        </button>
                      </div>
                    )
                  })}
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}

      {loading && overview === undefined ? (
        <p className={styles.contextRightStatus} role="status">{props.t('contextInspectLoading')}</p>
      ) : null}
      {error !== null ? (
        <p className={styles.contextRightStatus} role="alert">{error}</p>
      ) : null}

      <footer className={styles.contextRightNote}>{props.t('contextInspectNote')}</footer>
    </div>
  )
}

export function ContextInspectRightTabTitle(props: PropsRuntime<'sidebar.right.pane.tab.title'> & {
  readonly t: TranslateNS<'agent-enhancer'>
}) {
  return <span>{props.t('contextInspectDetailTitle')}</span>
}
