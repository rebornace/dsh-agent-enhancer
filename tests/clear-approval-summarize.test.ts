import { describe, expect, it } from 'vitest'
import {
  describeCommandIntent,
  parseToolArguments,
  summarizeApproval,
} from '../src/host/clear-approval/summarize.ts'
import { ToolArgsCache } from '../src/host/clear-approval/tool-args-cache.ts'
import { ClearApprovalGate } from '../src/host/clear-approval/gate.ts'

describe('summarizeApproval', () => {
  it('leads with a human intent, keeps the script as command', () => {
    const summary = summarizeApproval({
      toolName: 'pwsh',
      reason: 'danger-full-access escalation',
      argumentsJson: JSON.stringify({
        command: "Get-Location | Select-Object -ExpandProperty Path\nTest-Path 'C:\\Users\\Administrator\\Desktop\\RTempCleanup'",
      }),
      locale: 'zh',
    })
    expect(summary.headline).toContain('PowerShell')
    expect(summary.headline).toMatch(/当前目录|路径/)
    expect(summary.headline).not.toContain('Get-Location')
    expect(summary.command).toContain('Get-Location')
    expect(summary.command).toContain('Test-Path')
    expect(summary.risk).toBe('fullAccess')
  })

  it('prefers a human displayReason over the raw script', () => {
    expect(summarizeApproval({
      toolName: 'pwsh',
      displayReason: '检查临时清理目录是否存在',
      argumentsJson: JSON.stringify({ command: 'Test-Path C:\\tmp' }),
      locale: 'zh',
    }).headline).toBe('检查临时清理目录是否存在')
  })

  it('falls back to tool lead-in when nothing else is known', () => {
    expect(summarizeApproval({ toolName: 'browser_click', locale: 'zh' }).headline).toContain('浏览器')
    expect(summarizeApproval({ toolName: 'write', locale: 'en' }).headline).toMatch(/Write/i)
  })

  it('maps workspace-write and read-only markers', () => {
    expect(summarizeApproval({
      toolName: 'edit',
      reason: 'needs workspace-write',
    }).risk).toBe('workspaceWrite')
    expect(summarizeApproval({
      toolName: 'read',
      argumentsJson: JSON.stringify({ permission: 'read-only', path: 'a.ts' }),
    }).risk).toBe('readOnly')
  })

  it('parses only object JSON arguments', () => {
    expect(parseToolArguments('{"path":"a.ts"}')).toEqual({ path: 'a.ts' })
    expect(parseToolArguments('[1,2]')).toBeNull()
    expect(parseToolArguments('not-json')).toBeNull()
  })
})

describe('describeCommandIntent', () => {
  it('names Test-Path and Get-Location in Chinese', () => {
    const text = describeCommandIntent(
      'pwsh',
      "Get-Location\nTest-Path 'C:\\Users\\Administrator\\Desktop\\RTempCleanup'",
      'zh',
    )
    expect(text).toContain('运行 PowerShell')
    expect(text).toContain('当前目录')
    expect(text).toContain('路径')
    expect(text).toContain('RTempCleanup')
  })
})

describe('ToolArgsCache', () => {
  it('remembers and evicts oldest call ids', () => {
    const cache = new ToolArgsCache()
    for (let i = 0; i < 70; i += 1) cache.remember(`c${i}`, `{"i":${i}}`)
    expect(cache.get('c0')).toBeUndefined()
    expect(cache.get('c69')).toBe('{"i":69}')
  })
})

describe('ClearApprovalGate', () => {
  it('resolves the current ask and ignores stale ids', async () => {
    const gate = new ClearApprovalGate()
    const first = gate.ask({
      sessionId: 's1',
      summary: {
        toolName: 'pwsh',
        headline: '运行 PowerShell：打招呼',
        command: 'echo hi',
        risk: 'other',
        raw: '',
      },
    })
    expect(gate.current()?.id).toBe(first.id)
    expect(gate.current()?.command).toBe('echo hi')
    expect(gate.resolve('missing', 'allowed-once')).toBe(false)
    expect(gate.resolve(first.id, 'rejected')).toBe(true)
    await expect(first.wait).resolves.toBe('rejected')
    expect(gate.current()).toBeNull()
  })
})
