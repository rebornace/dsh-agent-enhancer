// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { installContextMeterEnhance } from '../src/client/context/enhance-meter.ts'
import { installUsageMeterLink } from '../src/client/dsh/usage-meter.ts'
import { installSessionStatsCheckpointLink } from '../src/client/rollback/session-stats-meter.ts'

function mountComposerDock(): HTMLElement {
  const dock = document.createElement('div')
  dock.setAttribute('data-composer-dock', '')
  const trigger = document.createElement('button')
  trigger.setAttribute('aria-haspopup', 'dialog')
  trigger.setAttribute('aria-expanded', 'true')
  dock.append(trigger)
  document.body.append(dock)
  return dock
}

function mountContextPanel(viaDocumentPortal = false): { panel: HTMLElement, rows: HTMLElement[] } {
  mountComposerDock()
  const panel = document.createElement('div')
  panel.setAttribute('role', 'dialog')
  const dl = document.createElement('dl')
  const rows = ['System', 'Tools', 'Messages'].map(label => {
    const row = document.createElement('div')
    const dt = document.createElement('dt')
    dt.textContent = label
    const dd = document.createElement('dd')
    dd.textContent = '~1K'
    row.append(dt, dd)
    dl.append(row)
    return row
  })
  panel.append(dl)
  if (viaDocumentPortal) {
    const portal = document.createElement('div')
    portal.setAttribute('data-document-portal', '')
    portal.style.display = 'contents'
    portal.append(panel)
    document.body.append(portal)
  } else {
    document.body.append(panel)
  }
  return { panel, rows }
}

function mountTokenUsagePanel(): { panel: HTMLElement, title: HTMLElement } {
  mountComposerDock()
  const panel = document.createElement('div')
  panel.setAttribute('role', 'dialog')

  const title = document.createElement('div')
  const name = document.createElement('span')
  name.textContent = 'Token 用量'
  const total = document.createElement('span')
  total.textContent = '129,793,409 tok'
  title.append(name, total)

  const dl = document.createElement('dl')
  for (const [label, value] of [
    ['缓存命中', '97%'],
    ['未缓存输入', '3,301,235 tok'],
    ['缓存读取', '126,144,000 tok'],
    ['输出', '348,174 tok'],
  ] as const) {
    const row = document.createElement('div')
    const dt = document.createElement('dt')
    dt.textContent = label
    const dd = document.createElement('dd')
    dd.textContent = value
    row.append(dt, dd)
    dl.append(row)
  }

  panel.append(title, dl)
  document.body.append(panel)
  return { panel, title }
}

function mountContextMeterTrigger(): HTMLButtonElement {
  const dock = document.querySelector('[data-composer-dock]') ?? mountComposerDock()
  const trigger = dock.querySelector('button[aria-haspopup="dialog"]')
  if (!(trigger instanceof HTMLButtonElement)) throw new Error('missing meter trigger')
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 14 14')
  trigger.append(svg)
  trigger.append(document.createTextNode('9%'))
  return trigger
}

const translate = (key: string, params?: Record<string, string | number>) => {
  if (key.startsWith('contextInspectCategory_')) return key.slice('contextInspectCategory_'.length)
  if (key === 'contextInspectOpenCategory') return `open ${params?.category}`
  return key
}

describe('installContextMeterEnhance', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('leaves the official occupancy ring alone and opens the sidebar from a category row', () => {
    const { panel, rows } = mountContextPanel()
    const trigger = mountContextMeterTrigger()
    const official = vi.fn()
    trigger.addEventListener('click', official)
    const open = vi.fn()
    const dispose = installContextMeterEnhance({
      enabled: () => true,
      sessionId: () => 's1',
      open,
      t: translate,
    })

    trigger.click()
    expect(official).toHaveBeenCalledOnce()
    expect(open).not.toHaveBeenCalled()

    expect(panel.getAttribute('data-agent-enhancer-context')).toBe('1')
    expect(rows[2]?.getAttribute('data-agent-enhancer-context-row')).toBe('messages')
    rows[2]?.click()
    expect(open).toHaveBeenCalledWith('messages')
    expect(panel.querySelector('[data-agent-enhancer-usage]')).toBeNull()

    const usage = document.createElement('button')
    usage.setAttribute('aria-haspopup', 'dialog')
    const wrap = document.createElement('span')
    wrap.setAttribute('data-composer-stat', 'usage')
    wrap.append(usage)
    document.querySelector('[data-composer-dock]')?.append(wrap)
    const usageOpen = vi.fn()
    usage.addEventListener('click', usageOpen)
    usage.click()
    expect(usageOpen).toHaveBeenCalledOnce()
    expect(open).toHaveBeenCalledTimes(1)
    dispose()
  })

  it('finds the 0.3 document-portal ContextMeter panel', () => {
    const { panel, rows } = mountContextPanel(true)
    const open = vi.fn()
    const dispose = installContextMeterEnhance({
      enabled: () => true,
      sessionId: () => 's1',
      open,
      t: translate,
    })

    expect(panel.getAttribute('data-agent-enhancer-context')).toBe('1')
    rows[0]?.click()
    expect(open).toHaveBeenCalledWith('system')
    dispose()
  })

  it('leaves the official occupancy card alone when the feature is off', () => {
    const { panel, rows } = mountContextPanel()
    const trigger = mountContextMeterTrigger()
    const official = vi.fn()
    trigger.addEventListener('click', official)
    const open = vi.fn()
    const dispose = installContextMeterEnhance({
      enabled: () => false,
      sessionId: () => 's1',
      open,
      t: translate,
    })

    trigger.click()
    expect(official).toHaveBeenCalledOnce()
    expect(panel.getAttribute('data-agent-enhancer-context')).toBeNull()
    rows[2]?.click()
    expect(open).not.toHaveBeenCalled()
    dispose()
  })
})

describe('installUsageMeterLink', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('wires the Token 用量 title row to open the bill, not the context panel', () => {
    const { title } = mountTokenUsagePanel()
    const open = vi.fn()
    const dispose = installUsageMeterLink({
      open,
      label: () => 'View bill',
    })

    expect(title.getAttribute('data-agent-enhancer-usage')).toBe('1')
    expect(title.getAttribute('aria-label')).toBe('View bill')
    title.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(open).toHaveBeenCalledOnce()
    dispose()
  })

  it('does not treat the System/Tools/Messages dialog as Token 用量', () => {
    mountContextPanel()
    const open = vi.fn()
    const dispose = installUsageMeterLink({
      open,
      label: () => 'View bill',
    })
    expect(document.querySelector('[data-agent-enhancer-usage]')).toBeNull()
    expect(open).not.toHaveBeenCalled()
    dispose()
  })
})

function mountSessionStatsPanel(): { panel: HTMLElement, title: HTMLElement } {
  mountComposerDock()
  const panel = document.createElement('div')
  panel.setAttribute('role', 'dialog')

  const title = document.createElement('div')
  title.textContent = '会话统计'

  const dl = document.createElement('dl')
  for (const [label, value] of [
    ['模型用时', '27秒'],
    ['工具调用用时', '17秒'],
    ['首 token 平均 (TTFT)', '0.8秒'],
    ['输出速度 (TPS)', '99 tok/s'],
  ] as const) {
    const row = document.createElement('div')
    const dt = document.createElement('dt')
    dt.textContent = label
    const dd = document.createElement('dd')
    dd.textContent = value
    row.append(dt, dd)
    dl.append(row)
  }

  panel.append(title, dl)
  document.body.append(panel)
  return { panel, title }
}

describe('installSessionStatsCheckpointLink', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('wires the 会话统计 title to open the checkpoint timeline', () => {
    const { title } = mountSessionStatsPanel()
    const open = vi.fn()
    const dispose = installSessionStatsCheckpointLink({
      enabled: () => true,
      sessionId: () => 's1',
      open,
      label: () => 'Checkpoint timeline',
    })

    expect(title.getAttribute('data-agent-enhancer-checkpoint')).toBe('1')
    expect(title.getAttribute('aria-label')).toBe('Checkpoint timeline')
    title.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(open).toHaveBeenCalledOnce()
    dispose()
  })

  it('ignores Token 用量 and context composition panels', () => {
    mountTokenUsagePanel()
    const open = vi.fn()
    const dispose = installSessionStatsCheckpointLink({
      enabled: () => true,
      sessionId: () => 's1',
      open,
      label: () => 'Checkpoint timeline',
    })
    expect(document.querySelector('[data-agent-enhancer-checkpoint]')).toBeNull()
    dispose()
  })
})
