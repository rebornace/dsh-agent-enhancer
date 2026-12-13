import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, MODULES, resolveSettings } from '../src/config.ts'
import { SETTINGS_FEATURE_GROUPS } from '../src/client/dsh/settings-catalog.ts'

describe('clearApproval settings', () => {
  it('registers clearApproval in MODULES and the chat features catalog', () => {
    expect(MODULES).toContain('clearApproval')
    const chat = SETTINGS_FEATURE_GROUPS.find(group => group.id === 'chat')
    expect(chat?.entries.some(entry => entry.module === 'clearApproval')).toBe(true)
  })

  it('defaults on and resolves missing values to on', () => {
    expect(DEFAULT_SETTINGS.clearApprovalEnabled).toBe(true)
    expect(resolveSettings({}).clearApprovalEnabled).toBe(true)
    expect(resolveSettings({ clearApprovalEnabled: false }).clearApprovalEnabled).toBe(false)
  })
})
