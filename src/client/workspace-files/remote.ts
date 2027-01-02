import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { AUXILIARY_ERROR_CODES, AuxiliaryError } from '../../errors.ts'
import type { AuxiliaryErrorCode } from '../../errors.ts'
import type {
  ListExtraFolderEntriesRequest,
  ListExtraFolderEntriesResult,
  ListExtraFoldersRequest,
  ListExtraFoldersResult,
} from '../../host/workspace-files/types.ts'

function auxiliaryCode(value: unknown, fallback: AuxiliaryErrorCode): AuxiliaryErrorCode {
  return typeof value === 'string' && (AUXILIARY_ERROR_CODES as readonly string[]).includes(value)
    ? value as AuxiliaryErrorCode
    : fallback
}

function agentFace(remote: unknown): object {
  if (remote === null || remote === undefined || typeof remote !== 'object') {
    throw new AuxiliaryError('FILE_FAILED', 'agentEnhancer remote is unavailable')
  }
  try {
    const face = Reflect.get(remote, 'agentEnhancer')
    if (face === null || face === undefined || typeof face !== 'object') {
      throw new AuxiliaryError('FILE_FAILED', 'agentEnhancer remote is unavailable')
    }
    return face as object
  } catch (error) {
    if (error instanceof AuxiliaryError) throw error
    throw new AuxiliaryError('FILE_FAILED', 'agentEnhancer remote is unavailable')
  }
}

type ListCall = (
  request: ListExtraFoldersRequest,
  signal?: AbortSignal,
) => Promise<RemoteResult<ListExtraFoldersResult>>

type EntriesCall = (
  request: ListExtraFolderEntriesRequest,
  signal?: AbortSignal,
) => Promise<RemoteResult<ListExtraFolderEntriesResult>>

async function listExtraFoldersCall(
  remote: unknown,
  method: 'listExtraFolders',
  request: ListExtraFoldersRequest,
  signal?: AbortSignal,
): Promise<ListExtraFoldersResult> {
  const namespace = agentFace(remote)
  const call = Reflect.get(namespace, method) as ListCall | undefined
  if (typeof call !== 'function') {
    throw new AuxiliaryError('FILE_FAILED', `${method} remote is unavailable`)
  }
  let result: RemoteResult<ListExtraFoldersResult>
  try {
    result = await call.apply(namespace, [request, signal])
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) throw error
    throw new AuxiliaryError('FILE_FAILED')
  }
  if (!result.ok) {
    const code = result.error.code === 'agent-enhancer/failed'
      ? auxiliaryCode(result.error.details.code, 'FILE_FAILED')
      : 'FILE_FAILED'
    throw new AuxiliaryError(code, result.error.message)
  }
  return result.value
}

export const agentEnhancerListExtraFolders = {
  invoke(remote: unknown, request: ListExtraFoldersRequest, signal?: AbortSignal) {
    return listExtraFoldersCall(remote, 'listExtraFolders', request, signal)
  },
}

export const agentEnhancerListExtraFolderEntries = {
  async invoke(remote: unknown, request: ListExtraFolderEntriesRequest, signal?: AbortSignal) {
    const namespace = agentFace(remote)
    const call = Reflect.get(namespace, 'listExtraFolderEntries') as EntriesCall | undefined
    if (typeof call !== 'function') {
      throw new AuxiliaryError('FILE_FAILED', 'listExtraFolderEntries remote is unavailable')
    }
    let result: RemoteResult<ListExtraFolderEntriesResult>
    try {
      result = await call.apply(namespace, [request, signal])
    } catch (error) {
      if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) throw error
      throw new AuxiliaryError('FILE_FAILED')
    }
    if (!result.ok) {
      const code = result.error.code === 'agent-enhancer/failed'
        ? auxiliaryCode(result.error.details.code, 'FILE_FAILED')
        : 'FILE_FAILED'
      throw new AuxiliaryError(code, result.error.message)
    }
    return result.value
  },
}
