export const AUXILIARY_ERROR_CODES = [
  'MODEL_UNAVAILABLE', 'AUTO_ROUTE_UNCONFIGURED', 'MODEL_FAILED', 'INVALID_OUTPUT', 'SESSION_CHANGED', 'ROLLBACK_FAILED',
  'COMPACT_UNAVAILABLE', 'COMPACT_BUSY', 'COMPACT_FAILED', 'COMPACT_SUMMARY', 'COMPACT_CHANGED',
  'SESSION_BUSY', 'SESSION_MOVE_FAILED', 'SESSION_OPEN',
  'FILE_NOT_FOUND', 'FILE_DENIED', 'FILE_FAILED',
] as const
export type AuxiliaryErrorCode = typeof AUXILIARY_ERROR_CODES[number]
const MESSAGES: Record<AuxiliaryErrorCode, string> = {
  MODEL_UNAVAILABLE: 'No model is available for Agent Enhance',
  AUTO_ROUTE_UNCONFIGURED:
    'Auto routing is not configured. Open Settings → Built-in plugins → Agent Enhancer → Models & routing and map Instant / Thinking / Pro.',
  MODEL_FAILED: 'Auxiliary model request failed',
  INVALID_OUTPUT: 'Auxiliary model returned invalid output',
  SESSION_CHANGED: 'The session changed during the auxiliary request',
  ROLLBACK_FAILED: 'The draft could not be restored after a failed write',
  COMPACT_UNAVAILABLE: 'Official compaction is not available in this session',
  COMPACT_BUSY: 'Compaction is unavailable while the agent is busy',
  COMPACT_FAILED: 'Compaction did not finish; the conversation is unchanged or only partially updated',
  COMPACT_SUMMARY: 'Compaction could not produce a useful summary; the conversation is unchanged',
  COMPACT_CHANGED: 'History changed during compaction; the conversation is unchanged',
  SESSION_BUSY: 'The session has work in progress and cannot be moved yet',
  SESSION_MOVE_FAILED: 'Session move did not finish cleanly',
  SESSION_OPEN: 'The session is still open in memory and cannot be moved yet',
  FILE_NOT_FOUND: 'The file was not found',
  FILE_DENIED: 'Permission denied for this file path',
  FILE_FAILED: 'The file operation failed',
}
export class AuxiliaryError extends Error {
  constructor(readonly code: AuxiliaryErrorCode, message?: string) {
    super(message ?? MESSAGES[code])
    this.name = 'AuxiliaryError'
  }
}
