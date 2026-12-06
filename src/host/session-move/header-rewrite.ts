/**
 * Rewrite only the first Zstandard frame's header `cwd`. Body frames stay
 * byte-identical — whole-file recompress merges frames and breaks DSH.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { constants as zlibConstants, zstdCompressSync, zstdDecompressSync } from 'node:zlib'
import { ZSTD_MAGIC } from './paths.ts'

const CHECKSUM = { params: { [zlibConstants.ZSTD_c_checksumFlag]: 1 } }

/** Length of the first ZSTD frame starting at `start` (scan for next magic). */
export function firstFrameLength(buf: Buffer, start = 0): number {
  if (start + 4 > buf.length) return buf.length - start
  if (buf.readUInt32LE(start) !== ZSTD_MAGIC) {
    throw new Error('session log does not start with a Zstandard frame')
  }
  for (let i = start + 4; i + 4 <= buf.length; i++) {
    if (buf.readUInt32LE(i) === ZSTD_MAGIC) return i - start
  }
  return buf.length - start
}

export interface HeaderRewriteResult {
  readonly previousCwd: string | undefined
  readonly nextCwd: string
  readonly headerBytes: number
  readonly bodyBytes: number
}

function parseHeaderLine(text: string): Record<string, unknown> {
  const trimmed = text.endsWith('\n') ? text.slice(0, -1) : text
  if (trimmed.includes('\n')) {
    throw new Error('first frame is not exactly one header line')
  }
  const parsed = JSON.parse(trimmed) as unknown
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('header line is not a JSON object')
  }
  const header = parsed as Record<string, unknown>
  if (header.type !== 'session') {
    throw new Error(`unexpected header type: ${String(header.type)}`)
  }
  return header
}

/** Rewrite `cwd` in a zstd multi-frame session log buffer. */
export function rewriteHeaderCwdBuffer(raw: Buffer, nextCwd: string): {
  readonly buffer: Buffer
  readonly result: HeaderRewriteResult
} {
  const headerLen = firstFrameLength(raw, 0)
  const headerFrame = raw.subarray(0, headerLen)
  const body = raw.subarray(headerLen)
  const headerText = zstdDecompressSync(headerFrame).toString('utf8')
  if (!headerText.endsWith('\n') || headerText.indexOf('\n') !== headerText.length - 1) {
    throw new Error('first frame is not exactly one header line')
  }
  const header = parseHeaderLine(headerText)
  const previousCwd = typeof header.cwd === 'string' ? header.cwd : undefined
  header.cwd = nextCwd
  const nextPlain = Buffer.from(`${JSON.stringify(header)}\n`, 'utf8')
  const nextHeaderFrame = zstdCompressSync(nextPlain, CHECKSUM)
  // Verify the rewritten frame decompresses to exactly one header line.
  const check = zstdDecompressSync(nextHeaderFrame).toString('utf8')
  if (check !== `${JSON.stringify(header)}\n`) {
    throw new Error('rewritten header frame failed self-check')
  }
  return {
    buffer: Buffer.concat([nextHeaderFrame, body]),
    result: {
      previousCwd,
      nextCwd,
      headerBytes: nextHeaderFrame.length,
      bodyBytes: body.length,
    },
  }
}

/** Plain `.jsonl` (uncompressed) header rewrite — first line only. */
export function rewriteHeaderCwdPlain(raw: Buffer, nextCwd: string): {
  readonly buffer: Buffer
  readonly result: HeaderRewriteResult
} {
  const end = raw.indexOf(0x0A)
  if (end === -1) throw new Error('empty or header-less session log')
  const headerText = raw.subarray(0, end + 1).toString('utf8')
  const header = parseHeaderLine(headerText)
  const previousCwd = typeof header.cwd === 'string' ? header.cwd : undefined
  header.cwd = nextCwd
  const nextHeader = Buffer.from(`${JSON.stringify(header)}\n`, 'utf8')
  const body = raw.subarray(end + 1)
  return {
    buffer: Buffer.concat([nextHeader, body]),
    result: {
      previousCwd,
      nextCwd,
      headerBytes: nextHeader.length,
      bodyBytes: body.length,
    },
  }
}

export function rewriteSessionLogFile(path: string, nextCwd: string): HeaderRewriteResult {
  const raw = readFileSync(path)
  const rewritten = path.endsWith('.zstd')
    ? rewriteHeaderCwdBuffer(raw, nextCwd)
    : rewriteHeaderCwdPlain(raw, nextCwd)
  // Body must stay byte-identical.
  const originalBody = path.endsWith('.zstd')
    ? raw.subarray(firstFrameLength(raw, 0))
    : raw.subarray(raw.indexOf(0x0A) + 1)
  const nextBody = path.endsWith('.zstd')
    ? rewritten.buffer.subarray(firstFrameLength(rewritten.buffer, 0))
    : rewritten.buffer.subarray(rewritten.buffer.indexOf(0x0A) + 1)
  if (!originalBody.equals(nextBody)) {
    throw new Error('body frames changed during header rewrite')
  }
  writeFileSync(path, rewritten.buffer)
  return rewritten.result
}

/** Read the session header object from a log without mutating it. */
export function readSessionLogHeader(path: string): Record<string, unknown> {
  const raw = readFileSync(path)
  if (path.endsWith('.zstd')) {
    const headerLen = firstFrameLength(raw, 0)
    const headerText = zstdDecompressSync(raw.subarray(0, headerLen)).toString('utf8')
    return parseHeaderLine(headerText)
  }
  const end = raw.indexOf(0x0A)
  if (end === -1) throw new Error('empty or header-less session log')
  return parseHeaderLine(raw.subarray(0, end + 1).toString('utf8'))
}

/** Read header cwd from a session log without mutating it. */
export function readSessionLogCwd(path: string): string | undefined {
  const header = readSessionLogHeader(path)
  return typeof header.cwd === 'string' ? header.cwd : undefined
}
