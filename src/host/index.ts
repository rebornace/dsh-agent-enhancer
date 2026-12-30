import { existsSync, mkdirSync, readdirSync, renameSync, rmdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-token-meter'
import z from '@deepseek-ai/schemastery'
import type { ModelCatalog } from '@deepseek-ai/dsh-api-settings-controller/types'
import { RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@deepseek-ai/dsh-typert-registry'
import {
  BROWSER_AGENT_COLLECT,
  BROWSER_AGENT_UNATTENDED,
  coerceBrowserAgentBrowserForPlatform,
  collectLimitsOf,
  resolveBrowserAgentBrowser,
  resolveBrowserAgentIdleClose,
  resolveRunAlertsLevel,
  resolveSettings,
} from '../config.ts'
import type { BrowserAgentBrowser, EnhancerSettings } from '../config.ts'

/** Resolve + coerce saved browser preference for this host OS (Mac↔Safari, Win↔Edge). */
function hostBrowserPreference(value: string | undefined): BrowserAgentBrowser {
  return coerceBrowserAgentBrowserForPlatform(
    resolveBrowserAgentBrowser(value),
    process.platform,
  )
}
import { installBrowserAgent } from './browser-agent/install.ts'
import { DemoRecipeStore } from './browser-agent/demo-recipes.ts'
import { CollectRecipeStore, type CollectRecipeMeta } from './browser-agent/collect-recipes.ts'
import { isDateVariable } from './browser-agent/demo-values.ts'
import type { DemoRecipeMeta } from './browser-agent/demo-recipes.ts'
import type { BrowserAgentRuntime } from './browser-agent/install.ts'
import { defaultBrowserAgentProfileDir } from './browser-agent/launch.ts'
import { AuxiliaryError, type AuxiliaryErrorCode } from '../errors.ts'
import {
  LEGACY_PACKAGE_NAME,
  PACKAGE_NAME,
  PACKAGE_VERSION,
  PLUGIN_ID,
} from '../identity.ts'
import { buildAuxiliaryModelCatalog } from './catalog.ts'
import { DshCheckpointSessions } from './checkpoint/dsh.ts'
import { DshCheckpointCaptureSwitch } from './checkpoint/live.ts'
import { CheckpointRollbackError, CheckpointRollbackService } from './checkpoint/service.ts'
import type {
  CheckpointCutRequest,
  CheckpointRollbackRequest,
  CheckpointSummariesRequest,
} from './checkpoint/service.ts'
import { SessionCutStore } from './checkpoint/cut-store.ts'
import { installSessionCutFilter } from './checkpoint/cut-live.ts'
import type { SessionCut } from './checkpoint/cut-store.ts'
import { CheckpointStore } from './checkpoint/store.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { Session, SessionStore } from '@deepseek-ai/dsh-session'
import { ClearApprovalGate } from './clear-approval/gate.ts'
import { installClearApprovalBridge } from './clear-approval/bridge.ts'
import type { ClearApprovalBridge } from './clear-approval/bridge.ts'
import { installToolAlive } from './tool-alive/install.ts'
import type { ToolAliveTracker } from './tool-alive/tracker.ts'
import { compactContextNow } from './context-compact.ts'
import type {
  CompactCommandRuntime,
  CompactEngineRuntime,
  ContextCompactRequest,
  ContextCompactResult,
} from './context-compact.ts'
import { SessionCleanupRegistry } from './session-delete/cleanup.ts'
import {
  createCheckpointCleaner,
  createContextExcludeCleaner,
  createSessionMoveBackupCleaner,
} from './session-delete/plugin-purge.ts'
import { deleteSessionNow, SessionDeleteError } from './session-delete/delete.ts'
import { installSessionDeletedCleanup } from './session-delete/session-deleted.ts'
import type { DeleteSessionRequest, DeleteSessionResult } from './session-delete/delete.ts'
import {
  listSessionMoveTargetsNow,
  moveSessionNow,
  SessionMoveError,
} from './session-move/move.ts'
import type {
  ListSessionMoveTargetsRequest,
  ListSessionMoveTargetsResult,
  MoveSessionRequest,
  MoveSessionResult,
  SessionMoveErrorCode,
} from './session-move/move.ts'
import {
  createWebChatWorkspaceNow,
  importWebChatHistoryWithContext,
  listWebChatWorkspacesNow,
  WebChatImportError,
  webChatImportToRemoteError,
  type CreateWebChatWorkspaceResult,
} from './web-chat-bridge/import-session.ts'
import { analyzeWebChatExport } from './web-chat-bridge/parse-export.ts'
import {
  extractWebChatShareId,
  fetchWebChatShareContent,
  parseWebChatShareContent,
  webChatSharePageUrl,
} from './web-chat-bridge/share-link.ts'
import type { AnalyzeWebChatExportResult, WebChatTranscript } from './web-chat-bridge/types.ts'
import type {
  ImportWebChatHistoryRequest,
  ImportWebChatHistoryNowResult,
  WebChatWorkspaceRow,
} from './web-chat-bridge/import-session.ts'
import {
  clearWebChatLoginSnapshot as clearWebChatLoginSnapshotFile,
  loadWebChatLoginSnapshot as loadWebChatLoginSnapshotFile,
  saveWebChatLoginSnapshot as saveWebChatLoginSnapshotFile,
} from './web-chat-bridge/login-snapshot.ts'
import type { WebChatLoginSnapshot } from './web-chat-bridge/login-snapshot.ts'
import {
  addExtraFolderNow,
  listExtraFolderEntriesNow,
  listExtraFoldersNow,
  loadExtraRootPaths,
  pickExtraFolderNow,
  removeExtraFolderNow,
} from './extra-folders/io.ts'
import { createExtraFoldersStore } from './extra-folders/store.ts'
import type { ExtraFoldersStore } from './extra-folders/store.ts'
import { ExtraFoldersError } from './extra-folders/types.ts'
import type {
  AddExtraFolderRequest,
  ListExtraFolderEntriesRequest,
  ListExtraFolderEntriesResult,
  ListExtraFoldersRequest,
  ListExtraFoldersResult,
  PickExtraFolderRequest,
  PickExtraFolderResult,
  RemoveExtraFolderRequest,
} from './extra-folders/types.ts'
import { readWorkspaceFileNow, writeWorkspaceFileNow } from './file-edit/io.ts'
import { installMonacoRoute } from './file-edit/monaco.ts'
import { FileEditError } from './file-edit/types.ts'
import type {
  ReadWorkspaceFileRequest,
  ReadWorkspaceFileResult,
  WriteWorkspaceFileRequest,
  WriteWorkspaceFileResult,
} from './file-edit/types.ts'
import {
  createWorkspaceAgentsNow,
  createWorkspaceSkillNow,
  installSkillFromGitNow,
  installSkillFromZipNow,
  listInstructionsSkillsNow,
  readSkillDocumentNow,
  uninstallSkillNow,
  updateSkillFromGitNow,
} from './instructions-skills/io.ts'
import type {
  CreateWorkspaceAgentsRequest,
  CreateWorkspaceAgentsResult,
  CreateWorkspaceSkillRequest,
  CreateWorkspaceSkillResult,
  GetSkillInstallProgressRequest,
  GetSkillInstallProgressResult,
  InstallSkillFromGitRequest,
  InstallSkillFromGitResult,
  InstallSkillFromZipRequest,
  InstallSkillFromZipResult,
  InstructionsSkillsSnapshot,
  ListInstructionsSkillsRequest,
  ReadSkillDocumentRequest,
  ReadSkillDocumentResult,
  UninstallSkillRequest,
  UninstallSkillResult,
  UpdateSkillFromGitRequest,
  UpdateSkillFromGitResult,
} from './instructions-skills/types.ts'
import { getSkillInstallProgressSnapshot } from './instructions-skills/install-progress.ts'
import { buildContextOverview, inspectContextCategory, pressureFromProjection, readCompactionSummary } from './context-inspect.ts'
import type {
  ContextCompactSummaryRequest,
  ContextCompactSummaryResult,
  ContextInspectRequest,
  ContextInspectResult,
} from './context-inspect.ts'
import { installAutoSessionRoute } from './auto-route/session-hook.ts'
import { SoftPauseGate } from './soft-pause/gate.ts'
import { installSoftPause } from './soft-pause/live.ts'
import { isTreeRunning, sessionStore } from './soft-pause/lineage.ts'
import type { AgentLike } from './soft-pause/lineage.ts'
import { AuxiliaryModels } from './model.ts'
import {
  DEFAULT_BALANCE_REFRESH_MS,
  loadProviderBalances,
  ProviderBalancesCache,
} from './usage/balance.ts'
import type {
  AccountClientMetadata,
  CredentialsResolver,
  DeepSeekAccountBalance,
} from './usage/balance.ts'
import { mergeUsageCalls, sessionUsageFromSessions } from './usage/history.ts'
import { UsageLedger } from './usage/ledger.ts'
import { installUsageObserver } from './usage/observe.ts'
import { withUsageSource } from './usage/source.ts'
import { summarizeUsage } from './usage/summarize.ts'
import type {
  ProviderBalances,
  ProviderBalancesRequest,
  UsageCall,
  UsageRange,
  UsageSummary,
  UsageSummaryReader,
} from './usage/types.ts'
import { checkpointRemoteInfo, remoteInfo } from './rpc.ts'
import type {
  RpcPayload,
  ShowOsNotificationRequest,
  ShowOsNotificationResult,
  BrowserAgentSnapshot,
  BrowserAgentResolveRequest,
  BrowserAgentResolveResult,
  BrowserAgentResolveTabConflictRequest,
  BrowserAgentResolveTabConflictResult,
  BrowserAgentAcknowledgeHumanRequest,
  BrowserAgentAcknowledgeHumanResult,
  BrowserAgentOpenUrlRequest,
  BrowserAgentOpenUrlResult,
  BrowserAgentQuotePageRequest,
  BrowserAgentQuotePageResult,
  BrowserAgentLaunchBrowserRequest,
  BrowserAgentSetBrowserRequest,
  BrowserAgentSetBrowserResult,
  BrowserAgentSelectTabRequest,
  BrowserAgentSelectTabResult,
  BrowserAgentSetTabReadOnlyRequest,
  BrowserAgentSetTabReadOnlyResult,
  BrowserAgentDemoRequest,
  BrowserAgentDemoResult,
  BrowserAgentThumbnailRequest,
  BrowserAgentThumbnailResult,
  BrowserAgentDemoRecipesRequest,
  BrowserAgentDemoRecipesResult,
  BrowserAgentCollectRecipesRequest,
  BrowserAgentCollectRecipesResult,
  CollectRecipeMetaWire,
  BrowserAgentLaunchBrowserResult,
  SoftPauseSetRequest,
  SoftPauseSnapshotRequest,
  SoftPauseState,
  RemoteBindCodeRequest,
  RemoteBindCodeResult,
  RemoteLoginBeginResult,
  RemoteLogoutRequest,
  RemoteRevokeRequest,
  RemoteStatusWire,
  RemoteTelegramConnectRequest,
  RemoteTelegramConnectResult,
  RemoteFeishuConnectRequest,
  RemoteFeishuConnectResult,
  RemoteSetChannelEnabledRequest,
  RemoteSetChannelEnabledResult,
  ClearApprovalSnapshot,
  ClearApprovalResolveRequest,
  ClearApprovalResolveResult,
  RunAlertFocusSnapshot,
  RunAlertDesktopNotifySnapshot,
  RunAlertConversationSnippetRequest,
  RunAlertConversationSnippet,
  ToolAliveSnapshotRequest,
  ToolAliveSnapshot,
} from './rpc.ts'
import { FocusSessionStore } from './run-alerts/focus-session.ts'
import { PendingDesktopNotifyStore } from './run-alerts/pending-notify.ts'
import { queueDesktopNotifyIfUnshown } from './run-alerts/desktop-notify.ts'
import {
  focusDesktopWindow,
  showOsNotificationNow,
} from './run-alerts/notify.ts'
import type { OsNotificationActionId } from './run-alerts/notify.ts'
import { readLatestUserPrompt } from './run-alerts/conversation-snippet.ts'
import { installToastQuestionBridge } from './run-alerts/toast-question-bridge.ts'
import type { ToastQuestionHub } from './run-alerts/toast-question-hub.ts'
import { RemoteHub } from './remote/hub.ts'
import type { AuxiliaryResult } from './types.ts'
export const name = PLUGIN_ID
export const inject = [
  'llm', 'sessions', 'sessionData', 'agents', 'sessionProjections', 'agentDefaultModel',
  'fs', 'tools', 'tokenMeter', 'typert', 'typertGateway',
  // Chat `/compact` → compaction.compactNow; commands kept as fallback.
  'commands',
  // Session delete: registry detach + durable workspace/global domain writes.
  'workspaceRegistry', 'storageDomain',
]

export const Config = z.object({
  historyEnabled: z.boolean().default(true).volatile(),
  optimizeEnabled: z.boolean().default(true).volatile(),
  predictEnabled: z.boolean().default(true).volatile(),
  quoteEnabled: z.boolean().default(true).volatile(),
  rollbackEnabled: z.boolean().default(true).volatile(),
  contextInspectEnabled: z.boolean().default(true).volatile(),
  usageEnabled: z.boolean().default(true).volatile(),
  sessionDeleteEnabled: z.boolean().default(true).volatile(),
  sessionMoveEnabled: z.boolean().default(true).volatile(),
  fileEditEnabled: z.boolean().default(true).volatile(),
  /** Progress strip + pause next: one switch for the composer run-progress bar. */
  softPauseEnabled: z.boolean().default(true).volatile(),
  runAlertsEnabled: z.boolean().default(true).volatile(),
  /** Coerced via resolveRunAlertsLevel in readSettings (`hidden` | `unfocused` | `always`). */
  runAlertsLevel: z.string().default('unfocused').volatile(),
  /** High-risk; default off. */
  browserAgentEnabled: z.boolean().default(false).volatile(),
  browserAgentBrowser: z.string().default('auto').volatile(),
  /** Debug tools (network / console / emulate); default off, gated per tool. */
  browserAgentDebugTools: z.boolean().default(false).volatile(),
  /** "Show me" recorder; observes user actions in the bound tab, default off. */
  browserAgentDemonstrate: z.boolean().default(false).volatile(),
  /** Structured batch collection tool (browser_collect); default on with the browser agent. */
  browserAgentCollect: z.boolean().default(true).volatile(),
  /** Default maxPages for browser_collect when omitted. */
  browserAgentCollectDefaultPages: z.number()
    .default(BROWSER_AGENT_COLLECT.defaultPages.default)
    .volatile(),
  /** Default maxItems for browser_collect when omitted. */
  browserAgentCollectDefaultItems: z.number()
    .default(BROWSER_AGENT_COLLECT.defaultItems.default)
    .volatile(),
  /** Cap for browser_collect maxPages. */
  browserAgentCollectMaxPages: z.number()
    .default(BROWSER_AGENT_COLLECT.maxPages.default)
    .volatile(),
  /** Cap for browser_collect maxItems. */
  browserAgentCollectMaxItems: z.number()
    .default(BROWSER_AGENT_COLLECT.maxItems.default)
    .volatile(),
  /** Cap for browser_collect fields per call. */
  browserAgentCollectMaxFields: z.number()
    .default(BROWSER_AGENT_COLLECT.maxFields.default)
    .volatile(),
  /** Push collection-failure screenshots/summaries to paired remote chats. */
  browserAgentCollectEvidence: z.boolean().default(true).volatile(),
  /** Run the dedicated browser without a window (background / scheduled work). */
  browserAgentHeadless: z.boolean().default(false).volatile(),
  /** Close idle agent tabs after ~10 min; coerced via resolveBrowserAgentIdleClose. */
  browserAgentIdleClose: z.union([z.boolean(), z.string()]).default('10m').volatile(),
  /** Unattended-run grant: bounded minutes (default 20). */
  browserAgentUnattendedMinutes: z.number()
    .default(BROWSER_AGENT_UNATTENDED.minutes.default)
    .volatile(),
  /** Unattended-run grant: bounded action budget (default 30). */
  browserAgentUnattendedActions: z.number()
    .default(BROWSER_AGENT_UNATTENDED.actions.default)
    .volatile(),
  /** Default off; embeds official web chat + import to work. */
  webChatBridgeEnabled: z.boolean().default(true).volatile(),
  /** WeChat + Telegram remote control; on by default, inert until a chat is paired. */
  remoteControlEnabled: z.boolean().default(true).volatile(),
  clearApprovalEnabled: z.boolean().default(true).volatile(),
  remoteWeixinEnabled: z.boolean().default(true).volatile(),
  remoteTelegramEnabled: z.boolean().default(true).volatile(),
  remoteFeishuEnabled: z.boolean().default(true).volatile(),
  instructionsSkillsEnabled: z.boolean().default(true).volatile(),
  // Empty provider/model = follow the current Desktop session model.
  optimizeProvider: z.string().default('').volatile(),
  optimizeModel: z.string().default('').volatile(),
  optimizeReasoningEffort: z.string().default('').volatile(),
  predictProvider: z.string().default('').volatile(),
  predictModel: z.string().default('').volatile(),
  predictReasoningEffort: z.string().default('').volatile(),
  compactProvider: z.string().default('').volatile(),
  compactModel: z.string().default('').volatile(),
  compactReasoningEffort: z.string().default('').volatile(),

  autoClassifierEnabled: z.boolean().default(false).volatile(),
  autoInstantProvider: z.string().default('').volatile(),
  autoInstantModel: z.string().default('').volatile(),
  autoInstantReasoningEffort: z.string().default('').volatile(),
  autoThinkingProvider: z.string().default('').volatile(),
  autoThinkingModel: z.string().default('').volatile(),
  autoThinkingReasoningEffort: z.string().default('').volatile(),
  autoProProvider: z.string().default('').volatile(),
  autoProModel: z.string().default('').volatile(),
  autoProReasoningEffort: z.string().default('').volatile(),
  autoClassifierProvider: z.string().default('').volatile(),
  autoClassifierModel: z.string().default('').volatile(),
  autoClassifierReasoningEffort: z.string().default('').volatile(),
})
export type Config = ReturnType<typeof Config>

/** Single Host package-face contribution. Typert rejects a second register for the same package#face. */
export const hostContribution = {
  package: PACKAGE_NAME,
  face: 'host',
  schemas: [],
  model: { services: [], events: [], objects: [] },
  invocations: [...remoteInfo.descriptors, ...checkpointRemoteInfo.descriptors],
} as const

export class AgentEnhancerService extends TypertRemoteService {
  constructor(
    ctx: Context,
    private readonly models: AuxiliaryModels,
    private readonly usage: UsageSummaryReader = {
      async summarize(range: UsageRange): Promise<UsageSummary> {
        return summarizeUsage([], range, Date.now())
      },
    },
    private readonly balances: {
      get(force?: boolean, locale?: string): Promise<ProviderBalances>
    } = {
      async get() {
        return {
          account: { source: 'account', status: 'signed-out' },
          apiKey: { source: 'api-key', status: 'no-key' },
        }
      },
    },
    private readonly sessionCleanup: SessionCleanupRegistry = new SessionCleanupRegistry(),
    private readonly extraFolders: ExtraFoldersStore = createExtraFoldersStore(
      join(homedir(), '.dsh', 'profiles', 'desktop', 'plugin-data', PACKAGE_NAME, 'extra-folders'),
    ),
    private readonly softPause: SoftPauseGate = new SoftPauseGate(),
    private readonly softPauseEnabled: () => boolean = () => true,
    private readonly installLedgerRoot: string | undefined = undefined,
    private readonly browserAgent: BrowserAgentRuntime | null = null,
    private readonly browserAgentSettings: () => {
      readonly enabled: boolean
      readonly browser: 'auto' | 'chrome' | 'edge' | 'safari'
      readonly demonstrate: boolean
      readonly collect: boolean
    } = () => ({
      enabled: false,
      browser: 'auto',
      demonstrate: false,
      collect: true,
    }),
    /** Apply an explicit launch preference (client form) before ensureReady. */
    private readonly setBrowserAgentBrowser: (browser: 'auto' | 'chrome' | 'edge' | 'safari') => void = () => undefined,
    private readonly browserAgentProfileDir: string = defaultBrowserAgentProfileDir(
      join(homedir(), '.dsh', 'profiles', 'desktop', 'plugin-data', PACKAGE_NAME),
    ),
    /** Null while the remote-control feature is off or unavailable. */
    private readonly remoteControl: () => RemoteHub | null = () => null,
    /** Null while clear-approval is off or the bridge is not mounted. */
    private readonly clearApprovalGate: () => ClearApprovalGate | null = () => null,
    private readonly clearApprovalEnabled: () => boolean = () => false,
    private readonly toastQuestions: () => ToastQuestionHub | null = () => null,
    private readonly focusSessions: FocusSessionStore = new FocusSessionStore(),
    private readonly toolAliveTracker: () => ToolAliveTracker | null = () => null,
    private readonly pendingDesktopNotifies: PendingDesktopNotifyStore = new PendingDesktopNotifyStore(),
  ) {
    super(ctx, 'agentEnhancer')
  }

  private async browserSnapshotNow(): Promise<BrowserAgentSnapshot> {
    const settings = this.browserAgentSettings()
    await this.browserAgent?.refreshWebkitProbe()
    const driverStatus = this.browserAgent?.driverStatus()
    const pending = this.browserAgent?.approval.current() ?? null
    const conflict = this.browserAgent?.sessions.currentConflict() ?? null
    const waiting = this.browserAgent?.human.current() ?? null
    const needsHuman = waiting !== null
      ? {
        sessionId: waiting.sessionId,
        detail: waiting.prompt.trim() !== '' ? waiting.prompt : waiting.detail,
        kind: waiting.kind,
      }
      : (this.browserAgent?.sessions.anyNeedsHuman() ?? null)
    const overlayBound = pending !== null
      ? (this.browserAgent?.sessions.tabOf(pending.sessionId) ?? null)
      : (conflict !== null
        ? conflict.boundTabId
        : (needsHuman !== null
          ? (this.browserAgent?.sessions.tabOf(needsHuman.sessionId) ?? null)
          : null))
    const connected = driverStatus?.ready === true
    const diag = this.browserAgent?.diagnose()
    const listed = connected
      ? await this.browserAgent?.listTabs()
      : undefined
    const tabs = listed?.tabs ?? []
    const boundTabId = overlayBound ?? listed?.boundTabId ?? null
    const endpoint = driverStatus?.endpoint ?? 'playwright:unlaunched'
    // Exact channel tokens only — do not match `playwright:unlaunched:chrome`.
    const launched = endpoint === 'playwright:msedge'
      ? 'edge' as const
      : endpoint === 'playwright:chrome'
        ? 'chrome' as const
        : endpoint === 'playwright:webkit'
          ? 'safari' as const
          : null
    return {
      enabled: settings.enabled,
      browser: settings.browser,
      launchedBrowser: launched,
      driver: 'playwright',
      allowedOrigins: [...(this.browserAgent?.approval.allowedOriginList() ?? [])],
      // Wire field kept as `bridge` for client compatibility; values come from Playwright.
      bridge: {
        listening: driverStatus?.listening === true,
        port: 0,
        extensionConnected: connected,
        lastError: driverStatus?.lastError
          ?? (this.browserAgent === null ? 'runtime unavailable' : null),
      },
      pending: pending === null ? null : {
        id: pending.id,
        sessionId: pending.sessionId,
        tool: pending.tool,
        summary: pending.summary,
        ...(pending.url === undefined ? {} : { url: pending.url }),
        ...(pending.origin === undefined ? {} : { origin: pending.origin }),
        hasThumbnail: pending.thumbnail !== undefined,
      },
      demo: {
        enabled: settings.demonstrate,
        recording: this.browserAgent?.demoActive() === true,
        lastSteps: this.browserAgent?.lastDemonstrationSteps() ?? 0,
        recipesVersion: this.browserAgent?.recipesRevision() ?? 0,
      },
      collect: {
        enabled: settings.collect,
        recipesVersion: this.browserAgent?.collectRecipesRevision() ?? 0,
      },
      diagnosis: diag ?? {
        code: settings.enabled ? 'idle' : 'disabled',
        nextStep: settings.enabled
          ? 'Nothing launched yet. Call browser_navigate (or Alt+click a chat link) to launch the dedicated browser.'
          : 'Browser agent is off. Enable it in 设置 → 智能体增强 → 功能.',
        browsers: { chrome: false, edge: false, safari: false },
      },
      tabConflict: conflict,
      needsHuman,
      boundTabId,
      tabs: [...tabs],
      audit: [...(this.browserAgent?.sessions.recentAudit(12) ?? [])],
      profileDir: this.browserAgent?.activeProfileDir() ?? this.browserAgentProfileDir,
    }
  }

  private extraRootsForSession(sessionId: SessionId): readonly string[] {
    const agent = this.ctx.agents.get(sessionId) as
      | { readonly session?: { readonly header?: { readonly cwd?: string } } }
      | undefined
    const cwd = agent?.session?.header?.cwd
    if (typeof cwd !== 'string' || cwd.trim() === '') return []
    try {
      return loadExtraRootPaths(this.ctx, sessionId, cwd)
    } catch {
      return []
    }
  }

  private assertOwner(): void {
    if (this.ctx.invocation?.peer.principal.kind !== 'owner') {
      throw new RemoteError('agent-enhancer/forbidden', 'Only the desktop owner may use Agent Enhance', {})
    }
  }

  async call(payload: RpcPayload, signal: AbortSignal): Promise<AuxiliaryResult | null> {
    this.assertOwner()
    try {
      return await this.models.generate(payload.data, signal)
    } catch (error) {
      if (signal.aborted) throw error
      const code = error instanceof AuxiliaryError ? error.code : 'MODEL_FAILED'
      const detail = error instanceof AuxiliaryError
        ? error.message
        : 'Agent Enhance request failed'
      throw new RemoteError('agent-enhancer/failed', detail || 'Agent Enhance request failed', { code })
    }
  }

  /** Same Desktop catalog the official model selector uses (`llm` registry). */
  async listCatalog(): Promise<ModelCatalog> {
    // Listing is read-only; do not require the owner gate used by generate.
    try {
      return await buildAuxiliaryModelCatalog(this.ctx)
    } catch {
      throw new RemoteError('agent-enhancer/failed', 'Agent Enhance catalog failed', {
        code: 'MODEL_UNAVAILABLE',
      })
    }
  }

  async inspectContext(request: ContextInspectRequest, signal: AbortSignal): Promise<ContextInspectResult> {
    this.assertOwner()
    signal.throwIfAborted()
    const agent = this.ctx.agents.get(request.sessionId)
    if (agent === undefined) {
      throw new RemoteError('agent-enhancer/failed', 'Session not available for context inspect', {
        code: 'SESSION_CHANGED',
      })
    }
    try {
      const views = this.ctx.sessionProjections
        .snapshot(agent.session, ['contextPressure', 'contextBreakdown'])
        .values
      const breakdown = views.contextBreakdown
      const inspected = inspectContextCategory(agent.session, request.category, this.ctx.tokenMeter, {
        systemTokens: breakdown?.systemTokens,
        toolsTokens: breakdown?.toolsTokens,
        messageTokens: breakdown?.messageTokens,
      })
      const pressureView = views.contextPressure
      const pressure = pressureFromProjection(pressureView)
      return {
        sessionId: request.sessionId,
        ...inspected,
        pressure,
        overview: buildContextOverview(agent.session, this.ctx.tokenMeter, {
          systemTokens: breakdown?.systemTokens,
          toolsTokens: breakdown?.toolsTokens,
          messageTokens: breakdown?.messageTokens,
        }, pressure),
      }
    } catch (error) {
      if (signal.aborted) throw error
      throw new RemoteError('agent-enhancer/failed', 'Context inspect failed', { code: 'MODEL_FAILED' })
    }
  }

  async compactSummary(
    request: ContextCompactSummaryRequest,
    signal: AbortSignal,
  ): Promise<ContextCompactSummaryResult> {
    this.assertOwner()
    signal.throwIfAborted()
    const agent = this.ctx.agents.get(request.sessionId)
    if (agent === undefined) {
      throw new RemoteError('agent-enhancer/failed', 'Session not available for compaction summary', {
        code: 'SESSION_CHANGED',
      })
    }
    try {
      const summary = readCompactionSummary(agent.session, this.ctx.tokenMeter)
      if (summary === undefined) {
        throw new RemoteError('agent-enhancer/failed', 'Compaction summary is not available', {
          code: 'MODEL_FAILED',
        })
      }
      return {
        sessionId: request.sessionId,
        summarySeq: summary.summarySeq,
        markdown: summary.markdown,
      }
    } catch (error) {
      if (signal.aborted) throw error
      if (error instanceof RemoteError) throw error
      throw new RemoteError('agent-enhancer/failed', 'Compaction summary failed', { code: 'MODEL_FAILED' })
    }
  }

  /** Permanently delete one sidebar session through official deleteSession, then purge plugin persistence. */
  async deleteSession(request: DeleteSessionRequest, signal: AbortSignal): Promise<DeleteSessionResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await deleteSessionNow({
        ctx: this.ctx,
        request,
        cleanup: this.sessionCleanup,
        signal,
      })
    } catch (error) {
      if (signal.aborted) throw error
      if (error instanceof SessionDeleteError) {
        this.ctx.logger.warn(`agent-enhancer deleteSession failed: ${error.code} ${error.message}`)
        throw new RemoteError('agent-enhancer/failed', error.message, {
          code: error.code === 'BUSY' ? 'SESSION_BUSY' : 'SESSION_DELETE_FAILED',
        })
      }
      const detail = error instanceof Error ? error.message : String(error)
      this.ctx.logger.warn(`agent-enhancer deleteSession failed: ${detail}`)
      throw new RemoteError('agent-enhancer/failed', detail || 'Session delete failed', {
        code: 'SESSION_DELETE_FAILED',
      })
    }
  }

  /** Workspaces a cold session may move into (excludes missing-path rows). */
  async listSessionMoveTargets(
    request: ListSessionMoveTargetsRequest,
    signal: AbortSignal,
  ): Promise<ListSessionMoveTargetsResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return listSessionMoveTargetsNow(this.ctx, request)
    } catch (error) {
      if (signal.aborted) throw error
      if (error instanceof SessionMoveError) {
        this.ctx.logger.warn(`agent-enhancer listSessionMoveTargets failed: ${error.code} ${error.message}`)
        throw new RemoteError('agent-enhancer/failed', error.message, {
          code: sessionMoveRemoteCode(error.code),
        })
      }
      const detail = error instanceof Error ? error.message : String(error)
      this.ctx.logger.warn(`agent-enhancer listSessionMoveTargets failed: ${detail}`)
      throw new RemoteError('agent-enhancer/failed', detail || 'List move targets failed', {
        code: 'SESSION_MOVE_FAILED',
      })
    }
  }

  /** Move a cold session to another workspace (same id; rewrite header cwd). */
  async moveSession(request: MoveSessionRequest, signal: AbortSignal): Promise<MoveSessionResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await moveSessionNow({
        ctx: this.ctx,
        request,
        signal,
      })
    } catch (error) {
      if (signal.aborted) throw error
      if (error instanceof SessionMoveError) {
        this.ctx.logger.warn(`agent-enhancer moveSession failed: ${error.code} ${error.message}`)
        throw new RemoteError('agent-enhancer/failed', error.message, {
          code: sessionMoveRemoteCode(error.code),
        })
      }
      const detail = error instanceof Error ? error.message : String(error)
      this.ctx.logger.warn(`agent-enhancer moveSession failed: ${detail}`)
      throw new RemoteError('agent-enhancer/failed', detail || 'Session move failed', {
        code: 'SESSION_MOVE_FAILED',
      })
    }
  }

  /** Workspaces eligible for imported web-chat sessions. */
  async listWebChatWorkspaces(
    _request: Record<string, never>,
    signal: AbortSignal,
  ): Promise<{ items: readonly WebChatWorkspaceRow[] }> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return { items: listWebChatWorkspacesNow(this.ctx) }
    } catch (error) {
      if (signal.aborted) throw error
      throw webChatImportToRemoteError(error)
    }
  }

  /** Pick a folder and register it as a workspace for web-chat import. */
  async createWebChatWorkspace(
    _request: Record<string, never>,
    signal: AbortSignal,
  ): Promise<CreateWebChatWorkspaceResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await createWebChatWorkspaceNow(this.ctx, signal)
    } catch (error) {
      if (signal.aborted) throw error
      throw webChatImportToRemoteError(error)
    }
  }

  /** Create a Desktop session from a captured/exported web transcript (no model call). */
  async importWebChatHistory(
    request: ImportWebChatHistoryRequest,
    signal: AbortSignal,
  ): Promise<ImportWebChatHistoryNowResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await importWebChatHistoryWithContext(this.ctx, request)
    } catch (error) {
      if (signal.aborted) throw error
      throw webChatImportToRemoteError(error)
    }
  }

  /** Analyze an official export into selectable conversations (size limits enforced once). */
  async parseWebChatExport(
    request: { readonly filename: string, readonly bytesBase64: string },
    signal: AbortSignal,
  ): Promise<AnalyzeWebChatExportResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      const bytes = Buffer.from(request.bytesBase64, 'base64')
      return analyzeWebChatExport({ filename: request.filename, bytes })
    } catch (error) {
      if (signal.aborted) throw error
      const detail = error instanceof Error ? error.message : String(error)
      throw webChatImportToRemoteError(
        error instanceof WebChatImportError
          ? error
          : new WebChatImportError('invalid-transcript', detail),
      )
    }
  }

  /**
   * Resolve a public DeepSeek share link (`chat.deepseek.com/share/…`) into a transcript.
   * Prefer `payloadJson` from the guest (same-origin) when WAF blocks Host fetch.
   */
  async resolveWebChatShareLink(
    request: { readonly shareUrl: string, readonly payloadJson?: string },
    signal: AbortSignal,
  ): Promise<{ transcript: WebChatTranscript }> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      const shareId = extractWebChatShareId(request.shareUrl)
      if (shareId === null) {
        throw new WebChatImportError('invalid-transcript', 'unrecognized-share: not a DeepSeek share link')
      }
      const shareUrl = webChatSharePageUrl(shareId)
      let data: unknown
      if (typeof request.payloadJson === 'string' && request.payloadJson.trim() !== '') {
        try {
          data = JSON.parse(request.payloadJson) as unknown
        } catch {
          throw new WebChatImportError('invalid-transcript', 'unrecognized-share: invalid payload json')
        }
      } else {
        data = await fetchWebChatShareContent(shareId, signal)
      }
      const transcript = parseWebChatShareContent(data, { shareUrl, shareId })
      return { transcript }
    } catch (error) {
      if (signal.aborted) throw error
      const detail = error instanceof Error ? error.message : String(error)
      throw webChatImportToRemoteError(
        error instanceof WebChatImportError
          ? error
          : new WebChatImportError('invalid-transcript', detail),
      )
    }
  }

  private webChatPluginDataRoot(): string {
    return this.installLedgerRoot
      ?? join(homedir(), '.dsh', 'profiles', 'desktop', 'plugin-data', PACKAGE_NAME)
  }

  /** User-level web chat guest login snapshot (non-HttpOnly storage only). */
  async loadWebChatLoginSnapshot(
    _request: Record<string, never>,
    signal: AbortSignal,
  ): Promise<{ snapshot: WebChatLoginSnapshot | null }> {
    this.assertOwner()
    signal.throwIfAborted()
    return { snapshot: loadWebChatLoginSnapshotFile(this.webChatPluginDataRoot()) }
  }

  async saveWebChatLoginSnapshot(
    request: {
      readonly localStorage: Readonly<Record<string, string>>
      readonly cookie: string
      readonly savedAt: string
    },
    signal: AbortSignal,
  ): Promise<{ ok: true }> {
    this.assertOwner()
    signal.throwIfAborted()
    saveWebChatLoginSnapshotFile(this.webChatPluginDataRoot(), request)
    return { ok: true }
  }

  async clearWebChatLoginSnapshot(
    _request: Record<string, never>,
    signal: AbortSignal,
  ): Promise<{ cleared: boolean }> {
    this.assertOwner()
    signal.throwIfAborted()
    return { cleared: clearWebChatLoginSnapshotFile(this.webChatPluginDataRoot()) }
  }

  /** Read a workspace UTF-8 text file for the in-app Monaco editor. */
  async readWorkspaceFile(
    request: ReadWorkspaceFileRequest,
    signal: AbortSignal,
  ): Promise<ReadWorkspaceFileResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await readWorkspaceFileNow({
        ctx: this.ctx,
        request,
        signal,
        extraRoots: this.extraRootsForSession(request.sessionId),
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw fileEditRemoteError(error)
    }
  }

  /** Write a workspace UTF-8 text file from the in-app Monaco editor. */
  async writeWorkspaceFile(
    request: WriteWorkspaceFileRequest,
    signal: AbortSignal,
  ): Promise<WriteWorkspaceFileResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await writeWorkspaceFileNow({
        ctx: this.ctx,
        request,
        signal,
        extraRoots: this.extraRootsForSession(request.sessionId),
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw fileEditRemoteError(error)
    }
  }

  async listExtraFolders(
    request: ListExtraFoldersRequest,
    signal: AbortSignal,
  ): Promise<ListExtraFoldersResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await listExtraFoldersNow({
        ctx: this.ctx,
        store: this.extraFolders,
        request,
        signal,
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw extraFoldersRemoteError(error)
    }
  }

  async addExtraFolder(
    request: AddExtraFolderRequest,
    signal: AbortSignal,
  ): Promise<ListExtraFoldersResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await addExtraFolderNow({
        ctx: this.ctx,
        store: this.extraFolders,
        request,
        signal,
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw extraFoldersRemoteError(error)
    }
  }

  async pickExtraFolder(
    request: PickExtraFolderRequest,
    signal: AbortSignal,
  ): Promise<PickExtraFolderResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await pickExtraFolderNow({
        ctx: this.ctx,
        store: this.extraFolders,
        request,
        signal,
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw extraFoldersRemoteError(error)
    }
  }

  async removeExtraFolder(
    request: RemoveExtraFolderRequest,
    signal: AbortSignal,
  ): Promise<ListExtraFoldersResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await removeExtraFolderNow({
        ctx: this.ctx,
        store: this.extraFolders,
        request,
        signal,
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw extraFoldersRemoteError(error)
    }
  }

  async listExtraFolderEntries(
    request: ListExtraFolderEntriesRequest,
    signal: AbortSignal,
  ): Promise<ListExtraFolderEntriesResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await listExtraFolderEntriesNow({
        ctx: this.ctx,
        store: this.extraFolders,
        request,
        signal,
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw extraFoldersRemoteError(error)
    }
  }

  /** Trigger official idle compaction (same seam as chat `/compact`). */
  async compactContext(request: ContextCompactRequest, signal: AbortSignal): Promise<ContextCompactResult> {
    this.assertOwner()
    signal.throwIfAborted()
    const agent = this.ctx.agents.get(request.sessionId)
    if (agent === undefined) {
      throw new RemoteError('agent-enhancer/failed', 'Session not available for compaction', {
        code: 'SESSION_CHANGED',
      })
    }
    try {
      // Prefer ctx.compaction.compactNow — identical to the official /compact handler.
      return await withUsageSource('compact', async () => compactContextNow({
        compaction: softService<CompactEngineRuntime>(this.ctx, 'compaction', 'compactNow'),
        commands: softService<CompactCommandRuntime>(this.ctx, 'commands', 'execute')
          ?? this.ctx.commands,
        agent,
        sessionId: request.sessionId,
        signal,
      }))
    } catch (error) {
      if (signal.aborted) throw error
      const code = error instanceof AuxiliaryError ? error.code : 'COMPACT_FAILED'
      const detail = error instanceof Error ? error.message : String(error)
      this.ctx.logger.warn(`agent-enhancer compact failed (${code}): ${detail}`)
      throw new RemoteError('agent-enhancer/failed', detail || 'Context compaction failed', { code })
    }
  }

  async usageSummary(range: UsageRange): Promise<UsageSummary> {
    this.assertOwner()
    return this.usage.summarize(range)
  }

  /** Per Models-card balances — account login and API key are independent. */
  async providerBalances(request: ProviderBalancesRequest = {}): Promise<ProviderBalances> {
    this.assertOwner()
    return this.balances.get(request.force === true, request.locale)
  }

  /** List AGENTS.md / CLAUDE.md chain + skills for the session workspace. */
  async listInstructionsSkills(
    request: ListInstructionsSkillsRequest,
    signal: AbortSignal,
  ): Promise<InstructionsSkillsSnapshot> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await listInstructionsSkillsNow({
        ctx: this.ctx,
        request,
        signal,
        installLedgerRoot: this.installLedgerRoot,
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw instructionsSkillsRemoteError(error)
    }
  }

  /** Create workspace-root AGENTS.md when missing. */
  async createWorkspaceAgents(
    request: CreateWorkspaceAgentsRequest,
    signal: AbortSignal,
  ): Promise<CreateWorkspaceAgentsResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await createWorkspaceAgentsNow({
        ctx: this.ctx,
        request,
        signal,
        installLedgerRoot: this.installLedgerRoot,
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw instructionsSkillsRemoteError(error)
    }
  }

  /** Create `.agents/skills/<name>/SKILL.md` under the project root. */
  async createWorkspaceSkill(
    request: CreateWorkspaceSkillRequest,
    signal: AbortSignal,
  ): Promise<CreateWorkspaceSkillResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await createWorkspaceSkillNow({
        ctx: this.ctx,
        request,
        signal,
        installLedgerRoot: this.installLedgerRoot,
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw instructionsSkillsRemoteError(error)
    }
  }

  /** Shallow-clone a git/GitHub source and copy skill bundles into user or project skills. */
  async installSkillFromGit(
    request: InstallSkillFromGitRequest,
    signal: AbortSignal,
  ): Promise<InstallSkillFromGitResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await installSkillFromGitNow({
        ctx: this.ctx,
        request,
        signal,
        installLedgerRoot: this.installLedgerRoot,
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw instructionsSkillsRemoteError(error)
    }
  }

  /** Poll GitHub skill install/update stage while installSkillFromGit / updateSkillFromGit runs. */
  async getSkillInstallProgress(
    request: GetSkillInstallProgressRequest,
    signal: AbortSignal,
  ): Promise<GetSkillInstallProgressResult> {
    this.assertOwner()
    signal.throwIfAborted()
    return getSkillInstallProgressSnapshot(String(request.sessionId))
  }

  /** Remove a skill from a managed install root (user/project skills). */
  async uninstallSkill(
    request: UninstallSkillRequest,
    signal: AbortSignal,
  ): Promise<UninstallSkillResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await uninstallSkillNow({
        ctx: this.ctx,
        request,
        signal,
        installLedgerRoot: this.installLedgerRoot,
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw instructionsSkillsRemoteError(error)
    }
  }

  /** Install skills from a local .zip (opens a file picker when zipPath is omitted). */
  async installSkillFromZip(
    request: InstallSkillFromZipRequest,
    signal: AbortSignal,
  ): Promise<InstallSkillFromZipResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await installSkillFromZipNow({
        ctx: this.ctx,
        request,
        signal,
        installLedgerRoot: this.installLedgerRoot,
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw instructionsSkillsRemoteError(error)
    }
  }

  /** Re-install one GitHub-tracked skill from its ledger source with force overwrite. */
  async updateSkillFromGit(
    request: UpdateSkillFromGitRequest,
    signal: AbortSignal,
  ): Promise<UpdateSkillFromGitResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await updateSkillFromGitNow({
        ctx: this.ctx,
        request,
        signal,
        installLedgerRoot: this.installLedgerRoot,
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw instructionsSkillsRemoteError(error)
    }
  }

  /**
   * Read SKILL.md for in-panel preview.
   * Desktop hides the rightbar while a left `main` panel is selected, so Skills
   * cannot use `sidebarRight.openResource` without leaving the page.
   */
  async readSkillDocument(
    request: ReadSkillDocumentRequest,
    signal: AbortSignal,
  ): Promise<ReadSkillDocumentResult> {
    this.assertOwner()
    signal.throwIfAborted()
    try {
      return await readSkillDocumentNow({
        ctx: this.ctx,
        request,
        signal,
      })
    } catch (error) {
      if (signal.aborted) throw error
      throw instructionsSkillsRemoteError(error)
    }
  }

  /** Soft-pause gate snapshot for the composer run-progress Pause / Resume control. */
  async softPauseSnapshot(request: SoftPauseSnapshotRequest): Promise<SoftPauseState> {
    this.assertOwner()
    if (!this.softPauseEnabled()) {
      if (this.softPause.isEngaged(request.sessionId)) this.softPause.release(request.sessionId)
      return { sessionId: request.sessionId, engaged: false, treeRunning: false }
    }
    return {
      sessionId: request.sessionId,
      engaged: this.softPause.isEngaged(request.sessionId),
      treeRunning: this.softPauseTreeRunning(request.sessionId),
    }
  }

  /** Engage or release the soft-pause gate (no new user turn on resume). */
  async softPauseSet(request: SoftPauseSetRequest): Promise<SoftPauseState> {
    this.assertOwner()
    if (!this.softPauseEnabled()) {
      this.softPause.release(request.sessionId)
      return { sessionId: request.sessionId, engaged: false, treeRunning: false }
    }
    if (request.engaged) this.softPause.engage(request.sessionId)
    else this.softPause.release(request.sessionId)
    return {
      sessionId: request.sessionId,
      engaged: this.softPause.isEngaged(request.sessionId),
      treeRunning: this.softPauseTreeRunning(request.sessionId),
    }
  }

  private requireRemoteControl(): RemoteHub {
    const remote = this.remoteControl()
    if (remote === null) {
      throw new RemoteError('agent-enhancer/failed', '远程控制未启用，请先在设置里开启', {
        code: 'FILE_EDIT_FAILED',
      })
    }
    return remote
  }

  /** Channel status, pairing and devices. Never returns a bot token. */
  async remoteStatus(_request: Record<string, never>): Promise<RemoteStatusWire> {
    this.assertOwner()
    const remote = this.requireRemoteControl()
    // Heals a boot race where the host bridge was not ready yet; a no-op when
    // the hub is already running.
    void remote.start().catch(() => {})
    const status = remote.status()
    return { ...status, channels: status.channels.map(channel => ({ ...channel, devices: [...channel.devices] })) }
  }

  /** Show a fresh WeChat QR. Connecting happens on confirmation, not here. */
  async remoteLoginBegin(_request: Record<string, never>): Promise<RemoteLoginBeginResult> {
    this.assertOwner()
    try {
      const ticket = await this.requireRemoteControl().beginWeixinLogin()
      return { ok: true, ticket: ticket.ticket, qrUrl: ticket.qrUrl }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  async remoteLoginCancel(_request: Record<string, never>): Promise<{ ok: true }> {
    this.assertOwner()
    this.requireRemoteControl().cancelWeixinLogin()
    return { ok: true }
  }

  /** One-shot code a chat types once to become a control device. */
  async remoteBindCode(request: RemoteBindCodeRequest): Promise<RemoteBindCodeResult> {
    this.assertOwner()
    try {
      const issued = this.requireRemoteControl().issueBindCode(request.channel)
      return { ok: true, code: issued.code, expiresAt: issued.expiresAt }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  async remoteRevoke(request: RemoteRevokeRequest): Promise<{ ok: boolean; revoked: number; error?: string }> {
    this.assertOwner()
    try {
      const revoked = this.requireRemoteControl().revoke(request.channel, request.chatId)
      return { ok: true, revoked }
    } catch (error) {
      return { ok: false, revoked: 0, error: error instanceof Error ? error.message : String(error) }
    }
  }

  /** Forget a bot login; bound chats stay remembered. */
  async remoteLogout(request: RemoteLogoutRequest): Promise<{ ok: true }> {
    this.assertOwner()
    await this.requireRemoteControl().logout(request.channel)
    return { ok: true }
  }

  /** Validate and connect a Telegram bot token. */
  async remoteTelegramConnect(request: RemoteTelegramConnectRequest): Promise<RemoteTelegramConnectResult> {
    this.assertOwner()
    try {
      return await this.requireRemoteControl().connectTelegram(request.token)
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  /** Validate Feishu app credentials and open the long connection. */
  async remoteFeishuConnect(request: RemoteFeishuConnectRequest): Promise<RemoteFeishuConnectResult> {
    this.assertOwner()
    try {
      return await this.requireRemoteControl().connectFeishu(request.appId, request.appSecret)
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  /**
   * Whether a live agent in this session's subagent tree is still running.
   * The control has to stay reachable after the parent's turn ends: the child
   * it spawned keeps working, and that is exactly what a pause should stop.
   */
  private softPauseTreeRunning(sessionId: string): boolean {
    const agents = (this.ctx as unknown as { agents?: { list?: () => readonly AgentLike[] } }).agents
    if (typeof agents?.list !== 'function') return false
    try {
      return isTreeRunning(sessionId, agents.list(), sessionStore(this.ctx))
    } catch {
      return false
    }
  }

  /** Desktop OS notification for run alerts (Electron / Windows Action Center). */
  async showOsNotification(request: ShowOsNotificationRequest): Promise<ShowOsNotificationResult> {
    this.assertOwner()
    const sessionId = request.sessionId
    const approvalId = request.approvalId
    return await showOsNotificationNow(request, {
      onAction: (actionId: OsNotificationActionId) => {
        if (actionId === 'allow-once' || actionId === 'allow-session' || actionId === 'deny') {
          if (approvalId === undefined) return
          const decision = actionId === 'allow-once'
            ? 'allowed-once'
            : actionId === 'allow-session'
              ? 'allowed-session'
              : 'rejected'
          this.clearApprovalGate()?.resolve(approvalId, decision)
          return
        }
        if (actionId === 'open' && sessionId !== undefined) {
          this.focusSessions.request(sessionId)
          focusDesktopWindow()
        }
      },
      onReply: (text: string) => {
        if (sessionId === undefined) return
        this.toastQuestions()?.answer(sessionId, text)
      },
      onClick: () => {
        if (sessionId !== undefined) this.focusSessions.request(sessionId)
        focusDesktopWindow()
      },
    })
  }

  async runAlertTakeFocus(): Promise<RunAlertFocusSnapshot> {
    this.assertOwner()
    return { sessionId: this.focusSessions.take() }
  }

  async runAlertTakeDesktopNotify(): Promise<RunAlertDesktopNotifySnapshot> {
    this.assertOwner()
    const next = this.pendingDesktopNotifies.take()
    if (next === null) return { title: null, body: null, tag: null }
    return next
  }

  /** Latest human prompt for OS toast body (描述) — not the durable session/project title. */
  async runAlertConversationSnippet(
    request: RunAlertConversationSnippetRequest,
  ): Promise<RunAlertConversationSnippet> {
    this.assertOwner()
    const text = await readLatestUserPrompt(this.ctx, request.sessionId)
    return { text: text === undefined ? null : text }
  }

  /** Pause or resume one channel without clearing its credentials. */
  async remoteSetChannelEnabled(request: RemoteSetChannelEnabledRequest): Promise<RemoteSetChannelEnabledResult> {
    this.assertOwner()
    try {
      const ok = this.requireRemoteControl().setChannelEnabled(request.channel, request.enabled)
      return ok ? { ok: true } : { ok: false, error: '远程控制还没有启动' }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  }

  async clearApprovalSnapshot(): Promise<ClearApprovalSnapshot> {
    this.assertOwner()
    return this.clearApprovalSnapshotNow()
  }

  async clearApprovalResolve(request: ClearApprovalResolveRequest): Promise<ClearApprovalResolveResult> {
    this.assertOwner()
    const ok = this.clearApprovalGate()?.resolve(request.id, request.decision) ?? false
    return { ok, snapshot: this.clearApprovalSnapshotNow() }
  }

  private clearApprovalSnapshotNow(): ClearApprovalSnapshot {
    return {
      enabled: this.clearApprovalEnabled(),
      pending: this.clearApprovalGate()?.current() ?? null,
    }
  }

  /** Live tool pulse for the composer dock (per-step elapsed + quiet keepalive). */
  async toolAliveSnapshot(request: ToolAliveSnapshotRequest): Promise<ToolAliveSnapshot> {
    this.assertOwner()
    const snap = this.toolAliveTracker()?.snapshot(request.sessionId)
    if (snap === undefined) {
      return {
        running: [],
        turnStartedAt: null,
        workStartedAt: null,
        lastHeadline: null,
        lastToolName: null,
      }
    }
    return {
      running: [...snap.running],
      turnStartedAt: snap.turnStartedAt,
      workStartedAt: snap.workStartedAt,
      lastHeadline: snap.lastHeadline,
      lastToolName: snap.lastToolName,
    }
  }

  async browserAgentSnapshot(): Promise<BrowserAgentSnapshot> {
    this.assertOwner()
    return await this.browserSnapshotNow()
  }

  async browserAgentResolve(request: BrowserAgentResolveRequest): Promise<BrowserAgentResolveResult> {
    this.assertOwner()
    const ok = this.browserAgent?.approval.resolve(request.id, request.decision) ?? false
    return { ok, snapshot: await this.browserSnapshotNow() }
  }

  async browserAgentResolveTabConflict(
    request: BrowserAgentResolveTabConflictRequest,
  ): Promise<BrowserAgentResolveTabConflictResult> {
    this.assertOwner()
    const result = await this.browserAgent?.resolveTabConflict(request.decision)
    return { ok: result?.ok === true, snapshot: await this.browserSnapshotNow() }
  }

  async browserAgentAcknowledgeHuman(
    request: BrowserAgentAcknowledgeHumanRequest,
  ): Promise<BrowserAgentAcknowledgeHumanResult> {
    this.assertOwner()
    const ok = this.browserAgent?.acknowledgeHuman(request.sessionId) === true
    return { ok, snapshot: await this.browserSnapshotNow() }
  }

  async browserAgentOpenUrl(request: BrowserAgentOpenUrlRequest): Promise<BrowserAgentOpenUrlResult> {
    this.assertOwner()
    const result = await this.browserAgent?.openUrl({
      sessionId: request.sessionId,
      url: request.url,
    })
    return {
      ok: result?.ok === true,
      ...(result?.url === undefined ? {} : { url: result.url }),
      ...(result?.title === undefined ? {} : { title: result.title }),
      ...(result?.error === undefined ? {} : { error: result.error }),
      snapshot: await this.browserSnapshotNow(),
    }
  }

  async browserAgentQuotePage(request: BrowserAgentQuotePageRequest): Promise<BrowserAgentQuotePageResult> {
    this.assertOwner()
    const result = await this.browserAgent?.quotePage(request.sessionId)
    return {
      ok: result?.ok === true,
      ...(result?.text === undefined ? {} : { text: result.text }),
      ...(result?.url === undefined ? {} : { url: result.url }),
      ...(result?.title === undefined ? {} : { title: result.title }),
      ...(result?.error === undefined ? {} : { error: result.error }),
      snapshot: await this.browserSnapshotNow(),
    }
  }

  async browserAgentLaunchBrowser(
    request: BrowserAgentLaunchBrowserRequest,
  ): Promise<BrowserAgentLaunchBrowserResult> {
    this.assertOwner()
    const settings = this.browserAgentSettings()
    if (!settings.enabled) {
      return {
        ok: false,
        profileDir: this.browserAgentProfileDir,
        error: 'Browser agent is disabled in settings.',
        snapshot: await this.browserSnapshotNow(),
      }
    }
    // Client-selected browser is authoritative for this launch (not cached Cordis config).
    const preference = hostBrowserPreference(request.browser ?? settings.browser)
    this.setBrowserAgentBrowser(preference)
    const launched = await this.browserAgent?.launchDedicated(undefined, preference)
    const snapshot = await this.browserSnapshotNow()
    return {
      ok: launched?.ok === true,
      profileDir: this.browserAgent?.activeProfileDir() ?? this.browserAgentProfileDir,
      ...(snapshot.launchedBrowser === null ? {} : { browser: snapshot.launchedBrowser }),
      ...(launched?.error === undefined ? {} : { error: launched.error }),
      snapshot,
    }
  }

  async browserAgentSetBrowser(
    request: BrowserAgentSetBrowserRequest,
  ): Promise<BrowserAgentSetBrowserResult> {
    this.assertOwner()
    // Immediate live mirror — do not wait for Cordis internal/update (Settings
    // write alone left Agent tools on the previous browser until Launch).
    const preference = hostBrowserPreference(request.browser)
    this.setBrowserAgentBrowser(preference)
    const settings = this.browserAgentSettings()
    if (settings.enabled && this.browserAgent?.driverStatus()?.ready === true) {
      // Already headed: hard-switch now so Settings takes effect without the overlay Launch button.
      await this.browserAgent.alignToPreference()
    }
    return {
      ok: true,
      browser: preference,
      snapshot: await this.browserSnapshotNow(),
    }
  }

  async browserAgentSelectTab(
    request: BrowserAgentSelectTabRequest,
  ): Promise<BrowserAgentSelectTabResult> {
    this.assertOwner()
    const result = await this.browserAgent?.selectTab({
      tabId: request.tabId,
      ...(request.sessionId === undefined ? {} : { sessionId: request.sessionId }),
    })
    return {
      ok: result?.ok === true,
      ...(result?.tabId === undefined ? {} : { tabId: result.tabId }),
      ...(result?.url === undefined ? {} : { url: result.url }),
      ...(result?.title === undefined ? {} : { title: result.title }),
      ...(result?.error === undefined ? {} : { error: result.error }),
      snapshot: await this.browserSnapshotNow(),
    }
  }

  async browserAgentThumbnail(
    request: BrowserAgentThumbnailRequest,
  ): Promise<BrowserAgentThumbnailResult> {
    this.assertOwner()
    const thumb = this.browserAgent?.approval.thumbnailFor(request.id) ?? null
    if (thumb === null) return { ok: false, error: 'no preview for this approval' }
    return { ok: true, mime: thumb.mime, base64: thumb.base64 }
  }

  async browserAgentCollectRecipes(
    request: BrowserAgentCollectRecipesRequest,
  ): Promise<BrowserAgentCollectRecipesResult> {
    this.assertOwner()
    const runtime = this.browserAgent
    if (runtime === null) return { ok: false, error: 'runtime unavailable' }
    const result = await runtime.collectRecipes({
      action: request.action,
      ...('id' in request ? { id: request.id } : {}),
      ...('name' in request ? { name: request.name } : {}),
    })
    const wire = (recipe: CollectRecipeMeta): CollectRecipeMetaWire => {
      const cfg = recipe.config
      return {
        id: recipe.id,
        name: recipe.name,
        createdAt: recipe.createdAt,
        updatedAt: recipe.updatedAt,
        config: {
          item: cfg.item,
          fields: cfg.fields.map(field => ({
            name: field.name,
            ...(field.selector === undefined ? {} : { selector: field.selector }),
            ...(field.attr === undefined ? {} : { attr: field.attr }),
            ...(field.all === true ? { all: true } : {}),
            ...(field.absoluteUrl === true ? { absoluteUrl: true } : {}),
          })),
          ...(cfg.url === undefined ? {} : { url: cfg.url }),
          ...(cfg.urlTemplate === undefined ? {} : { urlTemplate: cfg.urlTemplate }),
          ...(cfg.startPage === undefined ? {} : { startPage: cfg.startPage }),
          ...(cfg.nextSelector === undefined ? {} : { nextSelector: cfg.nextSelector }),
          ...(cfg.scroll === true ? { scroll: true } : {}),
          ...(cfg.maxPages === undefined ? {} : { maxPages: cfg.maxPages }),
          ...(cfg.maxItems === undefined ? {} : { maxItems: cfg.maxItems }),
          ...(cfg.waitMs === undefined ? {} : { waitMs: cfg.waitMs }),
          ...(cfg.delayMs === undefined ? {} : { delayMs: cfg.delayMs }),
          ...(cfg.blockResources === undefined ? {} : { blockResources: cfg.blockResources }),
          ...(cfg.concurrency === undefined ? {} : { concurrency: cfg.concurrency }),
          ...(cfg.retries === undefined ? {} : { retries: cfg.retries }),
          ...(cfg.saveTo === undefined ? {} : { saveTo: cfg.saveTo }),
        },
        ...(recipe.lastRun === undefined
          ? {}
          : {
            lastRun: {
              at: recipe.lastRun.at,
              status: recipe.lastRun.status,
              rows: recipe.lastRun.rows,
              pages: recipe.lastRun.pages,
              ...(recipe.lastRun.savedPath === undefined ? {} : { savedPath: recipe.lastRun.savedPath }),
              ...(recipe.lastRun.reason === undefined ? {} : { reason: recipe.lastRun.reason }),
            },
          }),
      }
    }
    return {
      ok: result.ok,
      ...(result.error === undefined ? {} : { error: result.error }),
      ...(result.recipe === undefined ? {} : { recipe: wire(result.recipe) }),
      ...(result.recipes === undefined ? {} : { recipes: result.recipes.map(wire) }),
    }
  }

  async browserAgentDemoRecipes(
    request: BrowserAgentDemoRecipesRequest,
  ): Promise<BrowserAgentDemoRecipesResult> {
    this.assertOwner()
    const runtime = this.browserAgent
    if (runtime === null) return { ok: false, error: 'runtime unavailable' }
    const result = await runtime.demoRecipes({
      action: request.action,
      ...('name' in request ? { name: request.name } : {}),
      ...('id' in request ? { id: request.id } : {}),
      ...('index' in request ? { index: request.index } : {}),
      ...('label' in request && request.label !== undefined ? { label: request.label } : {}),
      ...('default' in request && request.default !== undefined ? { default: request.default } : {}),
      ...('ask' in request && request.ask !== undefined ? { ask: request.ask } : {}),
      ...('accept' in request && request.accept !== undefined ? { accept: request.accept } : {}),
      ...('unattended' in request && request.unattended !== undefined ? { unattended: request.unattended } : {}),
      ...('vars' in request && request.vars !== undefined ? { vars: request.vars } : {}),
    })
    const meta = (recipe: DemoRecipeMeta) => ({
      id: recipe.id,
      name: recipe.name,
      createdAt: recipe.createdAt,
      updatedAt: recipe.updatedAt,
      steps: recipe.steps,
      variables: recipe.variables.map(variable => ({
        name: variable.name,
        label: variable.label,
        default: variable.default,
        ask: variable.ask,
        kind: isDateVariable(variable) ? 'date' as const : 'text' as const,
      })),
      rev: recipe.rev,
      history: recipe.history,
      unattended: recipe.unattended,
      ...(recipe.site === undefined ? {} : { site: recipe.site }),
      ...(recipe.lastRun === undefined ? {} : { lastRun: { ...recipe.lastRun } }),
      ...(recipe.pendingHeal === undefined
        ? {}
        : {
          pendingHeal: {
            id: recipe.pendingHeal.id,
            failedAt: recipe.pendingHeal.failedAt,
            kind: recipe.pendingHeal.replacement.kind,
            label: recipe.pendingHeal.replacement.kind === 'navigate'
              ? recipe.pendingHeal.replacement.url
              : recipe.pendingHeal.replacement.kind === 'press'
                ? recipe.pendingHeal.replacement.key
                : recipe.pendingHeal.replacement.name,
            inserted: recipe.pendingHeal.inserted.length,
            reason: recipe.pendingHeal.reason,
          },
        }),
    })
    return {
      ok: result.ok,
      ...(result.recipes === undefined ? {} : { recipes: result.recipes.map(meta) }),
      ...(result.recipe === undefined ? {} : { recipe: meta(result.recipe) }),
      ...(result.lines === undefined ? {} : { lines: [...result.lines] }),
      ...(result.healed === undefined ? {} : { healed: result.healed }),
      ...(result.suggestions === undefined
        ? {}
        : { suggestions: result.suggestions.map(item => ({ ...item })) }),
      ...(result.steps === undefined ? {} : { steps: result.steps.map(step => ({ ...step })) }),
      ...(result.stoppedAt === undefined ? {} : { stoppedAt: result.stoppedAt }),
      ...(result.reason === undefined ? {} : { reason: result.reason }),
      ...(result.error === undefined ? {} : { error: result.error }),
      ...(result.collectRecipeName === undefined ? {} : { collectRecipeName: result.collectRecipeName }),
      ...(result.collectRows === undefined ? {} : { collectRows: result.collectRows }),
      ...(result.collectColumns === undefined ? {} : { collectColumns: [...result.collectColumns] }),
    }
  }

  async browserAgentDemo(
    request: BrowserAgentDemoRequest,
  ): Promise<BrowserAgentDemoResult> {
    this.assertOwner()
    if (request.action === 'start') {
      const result = await (this.browserAgent?.demoStart() ?? Promise.resolve({ ok: false, error: 'runtime unavailable' }))
      return {
        ok: result.ok === true,
        ...(result.error === undefined ? {} : { error: result.error }),
        snapshot: await this.browserSnapshotNow(),
      }
    }
    const stopped: { ok: boolean; steps?: readonly string[]; error?: string } = await (
      this.browserAgent?.demoStop() ?? Promise.resolve({ ok: false, error: 'runtime unavailable' })
    )
    return {
      ok: stopped.ok === true,
      ...(stopped.steps === undefined ? {} : { steps: [...stopped.steps] }),
      ...(stopped.error === undefined ? {} : { error: stopped.error }),
      snapshot: await this.browserSnapshotNow(),
    }
  }

  async browserAgentSetTabReadOnly(
    request: BrowserAgentSetTabReadOnlyRequest,
  ): Promise<BrowserAgentSetTabReadOnlyResult> {
    this.assertOwner()
    const result = this.browserAgent?.setTabReadOnly({
      tabId: request.tabId,
      readOnly: request.readOnly,
    })
    return {
      ok: result?.ok === true,
      ...(result?.error === undefined ? {} : { error: result.error }),
      snapshot: await this.browserSnapshotNow(),
    }
  }

}

function resolveCheckpointRoot(dshHome: string): string {
  const base = join(dshHome, 'profiles', 'desktop', 'plugin-data')
  const nextPkg = join(base, PACKAGE_NAME)
  const next = join(nextPkg, 'checkpoint')
  const prev = join(base, LEGACY_PACKAGE_NAME, 'checkpoint')
  if (!existsSync(next) && existsSync(prev)) {
    mkdirSync(nextPkg, { recursive: true })
    renameSync(prev, next)
    const prevPkg = join(base, LEGACY_PACKAGE_NAME)
    try {
      if (existsSync(prevPkg) && readdirSync(prevPkg).length === 0) rmdirSync(prevPkg)
    } catch {
      // Best-effort cleanup of the empty legacy package folder.
    }
  }
  return next
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    agentEnhancer: AgentEnhancerService
    /** Present when `@deepseek-ai/dsh-commands` is loaded in this profile. */
    commands: CompactCommandRuntime
  }
}

function sessionMoveRemoteCode(code: SessionMoveErrorCode): AuxiliaryErrorCode {
  switch (code) {
    case 'BUSY':
      return 'SESSION_BUSY'
    case 'OPEN':
      return 'SESSION_OPEN'
    case 'INVALID_ID':
    case 'SAME_WORKSPACE':
    case 'TARGET_MISSING':
    case 'COLLISION':
    case 'NOT_FOUND':
    case 'UNSUPPORTED':
    case 'FAILED':
      return 'SESSION_MOVE_FAILED'
    default: {
      const _exhaustive: never = code
      return _exhaustive
    }
  }
}

function fileEditRemoteError(error: unknown): RemoteError {
  if (error instanceof FileEditError) {
    return new RemoteError('agent-enhancer/failed', error.message, { code: error.code })
  }
  const detail = error instanceof Error ? error.message : String(error)
  return new RemoteError('agent-enhancer/failed', detail || 'File edit failed', {
    code: 'FILE_EDIT_FAILED',
  })
}

function extraFoldersRemoteError(error: unknown): RemoteError {
  if (error instanceof ExtraFoldersError) {
    return new RemoteError('agent-enhancer/failed', error.message, { code: error.code })
  }
  const detail = error instanceof Error ? error.message : String(error)
  return new RemoteError('agent-enhancer/failed', detail || 'Extra folders failed', {
    code: 'FILE_EDIT_FAILED',
  })
}

function instructionsSkillsRemoteError(error: unknown): RemoteError {
  if (error instanceof AuxiliaryError) {
    return new RemoteError('agent-enhancer/failed', error.message, { code: error.code })
  }
  const detail = error instanceof Error ? error.message : String(error)
  return new RemoteError('agent-enhancer/failed', detail || 'Instructions & skills failed', {
    code: 'FILE_EDIT_FAILED',
  })
}

function softService<T extends object>(
  ctx: Context,
  name: string,
  method: string,
): T | undefined {
  // Soft lookup: `ctx.<name>` / Reflect.get throws without an inject
  // declaration. Official adapters use `ctx.get(...)` for optional seams.
  try {
    const value = ctx.get(name) as unknown
    if (typeof value !== 'object' || value === null) return undefined
    if (typeof Reflect.get(value, method) !== 'function') return undefined
    return value as T
  } catch {
    return undefined
  }
}

function credentialsOf(ctx: Context): CredentialsResolver | undefined {
  return softService<CredentialsResolver>(ctx, 'credentials', 'resolve')
}

function deepSeekAccountOf(ctx: Context): DeepSeekAccountBalance | undefined {
  return softService<DeepSeekAccountBalance>(ctx, 'deepseekAccount', 'getBalance')
}

function accountClientMetadata(locale?: string): AccountClientMetadata {
  return {
    version: PACKAGE_VERSION,
    locale: locale !== undefined && locale.trim() !== '' ? locale.trim() : 'zh-CN',
    timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
  }
}

function readSettings(config: Config): EnhancerSettings {
  return resolveSettings({
    historyEnabled: config.historyEnabled.get(),
    optimizeEnabled: config.optimizeEnabled.get(),
    predictEnabled: config.predictEnabled.get(),
    quoteEnabled: config.quoteEnabled.get(),
    rollbackEnabled: config.rollbackEnabled.get(),
    contextInspectEnabled: config.contextInspectEnabled.get(),
    usageEnabled: config.usageEnabled.get(),
    sessionDeleteEnabled: config.sessionDeleteEnabled.get(),
    sessionMoveEnabled: config.sessionMoveEnabled.get(),
    fileEditEnabled: config.fileEditEnabled.get(),
    softPauseEnabled: config.softPauseEnabled.get(),
    runAlertsEnabled: config.runAlertsEnabled.get(),
    runAlertsLevel: resolveRunAlertsLevel(config.runAlertsLevel.get()),
    browserAgentEnabled: config.browserAgentEnabled.get(),
    browserAgentBrowser: hostBrowserPreference(config.browserAgentBrowser.get()),
    browserAgentDebugTools: config.browserAgentDebugTools.get(),
    browserAgentDemonstrate: config.browserAgentDemonstrate.get(),
    browserAgentCollect: config.browserAgentCollect.get(),
    browserAgentCollectDefaultPages: config.browserAgentCollectDefaultPages.get(),
    browserAgentCollectDefaultItems: config.browserAgentCollectDefaultItems.get(),
    browserAgentCollectMaxPages: config.browserAgentCollectMaxPages.get(),
    browserAgentCollectMaxItems: config.browserAgentCollectMaxItems.get(),
    browserAgentCollectMaxFields: config.browserAgentCollectMaxFields.get(),
    browserAgentCollectEvidence: config.browserAgentCollectEvidence.get(),
    browserAgentHeadless: config.browserAgentHeadless.get(),
    browserAgentIdleClose: resolveBrowserAgentIdleClose(config.browserAgentIdleClose.get()),
    browserAgentUnattendedMinutes: config.browserAgentUnattendedMinutes.get(),
    browserAgentUnattendedActions: config.browserAgentUnattendedActions.get(),
    webChatBridgeEnabled: config.webChatBridgeEnabled.get(),
    remoteControlEnabled: config.remoteControlEnabled.get(),
    clearApprovalEnabled: config.clearApprovalEnabled.get(),
    remoteWeixinEnabled: config.remoteWeixinEnabled.get(),
    remoteTelegramEnabled: config.remoteTelegramEnabled.get(),
    remoteFeishuEnabled: config.remoteFeishuEnabled.get(),
    instructionsSkillsEnabled: config.instructionsSkillsEnabled.get(),
    optimizeProvider: config.optimizeProvider.get(),
    optimizeModel: config.optimizeModel.get(),
    optimizeReasoningEffort: config.optimizeReasoningEffort.get(),
    predictProvider: config.predictProvider.get(),
    predictModel: config.predictModel.get(),
    predictReasoningEffort: config.predictReasoningEffort.get(),
    compactProvider: config.compactProvider.get(),
    compactModel: config.compactModel.get(),
    compactReasoningEffort: config.compactReasoningEffort.get(),
    autoClassifierEnabled: config.autoClassifierEnabled.get(),
    autoInstantProvider: config.autoInstantProvider.get(),
    autoInstantModel: config.autoInstantModel.get(),
    autoInstantReasoningEffort: config.autoInstantReasoningEffort.get(),
    autoThinkingProvider: config.autoThinkingProvider.get(),
    autoThinkingModel: config.autoThinkingModel.get(),
    autoThinkingReasoningEffort: config.autoThinkingReasoningEffort.get(),
    autoProProvider: config.autoProProvider.get(),
    autoProModel: config.autoProModel.get(),
    autoProReasoningEffort: config.autoProReasoningEffort.get(),
    autoClassifierProvider: config.autoClassifierProvider.get(),
    autoClassifierModel: config.autoClassifierModel.get(),
    autoClassifierReasoningEffort: config.autoClassifierReasoningEffort.get(),
  })
}

function remoteChannelFlags(settings: EnhancerSettings) {
  return {
    weixin: settings.remoteWeixinEnabled,
    telegram: settings.remoteTelegramEnabled,
    feishu: settings.remoteFeishuEnabled,
  }
}

export function apply(ctx: Context, config: Config): void {
  const settings = () => readSettings(config)
  const models = new AuxiliaryModels(ctx, settings)
  installAutoSessionRoute(ctx, { settings })
  const storageRoot = resolveCheckpointRoot(process.env.DSH_HOME ?? join(homedir(), '.dsh'))
  const pluginDataPackageRoot = join(storageRoot, '..')
  const usage = new UsageLedger(join(storageRoot, '..', 'usage'), message => {
    ctx.logger.warn(message)
  })
  const balancesFacade = (() => {
    let locale = 'zh-CN'
    const cache = new ProviderBalancesCache(
      DEFAULT_BALANCE_REFRESH_MS,
      async () => loadProviderBalances({
        credentials: credentialsOf(ctx),
        account: deepSeekAccountOf(ctx),
        client: accountClientMetadata(locale),
      }),
    )
    return {
      async get(force = false, nextLocale?: string): Promise<ProviderBalances> {
        if (nextLocale !== undefined && nextLocale.trim() !== '') locale = nextLocale.trim()
        try {
          return await cache.get(force)
        } catch (error) {
          ctx.logger.warn(`agent-enhancer: provider balances failed: ${String(error)}`)
          return {
            account: { source: 'account', status: 'unavailable' },
            apiKey: { source: 'api-key', status: 'unavailable' },
          }
        }
      },
    }
  })()
  installUsageObserver(ctx, usage)
  const store = new CheckpointStore(storageRoot)
  const cutStore = new SessionCutStore(join(storageRoot, 'cuts'))
  const cutCache = new Map<SessionId, SessionCut | null>()
  const sessionCleanup = new SessionCleanupRegistry()
  sessionCleanup.register(createCheckpointCleaner({ store, cutStore, storageRoot }))
  sessionCleanup.register(createContextExcludeCleaner(join(storageRoot, '..')))
  sessionCleanup.register(createSessionMoveBackupCleaner(join(storageRoot, '..')))
  const extraFoldersStore = createExtraFoldersStore(join(storageRoot, '..', 'extra-folders'))
  const softPauseGate = new SoftPauseGate()
  const browserAgentProfileDir = defaultBrowserAgentProfileDir(pluginDataPackageRoot)
  // Cordis volatile updates: apply()'s `config` getters can lag. Keep a live
  // mirror from resolvedConfig (never re-read stale apply config after next()).
  const browserAgentLive = {
    enabled: settings().browserAgentEnabled,
    browser: settings().browserAgentBrowser,
    demonstrate: settings().browserAgentDemonstrate,
    collect: settings().browserAgentCollect,
    collectLimits: collectLimitsOf(settings()),
    collectEvidence: settings().browserAgentCollectEvidence,
    headless: settings().browserAgentHeadless,
  }
  let pushCollectEvidence: ((input: {
    readonly sessionId: string
    readonly url: string
    readonly title: string
    readonly stopReason: string
    readonly rows: number
    readonly pages: number
    readonly failedPages?: number
    readonly recipe?: string
    readonly error?: string
    readonly image?: { readonly mime: string; readonly base64: string }
  }) => number) | null = null
  const browserAgent = installBrowserAgent(ctx, {
    enabled: () => browserAgentLive.enabled,
    browserPreference: () => browserAgentLive.browser,
    debugTools: () => settings().browserAgentDebugTools,
    demonstrate: () => settings().browserAgentDemonstrate,
    collect: () => browserAgentLive.collect,
    collectLimits: () => browserAgentLive.collectLimits,
    headless: () => browserAgentLive.headless,
    onCollectEvidence: input => pushCollectEvidence?.(input) ?? 0,
    idleClose: () => settings().browserAgentIdleClose,
    unattended: () => ({
      minutes: settings().browserAgentUnattendedMinutes,
      actions: settings().browserAgentUnattendedActions,
    }),
    recipes: new DemoRecipeStore(join(pluginDataPackageRoot, 'demo-recipes.json')),
    collectRecipes: new CollectRecipeStore(join(pluginDataPackageRoot, 'collect-recipes.json')),
    profileRoot: pluginDataPackageRoot,
    softPause: softPauseGate,
    softPauseEnabled: () => settings().softPauseEnabled,
    onBrowserMutation: info => {
      try {
        ctx.emit('agent-enhancer/browser-agent/mutation' as never, info as never)
      } catch {
        // Optional event for skills / future checkpoint tips.
      }
    },
  })
  sessionCleanup.register({
    id: 'browser-agent',
    label: 'Browser agent session memory',
    async purge(sessionId) {
      browserAgent.approval.clearSession(sessionId)
      browserAgent.human.clearSession(sessionId)
      browserAgent.sessions.clearSession(sessionId)
      softPauseGate.release(sessionId)
    },
  })

  // Clear approval owns the desktop card when on; remote's host-bridge must
  // stay quiet so IM pushes go through offerClearApproval instead of a second hold.
  const clearApprovalLive = { enabled: settings().clearApprovalEnabled }
  let clearApprovalBridge: ClearApprovalBridge | null = null

  // Remote channels (WeChat + Telegram). One hub is created per plugin load and
  // only started while the feature toggle is on; the service sees null until
  // then so settings can render "not enabled" without touching any platform.
  const remoteControlLive = { enabled: settings().remoteControlEnabled }
  const pendingDesktopNotifyStore = new PendingDesktopNotifyStore()
  const remoteHub = new RemoteHub({
    ctx,
    rootDir: join(pluginDataPackageRoot, 'remote'),
    // Same pause as the desktop control: hold the next model call, let tools finish.
    setPaused: async (sessionId, paused) => {
      if (!settings().softPauseEnabled) return
      if (paused) softPauseGate.engage(sessionId)
      else softPauseGate.release(sessionId)
    },
    onError: error => {
      const detail = error instanceof Error ? error.message : String(error)
      ctx.logger.warn(`agent-enhancer: remote control: ${detail}`)
    },
    desktopNotify: input => {
      void queueDesktopNotifyIfUnshown(input, pendingDesktopNotifyStore).catch(() => {})
    },
    suppressHostApprovalHold: () => clearApprovalLive.enabled,
  })
  let remoteRunning = false
  pushCollectEvidence = input => {
    if (!remoteControlLive.enabled || !browserAgentLive.collectEvidence) return 0
    return remoteHub.pushCollectEvidence(input)
  }
  const syncRemoteControl = async (enabled: boolean): Promise<void> => {
    remoteControlLive.enabled = enabled
    if (enabled === remoteRunning) return
    remoteRunning = enabled
    try {
      if (enabled) await remoteHub.start()
      else remoteHub.stop()
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      ctx.logger.warn(`agent-enhancer: remote control start failed: ${detail}`)
    }
  }
  remoteHub.applyChannelSettings(remoteChannelFlags(settings()))
  void syncRemoteControl(settings().remoteControlEnabled)
  sessionCleanup.register({
    id: 'remote-control',
    label: 'Remote control focus',
    async purge(sessionId) {
      remoteHub.forgetSession(sessionId)
    },
  })

  clearApprovalBridge = installClearApprovalBridge(ctx, {
    enabled: () => clearApprovalLive.enabled,
    locale: () => 'zh',
    offerRemote: (sessionId, prompt) => {
      if (!remoteControlLive.enabled) return null
      return remoteHub.offerClearApproval(sessionId, prompt)
    },
    onDecided: ({ sessionId, decision }) => {
      if (!remoteControlLive.enabled) return
      remoteHub.notifyClearApprovalDecided(sessionId, decision)
    },
  })
  sessionCleanup.register({
    id: 'clear-approval-grants',
    label: 'Clear approval session grants',
    async purge(sessionId) {
      clearApprovalBridge?.grants.revoke(sessionId)
    },
  })
  const toolAliveInstall = installToolAlive(ctx)
  sessionCleanup.register({
    id: 'tool-alive',
    label: 'Tool-alive running entries',
    async purge(sessionId) {
      toolAliveInstall.tracker.clearSession(sessionId)
    },
  })
  const toastQuestionBridge = installToastQuestionBridge(ctx)
  const focusSessionStore = new FocusSessionStore()
  ctx.effect(() => installSessionDeletedCleanup(ctx, sessionCleanup))

  new AgentEnhancerService(ctx, models, {
      async summarize(range) {
        const stored = await usage.listCalls()
        let history: UsageCall[] = []
        try {
          const store = ctx.get('sessions') as unknown as SessionStore
          history = sessionUsageFromSessions(store.list())
        } catch {
          history = []
        }
        // Models cards own live balance; bill keeps estimate only.
        return summarizeUsage(mergeUsageCalls(stored, history), range, Date.now())
      },
    },
    balancesFacade,
    sessionCleanup,
    extraFoldersStore,
    softPauseGate,
    () => settings().softPauseEnabled,
    pluginDataPackageRoot,
    browserAgent,
    () => ({
      enabled: browserAgentLive.enabled,
      browser: browserAgentLive.browser,
      demonstrate: browserAgentLive.demonstrate,
      collect: browserAgentLive.collect,
    }),
    browser => {
      // Preference only — do not refresh/remount here. launchDedicated hard-resets.
      browserAgentLive.browser = hostBrowserPreference(browser)
    },
    browserAgentProfileDir,
    () => (remoteControlLive.enabled ? remoteHub : null),
    () => clearApprovalBridge?.gate ?? null,
    () => clearApprovalLive.enabled,
    () => toastQuestionBridge.hub,
    focusSessionStore,
    () => toolAliveInstall.tracker,
    pendingDesktopNotifyStore,
  )
  ctx.effect(() => {
    const syncLive = (cfg: Config): void => {
      const prevBrowser = browserAgentLive.browser
      const prevHeadless = browserAgentLive.headless
      browserAgentLive.enabled = cfg.browserAgentEnabled.get()
      browserAgentLive.browser = hostBrowserPreference(cfg.browserAgentBrowser.get())
      browserAgentLive.demonstrate = cfg.browserAgentDemonstrate.get()
      browserAgentLive.collect = cfg.browserAgentCollect.get()
      browserAgentLive.collectLimits = collectLimitsOf(readSettings(cfg))
      browserAgentLive.collectEvidence = cfg.browserAgentCollectEvidence.get()
      browserAgentLive.headless = cfg.browserAgentHeadless.get()
      clearApprovalLive.enabled = cfg.clearApprovalEnabled.get()
      remoteHub.applyChannelSettings(remoteChannelFlags(readSettings(cfg)))
      void syncRemoteControl(cfg.remoteControlEnabled.get())
      // Always refresh: heals missing browser_* tools after live pack reload /
      // async teardown races. Idempotent when already mounted.
      browserAgent.refresh()
      if (
        browserAgentLive.enabled
        && (prevBrowser !== browserAgentLive.browser || prevHeadless !== browserAgentLive.headless)
        && browserAgent.driverStatus()?.ready === true
      ) {
        // Cordis Settings browser / headless switch while running: hard-align without Launch.
        void browserAgent.alignToPreference().catch(error => {
          const detail = error instanceof Error ? error.message : String(error)
          ctx.logger.warn(`agent-enhancer: browser preference align after settings failed: ${detail}`)
        })
      }
    }
    const unsubscribe = ctx.on('internal/update', (resolvedConfig, next) => {
      syncLive(resolvedConfig as Config)
      return next()
    })
    // Schema `.volatile()` fields update their refs in place and emit only
    // `loader/volatile-update` (not `internal/update`) on the owning fiber.
    // Settings toggles like browserAgentEnabled must remount tools live.
    const unsubscribeVolatile = (ctx as unknown as {
      on(name: string, listener: (paths: readonly (readonly string[])[]) => void): () => void
    }).on('loader/volatile-update', () => {
      syncLive(config)
    })
    return async () => {
      unsubscribeVolatile()
      unsubscribe()
      clearApprovalBridge?.dispose()
      clearApprovalBridge = null
      toolAliveInstall.dispose()
      toastQuestionBridge.dispose()
      await browserAgent.dispose()
      remoteHub.stop()
    }
  })
  installSoftPause(ctx, {
    gate: softPauseGate,
    enabled: () => settings().softPauseEnabled,
  })
  ctx.effect(() => ctx.typert.register(hostContribution))
  // Monaco is optional — never let route install throw and tear down this fiber
  // (that makes settings mutate report "Plugin entry is no longer configurable").
  try {
    installMonacoRoute(ctx)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    ctx.logger.warn(`agent-enhancer: Monaco route install failed: ${detail}`)
  }

  const sessions = new DshCheckpointSessions(ctx)
  let rollbackEnabled = config.rollbackEnabled.get()
  const captures = new DshCheckpointCaptureSwitch(ctx, { store, pluginVersion: PACKAGE_VERSION })
  const rollback = new CheckpointRollbackService({
    store,
    storageRoot,
    pluginVersion: PACKAGE_VERSION,
    resolveSession: sessions.resolveSession,
    isEnabled: () => rollbackEnabled,
    awaitCaptures: () => captures.awaitPending(),
    cutStore,
    cutCache,
  })
  applyCheckpointRollback(ctx, rollback)
  void rollback.recover().catch(() => {
    ctx.logger.warn('Checkpoint rollback recovery is still pending')
  })
  ctx.effect(() => installSessionCutFilter(ctx, { store: cutStore, cache: cutCache }))

  ctx.effect(() => {
    // Cordis 4.1: internal/update is (resolvedConfig, next); noSave moved to Fiber.update.
    const unsubscribe = ctx.on('internal/update', (resolvedConfig, next) => {
      rollbackEnabled = (resolvedConfig as Config).rollbackEnabled.get()
      captures.setEnabled(rollbackEnabled)
      return next()
    })
    captures.setEnabled(rollbackEnabled)
    return async () => {
      unsubscribe()
      rollbackEnabled = false
      await captures.close()
    }
  })
}

/** @deprecated Checkpoint invocations live on hostContribution; kept for test imports. */
export const checkpointHostContribution = {
  package: PACKAGE_NAME,
  face: 'host',
  schemas: [],
  model: { services: [], events: [], objects: [] },
  invocations: checkpointRemoteInfo.descriptors,
} as const

export class CheckpointRollbackRemoteService extends TypertRemoteService {
  constructor(ctx: Context, private readonly rollback: CheckpointRollbackService) {
    super(ctx, 'checkpointRollback')
  }

  async preview(request: CheckpointRollbackRequest, signal: AbortSignal) {
    this.assertOwner()
    try {
      return await this.rollback.preview(request, signal)
    } catch (error) {
      throw this.remoteError(error, signal)
    }
  }

  async execute(request: CheckpointRollbackRequest, signal: AbortSignal) {
    this.assertOwner()
    try {
      return await this.rollback.execute(request, signal)
    } catch (error) {
      throw this.remoteError(error, signal)
    }
  }

  async summaries(request: CheckpointSummariesRequest, signal: AbortSignal) {
    this.assertOwner()
    try {
      return await this.rollback.summaries(request, signal)
    } catch (error) {
      throw this.remoteError(error, signal)
    }
  }

  async getCut(request: CheckpointCutRequest, signal: AbortSignal) {
    this.assertOwner()
    try {
      return await this.rollback.getCut(request, signal)
    } catch (error) {
      throw this.remoteError(error, signal)
    }
  }

  private assertOwner(): void {
    if (this.ctx.invocation?.peer.principal.kind !== 'owner') {
      throw new RemoteError('agent-enhancer/forbidden', 'Only the desktop owner may use checkpoint rollback', {})
    }
  }

  private remoteError(error: unknown, signal: AbortSignal): unknown {
    if (signal.aborted) return error
    const code = error instanceof CheckpointRollbackError ? error.code : 'ROLLBACK_FAILED'
    return new RemoteError('agent-enhancer/rollback-failed', 'Checkpoint rollback request failed', { code })
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    checkpointRollback: CheckpointRollbackRemoteService
  }
}

export function applyCheckpointRollback(ctx: Context, rollback: CheckpointRollbackService): void {
  new CheckpointRollbackRemoteService(ctx, rollback)
  ctx.effect(() => async () => { await rollback.close() })
}
