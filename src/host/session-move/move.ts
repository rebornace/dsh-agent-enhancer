import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs'
import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { workspaceMainDirectory, type WorkspaceCwdRecord, type WorkspaceRegistryCwdFace } from '../workspace-cwd.ts'
import { readSessionLogCwd, readSessionLogHeader, rewriteSessionLogFile } from './header-rewrite.ts'
import {
  findSessionDirs,
  isSessionLogFilename,
  pluginDataRoot,
  projectKey,
  sessionDir,
  sessionsRoot,
} from './paths.ts'

const SESSION_ID_RE = /^session-[0-9a-fA-F-]{36}$/

export type SessionMoveErrorCode =
  | 'INVALID_ID'
  | 'BUSY'
  | 'OPEN'
  | 'SAME_WORKSPACE'
  | 'TARGET_MISSING'
  | 'COLLISION'
  | 'NOT_FOUND'
  | 'UNSUPPORTED'
  | 'FAILED'

export class SessionMoveError extends Error {
  constructor(
    readonly code: SessionMoveErrorCode,
    message: string,
  ) {
    super(message)
    this.name = 'SessionMoveError'
  }
}

export interface SessionMoveTarget {
  readonly id: string
  readonly title: string
  readonly cwd: string
  readonly sessionCount: number
  readonly current: boolean
}

export interface ListSessionMoveTargetsRequest {
  readonly sessionId: SessionId
}

export interface ListSessionMoveTargetsResult {
  readonly items: readonly SessionMoveTarget[]
  readonly sourceWorkspaceId: string | null
  readonly sourceCwd: string | null
}

export interface MoveSessionRequest {
  readonly sessionId: SessionId
  readonly targetWorkspaceId: string
}

export interface MoveSessionResult {
  readonly ok: true
  readonly sessionId: SessionId
  readonly sourceWorkspaceId: string | null
  readonly targetWorkspaceId: string
  readonly sourceCwd: string | null
  readonly targetCwd: string
  readonly membershipOnly: boolean
  readonly unloaded: boolean
  readonly detail: string
}

type WorkspaceEntity = WorkspaceCwdRecord & {
  readonly id: string
  readonly title?: string
  readonly sessionIds: readonly string[]
  attachSession: (sessionId: SessionId) => Promise<void>
  detachSession: (sessionId: SessionId) => Promise<void>
}

type WorkspaceRegistryFace = WorkspaceRegistryCwdFace & {
  list: () => WorkspaceEntity[]
  get?: (id: string) => WorkspaceEntity | undefined
  /** Private Maps on WorkspaceRegistry — duck-typed so attach sees the rewritten cwd. */
  headers?: Map<string, unknown>
  sessionPaths?: Map<string, string>
  missingSessionPaths?: Set<string>
  invalidSessionPaths?: Map<string, string>
}

function serviceOf(ctx: Context, key: string): unknown {
  try {
    return ctx.get(key as never)
  } catch {
    return undefined
  }
}

function workspaceRegistryOf(ctx: Context): WorkspaceRegistryFace | undefined {
  const registry = serviceOf(ctx, 'workspaceRegistry') as WorkspaceRegistryFace | undefined
  if (registry === undefined || typeof registry.list !== 'function') return undefined
  return registry
}

function probeBusy(ctx: Context, sessionId: string): { busy: boolean, detail: string } {
  const agents = serviceOf(ctx, 'agents') as { get?: (id: string) => unknown } | undefined
  if (agents === undefined || typeof agents.get !== 'function') {
    return { busy: false, detail: 'agents-unavailable' }
  }
  let agent: unknown
  try {
    agent = agents.get(sessionId)
  } catch {
    agent = undefined
  }
  if (agent === undefined || agent === null) return { busy: false, detail: 'no-live-agent' }
  const face = agent as {
    status?: unknown
    session?: { getSnapshot?: () => { running?: boolean, pendingInteraction?: unknown } }
    getSnapshot?: () => { running?: boolean, pendingInteraction?: unknown }
  }
  if (face.status === 'running') return { busy: true, detail: 'running' }
  const snapshot = face.session?.getSnapshot?.() ?? face.getSnapshot?.()
  if (snapshot?.running === true) return { busy: true, detail: 'running' }
  if (snapshot?.pendingInteraction !== undefined && snapshot.pendingInteraction !== null) {
    return { busy: true, detail: 'pending-interaction' }
  }
  return { busy: false, detail: 'agent-idle' }
}

function isResident(ctx: Context, sessionId: string): boolean {
  const sessions = serviceOf(ctx, 'sessions') as { get?: (id: string) => unknown } | undefined
  if (sessions === undefined || typeof sessions.get !== 'function') return false
  try {
    return sessions.get(sessionId) !== undefined
  } catch {
    return false
  }
}

async function unloadLiveSession(
  ctx: Context,
  sessionId: string,
): Promise<{ unloaded: boolean, detail: string }> {
  const sessions = serviceOf(ctx, 'sessions') as {
    get?: (id: string) => unknown
    liveEntryFor?: (session: unknown) => { detach?: () => void } | unknown
    detachEntered?: (entry: unknown) => void
  } | undefined
  if (sessions === undefined || typeof sessions.get !== 'function') {
    return { unloaded: false, detail: 'sessions-unavailable' }
  }
  let session: unknown
  try {
    session = sessions.get(sessionId)
  } catch (error) {
    return { unloaded: false, detail: `get-failed: ${error instanceof Error ? error.message : String(error)}` }
  }
  if (session === undefined || session === null) return { unloaded: false, detail: 'not-resident' }
  if (typeof sessions.liveEntryFor !== 'function') {
    return { unloaded: false, detail: 'no-liveEntryFor' }
  }
  try {
    const entry = sessions.liveEntryFor(session) as { detach?: () => void }
    if (entry === undefined || entry === null) return { unloaded: false, detail: 'no-entry' }
    if (typeof entry.detach === 'function') entry.detach()
    else if (typeof sessions.detachEntered === 'function') sessions.detachEntered(entry)
    else return { unloaded: false, detail: 'no-detach' }
  } catch (error) {
    return { unloaded: false, detail: `unload-failed: ${error instanceof Error ? error.message : String(error)}` }
  }
  return isResident(ctx, sessionId)
    ? { unloaded: false, detail: 'still-resident' }
    : { unloaded: true, detail: 'detached' }
}

/**
 * Path written into the session header and used for projectKey.
 * Desktop 0.4 stores it as the default environment's main directory.
 */
function workspaceCwd(registry: WorkspaceRegistryFace, workspace: WorkspaceEntity): string {
  const path = workspaceMainDirectory(registry, workspace)
  if (typeof path !== 'string' || path.trim() === '') {
    throw new SessionMoveError('UNSUPPORTED', `workspace ${workspace.id} has no path`)
  }
  try {
    const real = realpathSync(path)
    if (!statSync(real).isDirectory()) {
      throw new SessionMoveError('TARGET_MISSING', `workspace folder is missing: ${path}`)
    }
  } catch (error) {
    if (error instanceof SessionMoveError) throw error
    throw new SessionMoveError('TARGET_MISSING', `workspace folder is missing: ${path}`)
  }
  return path
}

/**
 * Official WorkspaceRegistry.readSessionHeader returns a cached header and never
 * re-reads disk while the entry exists. After we rewrite cwd on disk we must
 * seed that cache so later readers see the rewritten header.
 */
function seedRegistryHeader(
  registry: WorkspaceRegistryFace,
  sessionId: SessionId,
  header: Record<string, unknown>,
  canonicalCwd: string,
): void {
  registry.headers?.set(sessionId, header)
  registry.sessionPaths?.set(sessionId, canonicalCwd)
  registry.missingSessionPaths?.delete(sessionId)
  registry.invalidSessionPaths?.delete(sessionId)
}

function seedFromLog(
  registry: WorkspaceRegistryFace,
  sessionId: SessionId,
  logPath: string,
  canonicalCwd: string,
): void {
  const header = readSessionLogHeader(logPath)
  if (header.cwd !== canonicalCwd) {
    throw new SessionMoveError(
      'FAILED',
      `rewritten log cwd is '${String(header.cwd)}', expected '${canonicalCwd}'`,
    )
  }
  seedRegistryHeader(registry, sessionId, header, canonicalCwd)
}

function findOwningWorkspace(
  registry: WorkspaceRegistryFace,
  sessionId: string,
): WorkspaceEntity | undefined {
  for (const workspace of registry.list()) {
    if (workspace.sessionIds.includes(sessionId as SessionId)) return workspace
  }
  return undefined
}

function findLogFiles(sessionDirectory: string): string[] {
  const out: string[] = []
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
        continue
      }
      if (entry.isFile() && isSessionLogFilename(entry.name)) out.push(full)
    }
  }
  walk(sessionDirectory)
  return out
}

function copyDirRecursive(source: string, target: string): void {
  mkdirSync(target, { recursive: true })
  cpSync(source, target, { recursive: true, force: true })
}

function removePathBestEffort(path: string): void {
  try {
    rmSync(path, { recursive: true, force: true })
  } catch {
    // best effort
  }
}

export function listSessionMoveTargetsNow(
  ctx: Context,
  request: ListSessionMoveTargetsRequest,
): ListSessionMoveTargetsResult {
  const sessionId = request.sessionId
  if (!SESSION_ID_RE.test(sessionId)) {
    throw new SessionMoveError('INVALID_ID', 'session id is not a valid session-<uuid>')
  }
  const registry = workspaceRegistryOf(ctx)
  if (registry === undefined) {
    throw new SessionMoveError('UNSUPPORTED', 'workspace registry is unavailable')
  }
  const owner = findOwningWorkspace(registry, sessionId)
  const items: SessionMoveTarget[] = []
  for (const workspace of registry.list()) {
    let cwd: string
    try {
      cwd = workspaceCwd(registry, workspace)
    } catch {
      continue
    }
    items.push({
      id: workspace.id,
      title: workspace.title?.trim() || workspace.id,
      cwd,
      sessionCount: workspace.sessionIds.length,
      current: owner?.id === workspace.id,
    })
  }
  return {
    items,
    sourceWorkspaceId: owner?.id ?? null,
    sourceCwd: owner !== undefined ? workspaceCwd(registry, owner) : null,
  }
}

export async function moveSessionNow(options: {
  readonly ctx: Context
  readonly request: MoveSessionRequest
  readonly signal: AbortSignal
}): Promise<MoveSessionResult> {
  options.signal.throwIfAborted()
  const sessionId = options.request.sessionId
  if (!SESSION_ID_RE.test(sessionId)) {
    throw new SessionMoveError('INVALID_ID', 'session id is not a valid session-<uuid>')
  }

  const busy = probeBusy(options.ctx, sessionId)
  if (busy.busy) {
    throw new SessionMoveError('BUSY', `session is busy (${busy.detail})`)
  }

  let unloaded = false
  if (isResident(options.ctx, sessionId)) {
    const unload = await unloadLiveSession(options.ctx, sessionId)
    unloaded = unload.unloaded
    if (!unloaded) {
      throw new SessionMoveError(
        'OPEN',
        `session is still open in memory (${unload.detail}); close it and try again`,
      )
    }
  }

  options.signal.throwIfAborted()
  const registry = workspaceRegistryOf(options.ctx)
  if (registry === undefined) {
    throw new SessionMoveError('UNSUPPORTED', 'workspace registry is unavailable')
  }

  const target = typeof registry.get === 'function'
    ? registry.get(options.request.targetWorkspaceId)
    : registry.list().find(row => row.id === options.request.targetWorkspaceId)
  if (target === undefined) {
    throw new SessionMoveError('TARGET_MISSING', 'target workspace was not found')
  }

  let targetCwd: string
  try {
    targetCwd = workspaceCwd(registry, target)
  } catch (error) {
    throw error instanceof SessionMoveError
      ? error
      : new SessionMoveError('TARGET_MISSING', 'target workspace has no path')
  }
  if (!existsSync(targetCwd) || !statSync(targetCwd).isDirectory()) {
    throw new SessionMoveError('TARGET_MISSING', `target workspace folder is missing: ${targetCwd}`)
  }

  const source = findOwningWorkspace(registry, sessionId)
  if (source?.id === target.id) {
    throw new SessionMoveError('SAME_WORKSPACE', 'session is already in the target workspace')
  }

  const sourceCwd = source !== undefined ? workspaceCwd(registry, source) : null

  // Membership-only repair: cwd already matches target, ledger just missing.
  const dirs = await findSessionDirs(sessionId)
  if (dirs.length > 1) {
    throw new SessionMoveError(
      'COLLISION',
      `session id appears under ${dirs.length} project directories; refuse to move`,
    )
  }

  let logCwd: string | undefined
  if (dirs.length === 1) {
    const logs = findLogFiles(dirs[0]!)
    if (logs.length > 0) {
      try {
        logCwd = readSessionLogCwd(logs[0]!)
      } catch {
        logCwd = undefined
      }
    }
  }

  const alreadyAtTarget = logCwd !== undefined && (() => {
    try {
      return realpathSync(logCwd) === targetCwd
    } catch {
      return logCwd === targetCwd
    }
  })()
  if (alreadyAtTarget) {
    options.signal.throwIfAborted()
    try {
      const logPath = findLogFiles(dirs[0]!)[0]
      if (logPath !== undefined) seedFromLog(registry, sessionId, logPath, targetCwd)
      else seedRegistryHeader(registry, sessionId, { type: 'session', id: sessionId, cwd: targetCwd }, targetCwd)
      if (source !== undefined) await source.detachSession(sessionId)
      await target.attachSession(sessionId)
    } catch (error) {
      throw new SessionMoveError(
        'FAILED',
        `membership repair failed: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
    return {
      ok: true,
      sessionId,
      sourceWorkspaceId: source?.id ?? null,
      targetWorkspaceId: target.id,
      sourceCwd,
      targetCwd,
      membershipOnly: true,
      unloaded,
      detail: 'membership-repaired',
    }
  }

  if (dirs.length === 0) {
    throw new SessionMoveError('NOT_FOUND', 'session log directory was not found on disk')
  }

  const sourceDir = dirs[0]!
  const root = sessionsRoot()
  const destDir = sessionDir(root, targetCwd, sessionId)
  if (existsSync(destDir)) {
    throw new SessionMoveError('COLLISION', `target already has session directory: ${destDir}`)
  }

  options.signal.throwIfAborted()
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupRoot = join(pluginDataRoot(), 'session-move-backup', sessionId, stamp)
  mkdirSync(backupRoot, { recursive: true })
  copyDirRecursive(sourceDir, join(backupRoot, 'session'))

  const stagingParent = join(pluginDataRoot(), 'session-move-staging')
  mkdirSync(stagingParent, { recursive: true })
  const stagingDir = mkdtempSync(join(stagingParent, `${sessionId}-`))
  let movedToTarget = false
  let sourceRemoved = false

  try {
    copyDirRecursive(sourceDir, stagingDir)
    const stagedLogs = findLogFiles(stagingDir)
    if (stagedLogs.length === 0) {
      throw new SessionMoveError('NOT_FOUND', 'no session log files found to rewrite')
    }
    for (const logPath of stagedLogs) {
      rewriteSessionLogFile(logPath, targetCwd)
    }

    options.signal.throwIfAborted()
    // Move source aside outside sessions/ so findLog cannot see a duplicate id.
    const asideDir = join(backupRoot, 'source-aside')
    renameSync(sourceDir, asideDir)
    sourceRemoved = true

    mkdirSync(join(root, projectKey(targetCwd)), { recursive: true })
    renameSync(stagingDir, destDir)
    movedToTarget = true

    options.signal.throwIfAborted()
    try {
      const primaryLog = findLogFiles(destDir)[0]
      if (primaryLog === undefined) {
        throw new SessionMoveError('NOT_FOUND', 'moved session has no log to seed registry from')
      }
      seedFromLog(registry, sessionId, primaryLog, targetCwd)
      if (source !== undefined) {
        try {
          await source.detachSession(sessionId)
        } catch {
          // Source may already lack membership after path move; continue to attach.
        }
      }
      await target.attachSession(sessionId)
    } catch (error) {
      // Roll files back, then rethrow.
      if (movedToTarget && existsSync(destDir)) {
        removePathBestEffort(destDir)
        movedToTarget = false
      }
      if (sourceRemoved && existsSync(asideDir) && !existsSync(sourceDir)) {
        mkdirSync(join(sourceDir, '..'), { recursive: true })
        renameSync(asideDir, sourceDir)
        sourceRemoved = false
      }
      throw new SessionMoveError(
        'FAILED',
        `registry update failed: ${error instanceof Error ? error.message : String(error)}`,
      )
    }

    removePathBestEffort(asideDir)
    // Keep backup for a while; do not delete — operators may need it.

    return {
      ok: true,
      sessionId,
      sourceWorkspaceId: source?.id ?? null,
      targetWorkspaceId: target.id,
      sourceCwd,
      targetCwd,
      membershipOnly: false,
      unloaded,
      detail: 'moved',
    }
  } catch (error) {
    if (!(error instanceof SessionMoveError)) {
      // Best-effort rollback for unexpected failures.
      if (movedToTarget && existsSync(destDir)) removePathBestEffort(destDir)
      const asideDir = join(backupRoot, 'source-aside')
      if (sourceRemoved && existsSync(asideDir) && !existsSync(sourceDir)) {
        try {
          mkdirSync(join(sourceDir, '..'), { recursive: true })
          renameSync(asideDir, sourceDir)
        } catch {
          // leave backup
        }
      }
      if (existsSync(stagingDir)) removePathBestEffort(stagingDir)
      throw new SessionMoveError(
        'FAILED',
        error instanceof Error ? error.message : String(error),
      )
    }
    if (existsSync(stagingDir)) removePathBestEffort(stagingDir)
    throw error
  }
}

/** Test helper: purge empty staging leftovers. */
export async function clearSessionMoveStaging(): Promise<void> {
  const staging = join(pluginDataRoot(), 'session-move-staging')
  if (!existsSync(staging)) return
  for (const entry of await readdir(staging)) {
    await rm(join(staging, entry), { recursive: true, force: true })
  }
}
