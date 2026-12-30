// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ContextInspectRightTab } from '../src/client/context/right-tab.tsx'
import type { ContextInspectResult } from '../src/host/context-inspect.ts'

afterEach(() => {
  cleanup()
})

const overview = {
  percent: 1,
  usedTokens: 1200,
  contextWindow: 128_000,
  systemTokens: 10,
  toolsTokens: 40,
  messageTokens: 100,
  messageCount: 2,
  largestItemTokens: 80,
  compactableCount: 4,
  compactableTokens: 900,
  summaryTokens: 30,
  userTokens: 20,
  injectTokens: 0,
  assistantTokens: 50,
  toolResultTokens: 0,
  developerTokens: 0,
  topMessages: [],
  compaction: { summarySeq: 9, items: 4, tokens: 900 },
} as const

const result: ContextInspectResult = {
  sessionId: 's1' as never,
  category: 'messages',
  totalTokens: 100,
  approximate: true,
  pressure: { projectedTokens: 1200, contextWindow: 128_000 },
  events: [{ id: 'e1', kind: 'compact', seq: 9, shadowed: 4, title: 'compact · seq 9' }],
  overview,
  items: [
    {
      id: 'a',
      title: 'Small',
      detail: 'short',
      body: 'small body',
      tokens: 20,
      kind: 'user',
      replaced: false,
    },
    {
      id: 'b',
      title: 'Large',
      detail: 'long preview',
      body: 'large body text',
      tokens: 80,
      kind: 'assistant',
      replaced: true,
    },
    {
      id: 'seq:9',
      title: 'checkpoint',
      detail: 'summary preview',
      body: 'summary body',
      tokens: 30,
      kind: 'user',
      replaced: true,
      checkpoint: true,
    },
  ],
}

function tabProps(overrides: Record<string, unknown> = {}) {
  return {
    useTabInfo: () => ({
      sidebar: { expanded: true, fullscreen: false },
      panel: { id: 'pane-1' },
      tab: {
        navigation: {
          address: 'x',
          params: { sessionId: 's1', category: 'messages' as const },
          revision: 1,
        },
        visible: true,
        signal: new AbortController().signal,
        actions: {
          bindCommands: () => () => {},
          openResource: () => {},
          openTab: () => {},
          close: () => {},
        },
      },
    }),
    inspect: vi.fn(async () => result),
    compact: vi.fn(async () => ({
      sessionId: 's1' as never,
      status: 'compacted' as const,
      shadowedCount: 4,
      shadowedTokens: 900,
    })),
    openSummary: vi.fn(async () => {}),
    t: (key: string, values?: Record<string, string | number>) => {
      if (key === 'contextInspectApproxTotal') return `~${values?.tokens}`
      if (key === 'contextInspectOccupiedMeta') return `${values?.percent}% · ~${values?.used} / ${values?.window}`
      if (key === 'contextInspectCompactDone') return `done ${values?.count}/${values?.tokens}`
      if (key === 'contextInspectSummaryMeta') return `compacted ${values?.items}/${values?.tokens}`
      if (key === 'contextInspectNearFullBody') return `left ${values?.remaining}`
      if (key === 'contextInspectTight') return `tight ${values?.percent}`
      if (key === 'contextInspectReadItem') return `read ${values?.title}`
      if (key.startsWith('contextInspectCategory_')) return key.slice('contextInspectCategory_'.length)
      if (key.startsWith('contextInspectKind_')) return key.slice('contextInspectKind_'.length)
      if (key.startsWith('contextInspectEvent_')) return key.slice('contextInspectEvent_'.length)
      return key
    },
    ...overrides,
  }
}

describe('ContextInspectRightTab', () => {
  it('shows the occupancy report and the message list, then opens item detail', async () => {
    const inspect = vi.fn(async (_sessionId: string, category: string) => {
      if (category === 'messages') return result
      return {
        ...result,
        category: category as ContextInspectResult['category'],
        totalTokens: category === 'tools' ? 40 : 10,
        items: [{
          id: category,
          title: category === 'tools' ? 'Read' : 'System',
          detail: `${category} preview`,
          body: `${category} body`,
          tokens: category === 'tools' ? 40 : 10,
          kind: category === 'tools' ? 'tools' as const : 'system' as const,
          replaced: false,
        }],
      }
    })
    const compact = vi.fn(async () => ({
      sessionId: 's1' as never,
      status: 'compacted' as const,
      shadowedCount: 4,
      shadowedTokens: 900,
    }))
    const openSummary = vi.fn(async () => {})
    render(createElement(ContextInspectRightTab, tabProps({ inspect, compact, openSummary }) as never))

    await waitFor(() => expect(inspect).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByLabelText('contextInspectChartOverview')).toBeTruthy())
    expect(screen.getByText('contextInspectReport')).toBeTruthy()
    expect(screen.getByText('contextInspectWindowSize')).toBeTruthy()
    expect(screen.getByText('128K')).toBeTruthy()
    expect(screen.getAllByText('system').length).toBeGreaterThan(0)
    expect(screen.getAllByText('user').length).toBeGreaterThan(0)
    expect(screen.getAllByText('assistant').length).toBeGreaterThan(0)
    expect(screen.getByText('contextInspectSummarized')).toBeTruthy()
    expect(screen.getAllByText(/~10/).length).toBeGreaterThan(0)
    expect(screen.getByLabelText('contextInspectOccupied').textContent).toContain('1.2K')
    expect(screen.getByLabelText('contextInspectEvents').textContent).toContain('compact · 1')
    expect(screen.queryByText('contextInspectNearFull')).toBeNull()

    await waitFor(() => expect(screen.getByText('Large')).toBeTruthy())
    expect(screen.getByText('Small')).toBeTruthy()
    expect(screen.getByText('long preview')).toBeTruthy()
    expect(screen.getByText('summary preview')).toBeTruthy()
    expect(screen.getByLabelText('contextInspectSearch')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'read Large' }))
    expect(screen.getByLabelText('contextInspectItemDetail').textContent).toContain('large body text')
    fireEvent.click(screen.getByRole('button', { name: 'contextInspectBack' }))
    await waitFor(() => expect(screen.getByText('Large')).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: 'contextInspectSummaryOpen' }))
    await waitFor(() => expect(openSummary).toHaveBeenCalledWith('s1', expect.any(AbortSignal)))
    expect(screen.getByText('compacted 4/900')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /contextInspectCompact/ }))
    await waitFor(() => expect(compact).toHaveBeenCalledWith('s1', expect.any(AbortSignal)))
    await waitFor(() => expect(screen.getByText('done 4/900')).toBeTruthy())

    fireEvent.click(screen.getByRole('tab', { name: 'tools' }))
    await waitFor(() => expect(inspect).toHaveBeenCalledWith('s1', 'tools', expect.any(AbortSignal)))
    await waitFor(() => expect(screen.getByText('Read')).toBeTruthy())
    expect(screen.getByText('tools preview')).toBeTruthy()
  })

  it('filters the list by search and by message kind', async () => {
    render(createElement(ContextInspectRightTab, tabProps() as never))
    await waitFor(() => expect(screen.getByText('Large')).toBeTruthy())

    fireEvent.change(screen.getByLabelText('contextInspectSearch'), { target: { value: 'small' } })
    expect(screen.getByText('Small')).toBeTruthy()
    expect(screen.queryByText('Large')).toBeNull()

    fireEvent.change(screen.getByLabelText('contextInspectSearch'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: /^assistant$/ }))
    expect(screen.getByText('Large')).toBeTruthy()
    expect(screen.queryByText('Small')).toBeNull()
  })

  it('warns when the window is nearly full', async () => {
    render(createElement(ContextInspectRightTab, tabProps({
      inspect: vi.fn(async () => ({
        ...result,
        pressure: { projectedTokens: 118_000, contextWindow: 128_000 },
        overview: { ...overview, percent: 92, usedTokens: 118_000 },
      })),
    }) as never))

    await waitFor(() => expect(screen.getByText('contextInspectNearFull')).toBeTruthy())
    expect(screen.getByText('left 10K')).toBeTruthy()
  })

  it('shows the official compact spinner while compaction is in progress', async () => {
    let finish: ((value: {
      sessionId: 's1'
      status: 'compacted'
      shadowedCount: number
      shadowedTokens: number
    }) => void) | undefined
    const compact = vi.fn(() => new Promise<{
      sessionId: 's1'
      status: 'compacted'
      shadowedCount: number
      shadowedTokens: number
    }>(resolve => {
      finish = resolve
    }))
    render(createElement(ContextInspectRightTab, tabProps({ compact }) as never))

    await waitFor(() => expect(screen.getByRole('button', { name: 'contextInspectCompact' })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'contextInspectCompact' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'contextInspectCompacting' })).toBeTruthy())
    expect(screen.getByRole('button', { name: 'contextInspectCompacting' }).querySelector('svg')).toBeNull()
    finish?.({
      sessionId: 's1',
      status: 'compacted',
      shadowedCount: 1,
      shadowedTokens: 10,
    })
    await waitFor(() => expect(screen.getByRole('button', { name: 'contextInspectCompact' })).toBeTruthy())
  })

  it('localizes chart legend labels from t at render time', async () => {
    const baseProps = tabProps({
      inspect: vi.fn(async () => result),
      t: (key: string) => {
        if (key === 'contextInspectCategory_system') return 'System'
        if (key === 'contextInspectCategory_tools') return 'Tool definitions'
        if (key === 'contextInspectCategory_messages') return 'Conversation'
        if (key === 'contextInspectKind_user') return 'User'
        if (key === 'contextInspectKind_assistant') return 'Assistant'
        if (key === 'contextInspectSummarized') return 'Summarized conversation'
        if (key === 'contextInspectChartOverview') return 'Window composition (~)'
        if (key === 'contextInspectCompact') return 'Compact context'
        if (key === 'contextInspectCompacting') return 'Compacting…'
        if (key === 'contextInspectReport') return 'Context usage report'
        return key
      },
    })
    const { rerender } = render(createElement(ContextInspectRightTab, baseProps as never))
    await waitFor(() => expect(screen.getByLabelText('Window composition (~)')).toBeTruthy())
    expect(screen.getAllByText('System').length).toBeGreaterThan(0)
    expect(screen.getAllByText('User').length).toBeGreaterThan(0)
    expect(screen.getByText('Summarized conversation')).toBeTruthy()
    const compactButton = screen.getByRole('button', { name: 'Compact context' })
    expect(compactButton.textContent).not.toContain('Compact context')
    expect(compactButton.querySelector('svg')).not.toBeNull()

    rerender(createElement(ContextInspectRightTab, tabProps({
      inspect: vi.fn(async () => result),
      t: (key: string) => {
        if (key === 'contextInspectCategory_system') return '系统提示词'
        if (key === 'contextInspectCategory_tools') return '工具定义'
        if (key === 'contextInspectCategory_messages') return '对话消息'
        if (key === 'contextInspectKind_user') return '用户'
        if (key === 'contextInspectKind_assistant') return '助手'
        if (key === 'contextInspectSummarized') return '压缩后的对话'
        if (key === 'contextInspectChartOverview') return '窗口构成（约）'
        if (key === 'contextInspectCompact') return '压缩上下文'
        if (key === 'contextInspectCompacting') return '正在压缩…'
        if (key === 'contextInspectReport') return '上下文占用报告'
        return key
      },
    }) as never))
    await waitFor(() => expect(screen.getByLabelText('窗口构成（约）')).toBeTruthy())
    expect(screen.getAllByText('系统提示词').length).toBeGreaterThan(0)
    expect(screen.getAllByText('用户').length).toBeGreaterThan(0)
    expect(screen.getByText('压缩后的对话')).toBeTruthy()
  })

  it('falls back to the live session when restored tab params are empty', async () => {
    const inspect = vi.fn(async () => ({
      ...result,
      sessionId: 's-live' as never,
    }))
    render(createElement(ContextInspectRightTab, tabProps({
      sessionId: 's-live',
      inspect,
      useTabInfo: () => ({
        sidebar: { expanded: true, fullscreen: false },
        panel: { id: 'pane-1' },
        tab: {
          navigation: {
            address: 'x',
            params: {},
            revision: 1,
          },
          visible: true,
          signal: new AbortController().signal,
          actions: {
            bindCommands: () => () => {},
            openResource: () => {},
            openTab: () => {},
            close: () => {},
          },
        },
      }),
    }) as never))

    await waitFor(() => expect(inspect).toHaveBeenCalledWith('s-live', 'messages', expect.any(AbortSignal)))
    expect(screen.queryByText('contextInspectNoSession')).toBeNull()
    await waitFor(() => expect(screen.getByText('Large')).toBeTruthy())
    expect(screen.queryByText('prompt')).toBeNull()
  })
})
