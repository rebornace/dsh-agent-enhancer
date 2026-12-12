/**
 * Detached Session fixtures for unit tests on Desktop 0.3+.
 * `Session.create` left `dsh-session`; construction is `Session.fromData` over
 * array-backed `SessionData` bound to a stub `sessionData` service.
 */
import {
  checkSessionLog,
  SESSION_FORMAT_VERSION,
  SessionLogOffset,
  type SessionEvent,
  type SessionHeader,
  type SessionId,
} from '@deepseek-ai/dsh-session'
import { ArraySessionData, type SessionDataService } from '@deepseek-ai/dsh-session-data'
import { Session } from '@deepseek-ai/dsh-session-store'

/** Minimal `sessionData` stand-in: array data only needs a bound service identity. */
const stubSessionDataService = {
  register() {
    return () => undefined
  },
} as unknown as SessionDataService

export interface CreateTestSessionOptions {
  readonly id: SessionId
  readonly seed?: readonly SessionEvent[]
  readonly header?: Partial<SessionHeader>
  readonly inheritedEventCount?: number
}

export function createTestSession(options: CreateTestSessionOptions): Session {
  const seed = options.seed
  // 0.3: isSeeded marks fork/import lineage. A full seed with no fork cut is
  // the entire inherited prefix (inheritedEventCount === seed.length).
  const isSeeded = options.header?.isSeeded ?? (seed !== undefined && seed.length > 0)
  const header: SessionHeader = {
    version: SESSION_FORMAT_VERSION,
    id: options.id,
    createdAt: options.header?.createdAt ?? 0,
    isSeeded,
    ...(options.header?.cwd === undefined ? {} : { cwd: options.header.cwd }),
    ...(options.header?.parentSession === undefined ? {} : { parentSession: options.header.parentSession }),
    ...(options.header?.origin === undefined ? {} : { origin: options.header.origin }),
    ...(options.header?.delegationDepth === undefined ? {} : { delegationDepth: options.header.delegationDepth }),
  }
  const inherited = SessionLogOffset(
    options.inheritedEventCount ?? (isSeeded ? seed?.length ?? 0 : 0),
  )
  const log = checkSessionLog(
    options.id,
    header,
    seed,
    isSeeded ? inherited : undefined,
    'snapshot',
  )
  const data = new ArraySessionData(log, stubSessionDataService)
  return Session.fromData(data, { mode: 'create' })
}
