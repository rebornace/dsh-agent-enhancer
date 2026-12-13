import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, MODULES, resolveSettings } from '../src/config.ts'
import { SETTINGS_FEATURE_GROUPS } from '../src/client/dsh/settings-catalog.ts'

describe('toolAlive settings', () => {
  it('registers toolAlive in MODULES and the chat features catalog', () => {
    expect(MODULES).toContain('toolAlive')
    const chat = SETTINGS_FEATURE_GROUPS.find(group => group.id === 'chat')
    expect(chat?.entries.some(entry => entry.module === 'toolAlive')).toBe(true)
  })

  it('defaults on and resolves missing values to on', () => {
    expect(DEFAULT_SETTINGS.toolAliveEnabled).toBe(true)
    expect(resolveSettings({}).toolAliveEnabled).toBe(true)
    expect(resolveSettings({ toolAliveEnabled: false }).toolAliveEnabled).toBe(false)
  })
})
