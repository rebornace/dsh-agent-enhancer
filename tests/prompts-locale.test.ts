import { describe, expect, it } from 'vitest'
import { agentLocales } from '../src/client/locales.ts'
import {
  auxiliaryUserInput,
  optimizeSystemPrompt,
  predictSystemPrompt,
  resolveUiLocale,
} from '../src/host/prompts.ts'

describe('ui locale packs', () => {
  it('keeps zh and en composer dictionaries on the same key set', () => {
    expect(Object.keys(agentLocales.zh).sort()).toEqual(Object.keys(agentLocales.en).sort())
  })

  it('maps Desktop locale ids onto zh/en prompt packs', () => {
    expect(resolveUiLocale('zh')).toBe('zh')
    expect(resolveUiLocale('zh-CN')).toBe('zh')
    expect(resolveUiLocale('en')).toBe('en')
    expect(resolveUiLocale('en-US')).toBe('en')
    expect(resolveUiLocale(undefined)).toBe('zh')
  })

  it('selects bilingual optimize/predict prompts and user wrappers', () => {
    expect(optimizeSystemPrompt('zh')).toContain('提示词改写器')
    expect(optimizeSystemPrompt('en')).toContain('prompt rewriter')
    expect(predictSystemPrompt('zh')).toContain('说话者必须是用户，不是助手')
    expect(predictSystemPrompt('zh')).toContain('要我先按 A 档清掉那约 107 GB 吗？')
    expect(predictSystemPrompt('en')).toContain('speaker must be the user')
    expect(predictSystemPrompt('en')).toContain('Should I…?')
    expect(auxiliaryUserInput({
      operation: 'optimize',
      source: 'hello',
      context: [{ turn: 1, prompt: 'p', response: 'r' }],
    }, 'en')).toContain('Recent context')
    expect(auxiliaryUserInput({
      operation: 'predict',
      context: [{ turn: 2, prompt: 'p', response: 'r' }],
    }, 'zh')).toContain('必须是用户口吻')
    expect(auxiliaryUserInput({
      operation: 'predict',
      context: [{ turn: 2, prompt: 'p', response: 'r' }],
    }, 'en')).toContain('user voice only')
  })
})
