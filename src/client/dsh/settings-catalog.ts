import type { ConfigurableAuxiliaryFeature, ModuleName } from '../../config.ts'

/** In-plugin settings tabs — mirrors official plugins underline chrome. */
export const SETTINGS_TABS = ['features', 'browser', 'remote', 'models', 'about'] as const
export type SettingsTabId = typeof SETTINGS_TABS[number]

export type SettingsGroupId = 'chat' | 'workspace'

export type FeatureLabelKey =
  | 'history'
  | 'optimize'
  | 'predict'
  | 'quote'
  | 'rollback'
  | 'softPause'
  | 'runAlerts'
  | 'toolAlive'
  | 'contextInspect'
  | 'usage'
  | 'sessionDelete'
  | 'sessionMove'
  | 'fileEdit'
  | 'instructionsSkills'
  | 'webChatBridge'
  | 'browserAgent'
  | 'remoteControl'
  | 'clearApproval'

export type FeatureDescriptionKey =
  | 'historyDescription'
  | 'optimizeDescription'
  | 'predictDescription'
  | 'quoteDescription'
  | 'rollbackDescription'
  | 'softPauseDescription'
  | 'runAlertsDescription'
  | 'toolAliveDescription'
  | 'contextInspectDescription'
  | 'usageDescription'
  | 'sessionDeleteDescription'
  | 'sessionMoveDescription'
  | 'fileEditDescription'
  | 'instructionsSkillsDescription'
  | 'webChatBridgeDescription'
  | 'browserAgentDescription'
  | 'remoteControlDescription'
  | 'clearApprovalDescription'

export interface SettingsFeatureEntry {
  readonly module: ModuleName
  readonly labelKey: FeatureLabelKey
  readonly descriptionKey: FeatureDescriptionKey
  readonly modelFeature: ConfigurableAuxiliaryFeature | null
}

export interface SettingsFeatureGroup {
  readonly id: SettingsGroupId
  readonly titleKey: 'settingsGroupChat' | 'settingsGroupWorkspace'
  readonly entries: readonly SettingsFeatureEntry[]
}

/** Append new modules here — features tab renders from this table. */
export const SETTINGS_FEATURE_GROUPS: readonly SettingsFeatureGroup[] = [
  {
    id: 'chat',
    titleKey: 'settingsGroupChat',
    entries: [
      {
        module: 'history',
        labelKey: 'history',
        descriptionKey: 'historyDescription',
        modelFeature: null,
      },
      {
        module: 'optimize',
        labelKey: 'optimize',
        descriptionKey: 'optimizeDescription',
        modelFeature: 'optimize',
      },
      {
        module: 'predict',
        labelKey: 'predict',
        descriptionKey: 'predictDescription',
        modelFeature: 'predict',
      },
      {
        module: 'quote',
        labelKey: 'quote',
        descriptionKey: 'quoteDescription',
        modelFeature: null,
      },
      {
        module: 'rollback',
        labelKey: 'rollback',
        descriptionKey: 'rollbackDescription',
        modelFeature: null,
      },
      {
        module: 'softPause',
        labelKey: 'softPause',
        descriptionKey: 'softPauseDescription',
        modelFeature: null,
      },
      {
        module: 'runAlerts',
        labelKey: 'runAlerts',
        descriptionKey: 'runAlertsDescription',
        modelFeature: null,
      },
      {
        module: 'toolAlive',
        labelKey: 'toolAlive',
        descriptionKey: 'toolAliveDescription',
        modelFeature: null,
      },
      {
        module: 'clearApproval',
        labelKey: 'clearApproval',
        descriptionKey: 'clearApprovalDescription',
        modelFeature: null,
      },
      {
        module: 'contextInspect',
        labelKey: 'contextInspect',
        descriptionKey: 'contextInspectDescription',
        modelFeature: 'compact',
      },
      {
        module: 'usage',
        labelKey: 'usage',
        descriptionKey: 'usageDescription',
        modelFeature: null,
      },
    ],
  },
  {
    id: 'workspace',
    titleKey: 'settingsGroupWorkspace',
    entries: [
      {
        module: 'sessionDelete',
        labelKey: 'sessionDelete',
        descriptionKey: 'sessionDeleteDescription',
        modelFeature: null,
      },
      {
        module: 'sessionMove',
        labelKey: 'sessionMove',
        descriptionKey: 'sessionMoveDescription',
        modelFeature: null,
      },
      {
        module: 'fileEdit',
        labelKey: 'fileEdit',
        descriptionKey: 'fileEditDescription',
        modelFeature: null,
      },
      {
        module: 'instructionsSkills',
        labelKey: 'instructionsSkills',
        descriptionKey: 'instructionsSkillsDescription',
        modelFeature: null,
      },
      {
        module: 'webChatBridge',
        labelKey: 'webChatBridge',
        descriptionKey: 'webChatBridgeDescription',
        modelFeature: null,
      },
      {
        module: 'browserAgent',
        labelKey: 'browserAgent',
        descriptionKey: 'browserAgentDescription',
        modelFeature: null,
      },
      {
        module: 'remoteControl',
        labelKey: 'remoteControl',
        descriptionKey: 'remoteControlDescription',
        modelFeature: null,
      },
    ],
  },
]

export type AutoRouteTier = 'instant' | 'thinking' | 'pro' | 'classifier'

export const AUTO_TIERS: readonly AutoRouteTier[] = ['instant', 'thinking', 'pro', 'classifier']

export const AUTO_TIER_LABELS: Record<
  AutoRouteTier,
  'autoTier_instant' | 'autoTier_thinking' | 'autoTier_pro' | 'autoTier_classifier'
> = {
  instant: 'autoTier_instant',
  thinking: 'autoTier_thinking',
  pro: 'autoTier_pro',
  classifier: 'autoTier_classifier',
}

export const MODEL_FEATURE_ROWS: readonly {
  readonly feature: ConfigurableAuxiliaryFeature
  readonly titleKey: 'optimize' | 'predict' | 'contextInspect'
  readonly enabledModule: ModuleName
}[] = [
  { feature: 'optimize', titleKey: 'optimize', enabledModule: 'optimize' },
  { feature: 'predict', titleKey: 'predict', enabledModule: 'predict' },
  { feature: 'compact', titleKey: 'contextInspect', enabledModule: 'contextInspect' },
]
