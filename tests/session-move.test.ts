import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { constants as zlibConstants, zstdCompressSync, zstdDecompressSync } from 'node:zlib'
import {
  firstFrameLength,
  readSessionLogCwd,
  rewriteHeaderCwdBuffer,
  rewriteSessionLogFile,
} from '../src/host/session-move/header-rewrite.ts'
import {
  encodeSegment,
  findSessionDirs,
  projectKey,
  sessionDir,
} from '../src/host/session-move/paths.ts'
import {
  listSessionMoveTargetsNow,
  moveSessionNow,
  SessionMoveError,
} from '../src/host/session-move/move.ts'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { MODULES } from '../src/config.ts'
import { SETTINGS_FEATURE_GROUPS } from '../src/client/dsh/settings-catalog.ts'

const CHECKSUM = { params: { [zlibConstants.ZSTD_c_checksumFlag]: 1 } }
const SESSION_ID = 'session-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' as SessionId

function makeLog(cwd: string, events: string[] = ['{"type":"turn/end"}']): Buffer {
  const header = zstdCompressSync(
    Buffer.from(`${JSON.stringify({
      type: 'session',
      version: 4,
      id: SESSION_ID,
      createdAt: 1,
      isSeeded: false,
      delegationDepth: 0,
      cwd,
    })}\n`, 'utf8'),
    CHECKSUM,
  )
  const body = zstdCompressSync(
    Buffer.from(`${events.join('\n')}\n`, 'utf8'),
    CHECKSUM,
  )
  return Buffer.concat([header, body])
}

describe('session-move paths', () => {
  it('matches official projectKey encoding for Windows and POSIX paths', () => {
    expect(projectKey('C:\\Users\\me\\proj')).toBe('--C-Users-me-proj--')
    expect(projectKey('/home/me/proj')).toBe('--home-me-proj--')
    expect(projectKey('D:\\工作')).toBe('--D-~5DE5~4F5C--')
  })

  it('encodes session ids as safe segments', () => {
    expect(encodeSegment(SESSION_ID)).toBe(SESSION_ID)
    expect(encodeSegment('.')).toBe('~002E')
  })
})

describe('session-move header rewrite', () => {
  it('rewrites only the header frame and keeps body bytes identical', () => {
    const raw = makeLog('/old/project')
    const originalBody = raw.subarray(firstFrameLength(raw))
    const rewritten = rewriteHeaderCwdBuffer(raw, '/new/project')
    const nextBody = rewritten.buffer.subarray(firstFrameLength(rewritten.buffer))
    expect(nextBody.equals(originalBody)).toBe(true)
    expect(rewritten.result.previousCwd).toBe('/old/project')
    expect(rewritten.result.nextCwd).toBe('/new/project')
    const headerText = zstdDecompressSync(
      rewritten.buffer.subarray(0, firstFrameLength(rewritten.buffer)),
    ).toString('utf8')
    expect(JSON.parse(headerText.trim()).cwd).toBe('/new/project')
  })

  it('writes a file and reads the new cwd back', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dsh-session-move-'))
    try {
      const path = join(dir, 'session.v4.jsonl.zstd')
      writeFileSync(path, makeLog('/a'))
      rewriteSessionLogFile(path, '/b')
      expect(readSessionLogCwd(path)).toBe('/b')
      const raw = readFileSync(path)
      expect(raw.subarray(firstFrameLength(raw)).equals(
        makeLog('/a').subarray(firstFrameLength(makeLog('/a'))),
      )).toBe(true)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('session-move host', () => {
  const homes: string[] = []

  afterEach(() => {
    while (homes.length > 0) {
      const home = homes.pop()
      if (home) rmSync(home, { recursive: true, force: true })
    }
    delete process.env.DSH_HOME
  })

  function withHome(): string {
    const home = mkdtempSync(join(tmpdir(), 'dsh-home-move-'))
    homes.push(home)
    process.env.DSH_HOME = home
    return home
  }

  function mockCtx(options: {
    readonly workspaces: Array<{
      id: string
      title: string
      path: string
      sessionIds: string[]
    }>
    readonly busy?: boolean
    readonly resident?: boolean
    /** Stale header cwd the registry would cache before a move (official behaviour). */
    readonly cachedHeaderCwd?: string
  }): Context {
    const headers = new Map<string, { type: string, id: string, cwd: string }>()
    const sessionPaths = new Map<string, string>()
    if (options.cachedHeaderCwd !== undefined) {
      headers.set(SESSION_ID, { type: 'session', id: SESSION_ID, cwd: options.cachedHeaderCwd })
      sessionPaths.set(SESSION_ID, options.cachedHeaderCwd)
    }
    const workspaces = options.workspaces.map(row => ({
      id: row.id,
      title: row.title,
      defaultEnvironmentId: `env-${row.id}`,
      sessionIds: [...row.sessionIds],
      async attachSession(sessionId: SessionId) {
        // Mirror official 0.4 WorkspaceEntity.attachSession: index the header,
        // then account membership. cwd equality is no longer required.
        if (!this.sessionIds.includes(sessionId) && !headers.has(sessionId)) {
          throw new Error(`cannot attach session '${sessionId}': no header`)
        }
        if (!this.sessionIds.includes(sessionId)) this.sessionIds.unshift(sessionId)
      },
      async detachSession(sessionId: SessionId) {
        this.sessionIds = this.sessionIds.filter(id => id !== sessionId)
      },
    }))
    const agents = {
      get(id: string) {
        if (!options.busy) return undefined
        if (id !== SESSION_ID) return undefined
        return { status: 'running' }
      },
    }
    const sessions = {
      get(id: string) {
        if (!options.resident) return undefined
        if (id !== SESSION_ID) return undefined
        return { id }
      },
      liveEntryFor() {
        return { detach() { /* no-op so resident stays */ } }
      },
    }
    return {
      get(key: string) {
        if (key === 'workspaceRegistry') {
          return {
            list: () => workspaces,
            get: (id: string) => workspaces.find(row => row.id === id),
            environments: {
              mainDirectory: (envId: string) => {
                const row = options.workspaces.find(item => `env-${item.id}` === envId)
                if (row === undefined) throw new Error(`unknown environment ${envId}`)
                return row.path
              },
            },
            headers,
            sessionPaths,
            missingSessionPaths: new Set<string>(),
            invalidSessionPaths: new Map<string, string>(),
          }
        }
        if (key === 'agents') return agents
        if (key === 'sessions') return sessions
        return undefined
      },
    } as unknown as Context
  }

  it('lists targets and marks the current workspace', () => {
    const home = withHome()
    const a = join(home, 'ws-a')
    const b = join(home, 'ws-b')
    mkdirSync(a)
    mkdirSync(b)
    const ctx = mockCtx({
      workspaces: [
        { id: 'wa', title: 'A', path: a, sessionIds: [SESSION_ID] },
        { id: 'wb', title: 'B', path: b, sessionIds: [] },
      ],
    })
    const listed = listSessionMoveTargetsNow(ctx, { sessionId: SESSION_ID })
    expect(listed.sourceWorkspaceId).toBe('wa')
    expect(listed.items.find(item => item.id === 'wa')?.current).toBe(true)
    expect(listed.items.find(item => item.id === 'wb')?.current).toBe(false)
  })

  it('refuses a busy session', async () => {
    const home = withHome()
    const a = join(home, 'ws-a')
    const b = join(home, 'ws-b')
    mkdirSync(a)
    mkdirSync(b)
    const ctx = mockCtx({
      busy: true,
      workspaces: [
        { id: 'wa', title: 'A', path: a, sessionIds: [SESSION_ID] },
        { id: 'wb', title: 'B', path: b, sessionIds: [] },
      ],
    })
    await expect(moveSessionNow({
      ctx,
      request: { sessionId: SESSION_ID, targetWorkspaceId: 'wb' },
      signal: AbortSignal.timeout(5_000),
    })).rejects.toMatchObject({ code: 'BUSY' } satisfies Partial<SessionMoveError>)
  })

  it('refuses when the session stays resident after unload', async () => {
    const home = withHome()
    const a = join(home, 'ws-a')
    const b = join(home, 'ws-b')
    mkdirSync(a)
    mkdirSync(b)
    const ctx = mockCtx({
      resident: true,
      workspaces: [
        { id: 'wa', title: 'A', path: a, sessionIds: [SESSION_ID] },
        { id: 'wb', title: 'B', path: b, sessionIds: [] },
      ],
    })
    await expect(moveSessionNow({
      ctx,
      request: { sessionId: SESSION_ID, targetWorkspaceId: 'wb' },
      signal: AbortSignal.timeout(5_000),
    })).rejects.toMatchObject({ code: 'OPEN' } satisfies Partial<SessionMoveError>)
  })

  it('moves the log directory and updates membership', async () => {
    const home = withHome()
    const a = join(home, 'ws-a')
    const b = join(home, 'ws-b')
    mkdirSync(a)
    mkdirSync(b)
    const sourceDir = sessionDir(join(home, 'sessions'), a, SESSION_ID)
    mkdirSync(sourceDir, { recursive: true })
    writeFileSync(join(sourceDir, 'session.v4.jsonl.zstd'), makeLog(a))

    const ctx = mockCtx({
      cachedHeaderCwd: a,
      workspaces: [
        { id: 'wa', title: 'A', path: a, sessionIds: [SESSION_ID] },
        { id: 'wb', title: 'B', path: b, sessionIds: [] },
      ],
    })
    const result = await moveSessionNow({
      ctx,
      request: { sessionId: SESSION_ID, targetWorkspaceId: 'wb' },
      signal: AbortSignal.timeout(10_000),
    })
    expect(result.ok).toBe(true)
    expect(result.membershipOnly).toBe(false)
    expect(existsSync(sourceDir)).toBe(false)
    const dest = sessionDir(join(home, 'sessions'), b, SESSION_ID)
    expect(existsSync(dest)).toBe(true)
    expect(readSessionLogCwd(join(dest, 'session.v4.jsonl.zstd'))).toBe(b)
    const found = await findSessionDirs(SESSION_ID, join(home, 'sessions'))
    expect(found).toEqual([dest])
    const listed = listSessionMoveTargetsNow(ctx, { sessionId: SESSION_ID })
    expect(listed.sourceWorkspaceId).toBe('wb')
  })

  it('seeds the registry header cache so attach sees the rewritten cwd', async () => {
    const home = withHome()
    const a = join(home, 'ws-a')
    const b = join(home, 'ws-b')
    mkdirSync(a)
    mkdirSync(b)
    const sourceDir = sessionDir(join(home, 'sessions'), a, SESSION_ID)
    mkdirSync(sourceDir, { recursive: true })
    writeFileSync(join(sourceDir, 'session.v4.jsonl.zstd'), makeLog(a))

    // Source folder gone from disk (user deleted it) — stale cache still says a.
    const missing = join(home, 'missing-old')
    const ctx = mockCtx({
      cachedHeaderCwd: missing,
      workspaces: [
        { id: 'wa', title: 'A', path: a, sessionIds: [SESSION_ID] },
        { id: 'wb', title: 'B', path: b, sessionIds: [] },
      ],
    })
    const result = await moveSessionNow({
      ctx,
      request: { sessionId: SESSION_ID, targetWorkspaceId: 'wb' },
      signal: AbortSignal.timeout(10_000),
    })
    expect(result.ok).toBe(true)
    expect(readSessionLogCwd(join(sessionDir(join(home, 'sessions'), b, SESSION_ID), 'session.v4.jsonl.zstd'))).toBe(b)
  })

  it('registers sessionMove in MODULES and the features catalog', () => {
    expect(MODULES).toContain('sessionMove')
    const workspace = SETTINGS_FEATURE_GROUPS.find(group => group.id === 'workspace')
    expect(workspace?.entries.some(entry => entry.module === 'sessionMove')).toBe(true)
  })

  it('exposes listSessionMoveTargets and moveSession on both host and client remotes', async () => {
    const { remoteInfo } = await import('../src/host/rpc.ts')
    const { clientRemoteInfo } = await import('../src/client/remote.ts')
    const hostMethods = remoteInfo.descriptors.map(entry => entry.method)
    const clientMethods = clientRemoteInfo.descriptors.map(entry => entry.method)
    expect(hostMethods).toContain('listSessionMoveTargets')
    expect(hostMethods).toContain('moveSession')
    expect(clientMethods).toContain('listSessionMoveTargets')
    expect(clientMethods).toContain('moveSession')
  })
})
