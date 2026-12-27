/**
 * A moved Session must follow the target workspace environment. Official
 * session-environment records `environment/change` once and never replaces it,
 * and the last event alone decides which environment the Session follows.
 * Appending a new frame keeps earlier committed frames byte-identical.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { constants as zlibConstants, zstdCompressSync, zstdDecompressSync } from 'node:zlib'
import { firstFrameLength } from './header-rewrite.ts'

const CHECKSUM = { params: { [zlibConstants.ZSTD_c_checksumFlag]: 1 } }

interface LogScan {
  readonly lastEnvironmentId: string | undefined
  readonly nextSeq: number
  readonly eventCount: number
  readonly maxSeq: number
}

function scanEvents(
  text: string,
  scan: { lastEnvironmentId: string | undefined, maxSeq: number, eventCount: number },
): void {
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    let event: { type?: unknown, seq?: unknown, data?: { id?: unknown } }
    try {
      event = JSON.parse(line) as { type?: unknown, seq?: unknown, data?: { id?: unknown } }
    } catch {
      continue
    }
    scan.eventCount += 1
    if (typeof event.seq === 'number' && Number.isSafeInteger(event.seq) && event.seq > scan.maxSeq) {
      scan.maxSeq = event.seq
    }
    if (event.type === 'environment/change' && typeof event.data?.id === 'string' && event.data.id !== '') {
      scan.lastEnvironmentId = event.data.id
    }
  }
}

function scanLog(path: string, raw: Buffer): LogScan {
  const scan = { lastEnvironmentId: undefined as string | undefined, maxSeq: -1, eventCount: 0 }
  if (path.endsWith('.zstd')) {
    let offset = firstFrameLength(raw, 0)
    while (offset < raw.length) {
      const length = firstFrameLength(raw, offset)
      const text = zstdDecompressSync(raw.subarray(offset, offset + length)).toString('utf8')
      scanEvents(text, scan)
      offset += length
    }
  } else {
    const end = raw.indexOf(0x0A)
    const body = end === -1 ? '' : raw.subarray(end + 1).toString('utf8')
    scanEvents(body, scan)
  }
  return {
    lastEnvironmentId: scan.lastEnvironmentId,
    nextSeq: scan.eventCount,
    eventCount: scan.eventCount,
    maxSeq: scan.maxSeq,
  }
}

export function lastSessionEnvironmentId(path: string): string | undefined {
  return scanLog(path, readFileSync(path)).lastEnvironmentId
}

function environmentEventLine(environmentId: string, seq: number): string {
  return `${JSON.stringify({
    type: 'environment/change',
    seq,
    time: Date.now(),
    data: { id: environmentId },
  })}\n`
}

/** Append `environment/change` when the log already follows a different environment. */
export function retargetSessionEnvironment(path: string, environmentId: string): boolean {
  if (environmentId.trim() === '') {
    throw new Error('target workspace has no environment id')
  }
  const raw = readFileSync(path)
  const scan = scanLog(path, raw)
  if (scan.lastEnvironmentId === undefined || scan.lastEnvironmentId === environmentId) {
    return false
  }
  if (scan.maxSeq !== scan.eventCount - 1) {
    throw new Error(`session log sequence is not contiguous (last seq ${String(scan.maxSeq)}, events ${String(scan.eventCount)})`)
  }
  const line = environmentEventLine(environmentId, scan.nextSeq)
  if (path.endsWith('.zstd')) {
    const frame = zstdCompressSync(Buffer.from(line, 'utf8'), CHECKSUM)
    writeFileSync(path, Buffer.concat([raw, frame]))
  } else {
    const prefix = raw.length === 0 || raw[raw.length - 1] === 0x0A ? raw : Buffer.concat([raw, Buffer.from('\n')])
    writeFileSync(path, Buffer.concat([prefix, Buffer.from(line, 'utf8')]))
  }
  if (lastSessionEnvironmentId(path) !== environmentId) {
    throw new Error(`environment rewrite left '${String(lastSessionEnvironmentId(path))}', expected '${environmentId}'`)
  }
  return true
}
