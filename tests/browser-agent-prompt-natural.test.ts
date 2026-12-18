import { describe, expect, it } from 'vitest'
import { registerBrowserAgentPrompt } from '../src/host/browser-agent/prompt.ts'

describe('browser agent prompt', () => {
  it('routes natural website requests without explicit browser wording', () => {
    let text = ''
    const ctx = {
      get: (name: string) => name === 'systemPrompt'
        ? {
          section: (section: { readonly text: string | ((context: unknown) => string) }) => {
            text = typeof section.text === 'string' ? section.text : section.text(undefined)
            return () => {}
          },
          getSectionOrder: () => 3000,
        }
        : undefined,
    }
    const dispose = registerBrowserAgentPrompt(ctx as never)
    expect(text).toContain('Do NOT require the words')
    expect(text).toContain('查一下携程厦门集美区的五星级酒店，统计并保存 CSV')
    expect(text).toContain('browser_navigate')
    expect(text).toContain('browser_collect')
    expect(text).toContain('转为快速采集')
    expect(text).not.toContain('浏览器控制 → 高级设置')
    dispose()
  })
})
