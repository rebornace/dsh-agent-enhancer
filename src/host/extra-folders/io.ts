import { promises as fsp } from 'node:fs'
import { basename, join, resolve, sep } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  assertInsideAllowedRoots,
  isInsideRoot,
  normalizeRootPath,
} from './paths.ts'
import type { ExtraFoldersStore } from './store.ts'
import { pickDirectoryNow } from './pick.ts'
import {
  EXTRA_FOLDERS_MAX_ROOTS,
  ExtraFoldersError,
  type AddExtraFolderRequest,
  type ExtraFolderEntry,
  type ExtraFolderRoot,
  type ListExtraFolderEntriesRequest,
  type ListExtraFolderEntriesResult,
  type ListExtraFoldersRequest,
  type ListExtraFoldersResult,
  type PickExtraFolderRequest,
  type PickExtraFolderResult,
  type RemoveExtraFolderRequest,
} from './types.ts'

interface EnvironmentResource {
  readonly kind: 'dir'
  readonly path: string
}

interface OfficialWorkspace {
  readonly defaultEnvironmentId: string
  readonly resources: readonly EnvironmentResource[]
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
}

function sessionCwd(session: SessionLike | undefined): string {
  const header = session?.header
  if (typeof header?.cwd === 'string' && header.cwd.trim() !== '') return resolve(header.cwd)
  try {
    const requested = session?.requestHeader?.()
    if (typeof requested?.cwd === 'string' && requested.cwd.trim() !== '') {
      return resolve(requested.cwd)
    }
  } catch {
    // ignore
  }
  throw new ExtraFoldersError('SESSION_CHANGED', 'Session workspace is unavailable')
}

function agentOf(ctx: Context, sessionId: SessionId): AgentLike {
  const agent = ctx.agents.get(sessionId) as AgentLike | undefined
  if (agent === undefined) {
    throw new ExtraFoldersError('SESSION_CHANGED', 'Session is not available')
  }
  return agent
}

function titleOf(path: string, explicit?: string): string {
  if (typeof explicit === 'string' && explicit.trim() !== '') return explicit.trim()
  const name = basename(path)
  return name === '' ? path : name
}

function samePath(a: string, b: string): boolean {
  return resolve(a).toLowerCase() === resolve(b).toLowerCase()
}

function serviceOf(ctx: Context, key: string): unknown {
  try {
    return ctx.get(key as never)
  } catch {
    return undefined
  }
}

function directoryPathsOf(environment: unknown): string[] {
  if (environment === null || typeof environment !== 'object') return []
  const resources = (environment as { resources?: unknown }).resources
  if (!Array.isArray(resources)) return []
  const paths: string[] = []
  for (const resource of resources) {
    if (resource === null || typeof resource !== 'object') continue
    const row = resource as { kind?: unknown, path?: unknown }
    if (row.kind !== undefined && row.kind !== 'dir') continue
    if (typeof row.path !== 'string' || row.path.trim() === '') continue
    paths.push(resolve(row.path))
  }
  return paths
}

function registryOf(ctx: Context): {
  list?: () => ReadonlyArray<{
    readonly defaultEnvironmentId?: string
    readonly sessionIds?: readonly string[]
  }>
  environments?: {
    get?: (id: string) => unknown
    setResources?: (id: string, resources: readonly EnvironmentResource[]) => Promise<unknown>
  }
} | undefined {
  return serviceOf(ctx, 'workspaceRegistry') as ReturnType<typeof registryOf>
}

function environmentResources(environment: unknown): EnvironmentResource[] {
  if (environment === null || typeof environment !== 'object') return []
  const resources = (environment as { resources?: unknown }).resources
  if (!Array.isArray(resources)) return []
  const rows: EnvironmentResource[] = []
  for (const resource of resources) {
    if (resource === null || typeof resource !== 'object') continue
    const row = resource as { kind?: unknown, path?: unknown }
    if (row.kind !== undefined && row.kind !== 'dir') continue
    if (typeof row.path !== 'string' || row.path.trim() === '') continue
    rows.push({ kind: 'dir', path: row.path })
  }
  return rows
}

function officialWorkspace(ctx: Context, sessionId: SessionId): OfficialWorkspace {
  const registry = registryOf(ctx)
  if (registry === undefined || typeof registry.list !== 'function') {
    throw new ExtraFoldersError('FILE_EDIT_FAILED', 'Workspace folders are unavailable')
  }
  const workspace = registry.list().find(row => row.sessionIds?.includes(sessionId) === true)
  const environmentId = workspace?.defaultEnvironmentId
  if (typeof environmentId !== 'string' || environmentId.trim() === '') {
    throw new ExtraFoldersError('SESSION_CHANGED', 'Session workspace is unavailable')
  }
  const resources = environmentResources(registry.environments?.get?.(environmentId))
  if (resources.length === 0) {
    throw new ExtraFoldersError('FILE_EDIT_FAILED', 'Workspace folders are unavailable')
  }
  return { defaultEnvironmentId: environmentId, resources }
}

async function writeOfficialResources(
  ctx: Context,
  environmentId: string,
  resources: readonly EnvironmentResource[],
): Promise<void> {
  const setResources = registryOf(ctx)?.environments?.setResources
  if (typeof setResources !== 'function') {
    throw new ExtraFoldersError('FILE_EDIT_FAILED', 'Workspace folders are unavailable')
  }
  try {
    await setResources(environmentId, resources)
  } catch (error) {
    throw new ExtraFoldersError(
      'FILE_DENIED',
      error instanceof Error ? error.message : 'Cannot update workspace folders',
    )
  }
}

/** Official workspace folders other than the session directory and folders inside it. */
export function officialExtraRoots(ctx: Context, sessionId: SessionId, primaryCwd: string): readonly string[] {
  const registry = registryOf(ctx)
  if (registry === undefined || typeof registry.list !== 'function') return []
  const workspace = registry.list().find(row => row.sessionIds?.includes(sessionId) === true)
  const environmentId = workspace?.defaultEnvironmentId
  if (typeof environmentId !== 'string' || environmentId.trim() === '') return []
  const resources = directoryPathsOf(registry.environments?.get?.(environmentId))
  const extras: string[] = []
  for (const path of resources) {
    if (samePath(path, primaryCwd) || isInsideRoot(primaryCwd, path)) continue
    if (extras.some(existing => samePath(existing, path))) continue
    extras.push(path)
  }
  return extras
}

function extraRootsOf(ctx: Context, sessionId: SessionId, primaryCwd: string): ExtraFolderRoot[] {
  return officialExtraRoots(ctx, sessionId, primaryCwd).map(path => ({
    path,
    title: titleOf(path),
  }))
}

async function attachOfficialRoot(options: {
  readonly ctx: Context
  readonly sessionId: SessionId
  readonly primaryCwd: string
  readonly absolute: string
  readonly title?: string
}): Promise<ListExtraFoldersResult> {
  const absolute = options.absolute
  await assertDirectory(absolute)
  if (samePath(absolute, options.primaryCwd) || isInsideRoot(options.primaryCwd, absolute)) {
    throw new ExtraFoldersError(
      'FILE_DENIED',
      'Folder is already inside the session workspace root',
    )
  }
  const workspace = officialWorkspace(options.ctx, options.sessionId)
  if (workspace.resources.some(resource => samePath(resource.path, absolute))) {
    throw new ExtraFoldersError('FILE_DENIED', 'Folder is already attached')
  }
  const extras = officialExtraRoots(options.ctx, options.sessionId, options.primaryCwd)
  if (extras.length >= EXTRA_FOLDERS_MAX_ROOTS) {
    throw new ExtraFoldersError(
      'FILE_DENIED',
      `At most ${EXTRA_FOLDERS_MAX_ROOTS} extra folders are allowed`,
    )
  }
  await writeOfficialResources(options.ctx, workspace.defaultEnvironmentId, [
    ...workspace.resources,
    { kind: 'dir', path: absolute },
  ])
  return {
    primaryCwd: options.primaryCwd,
    primaryTitle: titleOf(options.primaryCwd),
    roots: extraRootsOf(options.ctx, options.sessionId, options.primaryCwd),
  }
}

async function assertDirectory(absolutePath: string): Promise<void> {
  try {
    const stat = await fsp.stat(absolutePath)
    if (!stat.isDirectory()) {
      throw new ExtraFoldersError('FILE_DENIED', 'Path is not a directory')
    }
  } catch (error) {
    if (error instanceof ExtraFoldersError) throw error
    const code = error !== null && typeof error === 'object'
      ? String(Reflect.get(error, 'code') ?? '')
      : ''
    if (code === 'ENOENT') {
      throw new ExtraFoldersError('FILE_NOT_FOUND', 'Directory not found')
    }
    throw new ExtraFoldersError(
      'FILE_EDIT_FAILED',
      error instanceof Error ? error.message : 'Cannot access directory',
    )
  }
}

export async function listExtraFoldersNow(options: {
  readonly ctx: Context
  readonly store: ExtraFoldersStore
  readonly request: ListExtraFoldersRequest
  readonly signal: AbortSignal
}): Promise<ListExtraFoldersResult> {
  options.signal.throwIfAborted()
  const agent = agentOf(options.ctx, options.request.sessionId)
  const primaryCwd = sessionCwd(agent.session)
  return {
    primaryCwd,
    primaryTitle: titleOf(primaryCwd),
    roots: extraRootsOf(options.ctx, options.request.sessionId, primaryCwd),
  }
}

export async function addExtraFolderNow(options: {
  readonly ctx: Context
  readonly store: ExtraFoldersStore
  readonly request: AddExtraFolderRequest
  readonly signal: AbortSignal
}): Promise<ListExtraFoldersResult> {
  options.signal.throwIfAborted()
  const agent = agentOf(options.ctx, options.request.sessionId)
  const primaryCwd = sessionCwd(agent.session)
  let absolute: string
  try {
    absolute = normalizeRootPath(options.request.path)
  } catch (error) {
    throw new ExtraFoldersError(
      'FILE_DENIED',
      error instanceof Error ? error.message : 'Invalid path',
    )
  }
  return attachOfficialRoot({
    ctx: options.ctx,
    sessionId: options.request.sessionId,
    primaryCwd,
    absolute,
    title: options.request.title,
  })
}

/** Open the OS folder dialog and add the picked folder to the official workspace. */
export async function pickExtraFolderNow(options: {
  readonly ctx: Context
  readonly store: ExtraFoldersStore
  readonly request: PickExtraFolderRequest
  readonly signal: AbortSignal
  readonly pickDirectory?: (signal: AbortSignal) => Promise<{ readonly path: string | null }>
}): Promise<PickExtraFolderResult> {
  options.signal.throwIfAborted()
  const agent = agentOf(options.ctx, options.request.sessionId)
  const primaryCwd = sessionCwd(agent.session)
  const current = extraRootsOf(options.ctx, options.request.sessionId, primaryCwd)
  const picked = await (options.pickDirectory ?? pickDirectoryNow)(options.signal)
  if (picked.path === null) {
    return {
      path: null,
      primaryCwd,
      primaryTitle: titleOf(primaryCwd),
      roots: current,
      added: false,
    }
  }
  const absolute = normalizeRootPath(picked.path)
  const saved = await attachOfficialRoot({
    ctx: options.ctx,
    sessionId: options.request.sessionId,
    primaryCwd,
    absolute,
  })
  return {
    path: absolute,
    primaryCwd: saved.primaryCwd,
    primaryTitle: saved.primaryTitle,
    roots: saved.roots,
    added: true,
  }
}

export async function removeExtraFolderNow(options: {
  readonly ctx: Context
  readonly store: ExtraFoldersStore
  readonly request: RemoveExtraFolderRequest
  readonly signal: AbortSignal
}): Promise<ListExtraFoldersResult> {
  options.signal.throwIfAborted()
  const agent = agentOf(options.ctx, options.request.sessionId)
  const primaryCwd = sessionCwd(agent.session)
  let absolute: string
  try {
    absolute = normalizeRootPath(options.request.path)
  } catch (error) {
    throw new ExtraFoldersError(
      'FILE_DENIED',
      error instanceof Error ? error.message : 'Invalid path',
    )
  }
  if (samePath(absolute, primaryCwd)) {
    throw new ExtraFoldersError('FILE_DENIED', 'The session directory stays in the workspace')
  }
  const workspace = officialWorkspace(options.ctx, options.request.sessionId)
  const next = workspace.resources.filter((resource, index) => (
    index === 0 || !samePath(resource.path, absolute)
  ))
  if (next.length === workspace.resources.length) {
    throw new ExtraFoldersError('FILE_NOT_FOUND', 'Attached folder not found')
  }
  await writeOfficialResources(options.ctx, workspace.defaultEnvironmentId, next)
  return {
    primaryCwd,
    primaryTitle: titleOf(primaryCwd),
    roots: extraRootsOf(options.ctx, options.request.sessionId, primaryCwd),
  }
}

function relativeUnderRoot(rootPath: string, relativePath: string | undefined): string {
  const raw = (relativePath ?? '').replace(/\\/g, '/').replace(/^\/+/, '').trim()
  if (raw === '' || raw === '.') return ''
  const parts = raw.split('/').filter(part => part !== '' && part !== '.')
  if (parts.some(part => part === '..')) {
    throw new ExtraFoldersError('FILE_DENIED', 'Path escapes the folder root')
  }
  return parts.join(sep)
}

export async function listExtraFolderEntriesNow(options: {
  readonly ctx: Context
  readonly store: ExtraFoldersStore
  readonly request: ListExtraFolderEntriesRequest
  readonly signal: AbortSignal
}): Promise<ListExtraFolderEntriesResult> {
  options.signal.throwIfAborted()
  const agent = agentOf(options.ctx, options.request.sessionId)
  const primaryCwd = sessionCwd(agent.session)
  const extraPaths = officialExtraRoots(options.ctx, options.request.sessionId, primaryCwd)
  let rootPath: string
  try {
    rootPath = normalizeRootPath(options.request.rootPath)
  } catch (error) {
    throw new ExtraFoldersError(
      'FILE_DENIED',
      error instanceof Error ? error.message : 'Invalid root path',
    )
  }
  const allowed = samePath(rootPath, primaryCwd)
    || extraPaths.some(path => samePath(path, rootPath))
  if (!allowed) {
    throw new ExtraFoldersError('FILE_DENIED', 'Root is not the workspace or an attached folder')
  }
  const relativePath = relativeUnderRoot(rootPath, options.request.relativePath)
  const absoluteDir = relativePath === '' ? rootPath : join(rootPath, relativePath)
  assertInsideAllowedRoots(primaryCwd, extraPaths, absoluteDir)
  await assertDirectory(absoluteDir)

  let names: string[]
  try {
    names = await fsp.readdir(absoluteDir)
  } catch (error) {
    throw new ExtraFoldersError(
      'FILE_EDIT_FAILED',
      error instanceof Error ? error.message : 'Cannot list directory',
    )
  }

  const entries: ExtraFolderEntry[] = []
  for (const name of names) {
    if (name === '.' || name === '..') continue
    const absolutePath = join(absoluteDir, name)
    try {
      assertInsideAllowedRoots(primaryCwd, extraPaths, absolutePath)
      const stat = await fsp.lstat(absolutePath)
      if (stat.isSymbolicLink()) continue
      const kind = stat.isDirectory() ? 'directory' : stat.isFile() ? 'file' : null
      if (kind === null) continue
      const path = relativePath === '' ? name : join(relativePath, name)
      entries.push({ name, path: path.replace(/\\/g, '/'), absolutePath, kind })
    } catch {
      // Skip unreadable / escaped entries.
    }
  }
  entries.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  })
  return {
    rootPath,
    relativePath: relativePath.replace(/\\/g, '/'),
    entries,
  }
}

/** Official extra workspace folders for the file-edit fence. */
export function loadExtraRootPaths(
  ctx: Context,
  sessionId: SessionId,
  primaryCwd: string,
): readonly string[] {
  return officialExtraRoots(ctx, sessionId, resolve(primaryCwd))
}
