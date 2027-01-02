import { isAbsolute, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { assertInsideAllowedRoots } from '../workspace-files/paths.ts'

/** Default UTF-8 byte cap for workspace text writes; browser collection passes its own larger cap. */
export const WORKSPACE_FILE_WRITE_MAX_BYTES = 2 * 1024 * 1024

export type WorkspaceFileWriteErrorCode =
  | 'SESSION_CHANGED'
  | 'FILE_NOT_FOUND'
  | 'FILE_DENIED'
  | 'FILE_TOO_LARGE'
  | 'FILE_WRITE_FAILED'

export class WorkspaceFileWriteError extends Error {
  constructor(
    readonly code: WorkspaceFileWriteErrorCode,
    message?: string,
  ) {
    super(message ?? code)
    this.name = 'WorkspaceFileWriteError'
  }
}

interface SessionHeader {
  readonly cwd?: string
}

interface SessionLike {
  readonly header?: SessionHeader
  requestHeader?(): SessionHeader
}

interface AgentLike {
  readonly session?: SessionLike
  readonly ctx?: { get?(name: string): unknown }
}

interface FsTarget {
  readonly key?: string
}

interface FileSystemLike {
  resolve(path: string, options?: { cwd?: string }): Promise<FsTarget>
  writeText(
    target: FsTarget,
    content: string,
    options?: unknown,
    signal?: AbortSignal,
    sandboxPolicy?: unknown,
  ): Promise<{ readonly version?: string }>
}

interface SandboxPolicyLike {
  resolve(input: { session?: SessionLike }): unknown
}

function softGet<T extends object>(
  holder: { get?(name: string): unknown } | undefined,
  name: string,
  method: string,
): T | undefined {
  if (holder === undefined || typeof holder.get !== 'function') return undefined
  try {
    const value = holder.get(name)
    if (typeof value !== 'object' || value === null) return undefined
    if (typeof Reflect.get(value, method) !== 'function') return undefined
    return value as T
  } catch {
    return undefined
  }
}

function sessionCwd(session: SessionLike | undefined): string {
  const header = session?.header
  if (typeof header?.cwd === 'string' && header.cwd.trim() !== '') return header.cwd
  try {
    const requested = session?.requestHeader?.()
    if (typeof requested?.cwd === 'string' && requested.cwd.trim() !== '') return requested.cwd
  } catch {
    // ignore
  }
  throw new WorkspaceFileWriteError('SESSION_CHANGED', 'Session workspace is unavailable')
}

function processPathOf(target: FsTarget, fallback: string): string {
  const key = typeof target.key === 'string' && target.key.trim() !== '' ? target.key : fallback
  return key
}

function mapFsError(error: unknown): never {
  const code = error !== null && typeof error === 'object'
    ? String(Reflect.get(error, 'code') ?? '')
    : ''
  const message = error instanceof Error ? error.message : String(error)
  switch (code) {
    case 'FS_NOT_FOUND':
      throw new WorkspaceFileWriteError('FILE_NOT_FOUND', message || 'File not found')
    case 'FS_TOO_LARGE':
      throw new WorkspaceFileWriteError('FILE_TOO_LARGE', message || 'File is too large to write here')
    case 'FS_SANDBOX_DENIED':
    case 'FS_PERMISSION_DENIED':
      throw new WorkspaceFileWriteError('FILE_DENIED', message || 'Permission denied')
    default:
      throw new WorkspaceFileWriteError('FILE_WRITE_FAILED', message || 'File write failed')
  }
}

function pickFs(agent: AgentLike | undefined, ctx: Context): FileSystemLike {
  const fromAgent = softGet<FileSystemLike>(agent?.ctx, 'fs', 'writeText')
  if (fromAgent !== undefined) return fromAgent
  const fromCtx = softGet<FileSystemLike>(ctx, 'fs', 'writeText')
  if (fromCtx !== undefined) return fromCtx
  try {
    const direct = Reflect.get(ctx as object, 'fs') as FileSystemLike | undefined
    if (direct !== undefined && typeof direct.writeText === 'function') return direct
  } catch {
    // ignore
  }
  throw new WorkspaceFileWriteError('FILE_WRITE_FAILED', 'Filesystem service is unavailable')
}

function pickPolicy(agent: AgentLike | undefined, ctx: Context): unknown {
  const sandbox = softGet<SandboxPolicyLike>(agent?.ctx, 'sandboxPolicy', 'resolve')
    ?? softGet<SandboxPolicyLike>(ctx, 'sandboxPolicy', 'resolve')
    ?? directService<SandboxPolicyLike>(ctx, 'sandboxPolicy', 'resolve')
  if (sandbox === undefined) return undefined
  try {
    return sandbox.resolve({ session: agent?.session })
  } catch {
    return undefined
  }
}

function directService<T extends object>(
  holder: object,
  name: string,
  method: string,
): T | undefined {
  try {
    const value = Reflect.get(holder, name)
    if (typeof value !== 'object' || value === null) return undefined
    if (typeof Reflect.get(value, method) !== 'function') return undefined
    return value as T
  } catch {
    return undefined
  }
}

async function resolveTarget(
  fs: FileSystemLike,
  workspaceRoot: string,
  path: string,
): Promise<{ readonly target: FsTarget, readonly absolutePath: string }> {
  const trimmed = path.trim()
  if (trimmed === '') throw new WorkspaceFileWriteError('FILE_NOT_FOUND', 'Path is empty')
  const target = await fs.resolve(trimmed, { cwd: workspaceRoot })
  const absolutePath = processPathOf(target, isAbsolute(trimmed) ? trimmed : resolve(workspaceRoot, trimmed))
  try {
    assertInsideAllowedRoots(workspaceRoot, [], absolutePath)
  } catch (error) {
    throw new WorkspaceFileWriteError(
      'FILE_DENIED',
      error instanceof Error ? error.message : 'Path is outside the session workspace',
    )
  }
  return { target, absolutePath }
}

export async function writeWorkspaceFileNow(options: {
  readonly ctx: Context
  readonly request: {
    readonly sessionId: SessionId
    readonly path: string
    readonly content: string
  }
  readonly signal: AbortSignal
  readonly maxBytes?: number
}): Promise<{ readonly path: string, readonly absolutePath: string, readonly bytes: number }> {
  options.signal.throwIfAborted()
  const agent = options.ctx.agents.get(options.request.sessionId) as AgentLike | undefined
  if (agent === undefined) {
    throw new WorkspaceFileWriteError('SESSION_CHANGED', 'Session is not available')
  }
  const content = options.request.content
  const bytes = Buffer.byteLength(content, 'utf8')
  const maxBytes = options.maxBytes !== undefined && Number.isFinite(options.maxBytes) && options.maxBytes > 0
    ? options.maxBytes
    : WORKSPACE_FILE_WRITE_MAX_BYTES
  if (bytes > maxBytes) {
    throw new WorkspaceFileWriteError(
      'FILE_TOO_LARGE',
      `Content exceeds the ${maxBytes} byte write limit`,
    )
  }
  const workspaceRoot = sessionCwd(agent.session)
  const fs = pickFs(agent, options.ctx)
  try {
    const { target, absolutePath } = await resolveTarget(fs, workspaceRoot, options.request.path)
    // 0.4.1 requires a createMode for shared files. 0.4.0 reads the third
    // argument as a write intent only when it carries `kind`, so this object is
    // an unconditional write on both hosts.
    await fs.writeText(target, content, { createMode: 0o644 }, options.signal, pickPolicy(agent, options.ctx))
    return {
      path: options.request.path,
      absolutePath,
      bytes,
    }
  } catch (error) {
    if (error instanceof WorkspaceFileWriteError) throw error
    if (options.signal.aborted) throw error
    mapFsError(error)
  }
}
