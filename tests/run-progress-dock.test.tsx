// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToolAliveDock } from '../src/client/tool-alive/dock.tsx'
import { SoftPauseController } from '../src/client/soft-pause/controller.ts'

vi.mock('../src/client/remote.ts', () => ({
  agentEnhancerToolAliveSnapshot: {
    invoke: vi.fn(async () => ({
      running: [{ sessionId: 's1', callId: 'c1', toolName: 'bash', headline: 'sleep 30', startedAt: Date.now() - 5_000 }],
      turnStartedAt: Date.now() - 8_000,
      workStartedAt: Date.now() - 5_000,
      lastHeadline: 'sleep 30',
      lastToolName: 'bash',
    })),
  },
}))

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const t = (key: string, vars?: Record<string, string>) => {
  const table: Record<string, string> = {
    toolAliveRunning: '正在执行：{detail} · {time}',
    toolAliveQuiet: '仍在执行（暂无新输出）：{detail} · {time}',
    toolAliveTurnWorking: '任务进行中',
    softPausePause: '暂停后续',
    softPauseResume: '继续',
    softPausePaused: '后续模型调用已停住，当前工具会跑完',
    softPauseDescription: '显示当前步骤，并可暂停后续模型调用',
    softPauseDescriptionTree: '子代理还在跑',
  }
  const raw = table[key] ?? key
  if (vars === undefined) return raw
  return raw.replace(/\{(\w+)\}/g, (_, name: string) => vars[name] ?? '')
}

function controller(engaged = false, treeRunning = true) {
  return new SoftPauseController({
    sessionId: 's1' as never,
    enabled: () => true,
    pollMs: 60_000,
    remote: {
      snapshot: async () => ({ engaged, treeRunning }),
      set: async (_id, next) => ({ engaged: next, treeRunning }),
    },
  })
}

describe('run progress dock', () => {
  it('shows the current step and a pause control while the tree is running', async () => {
    const softPause = controller(false)
    render(<ToolAliveDock
      t={t as never}
      getRemote={() => ({})}
      sessionId={'s1' as never}
      softPause={softPause}
      running={true}
    />)
    expect(await screen.findByText(/正在执行：sleep 30/)).toBeTruthy()
    const pause = screen.getByRole('button', { name: '暂停后续' })
    expect(pause.textContent).toBe('')
    expect(pause.querySelector('svg')).toBeTruthy()
    fireEvent.pointerEnter(pause)
    const tip = await screen.findByRole('tooltip', { hidden: true })
    expect(tip.getAttribute('data-portal')).toBe('true')
    expect(document.body.contains(tip)).toBe(true)
    expect(pause.closest('[data-tool-alive]')?.contains(tip)).toBe(false)
    softPause.dispose()
  })

  it('keeps the strip and offers resume after pause', async () => {
    const softPause = controller(true)
    render(<ToolAliveDock
      t={t as never}
      getRemote={() => ({})}
      sessionId={'s1' as never}
      softPause={softPause}
      running={true}
    />)
    expect(await screen.findByText('后续模型调用已停住，当前工具会跑完')).toBeTruthy()
    const resume = await screen.findByRole('button', { name: '继续' })
    expect(resume.textContent).toBe('')
    expect(resume.querySelector('svg')).toBeTruthy()
    fireEvent.click(resume)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: '暂停后续' })).toBeTruthy()
    })
    softPause.dispose()
  })

  it('hides when the session is idle and not paused', async () => {
    const softPause = controller(false, false)
    const { container } = render(<ToolAliveDock
      t={t as never}
      getRemote={() => ({})}
      sessionId={'s1' as never}
      softPause={softPause}
      running={false}
    />)
    await waitFor(() => {
      expect(softPause.getSnapshot().treeRunning).toBe(false)
      expect(container.querySelector('[data-tool-alive]')).toBeNull()
    })
    expect(screen.queryByRole('button', { name: '暂停后续' })).toBeNull()
    softPause.dispose()
  })
})
