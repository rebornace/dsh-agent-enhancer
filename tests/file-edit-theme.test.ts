// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { languageForPath } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  applyFileEditMonacoTheme,
  buildFileEditMonacoTheme,
  toMonacoColor,
} from '../src/client/file-edit/theme.ts'

describe('toMonacoColor', () => {
  it('normalizes hex and rgb tokens Monaco can paint', () => {
    expect(toMonacoColor('#abc', '#000000')).toBe('#aabbcc')
    expect(toMonacoColor('#1F2328', '#000000')).toBe('#1f2328')
    expect(toMonacoColor('rgb(31, 35, 40)', '#000000')).toBe('#1f2328')
    expect(toMonacoColor('rgba(10, 20, 30, 0.5)', '#000000')).toBe('#0a141e80')
    expect(toMonacoColor('not-a-color', '#ffffff')).toBe('#ffffff')
  })
})

describe('buildFileEditMonacoTheme', () => {
  it('binds editor chrome to Desktop tokens and GitHub syntax colours', () => {
    document.documentElement.style.setProperty('--dsw-alias-bg-base', '#f7f7f7')
    document.documentElement.style.setProperty('--dsw-alias-label-primary', '#111111')
    document.documentElement.style.setProperty('--dsw-alias-label-tertiary', '#888888')
    document.documentElement.style.setProperty('--dsw-alias-bg-document-selection', 'rgb(180, 210, 255)')
    document.documentElement.style.setProperty('--dsw-alias-bg-layer-1', '#eeeeee')

    const light = buildFileEditMonacoTheme(false)
    expect(light.name).toBe('dsh-file-edit-light')
    expect(light.base).toBe('vs')
    expect(light.colors['editor.background']).toBe('#f7f7f7')
    expect(light.colors['editorGutter.background']).toBe('#f7f7f7')
    expect(light.colors['editorLineNumber.foreground']).toBe('#888888')
    expect(light.colors['editor.selectionBackground']).toBe('#b4d2ff')
    expect(light.rules.find(rule => rule.token === 'keyword')?.foreground).toBe('cf222e')

    const dark = buildFileEditMonacoTheme(true)
    expect(dark.name).toBe('dsh-file-edit-dark')
    expect(dark.rules.find(rule => rule.token === 'keyword')?.foreground).toBe('ff7b72')
  })
})

describe('applyFileEditMonacoTheme', () => {
  it('defines and selects the Desktop theme, falling back when defineTheme is absent', () => {
    const defined: string[] = []
    const monaco = {
      editor: {
        defineTheme(name: string) {
          defined.push(name)
        },
        setTheme(name: string) {
          defined.push(`set:${name}`)
        },
      },
    }
    expect(applyFileEditMonacoTheme(monaco, false)).toBe('dsh-file-edit-light')
    expect(defined).toEqual(['dsh-file-edit-light', 'set:dsh-file-edit-light'])

    const fallback: string[] = []
    expect(applyFileEditMonacoTheme({
      editor: {
        setTheme(name: string) {
          fallback.push(name)
        },
      },
    }, true)).toBe('vs-dark')
    expect(fallback).toEqual(['vs-dark'])
  })
})

describe('languageForPath', () => {
  it('shows the same language id official preview puts in the toolbar', () => {
    expect(languageForPath('src/app.tsx')).toBe('typescript')
    expect(languageForPath('lib/index.mjs')).toBe('javascript')
    expect(languageForPath('notes.txt')).toBeUndefined()
  })
})
