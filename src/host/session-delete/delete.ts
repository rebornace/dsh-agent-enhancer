import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { appendFile, mkdir, readdir, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionCleanupRegistry, SessionCleanerReport } from './cleanup.ts'

const SESSION_ID_RE = /^session-[0-9a-fA-F-]{36}$/
const SPILL_ROOT_RE = /^dsh-spill-[A-Za-z0-9_-]{6}$/

export interface DeleteSessionRequest {
  readonly sessionId: SessionId
}

export interface DeleteSessionResult {
  readonly ok: true
  readonly sessionId: SessionId
  readonly unloaded: boolean
  readonly hidden: boolean
  readonly live: boolean
  readonly removedPaths: readonly string[]
  readonly registry: {
    readonly workspaces: readonly string[]
    readonly archived: boolean
    readonly pinned: boolean
  }
  readonly pluginCleaners: readonly SessionCleanerReport[]
  readonly detail: string
}

export class SessionDeleteError extends Error {
  constructor(
    readonly code: 'INVALID_ID' | 'BUSY' | 'REGISTRY' | 'FAILED',
    message: string,
  ) {
    super(message)
    this.name = 'SessionDeleteError'
  }
}

function dshHome(): string {
  return process.env.DSH_HOME ?? join(homedir(), '.dsh')
}

function projcacheSessionsDir(): string {
  return join(dshHome(), 'storages', 'session_projcache', 'sessions')
}

function spillBase(): string {
  return process.env.DSH_SESSION_DELETE_TMP ?? tmpdir()
}

function spillSessionDirName(sessionId: string): string {
  return `session-${createHash('sha256').update(sessionId).digest('hex').slice(0, 12)}`
}

function uuidOf(sessionId: string): string {
  return sessionId.slice('session-'.length)
}

function serviceOf(ctx: Context, key: string): unknown {
  try {
    return ctx.get(key as never)
  } catch {
    return undefined
  }
}

async function noteFailure(ctx: Context, message: string): Promise<void> {
  try {
    ctx.logger.warn(`agent-enhancer deleteSession: ${message}`)
  } catch {
    // ignore logger failures
  }
  try {
    const dir = join(dshHome(), 'profiles', 'desktop', 'plugin-data', 'dsh-agent-enhancer')
    await mkdir(dir, { recursive: true })
    await appendFile(
      join(dir, 'session-delete-last-error.log'),
      `${new Date().toISOString()} ${message}\n`,
      'utf8',
    )
  } catch {
    // Diagnostics must never block delete.
  }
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

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

type LiveSessionFace = {
  readonly id?: string
  readonly header?: { readonly id?: string, readonly parentSession?: string }
}

function liveSessions(ctx: Context): LiveSessionFace[] {
  const sessions = serviceOf(ctx, 'sessions') as { list?: () => unknown } | undefined
  if (sessions === undefined || typeof sessions.list !== 'function') return []
  try {
    const listed = sessions.list()
    return Array.isArray(listed) ? listed as LiveSessionFace[] : []
  } catch {
    return []
  }
}

/** Root plus live descendants. Official delete removes the whole set. */
function residentDeletionIds(ctx: Context, rootId: string): string[] {
  const ids = new Set<string>([rootId])
  const listed = liveSessions(ctx)
  let grew = true
  while (grew) {
    grew = false
    for (const session of listed) {
      const id = typeof session.id === 'string' ? session.id : session.header?.id
      const parent = session.header?.parentSession
      if (typeof id !== 'string' || typeof parent !== 'string') continue
      if (!ids.has(parent) || ids.has(id)) continue
      ids.add(id)
      grew = true
    }
  }
  return [...ids]
}

async function unloadLiveSession(ctx: Context, sessionId: string): Promise<{ unloaded: boolean, detail: string }> {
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
 * Official session-stop only cancels a running turn. The persistence writer
 * stays open until session/disposed, which idle detach emits. Release idle
 * resident members before official delete so reserveDeletion can take the lock.
 */
async function releaseIdleResidents(ctx: Context, sessionId: string): Promise<boolean> {
  const ids = residentDeletionIds(ctx, sessionId)
  let released = false
  for (const id of ids) {
    if (!isResident(ctx, id)) continue
    const unload = await unloadLiveSession(ctx, id)
    if (!unload.unloaded && unload.detail !== 'not-resident') {
      throw new SessionDeleteError('BUSY', `session is still open in memory (${unload.detail})`)
    }
    if (unload.unloaded) released = true
  }
  if (!released) return false
  const deadline = Date.now() + 1500
  while (Date.now() < deadline && ids.some(id => isResident(ctx, id))) {
    await sleep(20)
  }
  if (ids.some(id => isResident(ctx, id))) {
    throw new SessionDeleteError('BUSY', 'session is still open in memory after release')
  }
  // Writer close and the disposal checkpoint are async after detach.
  await sleep(40)
  return true
}

type WorkspaceEntity = {
  readonly id: string
  readonly title?: string
  readonly sessionIds: readonly string[]
}

type WorkspaceRegistryFace = {
  readonly archivedSessionIds?: readonly string[]
  readonly pinnedSessionIds?: readonly string[]
  list?: () => readonly WorkspaceEntity[]
  deleteSession: (sessionId: SessionId) => Promise<readonly SessionId[]>
}

function workspaceRegistryOf(ctx: Context): WorkspaceRegistryFace | undefined {
  const registry = serviceOf(ctx, 'workspaceRegistry') as Partial<WorkspaceRegistryFace> | undefined
  if (registry === undefined || typeof registry.deleteSession !== 'function') return undefined
  return registry as WorkspaceRegistryFace
}

function snapshotRegistry(
  registry: WorkspaceRegistryFace,
  sessionId: string,
): { workspaces: string[], archived: boolean, pinned: boolean } {
  const workspaces: string[] = []
  if (typeof registry.list === 'function') {
    for (const workspace of registry.list()) {
      if (!workspace.sessionIds.includes(sessionId)) continue
      workspaces.push(workspace.title || workspace.id)
    }
  }
  return {
    workspaces,
    archived: registry.archivedSessionIds?.includes(sessionId) === true,
    pinned: registry.pinnedSessionIds?.includes(sessionId) === true,
  }
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : ''
}

function mapOfficialDeleteError(error: unknown): SessionDeleteError {
  const message = error instanceof Error ? error.message : String(error)
  switch (errorName(error)) {
    case 'WorkspaceSessionReleaseTimeoutError':
    case 'SessionAlreadyOwnedError':
      return new SessionDeleteError('BUSY', message)
    case 'WorkspaceUnknownSessionError':
    case 'WorkspaceSessionDeleteOriginError':
    case 'WorkspaceSessionDeleteUnsupportedError':
    case 'WorkspaceSessionDeleteFailedError':
      return new SessionDeleteError('FAILED', message)
    default:
      return new SessionDeleteError('FAILED', message)
  }
}

async function removePathBestEffort(path: string): Promise<boolean> {
  if (!existsSync(path)) return false
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await rm(path, { recursive: true, force: true })
      return true
    } catch {
      if (attempt === 2) return false
      await new Promise(resolve => setTimeout(resolve, 120 * (attempt + 1)))
    }
  }
  return false
}

async function eraseSpill(sessionId: string): Promise<string[]> {
  const removed: string[] = []
  let entries: string[]
  try {
    entries = await readdir(spillBase())
  } catch {
    return removed
  }
  const name = spillSessionDirName(sessionId)
  for (const entry of entries) {
    if (!SPILL_ROOT_RE.test(entry)) continue
    const target = join(spillBase(), entry, name)
    if (!existsSync(target)) continue
    if (await removePathBestEffort(target)) removed.push(target)
  }
  return removed
}

export async function invalidateSessionProjectionCache(ctx: Context, sessionId: string): Promise<string[]> {
  return eraseProjcache(ctx, sessionId)
}

async function eraseProjcache(ctx: Context, sessionId: string): Promise<string[]> {
  const removed: string[] = []
  const uuid = uuidOf(sessionId)
  try {
    const facility = serviceOf(ctx, 'storageDomain') as {
      get?: (name: string) => {
        table?: (name: string) => { delete?: (key: string) => Promise<boolean> }
      } | undefined
    } | undefined
    const cacheDomain = facility?.get?.('session_projcache')
    if (cacheDomain && typeof cacheDomain.table === 'function') {
      const table = cacheDomain.table('sessions')
      if (table && typeof table.delete === 'function') {
        for (const key of new Set([sessionId, uuid])) {
          try {
            if (await table.delete(key)) removed.push(`session_projcache#sessions:${key}`)
          } catch {
            // continue
          }
        }
      }
    }
  } catch {
    // Fall through to file delete.
  }
  for (const cacheFile of [
    join(projcacheSessionsDir(), `${sessionId}.json`),
    join(projcacheSessionsDir(), `${uuid}.json`),
  ]) {
    if (!existsSync(cacheFile)) continue
    if (await removePathBestEffort(cacheFile)) removed.push(cacheFile)
  }
  return removed
}

export function isSessionId(value: unknown): value is SessionId {
  return typeof value === 'string' && SESSION_ID_RE.test(value)
}

export async function purgeDeletedSessionLeftovers(
  ctx: Context,
  cleanup: SessionCleanupRegistry,
  sessionIds: readonly SessionId[],
  signal: AbortSignal,
): Promise<{ readonly removedPaths: string[], readonly pluginCleaners: SessionCleanerReport[] }> {
  const removedPaths: string[] = []
  const pluginCleaners: SessionCleanerReport[] = []
  const seen = new Set<string>()
  for (const sessionId of sessionIds) {
    signal.throwIfAborted()
    if (!isSessionId(sessionId) || seen.has(sessionId)) continue
    seen.add(sessionId)
    removedPaths.push(
      ...(await eraseProjcache(ctx, sessionId)),
      ...(await eraseSpill(sessionId)),
    )
    pluginCleaners.push(...await cleanup.purgeAll(sessionId, signal))
  }
  return { removedPaths, pluginCleaners }
}

export async function deleteSessionNow(options: {
  readonly ctx: Context
  readonly request: DeleteSessionRequest
  readonly cleanup: SessionCleanupRegistry
  readonly signal: AbortSignal
}): Promise<DeleteSessionResult> {
  options.signal.throwIfAborted()
  const sessionId = options.request.sessionId
  if (!isSessionId(sessionId)) {
    throw new SessionDeleteError('INVALID_ID', 'session id is not a valid session-<uuid>')
  }

  const busy = probeBusy(options.ctx, sessionId)
  if (busy.busy) {
    throw new SessionDeleteError('BUSY', `session is busy (${busy.detail})`)
  }

  const registryFace = workspaceRegistryOf(options.ctx)
  if (registryFace === undefined) {
    throw new SessionDeleteError('REGISTRY', 'workspace registry cannot delete sessions')
  }

  const wasResident = isResident(options.ctx, sessionId)
  const registry = snapshotRegistry(registryFace, sessionId)

  options.signal.throwIfAborted()
  await releaseIdleResidents(options.ctx, sessionId)

  options.signal.throwIfAborted()
  let deletedIds: readonly SessionId[] | undefined
  let lastError: unknown
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      deletedIds = await registryFace.deleteSession(sessionId)
      lastError = undefined
      break
    } catch (error) {
      lastError = error
      if (errorName(error) !== 'SessionAlreadyOwnedError' || attempt === 7) break
      await sleep(40 * (attempt + 1))
    }
  }
  if (deletedIds === undefined) {
    const mapped = mapOfficialDeleteError(lastError)
    await noteFailure(options.ctx, `${mapped.code}: ${mapped.message}`)
    throw mapped
  }

  if (!Array.isArray(deletedIds) || !deletedIds.includes(sessionId)) {
    const message = 'official deleteSession did not return the deleted session'
    await noteFailure(options.ctx, message)
    throw new SessionDeleteError('FAILED', message)
  }

  options.signal.throwIfAborted()
  const leftovers = await purgeDeletedSessionLeftovers(
    options.ctx,
    options.cleanup,
    deletedIds,
    options.signal,
  )

  const live = isResident(options.ctx, sessionId)
  return {
    ok: true,
    sessionId,
    unloaded: wasResident && !live,
    hidden: false,
    live,
    removedPaths: leftovers.removedPaths,
    registry,
    pluginCleaners: leftovers.pluginCleaners,
    detail: 'official-delete',
  }
}
