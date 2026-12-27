import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { workspaceMainDirectory, type WorkspaceCwdRecord, type WorkspaceRegistryCwdFace } from '../workspace-cwd.ts'
import { retargetSessionEnvironment } from './environment-rewrite.ts'
import { readSessionLogCwd, readSessionLogHeader, rewriteSessionLogFile } from './header-rewrite.ts'
import {
  dshHome,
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

const CORDIS_EFFECT = Symbol.for('cordis.effect')

type FiberDisposables = {
  _disposables?: Iterable<unknown>
}

/**
 * Official prompt reuses `agents.get` even after the Session was detached,
 * then append fails with "cannot append outside a SessionStore". The owner
 * handle is discarded by the session controller. Resume also traces
 * `agents.ctx` to the caller fiber, so the lifecycle effect
 * `agentLoop.lifecycle(id)` lives on that caller, not on the registry.
 * Walk every Cordis fiber and dispose the matching effect.
 */
function* hostFibers(ctx: Context): Generator<FiberDisposables> {
  const registry = (ctx as Context & {
    registry?: { values?: () => Iterable<{ fibers?: Iterable<FiberDisposables> }> }
  }).registry
  if (registry !== undefined && typeof registry.values === 'function') {
    for (const runtime of registry.values()) {
      const fibers = runtime?.fibers
      if (fibers === undefined) continue
      for (const fiber of fibers) yield fiber
    }
  }
  const fiber = (ctx as Context & { fiber?: FiberDisposables }).fiber
  if (fiber !== undefined) yield fiber
}

function findLifecycleDisposer(ctx: Context, sessionId: string): (() => unknown) | undefined {
  const label = `agentLoop.lifecycle(${sessionId})`
  for (const fiber of hostFibers(ctx)) {
    const disposables = fiber._disposables
    if (disposables === undefined) continue
    for (const dispose of disposables) {
      if (typeof dispose !== 'function') continue
      const meta = (dispose as { [CORDIS_EFFECT]?: { label?: string } })[CORDIS_EFFECT]
      if (meta?.label === label) return dispose as () => unknown
    }
  }
  return undefined
}

async function releaseDetachedIdleAgent(ctx: Context, sessionId: string): Promise<void> {
  if (isResident(ctx, sessionId)) return
  const agents = serviceOf(ctx, 'agents') as { get?: (id: string) => unknown } | undefined
  if (agents === undefined || typeof agents.get !== 'function') return
  let agent: unknown
  try {
    agent = agents.get(sessionId)
  } catch {
    agent = undefined
  }
  if (agent === undefined || agent === null) return

  const busy = probeBusy(ctx, sessionId)
  if (busy.busy) {
    throw new SessionMoveError('BUSY', `session is busy (${busy.detail})`)
  }

  const dispose = findLifecycleDisposer(ctx, sessionId)
  let released = false
  if (dispose !== undefined) {
    await dispose()
    released = true
  }
  if (!released) {
    throw new SessionMoveError(
      'OPEN',
      'session agent is still live after unload; close it and try again',
    )
  }

  const deadline = Date.now() + 1500
  while (Date.now() < deadline) {
    try {
      if (agents.get(sessionId) === undefined) return
    } catch {
      return
    }
    await sleep(20)
  }
  throw new SessionMoveError(
    'OPEN',
    'session agent is still live after unload; close it and try again',
  )
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

interface ProjectionCacheTable {
  get?: (key: string) => unknown | Promise<unknown>
  put?: (key: string, value: unknown) => unknown | Promise<unknown>
  set?: (key: string, value: unknown) => unknown | Promise<unknown>
}

function projectionCachePath(sessionId: string): string {
  return join(dshHome(), 'storages', 'session_projcache', 'sessions', `${sessionId}.json`)
}

function projectionCacheTable(ctx: Context): ProjectionCacheTable | undefined {
  try {
    const facility = ctx.get('storageDomain' as never) as {
      get?: (name: string) => { table?: (name: string) => ProjectionCacheTable } | undefined
    } | undefined
    const domain = facility?.get?.('session_projcache')
    const table = domain?.table?.('sessions')
    return table
  } catch {
    return undefined
  }
}

function rowValue(row: unknown): unknown {
  if (row !== null && typeof row === 'object' && 'val' in row) return (row as { val: unknown }).val
  return row
}

function withRowValue(row: unknown, value: unknown): unknown {
  if (row !== null && typeof row === 'object' && 'val' in row) {
    return { ...(row as Record<string, unknown>), val: value }
  }
  return value
}

function retargetCacheDocument(
  document: unknown,
  targetCwd: string,
  targetEnvironmentId: string,
): unknown | undefined {
  if (document === null || typeof document !== 'object') return undefined
  const root = document as { record?: unknown }
  const record = (root.record !== null && typeof root.record === 'object' ? root.record : document) as {
    identity?: unknown
    rows?: unknown
  }
  if (record.identity === null || typeof record.identity !== 'object') return undefined
  const identity = { ...(record.identity as Record<string, unknown>), cwd: targetCwd }
  const rows = record.rows !== null && typeof record.rows === 'object'
    ? { ...(record.rows as Record<string, unknown>) }
    : {}
  if ('workingDirectory' in rows) {
    rows.workingDirectory = withRowValue(rows.workingDirectory, targetCwd)
  }
  if ('environment' in rows && rowValue(rows.environment) !== null) {
    const current = rowValue(rows.environment)
    const next = current !== null && typeof current === 'object'
      ? { ...(current as Record<string, unknown>), id: targetEnvironmentId }
      : { id: targetEnvironmentId }
    rows.environment = withRowValue(rows.environment, next)
  }
  const nextRecord = { ...record, identity, rows }
  if (root.record !== null && typeof root.record === 'object') {
    return { ...(document as Record<string, unknown>), record: nextRecord }
  }
  return nextRecord
}

async function readCacheDocument(ctx: Context, sessionId: SessionId): Promise<unknown | undefined> {
  const table = projectionCacheTable(ctx)
  if (table && typeof table.get === 'function') {
    try {
      const stored = await table.get(sessionId)
      if (stored !== undefined) return stored
    } catch {
      // Fall through to the on-disk checkpoint.
    }
  }
  const path = projectionCachePath(sessionId)
  if (!existsSync(path)) return undefined
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as unknown
  } catch {
    return undefined
  }
}

async function writeCacheDocument(ctx: Context, sessionId: SessionId, document: unknown): Promise<void> {
  const table = projectionCacheTable(ctx)
  try {
    if (table && typeof table.put === 'function') {
      await table.put(sessionId, document)
    } else if (table && typeof table.set === 'function') {
      await table.set(sessionId, document)
    }
  } catch {
    // Keep the on-disk checkpoint even if the live table rejects the write.
  }
  const path = projectionCachePath(sessionId)
  mkdirSync(join(path, '..'), { recursive: true })
  const temporary = `${path}.${process.pid}.tmp`
  writeFileSync(temporary, `${JSON.stringify(document)}\n`, 'utf8')
  renameSync(temporary, path)
}

/**
 * Disposal checkpoints the old cwd/environment into the projection cache.
 * The listing reads that checkpoint for the sidebar title, so deleting it
 * leaves the moved session untitled. Rewrite cwd and environment in place
 * and keep the title and the other rows.
 */
async function retargetMovedSessionCache(
  ctx: Context,
  sessionId: SessionId,
  targetCwd: string,
  targetEnvironmentId: string,
): Promise<void> {
  const apply = async (): Promise<void> => {
    const current = await readCacheDocument(ctx, sessionId)
    const next = retargetCacheDocument(current, targetCwd, targetEnvironmentId)
    if (next === undefined) return
    await writeCacheDocument(ctx, sessionId, next)
  }
  await sleep(40)
  await apply()
  await sleep(40)
  await apply()
}

function samePath(left: string, right: string): boolean {
  if (left === right) return true
  try {
    return realpathSync(left) === realpathSync(right)
  } catch {
    return false
  }
}

function workspaceEnvironmentId(workspace: WorkspaceEntity): string {
  const id = workspace.defaultEnvironmentId
  if (typeof id !== 'string' || id.trim() === '') {
    throw new SessionMoveError('UNSUPPORTED', `workspace ${workspace.id} has no environment`)
  }
  return id
}

function retargetLogs(sessionDirectory: string, environmentId: string): void {
  for (const logPath of findLogFiles(sessionDirectory)) {
    retargetSessionEnvironment(logPath, environmentId)
  }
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
    // Let the disposal checkpoint and writer close finish before rewriting.
    await sleep(40)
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
  const targetEnvironmentId = workspaceEnvironmentId(target)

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

  const destDir = sessionDir(sessionsRoot(), targetCwd, sessionId)
  const alreadyAtTarget = (logCwd !== undefined && samePath(logCwd, targetCwd))
    || (dirs.length === 1 && samePath(dirs[0]!, destDir))
  if (alreadyAtTarget) {
    options.signal.throwIfAborted()
    try {
      retargetLogs(dirs[0]!, targetEnvironmentId)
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
    await retargetMovedSessionCache(options.ctx, sessionId, targetCwd, targetEnvironmentId)
    await releaseDetachedIdleAgent(options.ctx, sessionId)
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
      retargetSessionEnvironment(logPath, targetEnvironmentId)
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

    await retargetMovedSessionCache(options.ctx, sessionId, targetCwd, targetEnvironmentId)
    await releaseDetachedIdleAgent(options.ctx, sessionId)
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
