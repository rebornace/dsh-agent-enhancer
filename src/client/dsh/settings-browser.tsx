import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { Button, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  BROWSER_AGENT_COLLECT,
  BROWSER_AGENT_IDLE_CLOSE,
  BROWSER_AGENT_UNATTENDED,
  browserAgentBrowsersForPlatform,
  coerceBrowserAgentBrowserForPlatform,
  detectUiPlatform,
  resolveBrowserAgentBrowser,
  resolveBrowserAgentCollectDefaultItems,
  resolveBrowserAgentCollectDefaultPages,
  resolveBrowserAgentCollectMaxFields,
  resolveBrowserAgentCollectMaxItems,
  resolveBrowserAgentCollectMaxPages,
  resolveBrowserAgentIdleClose,
  resolveBrowserAgentUnattendedActions,
  resolveBrowserAgentUnattendedMinutes,
} from '../../config.ts'
import type {
  BrowserAgentBrowser,
  BrowserAgentIdleClose,
  EnhancerSettings,
} from '../../config.ts'
import styles from '../styles.module.css'

export interface SettingsBrowserPanelProps {
  readonly settings: EnhancerSettings
  readonly busy: boolean
  readonly t: TranslateNS<'agent-enhancer'>
  readonly onBrowserAgentBrowser?: (browser: BrowserAgentBrowser) => void
  readonly onBrowserAgentDebugTools?: (enabled: boolean) => void
  readonly onBrowserAgentDemonstrate?: (enabled: boolean) => void
  readonly onBrowserAgentCollect?: (enabled: boolean) => void
  readonly onBrowserAgentCollectDefaultPages?: (value: number) => void
  readonly onBrowserAgentCollectDefaultItems?: (value: number) => void
  readonly onBrowserAgentCollectMaxPages?: (value: number) => void
  readonly onBrowserAgentCollectMaxItems?: (value: number) => void
  readonly onBrowserAgentCollectMaxFields?: (value: number) => void
  readonly onBrowserAgentCollectEvidence?: (enabled: boolean) => void
  readonly onBrowserAgentHeadless?: (enabled: boolean) => void
  readonly onBrowserAgentIdleClose?: (value: BrowserAgentIdleClose) => void
  readonly onBrowserAgentUnattendedMinutes?: (value: number) => void
  readonly onBrowserAgentUnattendedActions?: (value: number) => void
  /** The master switch stays on the Features tab. */
  readonly onOpenFeatures?: () => void
}

function browserAgentBrowserLabel(
  browser: BrowserAgentBrowser,
  t: TranslateNS<'agent-enhancer'>,
): string {
  switch (browser) {
    case 'auto':
      return t('browserAgentBrowser_auto')
    case 'chrome':
      return t('browserAgentBrowser_chrome')
    case 'edge':
      return t('browserAgentBrowser_edge')
    case 'safari':
      return t('browserAgentBrowser_safari')
    default: {
      const _exhaustive: never = browser
      return _exhaustive
    }
  }
}

function LimitNumberField(props: {
  readonly label: string
  readonly value: number
  readonly min: number
  readonly max: number
  readonly disabled: boolean
  readonly resolve: (raw: string) => number
  readonly onCommit?: (value: number) => void
}) {
  const { label, value, min, max, disabled, resolve, onCommit } = props
  return (
    <label className={styles.browserAgentUnattendedField}>
      <span>{label}</span>
      <input
        key={`${label}-${value}`}
        className={styles.settingsSelect}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        aria-label={label}
        disabled={disabled}
        defaultValue={value}
        onBlur={event => {
          const raw = event.target.value.trim()
          const next = raw === '' ? value : resolve(raw)
          event.target.value = String(next)
          if (next !== value) onCommit?.(next)
        }}
        onKeyDown={event => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
    </label>
  )
}

/**
 * Dedicated Browser control tab. The master switch stays on Features; every
 * advanced browser option (browser choice, headless, debug, demonstrate,
 * collection, evidence, idle close, unattended budget) lives here.
 */
export function SettingsBrowserPanel(props: SettingsBrowserPanelProps) {
  const {
    settings,
    busy,
    t,
    onBrowserAgentBrowser,
    onBrowserAgentDebugTools,
    onBrowserAgentDemonstrate,
    onBrowserAgentCollect,
    onBrowserAgentCollectDefaultPages,
    onBrowserAgentCollectDefaultItems,
    onBrowserAgentCollectMaxPages,
    onBrowserAgentCollectMaxItems,
    onBrowserAgentCollectMaxFields,
    onBrowserAgentCollectEvidence,
    onBrowserAgentHeadless,
    onBrowserAgentIdleClose,
    onBrowserAgentUnattendedMinutes,
    onBrowserAgentUnattendedActions,
    onOpenFeatures,
  } = props

  const uiPlatform = detectUiPlatform()
  const browserOptions = browserAgentBrowsersForPlatform(uiPlatform)
  const browserValue = coerceBrowserAgentBrowserForPlatform(
    settings.browserAgentBrowser,
    uiPlatform,
  )

  return (
    <div className={styles.settingsPanel} data-settings-panel="browser">
      <p className={styles.settingsIntro}>{t('browserSettingsIntro')}</p>
      {!settings.browserAgentEnabled ? (
        <section className={styles.settingsGroup}>
          <p className={styles.settingDescription} role="note">{t('settingsEnableFirst')}</p>
          <div className={styles.browserAgentActions}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || onOpenFeatures === undefined}
              onClick={onOpenFeatures}
            >
              {t('remoteOpenFeatures')}
            </Button>
          </div>
        </section>
      ) : (
        <>
          <section className={styles.settingsGroup} aria-label={t('browserSettingsBrowserGroup')}>
            <h3 className={styles.settingsGroupTitle}>{t('browserSettingsBrowserGroup')}</h3>
            <div className={styles.settingsGroupBody}>
              <div className={styles.browserAgentExtras}>
                <label className={styles.browserAgentExtraRow}>
                  <span>{t('browserAgentBrowser')}</span>
                  <select
                    className={styles.settingsSelect}
                    aria-label={t('browserAgentBrowser')}
                    disabled={busy || onBrowserAgentBrowser === undefined}
                    value={browserValue}
                    onChange={event => {
                      onBrowserAgentBrowser?.(resolveBrowserAgentBrowser(event.target.value))
                    }}
                  >
                    {browserOptions.map(browser => (
                      <option key={browser} value={browser}>
                        {browserAgentBrowserLabel(browser, t)}
                      </option>
                    ))}
                  </select>
                </label>
                <p className={styles.settingDescription}>{t('browserAgentOpenLinkHint')}</p>
                <label className={styles.browserAgentExtraRow}>
                  <span>{t('browserAgentHeadless')}</span>
                  <Switch
                    label={t('browserAgentHeadless')}
                    checked={settings.browserAgentHeadless}
                    disabled={busy || onBrowserAgentHeadless === undefined}
                    onChange={checked => { onBrowserAgentHeadless?.(checked) }}
                  />
                </label>
                <p className={styles.settingDescription}>{t('browserAgentHeadlessHint')}</p>
                <label className={styles.browserAgentExtraRow}>
                  <span>{t('browserAgentIdleClose')}</span>
                  <select
                    className={styles.settingsSelect}
                    aria-label={t('browserAgentIdleClose')}
                    disabled={busy || onBrowserAgentIdleClose === undefined}
                    value={settings.browserAgentIdleClose}
                    onChange={event => {
                      onBrowserAgentIdleClose?.(resolveBrowserAgentIdleClose(event.target.value))
                    }}
                  >
                    {BROWSER_AGENT_IDLE_CLOSE.map(value => (
                      <option key={value} value={value}>
                        {t(`browserAgentIdleClose_${value}` as 'browserAgentIdleClose_10m')}
                      </option>
                    ))}
                  </select>
                </label>
                <p className={styles.settingDescription}>{t('browserAgentIdleCloseHint')}</p>
              </div>
            </div>
          </section>

          <section className={styles.settingsGroup} aria-label={t('browserSettingsToolsGroup')}>
            <h3 className={styles.settingsGroupTitle}>{t('browserSettingsToolsGroup')}</h3>
            <div className={styles.settingsGroupBody}>
              <div className={styles.browserAgentExtras}>
                <label className={styles.browserAgentExtraRow}>
                  <span>{t('browserAgentDebugTools')}</span>
                  <Switch
                    label={t('browserAgentDebugTools')}
                    checked={settings.browserAgentDebugTools}
                    disabled={busy || onBrowserAgentDebugTools === undefined}
                    onChange={checked => { onBrowserAgentDebugTools?.(checked) }}
                  />
                </label>
                <p className={styles.settingDescription}>{t('browserAgentDebugToolsHint')}</p>
                <label className={styles.browserAgentExtraRow}>
                  <span>{t('browserAgentDemonstrate')}</span>
                  <Switch
                    label={t('browserAgentDemonstrate')}
                    checked={settings.browserAgentDemonstrate}
                    disabled={busy || onBrowserAgentDemonstrate === undefined}
                    onChange={checked => { onBrowserAgentDemonstrate?.(checked) }}
                  />
                </label>
                <p className={styles.settingDescription}>{t('browserAgentDemonstrateHint')}</p>
                <label className={styles.browserAgentExtraRow}>
                  <span>{t('browserAgentCollect')}</span>
                  <Switch
                    label={t('browserAgentCollect')}
                    checked={settings.browserAgentCollect}
                    disabled={busy || onBrowserAgentCollect === undefined}
                    onChange={checked => { onBrowserAgentCollect?.(checked) }}
                  />
                </label>
                <p className={styles.settingDescription}>{t('browserAgentCollectHint')}</p>
                <p className={styles.settingDescription}>{t('browserAgentCollectLimitsTitle')}</p>
                <div className={styles.browserAgentUnattendedFields}>
                  <LimitNumberField
                    label={t('browserAgentCollectDefaultPages')}
                    value={settings.browserAgentCollectDefaultPages}
                    min={BROWSER_AGENT_COLLECT.defaultPages.min}
                    max={settings.browserAgentCollectMaxPages}
                    disabled={busy || onBrowserAgentCollectDefaultPages === undefined}
                    resolve={raw => Math.min(
                      resolveBrowserAgentCollectDefaultPages(raw),
                      settings.browserAgentCollectMaxPages,
                    )}
                    onCommit={onBrowserAgentCollectDefaultPages}
                  />
                  <LimitNumberField
                    label={t('browserAgentCollectDefaultItems')}
                    value={settings.browserAgentCollectDefaultItems}
                    min={BROWSER_AGENT_COLLECT.defaultItems.min}
                    max={settings.browserAgentCollectMaxItems}
                    disabled={busy || onBrowserAgentCollectDefaultItems === undefined}
                    resolve={raw => Math.min(
                      resolveBrowserAgentCollectDefaultItems(raw),
                      settings.browserAgentCollectMaxItems,
                    )}
                    onCommit={onBrowserAgentCollectDefaultItems}
                  />
                  <LimitNumberField
                    label={t('browserAgentCollectMaxPages')}
                    value={settings.browserAgentCollectMaxPages}
                    min={BROWSER_AGENT_COLLECT.maxPages.min}
                    max={BROWSER_AGENT_COLLECT.maxPages.max}
                    disabled={busy || onBrowserAgentCollectMaxPages === undefined}
                    resolve={resolveBrowserAgentCollectMaxPages}
                    onCommit={onBrowserAgentCollectMaxPages}
                  />
                  <LimitNumberField
                    label={t('browserAgentCollectMaxItems')}
                    value={settings.browserAgentCollectMaxItems}
                    min={BROWSER_AGENT_COLLECT.maxItems.min}
                    max={BROWSER_AGENT_COLLECT.maxItems.max}
                    disabled={busy || onBrowserAgentCollectMaxItems === undefined}
                    resolve={resolveBrowserAgentCollectMaxItems}
                    onCommit={onBrowserAgentCollectMaxItems}
                  />
                  <LimitNumberField
                    label={t('browserAgentCollectMaxFields')}
                    value={settings.browserAgentCollectMaxFields}
                    min={BROWSER_AGENT_COLLECT.maxFields.min}
                    max={BROWSER_AGENT_COLLECT.maxFields.max}
                    disabled={busy || onBrowserAgentCollectMaxFields === undefined}
                    resolve={resolveBrowserAgentCollectMaxFields}
                    onCommit={onBrowserAgentCollectMaxFields}
                  />
                </div>
                <p className={styles.settingDescription}>{t('browserAgentCollectLimitsHint')}</p>
                <label className={styles.browserAgentExtraRow}>
                  <span>{t('browserAgentCollectEvidence')}</span>
                  <Switch
                    label={t('browserAgentCollectEvidence')}
                    checked={settings.browserAgentCollectEvidence}
                    disabled={busy || onBrowserAgentCollectEvidence === undefined}
                    onChange={checked => { onBrowserAgentCollectEvidence?.(checked) }}
                  />
                </label>
                <p className={styles.settingDescription}>{t('browserAgentCollectEvidenceHint')}</p>
              </div>
            </div>
          </section>

          <section className={styles.settingsGroup} aria-label={t('browserSettingsUnattendedGroup')}>
            <h3 className={styles.settingsGroupTitle}>{t('browserSettingsUnattendedGroup')}</h3>
            <div className={styles.settingsGroupBody}>
              <div className={styles.browserAgentExtras}>
                <div className={styles.browserAgentUnattendedFields}>
                  <label className={styles.browserAgentUnattendedField}>
                    <span>{t('browserAgentUnattendedMinutes')}</span>
                    <input
                      key={`minutes-${settings.browserAgentUnattendedMinutes}`}
                      className={styles.settingsSelect}
                      type="number"
                      inputMode="numeric"
                      min={BROWSER_AGENT_UNATTENDED.minutes.min}
                      max={BROWSER_AGENT_UNATTENDED.minutes.max}
                      step={1}
                      aria-label={t('browserAgentUnattendedMinutes')}
                      disabled={busy || onBrowserAgentUnattendedMinutes === undefined}
                      defaultValue={settings.browserAgentUnattendedMinutes}
                      onBlur={event => {
                        const raw = event.target.value.trim()
                        const next = raw === ''
                          ? settings.browserAgentUnattendedMinutes
                          : resolveBrowserAgentUnattendedMinutes(raw)
                        event.target.value = String(next)
                        if (next !== settings.browserAgentUnattendedMinutes) {
                          onBrowserAgentUnattendedMinutes?.(next)
                        }
                      }}
                      onKeyDown={event => {
                        if (event.key === 'Enter') event.currentTarget.blur()
                      }}
                    />
                  </label>
                  <label className={styles.browserAgentUnattendedField}>
                    <span>{t('browserAgentUnattendedActions')}</span>
                    <input
                      key={`actions-${settings.browserAgentUnattendedActions}`}
                      className={styles.settingsSelect}
                      type="number"
                      inputMode="numeric"
                      min={BROWSER_AGENT_UNATTENDED.actions.min}
                      max={BROWSER_AGENT_UNATTENDED.actions.max}
                      step={1}
                      aria-label={t('browserAgentUnattendedActions')}
                      disabled={busy || onBrowserAgentUnattendedActions === undefined}
                      defaultValue={settings.browserAgentUnattendedActions}
                      onBlur={event => {
                        const raw = event.target.value.trim()
                        const next = raw === ''
                          ? settings.browserAgentUnattendedActions
                          : resolveBrowserAgentUnattendedActions(raw)
                        event.target.value = String(next)
                        if (next !== settings.browserAgentUnattendedActions) {
                          onBrowserAgentUnattendedActions?.(next)
                        }
                      }}
                      onKeyDown={event => {
                        if (event.key === 'Enter') event.currentTarget.blur()
                      }}
                    />
                  </label>
                </div>
                <p className={styles.settingDescription}>{t('browserAgentUnattendedLimitsHint')}</p>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
