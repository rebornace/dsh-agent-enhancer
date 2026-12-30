import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol/remote-info'
import type { TypertRemoteCodecSpec } from '@deepseek-ai/dsh-typert-protocol'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { z } from 'zod'
import type { AuxiliaryErrorCode } from '../errors.ts'
import type { WebChatImportErrorCode } from './web-chat-bridge/import-session.ts'
import type { CheckpointRollbackErrorCode } from './checkpoint/service.ts'
import { SKILL_INSTALL_STAGES } from './instructions-skills/install-progress.ts'
import { USAGE_RANGES, USAGE_SOURCES } from './usage/types.ts'

const sessionIdSchema = z.string().min(1).transform(value => value as SessionId)
const recentExchangeSchema = z.strictObject({
  turn: z.number().int().nonnegative(),
  prompt: z.string(),
  response: z.string(),
})
const optimizeReferenceSchema = z.strictObject({
  offset: z.number().int().nonnegative(),
  length: z.number().int().positive(),
  text: z.string().min(1),
})
const uiLocaleSchema = z.enum(['zh', 'en']).optional()
const optimizeRequestSchema = z.strictObject({
  operation: z.literal('optimize'),
  requestId: z.string(),
  sessionId: sessionIdSchema,
  source: z.string(),
  references: z.array(optimizeReferenceSchema),
  context: z.array(recentExchangeSchema),
  uiLocale: uiLocaleSchema,
})
const predictRequestSchema = z.strictObject({
  operation: z.literal('predict'),
  requestId: z.string(),
  sessionId: sessionIdSchema,
  context: z.array(recentExchangeSchema),
  uiLocale: uiLocaleSchema,
})
export const auxiliaryRequestSchema = z.discriminatedUnion('operation', [
  optimizeRequestSchema,
  predictRequestSchema,
])
export const rpcPayloadSchema = z.strictObject({
  method: z.literal('generate'),
  data: auxiliaryRequestSchema,
})
export type RpcPayload = z.infer<typeof rpcPayloadSchema>

const auxiliaryResultSchema = z.strictObject({
  requestId: z.string(),
  text: z.string(),
  route: z.strictObject({ provider: z.string(), model: z.string() }),
  segments: z.array(z.string()).optional(),
})

function codec(typeSymbol: string, schema: z.ZodType): TypertRemoteCodecSpec {
  return { mode: 'strict', typeSymbol, create: () => schema }
}

const payloadCodec = codec('dsh-agent-enhancer#RpcPayload', rpcPayloadSchema)
const resultCodec = codec(
  'dsh-agent-enhancer#AuxiliaryResult|null',
  z.union([auxiliaryResultSchema, z.null()]),
)

// Match Desktop session/modelCatalog wire shape: non-strict objects so adapter
// metadata extras do not fail Host result validation.
const modelReasoningEffortSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
})
const modelReasoningSchema = z.object({
  efforts: z.array(modelReasoningEffortSchema),
  defaultEffort: z.string().optional(),
})
const modelCatalogModelSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  reasoning: modelReasoningSchema.optional(),
})
const modelProviderGroupSchema = z.object({
  id: z.string(),
  name: z.string(),
  models: z.array(modelCatalogModelSchema),
})
const modelCatalogFailureSchema = z.object({
  id: z.string(),
  name: z.string(),
  message: z.string(),
})
export const modelCatalogSchema = z.object({
  default: z.object({
    provider: z.string(),
    model: z.string(),
    reasoningEffort: z.string().optional(),
  }),
  routableProviders: z.array(z.string()),
  groups: z.array(modelProviderGroupSchema),
  failures: z.array(modelCatalogFailureSchema),
})
export type ModelCatalogPayload = z.infer<typeof modelCatalogSchema>
const catalogCodec = codec('dsh-agent-enhancer#ModelCatalog', modelCatalogSchema)

const contextInspectCategorySchema = z.enum(['system', 'tools', 'messages'])
export const contextInspectRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  category: contextInspectCategorySchema,
})
const contextInspectKindSchema = z.enum([
  'system', 'tools', 'user', 'inject', 'assistant', 'tool', 'developer',
])
const contextInspectItemSchema = z.strictObject({
  id: z.string(),
  title: z.string(),
  detail: z.string(),
  body: z.string(),
  tokens: z.number().int().nonnegative(),
  kind: contextInspectKindSchema,
  replaced: z.boolean(),
  checkpoint: z.boolean().optional(),
})
const contextInspectPressureSchema = z.strictObject({
  projectedTokens: z.number().int().nonnegative().optional(),
  contextWindow: z.number().int().positive().optional(),
})
const contextInspectEventKindSchema = z.enum(['compact', 'prune', 'replace'])
const contextInspectEventMarkSchema = z.strictObject({
  id: z.string(),
  kind: contextInspectEventKindSchema,
  seq: z.number().int().nonnegative(),
  shadowed: z.number().int().nonnegative(),
  title: z.string(),
})
const contextInspectOverviewSchema = z.strictObject({
  percent: z.number().int().nonnegative().max(100).optional(),
  usedTokens: z.number().int().nonnegative().optional(),
  contextWindow: z.number().int().positive().optional(),
  systemTokens: z.number().int().nonnegative(),
  toolsTokens: z.number().int().nonnegative(),
  messageTokens: z.number().int().nonnegative(),
  messageCount: z.number().int().nonnegative(),
  largestItemTokens: z.number().int().nonnegative(),
  compactableCount: z.number().int().nonnegative(),
  compactableTokens: z.number().int().nonnegative(),
  summaryTokens: z.number().int().nonnegative(),
  userTokens: z.number().int().nonnegative(),
  injectTokens: z.number().int().nonnegative(),
  assistantTokens: z.number().int().nonnegative(),
  toolResultTokens: z.number().int().nonnegative(),
  developerTokens: z.number().int().nonnegative(),
  topMessages: z.array(contextInspectItemSchema),
  compaction: z.strictObject({
    summarySeq: z.number().int().nonnegative(),
    items: z.number().int().nonnegative(),
    tokens: z.number().int().nonnegative(),
  }).optional(),
})
const contextInspectResultSchema = z.strictObject({
  sessionId: sessionIdSchema,
  category: contextInspectCategorySchema,
  totalTokens: z.number().int().nonnegative(),
  approximate: z.literal(true),
  items: z.array(contextInspectItemSchema),
  pressure: contextInspectPressureSchema,
  events: z.array(contextInspectEventMarkSchema),
  overview: contextInspectOverviewSchema.optional(),
})
const contextInspectRequestCodec = codec('dsh-agent-enhancer#ContextInspectRequest', contextInspectRequestSchema)
const contextInspectResultCodec = codec('dsh-agent-enhancer#ContextInspectResult', contextInspectResultSchema)

export const contextCompactRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
})
const contextCompactResultSchema = z.strictObject({
  sessionId: sessionIdSchema,
  status: z.enum(['compacted', 'noop']),
  shadowedCount: z.number().int().nonnegative(),
  shadowedTokens: z.number().int().nonnegative(),
})
const contextCompactSummaryRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
})
const contextCompactSummaryResultSchema = z.strictObject({
  sessionId: sessionIdSchema,
  summarySeq: z.number().int().nonnegative(),
  markdown: z.string().min(1),
})
const contextCompactRequestCodec = codec('dsh-agent-enhancer#ContextCompactRequest', contextCompactRequestSchema)
const contextCompactSummaryRequestCodec = codec('dsh-agent-enhancer#ContextCompactSummaryRequest', contextCompactSummaryRequestSchema)
const contextCompactSummaryResultCodec = codec('dsh-agent-enhancer#ContextCompactSummaryResult', contextCompactSummaryResultSchema)
const contextCompactResultCodec = codec('dsh-agent-enhancer#ContextCompactResult', contextCompactResultSchema)

export const deleteSessionRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
})
const deleteSessionCleanerReportSchema = z.strictObject({
  id: z.string(),
  label: z.string(),
  ok: z.boolean(),
  detail: z.string().optional(),
})
export const deleteSessionResultSchema = z.strictObject({
  ok: z.literal(true),
  sessionId: sessionIdSchema,
  unloaded: z.boolean(),
  hidden: z.boolean(),
  live: z.boolean(),
  removedPaths: z.array(z.string()),
  registry: z.strictObject({
    workspaces: z.array(z.string()),
    archived: z.boolean(),
    pinned: z.boolean(),
  }),
  pluginCleaners: z.array(deleteSessionCleanerReportSchema),
  detail: z.string(),
})
const deleteSessionRequestCodec = codec('dsh-agent-enhancer#DeleteSessionRequest', deleteSessionRequestSchema)
const deleteSessionResultCodec = codec('dsh-agent-enhancer#DeleteSessionResult', deleteSessionResultSchema)

export const listSessionMoveTargetsRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
})
export const listSessionMoveTargetsResultSchema = z.strictObject({
  items: z.array(z.strictObject({
    id: z.string(),
    title: z.string(),
    cwd: z.string(),
    sessionCount: z.number().int().nonnegative(),
    current: z.boolean(),
  })),
  sourceWorkspaceId: z.string().nullable(),
  sourceCwd: z.string().nullable(),
})
export const moveSessionRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  targetWorkspaceId: z.string().min(1),
})
export const moveSessionResultSchema = z.strictObject({
  ok: z.literal(true),
  sessionId: sessionIdSchema,
  sourceWorkspaceId: z.string().nullable(),
  targetWorkspaceId: z.string(),
  sourceCwd: z.string().nullable(),
  targetCwd: z.string(),
  membershipOnly: z.boolean(),
  unloaded: z.boolean(),
  detail: z.string(),
})
const listSessionMoveTargetsRequestCodec = codec(
  'dsh-agent-enhancer#ListSessionMoveTargetsRequest',
  listSessionMoveTargetsRequestSchema,
)
const listSessionMoveTargetsResultCodec = codec(
  'dsh-agent-enhancer#ListSessionMoveTargetsResult',
  listSessionMoveTargetsResultSchema,
)
const moveSessionRequestCodec = codec('dsh-agent-enhancer#MoveSessionRequest', moveSessionRequestSchema)
const moveSessionResultCodec = codec('dsh-agent-enhancer#MoveSessionResult', moveSessionResultSchema)

const webChatTurnSchema = z.strictObject({
  role: z.enum(['user', 'assistant']),
  text: z.string(),
})
const webChatSearchResultSchema = z.strictObject({
  url: z.string(),
  title: z.string().nullable().optional(),
  snippet: z.string().nullable().optional(),
  published_at: z.string().nullable().optional(),
})
const webChatFragmentSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('REQUEST'), content: z.string() }),
  z.strictObject({ type: z.literal('RESPONSE'), content: z.string() }),
  z.strictObject({
    type: z.literal('THINK'),
    content: z.string(),
    elapsed_secs: z.number().nonnegative().nullable().optional(),
  }),
  z.strictObject({ type: z.literal('TEMPLATE_RESPONSE'), content: z.string() }),
  z.strictObject({
    type: z.literal('TOOL_SEARCH'),
    queries: z.array(z.string()),
    results: z.array(webChatSearchResultSchema),
    status: z.string().optional(),
    stage_id: z.number().int().nullable().optional(),
  }),
  z.strictObject({
    type: z.literal('TOOL_OPEN'),
    status: z.string(),
    url: z.string().nullable(),
    title: z.string().nullable().optional(),
    stage_id: z.number().int().nullable().optional(),
  }),
  z.strictObject({
    type: z.literal('READ_LINK'),
    results: z.array(z.strictObject({
      url: z.string().nullable().optional(),
      title: z.string().nullable().optional(),
    })),
  }),
])
const webChatRichMessageSchema = z.strictObject({
  id: z.number().int(),
  parent_id: z.number().int().nullable(),
  role: z.enum(['USER', 'ASSISTANT']),
  status: z.string(),
  inserted_at: z.string().optional(),
  fragments: z.array(webChatFragmentSchema),
})
export const webChatTranscriptSchema = z.strictObject({
  title: z.string(),
  partial: z.boolean(),
  turns: z.array(webChatTurnSchema).min(1),
  /** Share / history_messages tree for Session seed fidelity (optional for DOM capture). */
  messages: z.array(webChatRichMessageSchema).optional(),
  currentMessageId: z.number().int().nullable().optional(),
  source: z.strictObject({
    kind: z.enum(['rendered-capture', 'official-export', 'share-link', 'account-history']),
    url: z.string().optional(),
    chatSessionId: z.string().optional(),
    capturedAt: z.string(),
    filename: z.string().optional(),
  }),
})
export const listWebChatWorkspacesRequestSchema = z.strictObject({})
export const listWebChatWorkspacesResultSchema = z.strictObject({
  items: z.array(z.strictObject({
    id: z.string(),
    title: z.string(),
    cwd: z.string(),
  })),
})
export const createWebChatWorkspaceRequestSchema = z.strictObject({})
export const createWebChatWorkspaceResultSchema = z.strictObject({
  cancelled: z.boolean(),
  workspace: z.strictObject({
    id: z.string(),
    title: z.string(),
    cwd: z.string(),
  }).nullable(),
})
export const importWebChatHistoryRequestSchema = z.strictObject({
  workspaceId: z.string().min(1),
  transcript: webChatTranscriptSchema,
})
export const importWebChatHistoryResultSchema = z.strictObject({
  sessionId: sessionIdSchema,
})
export const parseWebChatExportRequestSchema = z.strictObject({
  filename: z.string().min(1),
  bytesBase64: z.string().min(1),
})
export const webChatExportCatalogItemSchema = z.strictObject({
  id: z.string().min(1),
  title: z.string(),
  turnCount: z.number().int().nonnegative(),
  preview: z.string(),
  transcript: webChatTranscriptSchema.optional(),
})
export const parseWebChatExportResultSchema = z.strictObject({
  items: z.array(webChatExportCatalogItemSchema).min(1),
  truncated: z.boolean(),
})
export const resolveWebChatShareLinkRequestSchema = z.strictObject({
  shareUrl: z.string().min(1),
  /** Optional guest-fetched JSON string; when set, Host skips network fetch. */
  payloadJson: z.string().optional(),
})
export const resolveWebChatShareLinkResultSchema = z.strictObject({
  transcript: webChatTranscriptSchema,
})
const listWebChatWorkspacesRequestCodec = codec(
  'dsh-agent-enhancer#ListWebChatWorkspacesRequest',
  listWebChatWorkspacesRequestSchema,
)
const listWebChatWorkspacesResultCodec = codec(
  'dsh-agent-enhancer#ListWebChatWorkspacesResult',
  listWebChatWorkspacesResultSchema,
)
const createWebChatWorkspaceRequestCodec = codec(
  'dsh-agent-enhancer#CreateWebChatWorkspaceRequest',
  createWebChatWorkspaceRequestSchema,
)
const createWebChatWorkspaceResultCodec = codec(
  'dsh-agent-enhancer#CreateWebChatWorkspaceResult',
  createWebChatWorkspaceResultSchema,
)
const importWebChatHistoryRequestCodec = codec(
  'dsh-agent-enhancer#ImportWebChatHistoryRequest',
  importWebChatHistoryRequestSchema,
)
const importWebChatHistoryResultCodec = codec(
  'dsh-agent-enhancer#ImportWebChatHistoryResult',
  importWebChatHistoryResultSchema,
)
const parseWebChatExportRequestCodec = codec(
  'dsh-agent-enhancer#ParseWebChatExportRequest',
  parseWebChatExportRequestSchema,
)
const parseWebChatExportResultCodec = codec(
  'dsh-agent-enhancer#ParseWebChatExportResult',
  parseWebChatExportResultSchema,
)
const resolveWebChatShareLinkRequestCodec = codec(
  'dsh-agent-enhancer#ResolveWebChatShareLinkRequest',
  resolveWebChatShareLinkRequestSchema,
)
const resolveWebChatShareLinkResultCodec = codec(
  'dsh-agent-enhancer#ResolveWebChatShareLinkResult',
  resolveWebChatShareLinkResultSchema,
)

const webChatLoginSnapshotSchema = z.strictObject({
  version: z.literal(1),
  origin: z.string(),
  localStorage: z.record(z.string(), z.string()),
  cookie: z.string(),
  savedAt: z.string(),
})
export const loadWebChatLoginSnapshotRequestSchema = z.strictObject({})
export const loadWebChatLoginSnapshotResultSchema = z.strictObject({
  snapshot: webChatLoginSnapshotSchema.nullable(),
})
export const saveWebChatLoginSnapshotRequestSchema = z.strictObject({
  localStorage: z.record(z.string(), z.string()),
  cookie: z.string(),
  savedAt: z.string(),
})
export const saveWebChatLoginSnapshotResultSchema = z.strictObject({
  ok: z.literal(true),
})
export const clearWebChatLoginSnapshotRequestSchema = z.strictObject({})
export const clearWebChatLoginSnapshotResultSchema = z.strictObject({
  cleared: z.boolean(),
})
const loadWebChatLoginSnapshotRequestCodec = codec(
  'dsh-agent-enhancer#LoadWebChatLoginSnapshotRequest',
  loadWebChatLoginSnapshotRequestSchema,
)
const loadWebChatLoginSnapshotResultCodec = codec(
  'dsh-agent-enhancer#LoadWebChatLoginSnapshotResult',
  loadWebChatLoginSnapshotResultSchema,
)
const saveWebChatLoginSnapshotRequestCodec = codec(
  'dsh-agent-enhancer#SaveWebChatLoginSnapshotRequest',
  saveWebChatLoginSnapshotRequestSchema,
)
const saveWebChatLoginSnapshotResultCodec = codec(
  'dsh-agent-enhancer#SaveWebChatLoginSnapshotResult',
  saveWebChatLoginSnapshotResultSchema,
)
const clearWebChatLoginSnapshotRequestCodec = codec(
  'dsh-agent-enhancer#ClearWebChatLoginSnapshotRequest',
  clearWebChatLoginSnapshotRequestSchema,
)
const clearWebChatLoginSnapshotResultCodec = codec(
  'dsh-agent-enhancer#ClearWebChatLoginSnapshotResult',
  clearWebChatLoginSnapshotResultSchema,
)

export const readWorkspaceFileRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  path: z.string().min(1),
})
export const readWorkspaceFileResultSchema = z.strictObject({
  path: z.string(),
  absolutePath: z.string(),
  text: z.string(),
  bytes: z.number().int().nonnegative(),
  truncated: z.boolean(),
})
export const writeWorkspaceFileRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  path: z.string().min(1),
  content: z.string(),
})
export const writeWorkspaceFileResultSchema = z.strictObject({
  path: z.string(),
  absolutePath: z.string(),
  bytes: z.number().int().nonnegative(),
})
const readWorkspaceFileRequestCodec = codec(
  'dsh-agent-enhancer#ReadWorkspaceFileRequest',
  readWorkspaceFileRequestSchema,
)
const readWorkspaceFileResultCodec = codec(
  'dsh-agent-enhancer#ReadWorkspaceFileResult',
  readWorkspaceFileResultSchema,
)
const writeWorkspaceFileRequestCodec = codec(
  'dsh-agent-enhancer#WriteWorkspaceFileRequest',
  writeWorkspaceFileRequestSchema,
)
const writeWorkspaceFileResultCodec = codec(
  'dsh-agent-enhancer#WriteWorkspaceFileResult',
  writeWorkspaceFileResultSchema,
)

const extraFolderRootSchema = z.strictObject({
  path: z.string().min(1),
  title: z.string().min(1),
})
export const listExtraFoldersRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
})
export const listExtraFoldersResultSchema = z.strictObject({
  primaryCwd: z.string().min(1),
  primaryTitle: z.string().min(1),
  roots: z.array(extraFolderRootSchema),
})
export const addExtraFolderRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  path: z.string().min(1),
  title: z.string().min(1).optional(),
})
export const pickExtraFolderRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
})
export const pickExtraFolderResultSchema = z.strictObject({
  path: z.string().min(1).nullable(),
  primaryCwd: z.string().min(1),
  primaryTitle: z.string().min(1),
  roots: z.array(extraFolderRootSchema),
  added: z.boolean(),
})
export const removeExtraFolderRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  path: z.string().min(1),
})
export const listExtraFolderEntriesRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  rootPath: z.string().min(1),
  relativePath: z.string().optional(),
})
export const listExtraFolderEntriesResultSchema = z.strictObject({
  rootPath: z.string().min(1),
  relativePath: z.string(),
  entries: z.array(z.strictObject({
    name: z.string().min(1),
    path: z.string(),
    absolutePath: z.string().min(1),
    kind: z.enum(['directory', 'file']),
  })),
})
const listExtraFoldersRequestCodec = codec(
  'dsh-agent-enhancer#ListExtraFoldersRequest',
  listExtraFoldersRequestSchema,
)
const listExtraFoldersResultCodec = codec(
  'dsh-agent-enhancer#ListExtraFoldersResult',
  listExtraFoldersResultSchema,
)
const addExtraFolderRequestCodec = codec(
  'dsh-agent-enhancer#AddExtraFolderRequest',
  addExtraFolderRequestSchema,
)
const pickExtraFolderRequestCodec = codec(
  'dsh-agent-enhancer#PickExtraFolderRequest',
  pickExtraFolderRequestSchema,
)
const pickExtraFolderResultCodec = codec(
  'dsh-agent-enhancer#PickExtraFolderResult',
  pickExtraFolderResultSchema,
)
const removeExtraFolderRequestCodec = codec(
  'dsh-agent-enhancer#RemoveExtraFolderRequest',
  removeExtraFolderRequestSchema,
)
const listExtraFolderEntriesRequestCodec = codec(
  'dsh-agent-enhancer#ListExtraFolderEntriesRequest',
  listExtraFolderEntriesRequestSchema,
)
const listExtraFolderEntriesResultCodec = codec(
  'dsh-agent-enhancer#ListExtraFolderEntriesResult',
  listExtraFolderEntriesResultSchema,
)

const usageTokenFields = {
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  cacheReadTokens: z.number().int().nonnegative(),
  cacheWriteTokens: z.number().int().nonnegative(),
  reasoningTokens: z.number().int().nonnegative(),
}
const usageRangeSchema = z.enum(USAGE_RANGES)
const usageCallSchema = z.object({
  at: z.number().int().nonnegative(),
  source: z.enum(USAGE_SOURCES),
  provider: z.string(),
  model: z.string(),
  reasoningEffort: z.string(),
  ...usageTokenFields,
}).strict()
const usageModelLineSchema = z.object({
  provider: z.string(),
  model: z.string(),
  reasoningEffort: z.string(),
  calls: z.number().int().nonnegative(),
  ...usageTokenFields,
}).strict()
const usageSourceLineSchema = z.object({
  source: z.enum(USAGE_SOURCES),
  calls: z.number().int().nonnegative(),
  models: z.array(usageModelLineSchema),
  ...usageTokenFields,
}).strict()
const usageHeatCellSchema = z.object({
  key: z.string(),
  label: z.string(),
  at: z.number().int().nonnegative(),
  tokens: z.number().int().nonnegative(),
  calls: z.number().int().nonnegative(),
}).strict()
const usageHeatmapSchema = z.object({
  grain: z.enum(['hour', 'day']),
  cells: z.array(usageHeatCellSchema),
}).strict()
const usageMoneySchema = z.object({
  currency: z.literal('CNY'),
  estimatedCost: z.number().nonnegative(),
  pricedCalls: z.number().int().nonnegative(),
  unpricedCalls: z.number().int().nonnegative(),
}).strict()
const usageBalanceSchema = z.object({
  available: z.boolean(),
  currency: z.string(),
  total: z.string(),
  granted: z.string(),
  toppedUp: z.string(),
  checkedAt: z.number().int().nonnegative(),
  stale: z.boolean().optional(),
}).strict()
const usageBalanceStatusSchema = z.enum(['ready', 'no-key', 'unavailable'])
export const usageSummarySchema = z.object({
  range: usageRangeSchema,
  calls: z.number().int().nonnegative(),
  sources: z.array(usageSourceLineSchema),
  heatmap: usageHeatmapSchema,
  money: usageMoneySchema,
  balanceStatus: usageBalanceStatusSchema,
  balance: usageBalanceSchema.optional(),
  recent: z.array(usageCallSchema),
  ...usageTokenFields,
}).strict()
const providerBalanceStatusSchema = z.enum(['ready', 'no-key', 'signed-out', 'unavailable'])
const providerBalanceSnapshotSchema = z.object({
  source: z.enum(['account', 'api-key']),
  status: providerBalanceStatusSchema,
  balance: usageBalanceSchema.optional(),
}).strict()
export const providerBalancesSchema = z.object({
  account: providerBalanceSnapshotSchema,
  apiKey: providerBalanceSnapshotSchema,
}).strict()
export const providerBalancesRequestSchema = z.object({
  force: z.boolean().optional(),
  locale: z.string().optional(),
}).strict()
const usageRangeCodec = codec('dsh-agent-enhancer#UsageRange', usageRangeSchema)
const usageSummaryCodec = codec('dsh-agent-enhancer#UsageSummary', usageSummarySchema)
const providerBalancesCodec = codec('dsh-agent-enhancer#ProviderBalances', providerBalancesSchema)
const providerBalancesRequestCodec = codec(
  'dsh-agent-enhancer#ProviderBalancesRequest',
  providerBalancesRequestSchema,
)

export const softPauseSnapshotRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
})
export type SoftPauseSnapshotRequest = z.infer<typeof softPauseSnapshotRequestSchema>
export const softPauseSetRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  engaged: z.boolean(),
})
export type SoftPauseSetRequest = z.infer<typeof softPauseSetRequestSchema>
export const softPauseStateSchema = z.strictObject({
  sessionId: sessionIdSchema,
  engaged: z.boolean(),
  /** Live work anywhere in this session's tree — a subagent can outlive the turn. */
  treeRunning: z.boolean(),
})
export type SoftPauseState = z.infer<typeof softPauseStateSchema>
const softPauseSnapshotRequestCodec = codec(
  'dsh-agent-enhancer#SoftPauseSnapshotRequest',
  softPauseSnapshotRequestSchema,
)
const softPauseSetRequestCodec = codec(
  'dsh-agent-enhancer#SoftPauseSetRequest',
  softPauseSetRequestSchema,
)
const softPauseStateCodec = codec('dsh-agent-enhancer#SoftPauseState', softPauseStateSchema)

export const remoteChannelIdSchema = z.enum(['weixin', 'telegram', 'feishu'])
export type RemoteChannelIdWire = z.infer<typeof remoteChannelIdSchema>

export const remoteChannelDeviceSchema = z.strictObject({
  chatId: z.string().min(1),
  boundAt: z.number(),
})
export type RemoteChannelDeviceWire = z.infer<typeof remoteChannelDeviceSchema>

export const remoteChannelLoginSchema = z.strictObject({
  phase: z.enum(['idle', 'waiting', 'connected', 'failed']),
  /** Raw host status token; unknown values are passed through, never guessed. */
  status: z.string(),
  qrUrl: z.string().optional(),
  error: z.string().optional(),
})
export type RemoteChannelLoginWire = z.infer<typeof remoteChannelLoginSchema>

export const remoteChannelStatusSchema = z.strictObject({
  id: remoteChannelIdSchema,
  phase: z.enum(['off', 'unbound', 'running', 'failed']),
  login: remoteChannelLoginSchema,
  devices: z.array(remoteChannelDeviceSchema),
  handle: z.string().optional(),
  enabled: z.boolean().optional(),
  error: z.string().optional(),
})
export type RemoteChannelStatusWire = z.infer<typeof remoteChannelStatusSchema>

export const remoteStatusSchema = z.strictObject({
  phase: z.enum(['stopped', 'unbound', 'running', 'failed']),
  channels: z.array(remoteChannelStatusSchema),
  /** Sessions on the remote board; zero is valid. */
  tasks: z.number().int().nonnegative(),
  error: z.string().optional(),
})
export type RemoteStatusWire = z.infer<typeof remoteStatusSchema>

export const remoteStatusRequestSchema = z.strictObject({})
export const remoteLoginBeginRequestSchema = z.strictObject({})
export const remoteLoginBeginResultSchema = z.strictObject({
  ok: z.boolean(),
  ticket: z.string().optional(),
  /** Encode this URL into a QR code; opening it and scanning the page fails. */
  qrUrl: z.string().optional(),
  error: z.string().optional(),
})
export type RemoteLoginBeginResult = z.infer<typeof remoteLoginBeginResultSchema>
export const remoteLoginCancelRequestSchema = z.strictObject({})
export const remoteBindCodeRequestSchema = z.strictObject({
  channel: remoteChannelIdSchema,
})
export type RemoteBindCodeRequest = z.infer<typeof remoteBindCodeRequestSchema>
export const remoteBindCodeResultSchema = z.strictObject({
  ok: z.boolean(),
  code: z.string().regex(/^\d{6}$/).optional(),
  expiresAt: z.number().optional(),
  error: z.string().optional(),
})
export type RemoteBindCodeResult = z.infer<typeof remoteBindCodeResultSchema>
export const remoteRevokeRequestSchema = z.strictObject({
  channel: remoteChannelIdSchema.optional(),
  chatId: z.string().min(1).optional(),
})
export type RemoteRevokeRequest = z.infer<typeof remoteRevokeRequestSchema>
export const remoteRevokeResultSchema = z.strictObject({
  ok: z.boolean(),
  revoked: z.number().int().nonnegative(),
  error: z.string().optional(),
})
export const remoteLogoutRequestSchema = z.strictObject({
  channel: remoteChannelIdSchema.optional(),
})
export type RemoteLogoutRequest = z.infer<typeof remoteLogoutRequestSchema>
export const remoteTelegramConnectRequestSchema = z.strictObject({
  token: z.string().min(1).max(200),
})
export type RemoteTelegramConnectRequest = z.infer<typeof remoteTelegramConnectRequestSchema>
export const remoteTelegramConnectResultSchema = z.strictObject({
  ok: z.boolean(),
  username: z.string().optional(),
  error: z.string().optional(),
})
export type RemoteTelegramConnectResult = z.infer<typeof remoteTelegramConnectResultSchema>
export const remoteSetChannelEnabledRequestSchema = z.strictObject({
  channel: remoteChannelIdSchema,
  enabled: z.boolean(),
})
export type RemoteSetChannelEnabledRequest = z.infer<typeof remoteSetChannelEnabledRequestSchema>
export const remoteSetChannelEnabledResultSchema = z.strictObject({
  ok: z.boolean(),
  error: z.string().optional(),
})
export type RemoteSetChannelEnabledResult = z.infer<typeof remoteSetChannelEnabledResultSchema>
export const remoteFeishuConnectRequestSchema = z.strictObject({
  appId: z.string().min(1).max(100),
  appSecret: z.string().min(1).max(200),
})
export type RemoteFeishuConnectRequest = z.infer<typeof remoteFeishuConnectRequestSchema>
export const remoteFeishuConnectResultSchema = z.strictObject({
  ok: z.boolean(),
  name: z.string().optional(),
  error: z.string().optional(),
})
export type RemoteFeishuConnectResult = z.infer<typeof remoteFeishuConnectResultSchema>
export const remoteOkResultSchema = z.strictObject({
  ok: z.literal(true),
})

const remoteStatusRequestCodec = codec('dsh-agent-enhancer#RemoteStatusRequest', remoteStatusRequestSchema)
const remoteStatusResultCodec = codec('dsh-agent-enhancer#RemoteStatusResult', remoteStatusSchema)
const remoteLoginBeginRequestCodec = codec(
  'dsh-agent-enhancer#RemoteLoginBeginRequest',
  remoteLoginBeginRequestSchema,
)
const remoteLoginBeginResultCodec = codec(
  'dsh-agent-enhancer#RemoteLoginBeginResult',
  remoteLoginBeginResultSchema,
)
const remoteLoginCancelRequestCodec = codec(
  'dsh-agent-enhancer#RemoteLoginCancelRequest',
  remoteLoginCancelRequestSchema,
)
const remoteBindCodeRequestCodec = codec('dsh-agent-enhancer#RemoteBindCodeRequest', remoteBindCodeRequestSchema)
const remoteBindCodeResultCodec = codec('dsh-agent-enhancer#RemoteBindCodeResult', remoteBindCodeResultSchema)
const remoteRevokeRequestCodec = codec('dsh-agent-enhancer#RemoteRevokeRequest', remoteRevokeRequestSchema)
const remoteRevokeResultCodec = codec('dsh-agent-enhancer#RemoteRevokeResult', remoteRevokeResultSchema)
const remoteLogoutRequestCodec = codec('dsh-agent-enhancer#RemoteLogoutRequest', remoteLogoutRequestSchema)
const remoteTelegramConnectRequestCodec = codec(
  'dsh-agent-enhancer#RemoteTelegramConnectRequest',
  remoteTelegramConnectRequestSchema,
)
const remoteTelegramConnectResultCodec = codec(
  'dsh-agent-enhancer#RemoteTelegramConnectResult',
  remoteTelegramConnectResultSchema,
)
const remoteFeishuConnectRequestCodec = codec(
  'dsh-agent-enhancer#RemoteFeishuConnectRequest',
  remoteFeishuConnectRequestSchema,
)
const remoteFeishuConnectResultCodec = codec(
  'dsh-agent-enhancer#RemoteFeishuConnectResult',
  remoteFeishuConnectResultSchema,
)
const remoteSetChannelEnabledRequestCodec = codec(
  'dsh-agent-enhancer#RemoteSetChannelEnabledRequest',
  remoteSetChannelEnabledRequestSchema,
)
const remoteSetChannelEnabledResultCodec = codec(
  'dsh-agent-enhancer#RemoteSetChannelEnabledResult',
  remoteSetChannelEnabledResultSchema,
)
const remoteOkResultCodec = codec('dsh-agent-enhancer#RemoteOkResult', remoteOkResultSchema)

export const osNotificationActionSchema = z.strictObject({
  id: z.enum(['allow-once', 'allow-session', 'deny', 'reply', 'open']),
  label: z.string().min(1).max(40),
})
export const showOsNotificationRequestSchema = z.strictObject({
  title: z.string().min(1).max(120),
  body: z.string().min(1).max(240),
  tag: z.string().max(120).optional(),
  sessionId: z.string().min(1).max(200).optional(),
  approvalId: z.string().min(1).max(200).optional(),
  actions: z.array(osNotificationActionSchema).max(4).optional(),
  hasReply: z.boolean().optional(),
  replyPlaceholder: z.string().max(80).optional(),
})
export type ShowOsNotificationRequest = z.infer<typeof showOsNotificationRequestSchema>
export const showOsNotificationResultSchema = z.strictObject({
  shown: z.boolean(),
  channel: z.enum(['electron', 'windows', 'none']),
  interactive: z.boolean(),
})
export type ShowOsNotificationResult = z.infer<typeof showOsNotificationResultSchema>
export const runAlertFocusSnapshotSchema = z.strictObject({
  sessionId: z.string().nullable(),
})
export type RunAlertFocusSnapshot = z.infer<typeof runAlertFocusSnapshotSchema>
const runAlertFocusSnapshotCodec = codec(
  'dsh-agent-enhancer#RunAlertFocusSnapshot',
  runAlertFocusSnapshotSchema,
)
export const runAlertDesktopNotifySnapshotSchema = z.strictObject({
  title: z.string().nullable(),
  body: z.string().nullable(),
  tag: z.string().nullable(),
})
export type RunAlertDesktopNotifySnapshot = z.infer<typeof runAlertDesktopNotifySnapshotSchema>
const runAlertDesktopNotifySnapshotCodec = codec(
  'dsh-agent-enhancer#RunAlertDesktopNotifySnapshot',
  runAlertDesktopNotifySnapshotSchema,
)
export const runAlertConversationSnippetRequestSchema = z.strictObject({
  sessionId: z.string().min(1),
})
export type RunAlertConversationSnippetRequest = z.infer<typeof runAlertConversationSnippetRequestSchema>
const runAlertConversationSnippetRequestCodec = codec(
  'dsh-agent-enhancer#RunAlertConversationSnippetRequest',
  runAlertConversationSnippetRequestSchema,
)
export const runAlertConversationSnippetSchema = z.strictObject({
  /** Latest human user/message text; null when the session has none yet. */
  text: z.string().nullable(),
})
export type RunAlertConversationSnippet = z.infer<typeof runAlertConversationSnippetSchema>
const runAlertConversationSnippetCodec = codec(
  'dsh-agent-enhancer#RunAlertConversationSnippet',
  runAlertConversationSnippetSchema,
)
const showOsNotificationRequestCodec = codec(
  'dsh-agent-enhancer#ShowOsNotificationRequest',
  showOsNotificationRequestSchema,
)
const showOsNotificationResultCodec = codec(
  'dsh-agent-enhancer#ShowOsNotificationResult',
  showOsNotificationResultSchema,
)

export const browserAgentApprovalDecisionSchema = z.enum(['allow-once', 'allow-origin', 'deny'])
export type BrowserAgentApprovalDecisionWire = z.infer<typeof browserAgentApprovalDecisionSchema>

export const browserAgentPendingSchema = z.strictObject({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  tool: z.string().min(1),
  summary: z.string().min(1),
  url: z.string().optional(),
  origin: z.string().optional(),
  /** A crop of the target control exists; fetch it with browserAgentThumbnail. */
  hasThumbnail: z.boolean().optional(),
})
export type BrowserAgentPendingWire = z.infer<typeof browserAgentPendingSchema>

export const browserAgentTabConflictSchema = z.strictObject({
  sessionId: z.string().min(1),
  boundTabId: z.number().int(),
  activeTabId: z.number().int(),
})
export type BrowserAgentTabConflictWire = z.infer<typeof browserAgentTabConflictSchema>

export const browserAgentNeedsHumanSchema = z.strictObject({
  sessionId: z.string().min(1),
  detail: z.string().min(1),
  /** `human` = login/captcha on the page; `ask` = any other browser-side request. */
  kind: z.enum(['human', 'ask']),
})
export type BrowserAgentNeedsHumanWire = z.infer<typeof browserAgentNeedsHumanSchema>

export const browserAgentAuditEntrySchema = z.strictObject({
  at: z.number(),
  sessionId: z.string().min(1),
  tool: z.string().min(1),
  summary: z.string().min(1),
  url: z.string().optional(),
  outcome: z.enum(['ok', 'denied', 'error', 'needs_human']),
})
export type BrowserAgentAuditEntryWire = z.infer<typeof browserAgentAuditEntrySchema>

export const browserAgentTabEntrySchema = z.strictObject({
  tabId: z.number().int().positive(),
  title: z.string(),
  url: z.string(),
  /** True when this is the driver's currently focused page. */
  active: z.boolean(),
  /** True when any chat session is bound to this tab. */
  bound: z.boolean(),
  /** User marked the tab read-only: mutating tools fail fast there. */
  readOnly: z.boolean(),
})
export type BrowserAgentTabEntryWire = z.infer<typeof browserAgentTabEntrySchema>

export const browserAgentAvailabilitySchema = z.strictObject({
  chrome: z.boolean(),
  edge: z.boolean(),
  safari: z.boolean(),
})
export type BrowserAgentAvailabilityWire = z.infer<typeof browserAgentAvailabilitySchema>

export const browserAgentDiagnosisSchema = z.strictObject({
  code: z.enum(['disabled', 'idle', 'ok', 'webkit_missing', 'webkit_fallback', 'browser_missing', 'profile_locked', 'launch_failed']),
  /** English, model-facing: what to do next. */
  nextStep: z.string(),
  detail: z.string().optional(),
  browsers: browserAgentAvailabilitySchema,
})
export type BrowserAgentDiagnosisWire = z.infer<typeof browserAgentDiagnosisSchema>

export const browserAgentSnapshotSchema = z.strictObject({
  enabled: z.boolean(),
  /** Settings preference (auto / chrome / edge / safari). */
  browser: z.enum(['auto', 'chrome', 'edge', 'safari']),
  /** Actually launched channel once ready; null when not running. */
  launchedBrowser: z.enum(['chrome', 'edge', 'safari']).nullable(),
  /** Shipping driver (Playwright only after MV3 retirement). */
  driver: z.literal('playwright'),
  allowedOrigins: z.array(z.string()),
  /** Connection status (field name kept for client compatibility). */
  bridge: z.strictObject({
    listening: z.boolean(),
    port: z.number().int(),
    extensionConnected: z.boolean(),
    lastError: z.string().nullable(),
  }),
  pending: browserAgentPendingSchema.nullable(),
  /** Why the browser is (not) usable and the concrete next step. */
  diagnosis: browserAgentDiagnosisSchema,
  /** Demonstration recorder: switch state and whether it is recording now. */
  demo: z.strictObject({
    enabled: z.boolean(),
    recording: z.boolean(),
    /** Steps from the last finished recording, whoever stopped it. */
    lastSteps: z.number().int(),
    /** Bumped when a saved flow changes; the panel re-reads the list on change. */
    recipesVersion: z.number().int(),
  }),
  /** Structured collection: switch state and saved recipe revision. */
  collect: z.strictObject({
    enabled: z.boolean(),
    /** Bumped when a saved collection recipe changes; the panel re-reads on change. */
    recipesVersion: z.number().int(),
  }),
  tabConflict: browserAgentTabConflictSchema.nullable(),
  needsHuman: browserAgentNeedsHumanSchema.nullable(),
  boundTabId: z.number().int().nullable(),
  /** Open tabs in the dedicated browser (empty when not launched). */
  tabs: z.array(browserAgentTabEntrySchema),
  audit: z.array(browserAgentAuditEntrySchema),
  /** Dedicated Chromium profile used by one-click launch (user-level). */
  profileDir: z.string().min(1),
})
export type BrowserAgentSnapshot = z.infer<typeof browserAgentSnapshotSchema>
const browserAgentSnapshotCodec = codec(
  'dsh-agent-enhancer#BrowserAgentSnapshot',
  browserAgentSnapshotSchema,
)

export const toolAliveSnapshotRequestSchema = z.strictObject({
  sessionId: z.string().min(1),
})
export type ToolAliveSnapshotRequest = z.infer<typeof toolAliveSnapshotRequestSchema>
const toolAliveSnapshotRequestCodec = codec(
  'dsh-agent-enhancer#ToolAliveSnapshotRequest',
  toolAliveSnapshotRequestSchema,
)
export const toolAliveEntrySchema = z.strictObject({
  sessionId: z.string().min(1),
  callId: z.string().min(1),
  toolName: z.string().min(1),
  headline: z.string().min(1),
  startedAt: z.number(),
})
export const toolAliveSnapshotSchema = z.strictObject({
  running: z.array(toolAliveEntrySchema),
  /** Turn/start time; null when idle. */
  turnStartedAt: z.number().nullable(),
  /** Current/latest work step start (tool/call SessionEvent.time). */
  workStartedAt: z.number().nullable(),
  lastHeadline: z.string().nullable(),
  lastToolName: z.string().nullable(),
})
export type ToolAliveSnapshot = z.infer<typeof toolAliveSnapshotSchema>
const toolAliveSnapshotCodec = codec(
  'dsh-agent-enhancer#ToolAliveSnapshot',
  toolAliveSnapshotSchema,
)

export const clearApprovalPendingSchema = z.strictObject({
  id: z.string().min(1),
  sessionId: z.string().min(1),
  toolName: z.string().min(1),
  headline: z.string().min(1),
  command: z.string().default(''),
  risk: z.enum(['fullAccess', 'workspaceWrite', 'readOnly', 'other']),
  raw: z.string(),
  createdAt: z.number(),
})
export const clearApprovalSnapshotSchema = z.strictObject({
  enabled: z.boolean(),
  pending: clearApprovalPendingSchema.nullable(),
})
export type ClearApprovalSnapshot = z.infer<typeof clearApprovalSnapshotSchema>
const clearApprovalSnapshotCodec = codec(
  'dsh-agent-enhancer#ClearApprovalSnapshot',
  clearApprovalSnapshotSchema,
)
export const clearApprovalResolveRequestSchema = z.strictObject({
  id: z.string().min(1),
  decision: z.enum(['allowed-once', 'allowed-session', 'rejected']),
})
export type ClearApprovalResolveRequest = z.infer<typeof clearApprovalResolveRequestSchema>
const clearApprovalResolveRequestCodec = codec(
  'dsh-agent-enhancer#ClearApprovalResolveRequest',
  clearApprovalResolveRequestSchema,
)
export const clearApprovalResolveResultSchema = z.strictObject({
  ok: z.boolean(),
  snapshot: clearApprovalSnapshotSchema,
})
export type ClearApprovalResolveResult = z.infer<typeof clearApprovalResolveResultSchema>
const clearApprovalResolveResultCodec = codec(
  'dsh-agent-enhancer#ClearApprovalResolveResult',
  clearApprovalResolveResultSchema,
)

export const browserAgentDemoRequestSchema = z.strictObject({
  action: z.enum(['start', 'stop']),
})
export type BrowserAgentDemoRequest = z.infer<typeof browserAgentDemoRequestSchema>
const browserAgentDemoRequestCodec = codec(
  'dsh-agent-enhancer#BrowserAgentDemoRequest',
  browserAgentDemoRequestSchema,
)

export const browserAgentDemoResultSchema = z.strictObject({
  ok: z.boolean(),
  /** One line per recorded step, when stopping. */
  steps: z.array(z.string()).optional(),
  error: z.string().optional(),
  snapshot: browserAgentSnapshotSchema,
})
export type BrowserAgentDemoResult = z.infer<typeof browserAgentDemoResultSchema>
const browserAgentDemoResultCodec = codec(
  'dsh-agent-enhancer#BrowserAgentDemoResult',
  browserAgentDemoResultSchema,
)

export const browserAgentThumbnailRequestSchema = z.strictObject({
  id: z.string().min(1),
})
export type BrowserAgentThumbnailRequest = z.infer<typeof browserAgentThumbnailRequestSchema>
const browserAgentThumbnailRequestCodec = codec(
  'dsh-agent-enhancer#BrowserAgentThumbnailRequest',
  browserAgentThumbnailRequestSchema,
)

export const browserAgentThumbnailResultSchema = z.strictObject({
  ok: z.boolean(),
  mime: z.string().optional(),
  base64: z.string().optional(),
  error: z.string().optional(),
})
export type BrowserAgentThumbnailResult = z.infer<typeof browserAgentThumbnailResultSchema>
const browserAgentThumbnailResultCodec = codec(
  'dsh-agent-enhancer#BrowserAgentThumbnailResult',
  browserAgentThumbnailResultSchema,
)

export const demoRecipeVariableSchema = z.strictObject({
  /** Token id, e.g. `v1`; not shown to the user. */
  name: z.string().min(1),
  /** What the panel shows: 「开始日期」. */
  label: z.string().min(1),
  default: z.string(),
  /** Every run asks for this value instead of prefilling the default. */
  ask: z.boolean(),
  /** Render a date picker for date-shaped values. */
  kind: z.enum(['text', 'date']),
})

/** A recorded value worth turning into a variable, offered after saving. */
export const demoRecipeSuggestionSchema = z.strictObject({
  index: z.number().int(),
  label: z.string(),
  value: z.string(),
})

export const demoRecipeHealSchema = z.strictObject({
  id: z.string().min(1),
  /** 1-based step the replay stopped at. */
  failedAt: z.number().int().min(1),
  kind: z.enum(['navigate', 'click', 'fill', 'press']),
  /** The control's name (URL for navigate, key for press). */
  label: z.string(),
  /** Steps the agent had to add before it (a cookie banner…). */
  inserted: z.number().int().min(0),
  reason: z.string(),
})

export const demoRunResultSchema = z.strictObject({
  at: z.number(),
  status: z.enum(['ok', 'stopped', 'failed']),
  performed: z.number().int(),
  total: z.number().int(),
  reason: z.string().optional(),
})

export const demoRecipeMetaSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  createdAt: z.number(),
  updatedAt: z.number(),
  steps: z.number().int(),
  variables: z.array(demoRecipeVariableSchema),
  /** Content revision; grows with every accepted change. */
  rev: z.number().int(),
  /** How many previous versions can be restored. */
  history: z.number().int(),
  /** The user allowed this flow to run without per-action cards. */
  unattended: z.boolean(),
  /** Origin the flow was recorded on. */
  site: z.string().optional(),
  /** Last run outcome. */
  lastRun: demoRunResultSchema.optional(),
  /** A repair worked out by the agent, waiting for the user. */
  pendingHeal: demoRecipeHealSchema.optional(),
})

export const demoRecipeStepSchema = z.strictObject({
  index: z.number().int(),
  kind: z.enum(['navigate', 'click', 'fill', 'press']),
  label: z.string(),
  /** A fill step that can become a `${name}` placeholder. */
  canParameterize: z.boolean(),
})
export type DemoRecipeMetaWire = z.infer<typeof demoRecipeMetaSchema>

export const browserAgentDemoRecipesRequestSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list') }),
  z.strictObject({ action: z.literal('save'), name: z.string() }),
  z.strictObject({
    action: z.literal('run'),
    id: z.string().min(1),
    vars: z.record(z.string(), z.string()).optional(),
  }),
  z.strictObject({ action: z.literal('delete'), id: z.string().min(1) }),
  z.strictObject({ action: z.literal('steps'), id: z.string().min(1) }),
  z.strictObject({ action: z.literal('rename'), id: z.string().min(1), name: z.string() }),
  z.strictObject({
    action: z.literal('variable'),
    id: z.string().min(1),
    name: z.string().min(1),
    label: z.string().optional(),
    default: z.string().optional(),
    ask: z.boolean().optional(),
  }),
  z.strictObject({ action: z.literal('unvariable'), id: z.string().min(1), name: z.string().min(1) }),
  z.strictObject({ action: z.literal('unattended'), id: z.string().min(1), unattended: z.boolean() }),
  z.strictObject({
    action: z.literal('parameterize'),
    id: z.string().min(1),
    index: z.number().int().min(0),
    /** Display name; the token id is generated when omitted. */
    label: z.string().optional(),
    name: z.string().optional(),
  }),
  z.strictObject({ action: z.literal('heal'), id: z.string().min(1), accept: z.boolean() }),
  z.strictObject({ action: z.literal('rollback'), id: z.string().min(1) }),
  z.strictObject({ action: z.literal('toCollect'), id: z.string().min(1) }),
])
export type BrowserAgentDemoRecipesRequest = z.infer<typeof browserAgentDemoRecipesRequestSchema>
const browserAgentDemoRecipesRequestCodec = codec(
  'dsh-agent-enhancer#BrowserAgentDemoRecipesRequest',
  browserAgentDemoRecipesRequestSchema,
)

export const browserAgentDemoRecipesResultSchema = z.strictObject({
  ok: z.boolean(),
  recipes: z.array(demoRecipeMetaSchema).optional(),
  recipe: demoRecipeMetaSchema.optional(),
  /** Replay lines when running a recipe (`1. ok …`). */
  lines: z.array(z.string()).optional(),
  /** Step metadata for action=steps (index + what the row can do). */
  steps: z.array(demoRecipeStepSchema).optional(),
  /** True when a repair was applied (action=heal with accept). */
  healed: z.boolean().optional(),
  /** Values worth turning into variables (action=save). */
  suggestions: z.array(demoRecipeSuggestionSchema).optional(),
  /** 1-based step where a replay stopped. */
  stoppedAt: z.number().int().optional(),
  reason: z.string().optional(),
  error: z.string().optional(),
  /** action=toCollect: saved collection recipe name and preview shape. */
  collectRecipeName: z.string().optional(),
  collectRows: z.number().int().optional(),
  collectColumns: z.array(z.string()).optional(),
})
export type BrowserAgentDemoRecipesResult = z.infer<typeof browserAgentDemoRecipesResultSchema>
const browserAgentDemoRecipesResultCodec = codec(
  'dsh-agent-enhancer#BrowserAgentDemoRecipesResult',
  browserAgentDemoRecipesResultSchema,
)



export const collectRecipeFieldSchema = z.strictObject({
  name: z.string().min(1),
  selector: z.string().optional(),
  attr: z.string().optional(),
  all: z.boolean().optional(),
  absoluteUrl: z.boolean().optional(),
})

export const collectRecipeConfigSchema = z.strictObject({
  item: z.string().min(1),
  fields: z.array(collectRecipeFieldSchema),
  url: z.string().optional(),
  urlTemplate: z.string().optional(),
  startPage: z.number().int().optional(),
  nextSelector: z.string().optional(),
  scroll: z.boolean().optional(),
  maxPages: z.number().int().optional(),
  maxItems: z.number().int().optional(),
  waitMs: z.number().int().optional(),
  delayMs: z.number().int().optional(),
  blockResources: z.boolean().optional(),
  concurrency: z.number().int().optional(),
  retries: z.number().int().optional(),
  saveTo: z.string().optional(),
})

export const collectRecipeRunResultSchema = z.strictObject({
  at: z.number(),
  status: z.enum(['ok', 'stopped', 'failed']),
  rows: z.number().int(),
  pages: z.number().int(),
  savedPath: z.string().optional(),
  reason: z.string().optional(),
})

export const collectRecipeMetaSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  createdAt: z.number(),
  updatedAt: z.number(),
  config: collectRecipeConfigSchema,
  lastRun: collectRecipeRunResultSchema.optional(),
})
export type CollectRecipeMetaWire = z.infer<typeof collectRecipeMetaSchema>

export const browserAgentCollectRecipesRequestSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list') }),
  z.strictObject({ action: z.literal('delete'), id: z.string().min(1) }),
  z.strictObject({ action: z.literal('rename'), id: z.string().min(1), name: z.string() }),
])
export type BrowserAgentCollectRecipesRequest = z.infer<typeof browserAgentCollectRecipesRequestSchema>
const browserAgentCollectRecipesRequestCodec = codec(
  'dsh-agent-enhancer#BrowserAgentCollectRecipesRequest',
  browserAgentCollectRecipesRequestSchema,
)

export const browserAgentCollectRecipesResultSchema = z.strictObject({
  ok: z.boolean(),
  recipes: z.array(collectRecipeMetaSchema).optional(),
  recipe: collectRecipeMetaSchema.optional(),
  error: z.string().optional(),
})
export type BrowserAgentCollectRecipesResult = z.infer<typeof browserAgentCollectRecipesResultSchema>
const browserAgentCollectRecipesResultCodec = codec(
  'dsh-agent-enhancer#BrowserAgentCollectRecipesResult',
  browserAgentCollectRecipesResultSchema,
)

export const browserAgentResolveRequestSchema = z.strictObject({
  id: z.string().min(1),
  decision: browserAgentApprovalDecisionSchema,
})
export type BrowserAgentResolveRequest = z.infer<typeof browserAgentResolveRequestSchema>
const browserAgentResolveRequestCodec = codec(
  'dsh-agent-enhancer#BrowserAgentResolveRequest',
  browserAgentResolveRequestSchema,
)

export const browserAgentResolveResultSchema = z.strictObject({
  ok: z.boolean(),
  snapshot: browserAgentSnapshotSchema,
})
export type BrowserAgentResolveResult = z.infer<typeof browserAgentResolveResultSchema>
const browserAgentResolveResultCodec = codec(
  'dsh-agent-enhancer#BrowserAgentResolveResult',
  browserAgentResolveResultSchema,
)

export const browserAgentResolveTabConflictRequestSchema = z.strictObject({
  decision: z.enum(['follow', 'stay']),
})
export type BrowserAgentResolveTabConflictRequest = z.infer<typeof browserAgentResolveTabConflictRequestSchema>
const browserAgentResolveTabConflictRequestCodec = codec(
  'dsh-agent-enhancer#BrowserAgentResolveTabConflictRequest',
  browserAgentResolveTabConflictRequestSchema,
)

export const browserAgentResolveTabConflictResultSchema = z.strictObject({
  ok: z.boolean(),
  snapshot: browserAgentSnapshotSchema,
})
export type BrowserAgentResolveTabConflictResult = z.infer<typeof browserAgentResolveTabConflictResultSchema>
const browserAgentResolveTabConflictResultCodec = codec(
  'dsh-agent-enhancer#BrowserAgentResolveTabConflictResult',
  browserAgentResolveTabConflictResultSchema,
)

export const browserAgentAcknowledgeHumanRequestSchema = z.strictObject({
  sessionId: z.string().min(1).optional(),
})
export type BrowserAgentAcknowledgeHumanRequest = z.infer<typeof browserAgentAcknowledgeHumanRequestSchema>
const browserAgentAcknowledgeHumanRequestCodec = codec(
  'dsh-agent-enhancer#BrowserAgentAcknowledgeHumanRequest',
  browserAgentAcknowledgeHumanRequestSchema,
)

export const browserAgentAcknowledgeHumanResultSchema = z.strictObject({
  ok: z.boolean(),
  snapshot: browserAgentSnapshotSchema,
})
export type BrowserAgentAcknowledgeHumanResult = z.infer<typeof browserAgentAcknowledgeHumanResultSchema>
const browserAgentAcknowledgeHumanResultCodec = codec(
  'dsh-agent-enhancer#BrowserAgentAcknowledgeHumanResult',
  browserAgentAcknowledgeHumanResultSchema,
)

export const browserAgentOpenUrlRequestSchema = z.strictObject({
  sessionId: z.string().min(1),
  url: z.string().min(1),
})
export type BrowserAgentOpenUrlRequest = z.infer<typeof browserAgentOpenUrlRequestSchema>
const browserAgentOpenUrlRequestCodec = codec(
  'dsh-agent-enhancer#BrowserAgentOpenUrlRequest',
  browserAgentOpenUrlRequestSchema,
)

export const browserAgentOpenUrlResultSchema = z.strictObject({
  ok: z.boolean(),
  url: z.string().optional(),
  title: z.string().optional(),
  error: z.string().optional(),
  snapshot: browserAgentSnapshotSchema,
})
export type BrowserAgentOpenUrlResult = z.infer<typeof browserAgentOpenUrlResultSchema>
const browserAgentOpenUrlResultCodec = codec(
  'dsh-agent-enhancer#BrowserAgentOpenUrlResult',
  browserAgentOpenUrlResultSchema,
)

export const browserAgentQuotePageRequestSchema = z.strictObject({
  sessionId: z.string().min(1),
})
export type BrowserAgentQuotePageRequest = z.infer<typeof browserAgentQuotePageRequestSchema>
const browserAgentQuotePageRequestCodec = codec(
  'dsh-agent-enhancer#BrowserAgentQuotePageRequest',
  browserAgentQuotePageRequestSchema,
)

export const browserAgentQuotePageResultSchema = z.strictObject({
  ok: z.boolean(),
  text: z.string().optional(),
  url: z.string().optional(),
  title: z.string().optional(),
  error: z.string().optional(),
  snapshot: browserAgentSnapshotSchema,
})
export type BrowserAgentQuotePageResult = z.infer<typeof browserAgentQuotePageResultSchema>
const browserAgentQuotePageResultCodec = codec(
  'dsh-agent-enhancer#BrowserAgentQuotePageResult',
  browserAgentQuotePageResultSchema,
)

export const browserAgentLaunchBrowserRequestSchema = z.strictObject({
  browser: z.enum(['auto', 'chrome', 'edge', 'safari']).optional(),
})
export type BrowserAgentLaunchBrowserRequest = z.infer<typeof browserAgentLaunchBrowserRequestSchema>
const browserAgentLaunchBrowserRequestCodec = codec(
  'dsh-agent-enhancer#BrowserAgentLaunchBrowserRequest',
  browserAgentLaunchBrowserRequestSchema,
)

export const browserAgentLaunchBrowserResultSchema = z.strictObject({
  ok: z.boolean(),
  browser: z.enum(['chrome', 'edge', 'safari']).optional(),
  executable: z.string().optional(),
  profileDir: z.string().min(1),
  error: z.string().optional(),
  snapshot: browserAgentSnapshotSchema,
})
export type BrowserAgentLaunchBrowserResult = z.infer<typeof browserAgentLaunchBrowserResultSchema>
const browserAgentLaunchBrowserResultCodec = codec(
  'dsh-agent-enhancer#BrowserAgentLaunchBrowserResult',
  browserAgentLaunchBrowserResultSchema,
)

/** Immediate live preference sync (sidebar select) so Agent tools do not wait on Cordis. */
export const browserAgentSetBrowserRequestSchema = z.strictObject({
  browser: z.enum(['auto', 'chrome', 'edge', 'safari']),
})
export type BrowserAgentSetBrowserRequest = z.infer<typeof browserAgentSetBrowserRequestSchema>
const browserAgentSetBrowserRequestCodec = codec(
  'dsh-agent-enhancer#BrowserAgentSetBrowserRequest',
  browserAgentSetBrowserRequestSchema,
)

export const browserAgentSetBrowserResultSchema = z.strictObject({
  ok: z.boolean(),
  browser: z.enum(['auto', 'chrome', 'edge', 'safari']),
  snapshot: browserAgentSnapshotSchema,
})
export type BrowserAgentSetBrowserResult = z.infer<typeof browserAgentSetBrowserResultSchema>
const browserAgentSetBrowserResultCodec = codec(
  'dsh-agent-enhancer#BrowserAgentSetBrowserResult',
  browserAgentSetBrowserResultSchema,
)

export const browserAgentSelectTabRequestSchema = z.strictObject({
  tabId: z.number().int().positive(),
  sessionId: z.string().min(1).optional(),
})
export type BrowserAgentSelectTabRequest = z.infer<typeof browserAgentSelectTabRequestSchema>
const browserAgentSelectTabRequestCodec = codec(
  'dsh-agent-enhancer#BrowserAgentSelectTabRequest',
  browserAgentSelectTabRequestSchema,
)

export const browserAgentSelectTabResultSchema = z.strictObject({
  ok: z.boolean(),
  tabId: z.number().int().positive().optional(),
  url: z.string().optional(),
  title: z.string().optional(),
  error: z.string().optional(),
  snapshot: browserAgentSnapshotSchema,
})
export type BrowserAgentSelectTabResult = z.infer<typeof browserAgentSelectTabResultSchema>
const browserAgentSelectTabResultCodec = codec(
  'dsh-agent-enhancer#BrowserAgentSelectTabResult',
  browserAgentSelectTabResultSchema,
)

export const browserAgentSetTabReadOnlyRequestSchema = z.strictObject({
  tabId: z.number().int().positive(),
  readOnly: z.boolean(),
})
export type BrowserAgentSetTabReadOnlyRequest = z.infer<typeof browserAgentSetTabReadOnlyRequestSchema>
const browserAgentSetTabReadOnlyRequestCodec = codec(
  'dsh-agent-enhancer#BrowserAgentSetTabReadOnlyRequest',
  browserAgentSetTabReadOnlyRequestSchema,
)

export const browserAgentSetTabReadOnlyResultSchema = z.strictObject({
  ok: z.boolean(),
  error: z.string().optional(),
  snapshot: browserAgentSnapshotSchema,
})
export type BrowserAgentSetTabReadOnlyResult = z.infer<typeof browserAgentSetTabReadOnlyResultSchema>
const browserAgentSetTabReadOnlyResultCodec = codec(
  'dsh-agent-enhancer#BrowserAgentSetTabReadOnlyResult',
  browserAgentSetTabReadOnlyResultSchema,
)

const instructionScopeSchema = z.enum(['global', 'shared', 'project'])
const instructionFileEntrySchema = z.strictObject({
  id: z.string().min(1),
  scope: instructionScopeSchema,
  name: z.string().min(1),
  path: z.string().min(1),
  exists: z.boolean(),
  bytes: z.number().int().nonnegative().nullable(),
  createable: z.boolean(),
})
const skillInstallChannelSchema = z.enum(['github', 'zip', 'unknown'])
const skillCatalogEntrySchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  path: z.string().min(1).nullable(),
  provider: z.string(),
  modelInvocable: z.boolean().nullable(),
  userInvocable: z.boolean().nullable(),
  removable: z.boolean(),
  installChannel: skillInstallChannelSchema.nullable(),
  updateAvailable: z.boolean(),
  updateSourceLabel: z.string().nullable(),
  updateCheckFailed: z.boolean(),
})
export const listInstructionsSkillsRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  checkUpdates: z.boolean().optional(),
})
export type ListInstructionsSkillsRequest = z.infer<typeof listInstructionsSkillsRequestSchema>
export const instructionsSkillsSnapshotSchema = z.strictObject({
  sessionId: sessionIdSchema,
  cwd: z.string().min(1),
  projectRoot: z.string().min(1),
  instructions: z.array(instructionFileEntrySchema),
  skills: z.array(skillCatalogEntrySchema),
  skillsSource: z.enum(['registry', 'filesystem', 'merged']),
})
export type InstructionsSkillsSnapshot = z.infer<typeof instructionsSkillsSnapshotSchema>
export const createWorkspaceAgentsRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
})
export type CreateWorkspaceAgentsRequest = z.infer<typeof createWorkspaceAgentsRequestSchema>
export const createWorkspaceAgentsResultSchema = z.strictObject({
  path: z.string().min(1),
  created: z.boolean(),
  snapshot: instructionsSkillsSnapshotSchema,
})
export type CreateWorkspaceAgentsResult = z.infer<typeof createWorkspaceAgentsResultSchema>
export const createWorkspaceSkillRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  name: z.string().min(1),
})
export type CreateWorkspaceSkillRequest = z.infer<typeof createWorkspaceSkillRequestSchema>
export const createWorkspaceSkillResultSchema = z.strictObject({
  path: z.string().min(1),
  created: z.boolean(),
  snapshot: instructionsSkillsSnapshotSchema,
})
export type CreateWorkspaceSkillResult = z.infer<typeof createWorkspaceSkillResultSchema>
const listInstructionsSkillsRequestCodec = codec(
  'dsh-agent-enhancer#ListInstructionsSkillsRequest',
  listInstructionsSkillsRequestSchema,
)
const instructionsSkillsSnapshotCodec = codec(
  'dsh-agent-enhancer#InstructionsSkillsSnapshot',
  instructionsSkillsSnapshotSchema,
)
const createWorkspaceAgentsRequestCodec = codec(
  'dsh-agent-enhancer#CreateWorkspaceAgentsRequest',
  createWorkspaceAgentsRequestSchema,
)
const createWorkspaceAgentsResultCodec = codec(
  'dsh-agent-enhancer#CreateWorkspaceAgentsResult',
  createWorkspaceAgentsResultSchema,
)
const createWorkspaceSkillRequestCodec = codec(
  'dsh-agent-enhancer#CreateWorkspaceSkillRequest',
  createWorkspaceSkillRequestSchema,
)
const createWorkspaceSkillResultCodec = codec(
  'dsh-agent-enhancer#CreateWorkspaceSkillResult',
  createWorkspaceSkillResultSchema,
)

const skillInstallTargetSchema = z.enum(['user', 'user-dsh', 'project', 'project-dsh'])
const skillInstallModeSchema = z.enum(['link', 'copy'])
const installedSkillRefSchema = z.strictObject({
  name: z.string().min(1),
  path: z.string().min(1),
  mode: skillInstallModeSchema,
})
export const installSkillFromGitRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  source: z.string().min(1),
  target: skillInstallTargetSchema,
  force: z.boolean().optional(),
})
export type InstallSkillFromGitRequest = z.infer<typeof installSkillFromGitRequestSchema>
export const installSkillFromGitResultSchema = z.strictObject({
  installed: z.array(installedSkillRefSchema),
  skippedBusy: z.array(z.string().min(1)).default([]),
  snapshot: instructionsSkillsSnapshotSchema,
})
export type InstallSkillFromGitResult = z.infer<typeof installSkillFromGitResultSchema>
export const installSkillFromZipRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  zipPath: z.string().min(1).optional(),
  target: skillInstallTargetSchema,
  force: z.boolean().optional(),
})
export type InstallSkillFromZipRequest = z.infer<typeof installSkillFromZipRequestSchema>
export const installSkillFromZipResultSchema = z.strictObject({
  cancelled: z.boolean(),
  installed: z.array(installedSkillRefSchema),
  zipPath: z.string().min(1).nullable(),
  snapshot: instructionsSkillsSnapshotSchema,
})
export type InstallSkillFromZipResult = z.infer<typeof installSkillFromZipResultSchema>
export const uninstallSkillRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  name: z.string().min(1),
  path: z.string().min(1),
})
export type UninstallSkillRequest = z.infer<typeof uninstallSkillRequestSchema>
export const uninstallSkillResultSchema = z.strictObject({
  name: z.string().min(1),
  removedPath: z.string().min(1),
  snapshot: instructionsSkillsSnapshotSchema,
})
export type UninstallSkillResult = z.infer<typeof uninstallSkillResultSchema>
export const updateSkillFromGitRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  name: z.string().min(1),
})
export type UpdateSkillFromGitRequest = z.infer<typeof updateSkillFromGitRequestSchema>
export const updateSkillFromGitResultSchema = z.strictObject({
  updated: installedSkillRefSchema,
  snapshot: instructionsSkillsSnapshotSchema,
})
export type UpdateSkillFromGitResult = z.infer<typeof updateSkillFromGitResultSchema>
export const readSkillDocumentRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  path: z.string().min(1),
})
export type ReadSkillDocumentRequest = z.infer<typeof readSkillDocumentRequestSchema>
export const readSkillDocumentResultSchema = z.strictObject({
  path: z.string().min(1),
  absolutePath: z.string().min(1),
  text: z.string(),
  bytes: z.number().int().nonnegative(),
})
export type ReadSkillDocumentResult = z.infer<typeof readSkillDocumentResultSchema>
export const getSkillInstallProgressRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
})
export type GetSkillInstallProgressRequest = z.infer<typeof getSkillInstallProgressRequestSchema>
export const getSkillInstallProgressResultSchema = z.strictObject({
  sessionId: z.string(),
  stage: z.enum(SKILL_INSTALL_STAGES),
  detail: z.string().nullable(),
  bytesReceived: z.number().nonnegative().nullable(),
  bytesTotal: z.number().positive().nullable(),
  startedAt: z.number().nonnegative().nullable(),
})
export type GetSkillInstallProgressResult = z.infer<typeof getSkillInstallProgressResultSchema>
const installSkillFromGitRequestCodec = codec(
  'dsh-agent-enhancer#InstallSkillFromGitRequest',
  installSkillFromGitRequestSchema,
)
const installSkillFromGitResultCodec = codec(
  'dsh-agent-enhancer#InstallSkillFromGitResult',
  installSkillFromGitResultSchema,
)
const uninstallSkillRequestCodec = codec(
  'dsh-agent-enhancer#UninstallSkillRequest',
  uninstallSkillRequestSchema,
)
const uninstallSkillResultCodec = codec(
  'dsh-agent-enhancer#UninstallSkillResult',
  uninstallSkillResultSchema,
)
const installSkillFromZipRequestCodec = codec(
  'dsh-agent-enhancer#InstallSkillFromZipRequest',
  installSkillFromZipRequestSchema,
)
const installSkillFromZipResultCodec = codec(
  'dsh-agent-enhancer#InstallSkillFromZipResult',
  installSkillFromZipResultSchema,
)
const updateSkillFromGitRequestCodec = codec(
  'dsh-agent-enhancer#UpdateSkillFromGitRequest',
  updateSkillFromGitRequestSchema,
)
const updateSkillFromGitResultCodec = codec(
  'dsh-agent-enhancer#UpdateSkillFromGitResult',
  updateSkillFromGitResultSchema,
)
const readSkillDocumentRequestCodec = codec(
  'dsh-agent-enhancer#ReadSkillDocumentRequest',
  readSkillDocumentRequestSchema,
)
const readSkillDocumentResultCodec = codec(
  'dsh-agent-enhancer#ReadSkillDocumentResult',
  readSkillDocumentResultSchema,
)
const getSkillInstallProgressRequestCodec = codec(
  'dsh-agent-enhancer#GetSkillInstallProgressRequest',
  getSkillInstallProgressRequestSchema,
)
const getSkillInstallProgressResultCodec = codec(
  'dsh-agent-enhancer#GetSkillInstallProgressResult',
  getSkillInstallProgressResultSchema,
)
export const remoteInfo = createTypertRemoteInfo({
  package: 'dsh-agent-enhancer',
  methods: {
    'agentEnhancer/call': {
      service: 'agentEnhancer',
      implementation: 'call',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'payload',
        source: 'json',
        codec: payloadCodec,
        strictCodec: payloadCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: resultCodec,
    },
    // Same shape as session/modelCatalog: no cancellation parameter.
    'agentEnhancer/listCatalog': {
      service: 'agentEnhancer',
      implementation: 'listCatalog',
      invocation: { kind: 'direct' },
      parameters: [],
      result: catalogCodec,
    },
    'agentEnhancer/inspectContext': {
      service: 'agentEnhancer',
      implementation: 'inspectContext',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: contextInspectRequestCodec,
        strictCodec: contextInspectRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: contextInspectResultCodec,
    },
    'agentEnhancer/compactContext': {
      service: 'agentEnhancer',
      implementation: 'compactContext',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: contextCompactRequestCodec,
        strictCodec: contextCompactRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: contextCompactResultCodec,
    },
    'agentEnhancer/compactSummary': {
      service: 'agentEnhancer',
      implementation: 'compactSummary',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: contextCompactSummaryRequestCodec,
        strictCodec: contextCompactSummaryRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: contextCompactSummaryResultCodec,
    },
    'agentEnhancer/deleteSession': {
      service: 'agentEnhancer',
      implementation: 'deleteSession',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: deleteSessionRequestCodec,
        strictCodec: deleteSessionRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: deleteSessionResultCodec,
    },
    'agentEnhancer/listSessionMoveTargets': {
      service: 'agentEnhancer',
      implementation: 'listSessionMoveTargets',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: listSessionMoveTargetsRequestCodec,
        strictCodec: listSessionMoveTargetsRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: listSessionMoveTargetsResultCodec,
    },
    'agentEnhancer/moveSession': {
      service: 'agentEnhancer',
      implementation: 'moveSession',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: moveSessionRequestCodec,
        strictCodec: moveSessionRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: moveSessionResultCodec,
    },
    'agentEnhancer/readWorkspaceFile': {
      service: 'agentEnhancer',
      implementation: 'readWorkspaceFile',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: readWorkspaceFileRequestCodec,
        strictCodec: readWorkspaceFileRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: readWorkspaceFileResultCodec,
    },
    'agentEnhancer/writeWorkspaceFile': {
      service: 'agentEnhancer',
      implementation: 'writeWorkspaceFile',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: writeWorkspaceFileRequestCodec,
        strictCodec: writeWorkspaceFileRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: writeWorkspaceFileResultCodec,
    },
    'agentEnhancer/listExtraFolders': {
      service: 'agentEnhancer',
      implementation: 'listExtraFolders',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: listExtraFoldersRequestCodec,
        strictCodec: listExtraFoldersRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: listExtraFoldersResultCodec,
    },
    'agentEnhancer/addExtraFolder': {
      service: 'agentEnhancer',
      implementation: 'addExtraFolder',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: addExtraFolderRequestCodec,
        strictCodec: addExtraFolderRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: listExtraFoldersResultCodec,
    },
    'agentEnhancer/pickExtraFolder': {
      service: 'agentEnhancer',
      implementation: 'pickExtraFolder',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: pickExtraFolderRequestCodec,
        strictCodec: pickExtraFolderRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: pickExtraFolderResultCodec,
    },
    'agentEnhancer/removeExtraFolder': {
      service: 'agentEnhancer',
      implementation: 'removeExtraFolder',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: removeExtraFolderRequestCodec,
        strictCodec: removeExtraFolderRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: listExtraFoldersResultCodec,
    },
    'agentEnhancer/listExtraFolderEntries': {
      service: 'agentEnhancer',
      implementation: 'listExtraFolderEntries',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: listExtraFolderEntriesRequestCodec,
        strictCodec: listExtraFolderEntriesRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: listExtraFolderEntriesResultCodec,
    },
    'agentEnhancer/usageSummary': {
      service: 'agentEnhancer',
      implementation: 'usageSummary',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'range',
        source: 'json',
        codec: usageRangeCodec,
        strictCodec: usageRangeCodec,
      }],
      result: usageSummaryCodec,
    },
    'agentEnhancer/providerBalances': {
      service: 'agentEnhancer',
      implementation: 'providerBalances',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: providerBalancesRequestCodec,
        strictCodec: providerBalancesRequestCodec,
      }],
      result: providerBalancesCodec,
    },
    'agentEnhancer/softPauseSnapshot': {
      service: 'agentEnhancer',
      implementation: 'softPauseSnapshot',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: softPauseSnapshotRequestCodec,
        strictCodec: softPauseSnapshotRequestCodec,
      }],
      result: softPauseStateCodec,
    },
    'agentEnhancer/softPauseSet': {
      service: 'agentEnhancer',
      implementation: 'softPauseSet',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: softPauseSetRequestCodec,
        strictCodec: softPauseSetRequestCodec,
      }],
      result: softPauseStateCodec,
    },
    'agentEnhancer/remoteStatus': {
      service: 'agentEnhancer',
      implementation: 'remoteStatus',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: remoteStatusRequestCodec,
        strictCodec: remoteStatusRequestCodec,
      }],
      result: remoteStatusResultCodec,
    },
    'agentEnhancer/remoteLoginBegin': {
      service: 'agentEnhancer',
      implementation: 'remoteLoginBegin',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: remoteLoginBeginRequestCodec,
        strictCodec: remoteLoginBeginRequestCodec,
      }],
      result: remoteLoginBeginResultCodec,
    },
    'agentEnhancer/remoteLoginCancel': {
      service: 'agentEnhancer',
      implementation: 'remoteLoginCancel',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: remoteLoginCancelRequestCodec,
        strictCodec: remoteLoginCancelRequestCodec,
      }],
      result: remoteOkResultCodec,
    },
    'agentEnhancer/remoteBindCode': {
      service: 'agentEnhancer',
      implementation: 'remoteBindCode',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: remoteBindCodeRequestCodec,
        strictCodec: remoteBindCodeRequestCodec,
      }],
      result: remoteBindCodeResultCodec,
    },
    'agentEnhancer/remoteRevoke': {
      service: 'agentEnhancer',
      implementation: 'remoteRevoke',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: remoteRevokeRequestCodec,
        strictCodec: remoteRevokeRequestCodec,
      }],
      result: remoteRevokeResultCodec,
    },
    'agentEnhancer/remoteLogout': {
      service: 'agentEnhancer',
      implementation: 'remoteLogout',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: remoteLogoutRequestCodec,
        strictCodec: remoteLogoutRequestCodec,
      }],
      result: remoteOkResultCodec,
    },
    'agentEnhancer/remoteTelegramConnect': {
      service: 'agentEnhancer',
      implementation: 'remoteTelegramConnect',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: remoteTelegramConnectRequestCodec,
        strictCodec: remoteTelegramConnectRequestCodec,
      }],
      result: remoteTelegramConnectResultCodec,
    },
    'agentEnhancer/remoteFeishuConnect': {
      service: 'agentEnhancer',
      implementation: 'remoteFeishuConnect',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: remoteFeishuConnectRequestCodec,
        strictCodec: remoteFeishuConnectRequestCodec,
      }],
      result: remoteFeishuConnectResultCodec,
    },
    'agentEnhancer/remoteSetChannelEnabled': {
      service: 'agentEnhancer',
      implementation: 'remoteSetChannelEnabled',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: remoteSetChannelEnabledRequestCodec,
        strictCodec: remoteSetChannelEnabledRequestCodec,
      }],
      result: remoteSetChannelEnabledResultCodec,
    },
    'agentEnhancer/showOsNotification': {
      service: 'agentEnhancer',
      implementation: 'showOsNotification',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: showOsNotificationRequestCodec,
        strictCodec: showOsNotificationRequestCodec,
      }],
      result: showOsNotificationResultCodec,
    },
    'agentEnhancer/runAlertTakeFocus': {
      service: 'agentEnhancer',
      implementation: 'runAlertTakeFocus',
      invocation: { kind: 'direct' },
      parameters: [],
      result: runAlertFocusSnapshotCodec,
    },
    'agentEnhancer/runAlertTakeDesktopNotify': {
      service: 'agentEnhancer',
      implementation: 'runAlertTakeDesktopNotify',
      invocation: { kind: 'direct' },
      parameters: [],
      result: runAlertDesktopNotifySnapshotCodec,
    },
    'agentEnhancer/runAlertConversationSnippet': {
      service: 'agentEnhancer',
      implementation: 'runAlertConversationSnippet',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: runAlertConversationSnippetRequestCodec,
        strictCodec: runAlertConversationSnippetRequestCodec,
      }],
      result: runAlertConversationSnippetCodec,
    },
    'agentEnhancer/clearApprovalSnapshot': {
      service: 'agentEnhancer',
      implementation: 'clearApprovalSnapshot',
      invocation: { kind: 'direct' },
      parameters: [],
      result: clearApprovalSnapshotCodec,
    },
    'agentEnhancer/clearApprovalResolve': {
      service: 'agentEnhancer',
      implementation: 'clearApprovalResolve',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: clearApprovalResolveRequestCodec,
        strictCodec: clearApprovalResolveRequestCodec,
      }],
      result: clearApprovalResolveResultCodec,
    },
    'agentEnhancer/toolAliveSnapshot': {
      service: 'agentEnhancer',
      implementation: 'toolAliveSnapshot',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: toolAliveSnapshotRequestCodec,
        strictCodec: toolAliveSnapshotRequestCodec,
      }],
      result: toolAliveSnapshotCodec,
    },
    'agentEnhancer/browserAgentSnapshot': {
      service: 'agentEnhancer',
      implementation: 'browserAgentSnapshot',
      invocation: { kind: 'direct' },
      parameters: [],
      result: browserAgentSnapshotCodec,
    },
    'agentEnhancer/browserAgentResolve': {
      service: 'agentEnhancer',
      implementation: 'browserAgentResolve',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: browserAgentResolveRequestCodec,
        strictCodec: browserAgentResolveRequestCodec,
      }],
      result: browserAgentResolveResultCodec,
    },
    'agentEnhancer/browserAgentResolveTabConflict': {
      service: 'agentEnhancer',
      implementation: 'browserAgentResolveTabConflict',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: browserAgentResolveTabConflictRequestCodec,
        strictCodec: browserAgentResolveTabConflictRequestCodec,
      }],
      result: browserAgentResolveTabConflictResultCodec,
    },
    'agentEnhancer/browserAgentAcknowledgeHuman': {
      service: 'agentEnhancer',
      implementation: 'browserAgentAcknowledgeHuman',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: browserAgentAcknowledgeHumanRequestCodec,
        strictCodec: browserAgentAcknowledgeHumanRequestCodec,
      }],
      result: browserAgentAcknowledgeHumanResultCodec,
    },
    'agentEnhancer/browserAgentOpenUrl': {
      service: 'agentEnhancer',
      implementation: 'browserAgentOpenUrl',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: browserAgentOpenUrlRequestCodec,
        strictCodec: browserAgentOpenUrlRequestCodec,
      }],
      result: browserAgentOpenUrlResultCodec,
    },
    'agentEnhancer/browserAgentQuotePage': {
      service: 'agentEnhancer',
      implementation: 'browserAgentQuotePage',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: browserAgentQuotePageRequestCodec,
        strictCodec: browserAgentQuotePageRequestCodec,
      }],
      result: browserAgentQuotePageResultCodec,
    },
    'agentEnhancer/browserAgentLaunchBrowser': {
      service: 'agentEnhancer',
      implementation: 'browserAgentLaunchBrowser',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: browserAgentLaunchBrowserRequestCodec,
        strictCodec: browserAgentLaunchBrowserRequestCodec,
      }],
      result: browserAgentLaunchBrowserResultCodec,
    },
    'agentEnhancer/browserAgentSetBrowser': {
      service: 'agentEnhancer',
      implementation: 'browserAgentSetBrowser',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: browserAgentSetBrowserRequestCodec,
        strictCodec: browserAgentSetBrowserRequestCodec,
      }],
      result: browserAgentSetBrowserResultCodec,
    },
    'agentEnhancer/browserAgentSelectTab': {
      service: 'agentEnhancer',
      implementation: 'browserAgentSelectTab',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: browserAgentSelectTabRequestCodec,
        strictCodec: browserAgentSelectTabRequestCodec,
      }],
      result: browserAgentSelectTabResultCodec,
    },
    'agentEnhancer/browserAgentDemoRecipes': {
      service: 'agentEnhancer',
      implementation: 'browserAgentDemoRecipes',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: browserAgentDemoRecipesRequestCodec,
        strictCodec: browserAgentDemoRecipesRequestCodec,
      }],
      result: browserAgentDemoRecipesResultCodec,
    },
    'agentEnhancer/browserAgentCollectRecipes': {
      service: 'agentEnhancer',
      implementation: 'browserAgentCollectRecipes',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: browserAgentCollectRecipesRequestCodec,
        strictCodec: browserAgentCollectRecipesRequestCodec,
      }],
      result: browserAgentCollectRecipesResultCodec,
    },
    'agentEnhancer/browserAgentThumbnail': {
      service: 'agentEnhancer',
      implementation: 'browserAgentThumbnail',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: browserAgentThumbnailRequestCodec,
        strictCodec: browserAgentThumbnailRequestCodec,
      }],
      result: browserAgentThumbnailResultCodec,
    },
    'agentEnhancer/browserAgentDemo': {
      service: 'agentEnhancer',
      implementation: 'browserAgentDemo',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: browserAgentDemoRequestCodec,
        strictCodec: browserAgentDemoRequestCodec,
      }],
      result: browserAgentDemoResultCodec,
    },
    'agentEnhancer/browserAgentSetTabReadOnly': {
      service: 'agentEnhancer',
      implementation: 'browserAgentSetTabReadOnly',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: browserAgentSetTabReadOnlyRequestCodec,
        strictCodec: browserAgentSetTabReadOnlyRequestCodec,
      }],
      result: browserAgentSetTabReadOnlyResultCodec,
    },
    'agentEnhancer/listInstructionsSkills': {
      service: 'agentEnhancer',
      implementation: 'listInstructionsSkills',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: listInstructionsSkillsRequestCodec,
        strictCodec: listInstructionsSkillsRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: instructionsSkillsSnapshotCodec,
    },
    'agentEnhancer/createWorkspaceAgents': {
      service: 'agentEnhancer',
      implementation: 'createWorkspaceAgents',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: createWorkspaceAgentsRequestCodec,
        strictCodec: createWorkspaceAgentsRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: createWorkspaceAgentsResultCodec,
    },
    'agentEnhancer/createWorkspaceSkill': {
      service: 'agentEnhancer',
      implementation: 'createWorkspaceSkill',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: createWorkspaceSkillRequestCodec,
        strictCodec: createWorkspaceSkillRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: createWorkspaceSkillResultCodec,
    },
    'agentEnhancer/installSkillFromGit': {
      service: 'agentEnhancer',
      implementation: 'installSkillFromGit',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: installSkillFromGitRequestCodec,
        strictCodec: installSkillFromGitRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: installSkillFromGitResultCodec,
    },
    'agentEnhancer/uninstallSkill': {
      service: 'agentEnhancer',
      implementation: 'uninstallSkill',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: uninstallSkillRequestCodec,
        strictCodec: uninstallSkillRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: uninstallSkillResultCodec,
    },
    'agentEnhancer/installSkillFromZip': {
      service: 'agentEnhancer',
      implementation: 'installSkillFromZip',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: installSkillFromZipRequestCodec,
        strictCodec: installSkillFromZipRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: installSkillFromZipResultCodec,
    },
    'agentEnhancer/updateSkillFromGit': {
      service: 'agentEnhancer',
      implementation: 'updateSkillFromGit',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: updateSkillFromGitRequestCodec,
        strictCodec: updateSkillFromGitRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: updateSkillFromGitResultCodec,
    },
    'agentEnhancer/readSkillDocument': {
      service: 'agentEnhancer',
      implementation: 'readSkillDocument',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: readSkillDocumentRequestCodec,
        strictCodec: readSkillDocumentRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: readSkillDocumentResultCodec,
    },
    'agentEnhancer/getSkillInstallProgress': {
      service: 'agentEnhancer',
      implementation: 'getSkillInstallProgress',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: getSkillInstallProgressRequestCodec,
        strictCodec: getSkillInstallProgressRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: getSkillInstallProgressResultCodec,
    },
    'agentEnhancer/listWebChatWorkspaces': {
      service: 'agentEnhancer',
      implementation: 'listWebChatWorkspaces',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: listWebChatWorkspacesRequestCodec,
        strictCodec: listWebChatWorkspacesRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: listWebChatWorkspacesResultCodec,
    },
    'agentEnhancer/createWebChatWorkspace': {
      service: 'agentEnhancer',
      implementation: 'createWebChatWorkspace',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: createWebChatWorkspaceRequestCodec,
        strictCodec: createWebChatWorkspaceRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: createWebChatWorkspaceResultCodec,
    },
    'agentEnhancer/importWebChatHistory': {
      service: 'agentEnhancer',
      implementation: 'importWebChatHistory',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: importWebChatHistoryRequestCodec,
        strictCodec: importWebChatHistoryRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: importWebChatHistoryResultCodec,
    },
    'agentEnhancer/parseWebChatExport': {
      service: 'agentEnhancer',
      implementation: 'parseWebChatExport',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: parseWebChatExportRequestCodec,
        strictCodec: parseWebChatExportRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: parseWebChatExportResultCodec,
    },
    'agentEnhancer/resolveWebChatShareLink': {
      service: 'agentEnhancer',
      implementation: 'resolveWebChatShareLink',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: resolveWebChatShareLinkRequestCodec,
        strictCodec: resolveWebChatShareLinkRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: resolveWebChatShareLinkResultCodec,
    },
    'agentEnhancer/loadWebChatLoginSnapshot': {
      service: 'agentEnhancer',
      implementation: 'loadWebChatLoginSnapshot',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: loadWebChatLoginSnapshotRequestCodec,
        strictCodec: loadWebChatLoginSnapshotRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: loadWebChatLoginSnapshotResultCodec,
    },
    'agentEnhancer/saveWebChatLoginSnapshot': {
      service: 'agentEnhancer',
      implementation: 'saveWebChatLoginSnapshot',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: saveWebChatLoginSnapshotRequestCodec,
        strictCodec: saveWebChatLoginSnapshotRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: saveWebChatLoginSnapshotResultCodec,
    },
    'agentEnhancer/clearWebChatLoginSnapshot': {
      service: 'agentEnhancer',
      implementation: 'clearWebChatLoginSnapshot',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: clearWebChatLoginSnapshotRequestCodec,
        strictCodec: clearWebChatLoginSnapshotRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: clearWebChatLoginSnapshotResultCodec,
    },
  },
}, z)

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    'agent-enhancer/forbidden': {}
    'agent-enhancer/failed': {
      code: AuxiliaryErrorCode
      webChatCode?: WebChatImportErrorCode
      sessionId?: SessionId
    }
  }
}

const checkpointScopeSchema = z.enum(['conversation', 'conversation-and-files'])
export const checkpointRollbackRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
  turn: z.number().int().positive(),
  operation: z.enum(['rollback', 'undo']).optional(),
  scope: checkpointScopeSchema.optional(),
  // Timeline cards pin the tip by atSeq (turn numbers reuse after undo).
  atSeq: z.number().int().nonnegative().optional(),
})
const checkpointMessageSchema = z.strictObject({
  seq: z.number().int().nonnegative(),
  type: z.string(),
  text: z.string(),
  sourceKind: z.string().optional(),
})
const checkpointFileSchema = z.strictObject({
  path: z.string(),
  change: z.enum(['create', 'modify', 'delete']),
})
const checkpointConflictSchema = z.strictObject({
  path: z.string(),
  reason: z.enum([
    'unsafe-path',
    'symlink',
    'not-regular-file',
    'binary',
    'too-large',
    'invalid-before-image',
    'invalid-after-image',
    'hash-mismatch',
  ]),
  expectedHash: z.string().optional(),
  actualHash: z.string().nullable().optional(),
})
const checkpointUnavailableSchema = z.enum([
  'checkpoint-not-found',
  'incomplete-checkpoint',
  'prompt-non-text-content',
  'workspace-capture-failed',
  'session-changed',
  'session-running',
  'permission-denied',
  'rollback-disabled',
  'incompatible-session',
  'compacted-surface',
  'subagent-session',
  'unknown-surface',
  'already-restored',
  'covered-by-earlier-restore',
])
const checkpointPreviewSchema = z.strictObject({
  sessionId: sessionIdSchema,
  turn: z.number().int().positive(),
  operation: z.enum(['rollback', 'undo']).optional(),
  scope: checkpointScopeSchema.optional(),
  tipTurn: z.number().int().positive().optional(),
  atSeq: z.number().int().nonnegative().optional(),
  messages: z.array(checkpointMessageSchema),
  files: z.array(checkpointFileSchema),
  conflicts: z.array(checkpointConflictSchema),
  unavailable: z.array(checkpointUnavailableSchema),
})
const checkpointResultSchema = z.strictObject({
  sessionId: sessionIdSchema,
  turn: z.number().int().positive(),
  draft: z.string(),
})
export const checkpointSummariesRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
})
const checkpointGapSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('prompt'), reason: z.literal('non-text-content') }).strict(),
  z.object({ type: z.literal('workspace'), reason: z.literal('capture-failed') }).strict(),
])
const checkpointTurnSummarySchema = z.strictObject({
  turn: z.number().int().positive(),
  coverage: z.enum(['complete', 'partial']),
  fileCount: z.number().int().nonnegative(),
  createdAt: z.number().int().nonnegative(),
  atSeq: z.number().int().nonnegative(),
  prompt: z.string(),
  promptPreview: z.string(),
  files: z.array(checkpointFileSchema),
  gaps: z.array(checkpointGapSchema),
  rolledBack: z.boolean(),
  tip: z.boolean(),
})
const liveActivityStatsSchema = z.strictObject({
  turns: z.number().int().nonnegative(),
  steps: z.number().int().nonnegative(),
  checkpoints: z.number().int().nonnegative(),
  liveCheckpoints: z.number().int().nonnegative(),
})
const checkpointSummariesResultSchema = z.strictObject({
  sessionId: sessionIdSchema,
  activity: liveActivityStatsSchema,
  turns: z.array(checkpointTurnSummarySchema),
})
export const checkpointCutRequestSchema = z.strictObject({
  sessionId: sessionIdSchema,
})
const checkpointCutViewSchema = z.strictObject({
  hideTurnsFrom: z.number().int().positive(),
  cutSeq: z.number().int().nonnegative(),
  restoredAtSeq: z.number().int().nonnegative(),
  draftPrompt: z.string(),
  scope: checkpointScopeSchema,
})
const checkpointCutResultSchema = z.strictObject({
  sessionId: sessionIdSchema,
  cut: checkpointCutViewSchema.nullable(),
})
const checkpointRequestCodec = codec('dsh-agent-enhancer#CheckpointRollbackRequest', checkpointRollbackRequestSchema)
const checkpointPreviewCodec = codec('dsh-agent-enhancer#CheckpointRollbackPreview', checkpointPreviewSchema)
const checkpointResultCodec = codec('dsh-agent-enhancer#CheckpointRollbackResult', checkpointResultSchema)
const checkpointSummariesRequestCodec = codec(
  'dsh-agent-enhancer#CheckpointSummariesRequest',
  checkpointSummariesRequestSchema,
)
const checkpointSummariesResultCodec = codec(
  'dsh-agent-enhancer#CheckpointSummariesResult',
  checkpointSummariesResultSchema,
)
const checkpointCutRequestCodec = codec(
  'dsh-agent-enhancer#CheckpointCutRequest',
  checkpointCutRequestSchema,
)
const checkpointCutResultCodec = codec(
  'dsh-agent-enhancer#CheckpointCutResult',
  checkpointCutResultSchema,
)

export const checkpointRemoteInfo = createTypertRemoteInfo({
  package: 'dsh-agent-enhancer',
  methods: {
    'checkpointRollback/preview': {
      service: 'checkpointRollback',
      implementation: 'preview',
      invocation: { kind: 'direct' },
      parameters: [{ name: 'request', source: 'json', codec: checkpointRequestCodec, strictCodec: checkpointRequestCodec }],
      cancellation: { parameter: 'signal' },
      result: checkpointPreviewCodec,
    },
    'checkpointRollback/execute': {
      service: 'checkpointRollback',
      implementation: 'execute',
      invocation: { kind: 'direct' },
      parameters: [{ name: 'request', source: 'json', codec: checkpointRequestCodec, strictCodec: checkpointRequestCodec }],
      cancellation: { parameter: 'signal' },
      result: checkpointResultCodec,
    },
    'checkpointRollback/summaries': {
      service: 'checkpointRollback',
      implementation: 'summaries',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: checkpointSummariesRequestCodec,
        strictCodec: checkpointSummariesRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: checkpointSummariesResultCodec,
    },
    'checkpointRollback/getCut': {
      service: 'checkpointRollback',
      implementation: 'getCut',
      invocation: { kind: 'direct' },
      parameters: [{
        name: 'request',
        source: 'json',
        codec: checkpointCutRequestCodec,
        strictCodec: checkpointCutRequestCodec,
      }],
      cancellation: { parameter: 'signal' },
      result: checkpointCutResultCodec,
    },
  },
}, z)

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    'agent-enhancer/rollback-failed': { code: CheckpointRollbackErrorCode }
  }
}
