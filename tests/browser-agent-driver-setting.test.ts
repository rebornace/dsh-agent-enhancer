import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, resolveSettings } from '../src/config.ts'

describe('browser agent settings (Playwright-only)', () => {
  it('keeps browserAgent enabled off by default without a driver toggle', () => {
    expect(DEFAULT_SETTINGS.browserAgentEnabled).toBe(false)
    expect(resolveSettings(undefined).browserAgentEnabled).toBe(false)
    expect('browserAgentDriver' in DEFAULT_SETTINGS).toBe(false)
  })

  it('still resolves browser preference', () => {
    const settings = resolveSettings({
      browserAgentEnabled: true,
      browserAgentBrowser: 'edge',
    })
    expect(settings.browserAgentBrowser).toBe('edge')
    expect('browserAgentApproval' in settings).toBe(false)
    expect('browserAgentTrustedOrigins' in settings).toBe(false)
  })

  it('keeps headless off by default and accepts an explicit opt-in', () => {
    expect(DEFAULT_SETTINGS.browserAgentHeadless).toBe(false)
    expect(resolveSettings(undefined).browserAgentHeadless).toBe(false)
    expect(resolveSettings({ browserAgentHeadless: true }).browserAgentHeadless).toBe(true)
  })

  it('keeps collection evidence push on by default and honors opt-out', () => {
    expect(DEFAULT_SETTINGS.browserAgentCollectEvidence).toBe(true)
    expect(resolveSettings(undefined).browserAgentCollectEvidence).toBe(true)
    expect(resolveSettings({ browserAgentCollectEvidence: false }).browserAgentCollectEvidence).toBe(false)
  })

  it('exposes collection defaults and caps, clamping defaults to configured caps', () => {
    expect(DEFAULT_SETTINGS.browserAgentCollectDefaultPages).toBe(10)
    expect(DEFAULT_SETTINGS.browserAgentCollectDefaultItems).toBe(200)
    expect(DEFAULT_SETTINGS.browserAgentCollectMaxPages).toBe(2000)
    expect(DEFAULT_SETTINGS.browserAgentCollectMaxItems).toBe(100_000)
    expect(DEFAULT_SETTINGS.browserAgentCollectMaxFields).toBe(200)
    const clamped = resolveSettings({
      browserAgentCollectDefaultPages: 500,
      browserAgentCollectMaxPages: 40,
      browserAgentCollectDefaultItems: 9000,
      browserAgentCollectMaxItems: 500,
      browserAgentCollectMaxFields: 99_999,
    })
    expect(clamped.browserAgentCollectDefaultPages).toBe(40)
    expect(clamped.browserAgentCollectMaxPages).toBe(40)
    expect(clamped.browserAgentCollectDefaultItems).toBe(500)
    expect(clamped.browserAgentCollectMaxItems).toBe(500)
    expect(clamped.browserAgentCollectMaxFields).toBe(1000)
  })
})
