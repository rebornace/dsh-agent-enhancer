/**
 * Path helpers matching `@deepseek-ai/dsh-session-persistence-jsonl` format.ts
 * (projectKey / encodeSegment / sessionDir). Keep in lockstep with Desktop.
 */
import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** ZSTD frame magic (little-endian 0xFD2FB528). */
export const ZSTD_MAGIC = 0xFD2FB528

export function dshHome(): string {
  return process.env.DSH_HOME ?? join(homedir(), '.dsh')
}

export function sessionsRoot(): string {
  return join(dshHome(), 'sessions')
}

export function pluginDataRoot(): string {
  return join(dshHome(), 'profiles', 'desktop', 'plugin-data', 'dsh-agent-enhancer')
}

export function encodeSegment(raw: string): string {
  if (raw.length === 0) throw new Error('cannot encode an empty path segment')
  if (raw === '.') return '~002E'
  if (raw === '..') return '~002E~002E'
  let out = ''
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i)
    const ch = String.fromCharCode(code)
    if (ch !== '~' && /^[A-Za-z0-9._-]$/.test(ch)) {
      out += ch
    } else {
      out += `~${code.toString(16).toUpperCase().padStart(4, '0')}`
    }
  }
  return out
}

export function projectKey(cwd: string): string {
  if (cwd.length === 0) throw new Error('cannot encode an empty project path')
  let readable = ''
  let separatorRun = false
  for (let i = 0; i < cwd.length; i++) {
    const code = cwd.charCodeAt(i)
    const ch = String.fromCharCode(code)
    if (ch === '/' || ch === '\\' || ch === ':') {
      if (!separatorRun) readable += '-'
      separatorRun = true
    } else if (ch !== '~' && /^[A-Za-z0-9._-]$/.test(ch)) {
      readable += ch
      separatorRun = false
    } else {
      readable += `~${code.toString(16).toUpperCase().padStart(4, '0')}`
      separatorRun = false
    }
  }
  const slug = readable.replace(/^-+/, '') || 'root'
  return `--${slug.slice(0, 251)}--`
}

export function projectDir(root: string, cwd: string | undefined): string {
  if (cwd === undefined) return join(root, '_no-cwd')
  return join(root, projectKey(cwd))
}

export function sessionDir(root: string, cwd: string | undefined, sessionId: string): string {
  return join(projectDir(root, cwd), encodeSegment(sessionId))
}

/** Locate the on-disk session directory under `~/.dsh/sessions` (any project key). */
export async function findSessionDirs(sessionId: string, root = sessionsRoot()): Promise<string[]> {
  if (!existsSync(root)) return []
  const encoded = encodeSegment(sessionId)
  const found: string[] = []
  for (const workspaceDir of await readdir(root)) {
    if (workspaceDir.startsWith('.') || workspaceDir.startsWith('_session')) continue
    const candidate = join(root, workspaceDir, encoded)
    if (existsSync(candidate)) found.push(candidate)
    // Older layouts occasionally used the raw id.
    if (encoded !== sessionId) {
      const raw = join(root, workspaceDir, sessionId)
      if (existsSync(raw)) found.push(raw)
    }
  }
  return found
}

export function isSessionLogFilename(name: string): boolean {
  return /^session(?:\.v\d+)?\.jsonl(?:\.zstd)?$/i.test(name)
}
