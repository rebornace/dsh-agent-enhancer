import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, MODULES, resolveSettings } from '../src/config.ts'
import { SETTINGS_FEATURE_GROUPS } from '../src/client/dsh/settings-catalog.ts'

describe('run progress settings', () => {
  it('keeps one chat switch for progress and pause, and drops the old keepalive module', () => {
    expect(MODULES).toContain('softPause')
    expect(MODULES).not.toContain('toolAlive')
    const chat = SETTINGS_FEATURE_GROUPS.find(group => group.id === 'chat')
    expect(chat?.entries.some(entry => entry.module === 'softPause')).toBe(true)
    expect(chat?.entries.some(entry => (entry.module as string) === 'toolAlive')).toBe(false)
  })

  it('defaults the merged switch on and ignores the retired keepalive key', () => {
    expect(DEFAULT_SETTINGS.softPauseEnabled).toBe(true)
    expect(resolveSettings({}).softPauseEnabled).toBe(true)
    expect(resolveSettings({ softPauseEnabled: false }).softPauseEnabled).toBe(false)
    expect('toolAliveEnabled' in DEFAULT_SETTINGS).toBe(false)
    expect(resolveSettings({ toolAliveEnabled: false } as never).softPauseEnabled).toBe(true)
  })
})
