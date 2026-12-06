import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { AuxiliaryError } from '../../errors.ts'
import type { AuxiliaryErrorCode } from '../../errors.ts'
import type {
  ListSessionMoveTargetsRequest,
  ListSessionMoveTargetsResult,
  MoveSessionRequest,
  MoveSessionResult,
} from '../../host/session-move/move.ts'

type RemoteResult<T> =
  | { readonly ok: true, readonly value: T }
  | {
    readonly ok: false
    readonly error: {
      readonly code: string
      readonly message?: string
      readonly details?: { readonly code?: string, readonly message?: string }
    }
  }

function auxiliaryCode(code: string | undefined, fallback: AuxiliaryErrorCode): AuxiliaryErrorCode {
  if (code === undefined) return fallback
  const known = [
    'SESSION_BUSY', 'SESSION_OPEN', 'SESSION_MOVE_FAILED', 'SESSION_DELETE_FAILED', 'MODEL_FAILED',
  ] as const satisfies readonly AuxiliaryErrorCode[]
  for (const entry of known) {
    if (entry === code) return entry
  }
  return fallback
}

function remoteMessage(error: {
  readonly message?: string
  readonly details?: { readonly message?: string }
}): string | undefined {
  if (typeof error.message === 'string' && error.message.trim() !== '') return error.message.trim()
  if (typeof error.details?.message === 'string' && error.details.message.trim() !== '') {
    return error.details.message.trim()
  }
  return undefined
}

type ListCall = (
  request: ListSessionMoveTargetsRequest,
  signal?: AbortSignal,
) => Promise<RemoteResult<ListSessionMoveTargetsResult>>

type MoveCall = (
  request: MoveSessionRequest,
  signal?: AbortSignal,
) => Promise<RemoteResult<MoveSessionResult>>

function agentEnhancerNamespace(remote: unknown, fallback: AuxiliaryErrorCode): object {
  if (remote === undefined || remote === null || typeof remote !== 'object') {
    throw new AuxiliaryError(fallback, 'remote is not ready')
  }
  const namespace = Reflect.get(remote, 'agentEnhancer') as object | undefined
  if (namespace === undefined || namespace === null || typeof namespace !== 'object') {
    throw new AuxiliaryError(fallback, 'agentEnhancer remote is unavailable')
  }
  return namespace
}

export const agentEnhancerListSessionMoveTargets = {
  async invoke(remote: unknown, sessionId: SessionId, signal?: AbortSignal) {
    const namespace = agentEnhancerNamespace(remote, 'SESSION_MOVE_FAILED')
    const call = Reflect.get(namespace, 'listSessionMoveTargets') as ListCall | undefined
    if (typeof call !== 'function') {
      throw new AuxiliaryError('SESSION_MOVE_FAILED', 'listSessionMoveTargets remote is unavailable')
    }
    let result: RemoteResult<ListSessionMoveTargetsResult>
    try {
      result = await call.apply(namespace, [{ sessionId }, signal])
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) throw error
      throw new AuxiliaryError(
        'SESSION_MOVE_FAILED',
        error instanceof Error ? error.message : String(error),
      )
    }
    if (!result.ok) {
      const code = result.error.code === 'agent-enhancer/failed'
        ? auxiliaryCode(result.error.details?.code, 'SESSION_MOVE_FAILED')
        : 'SESSION_MOVE_FAILED'
      throw new AuxiliaryError(code, remoteMessage(result.error))
    }
    return result.value
  },
}

export const agentEnhancerMoveSession = {
  async invoke(
    remote: unknown,
    sessionId: SessionId,
    targetWorkspaceId: string,
    signal?: AbortSignal,
  ) {
    const namespace = agentEnhancerNamespace(remote, 'SESSION_MOVE_FAILED')
    const call = Reflect.get(namespace, 'moveSession') as MoveCall | undefined
    if (typeof call !== 'function') {
      throw new AuxiliaryError('SESSION_MOVE_FAILED', 'moveSession remote is unavailable')
    }
    let result: RemoteResult<MoveSessionResult>
    try {
      result = await call.apply(namespace, [{ sessionId, targetWorkspaceId }, signal])
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) throw error
      throw new AuxiliaryError(
        'SESSION_MOVE_FAILED',
        error instanceof Error ? error.message : String(error),
      )
    }
    if (!result.ok) {
      const code = result.error.code === 'agent-enhancer/failed'
        ? auxiliaryCode(result.error.details?.code, 'SESSION_MOVE_FAILED')
        : 'SESSION_MOVE_FAILED'
      throw new AuxiliaryError(code, remoteMessage(result.error))
    }
    return result.value
  },
}
