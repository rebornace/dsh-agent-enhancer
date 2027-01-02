import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readdir, rm } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SessionCleanupRegistry, SessionCleanerReport } from './cleanup.ts'

const SESSION_ID_RE = /^session-[0-9a-fA-F-]{36}$/
const SPILL_ROOT_RE = /^dsh-spill-[A-Za-z0-9_-]{6}$/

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

/**
 * Purge plugin-owned leftovers and projection/spill files for sessions the
 * official deleter removed. Official delete announces gone members and does
 * not await listeners; cleaners must tolerate a second purge.
 */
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
