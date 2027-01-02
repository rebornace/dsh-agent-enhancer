import type { SessionId } from '@deepseek-ai/dsh-session/types'

/**
 * Matches `@deepseek-ai/dsh-util-workspace-path` file-address grammar
 * (inlined — not a Desktop seed). Peer: util/workspace-path `file-address`.
 */
const FILE_ADDRESS_PREFIX = 'dsh-resource://file/'

function encodeSegment(segment: string): string {
  return encodeURIComponent(segment).replace(/%3A/gi, ':')
}

function encodePath(path: string): string {
  return path.split('/').map(encodeSegment).join('/')
}

function isWindowsStylePath(value: string): boolean {
  return /^[A-Za-z]:[/\\]/.test(value) || value.startsWith('\\\\') || value.startsWith('//')
}

/** Absolute in Host spelling: POSIX `/…` or Windows drive / UNC. */
export function isAbsoluteWorkspacePath(path: string): boolean {
  return path.startsWith('/') || isWindowsStylePath(path)
}

function sessionFileAddress(sessionId: string, path: string): string {
  const normalized = path.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')
  return `${FILE_ADDRESS_PREFIX}session/${encodeSegment(sessionId)}/${encodePath(normalized)}`
}

/**
 * Peer `fileAddressFor` (`@deepseek-ai/dsh-util-workspace-path`):
 * relative / in-workspace → session-relative; absolute outside workspace keeps
 * the absolute path inside a session address.
 */
export function fileAddressFor(
  sessionId: SessionId,
  cwd: string | undefined,
  path: string,
): string {
  const normalized = path.replace(/\\/g, '/')
  if (!isAbsoluteWorkspacePath(normalized)) {
    return sessionFileAddress(sessionId, normalized)
  }
  const root = cwd === undefined || cwd.trim() === ''
    ? ''
    : cwd.replace(/\\/g, '/').replace(/\/+$/, '')
  if (root !== '' && normalized === root) return sessionFileAddress(sessionId, '')
  if (root !== '' && normalized.startsWith(`${root}/`)) {
    return sessionFileAddress(sessionId, normalized.slice(root.length + 1))
  }
  return sessionFileAddress(sessionId, normalized)
}

export function fileAddressOf(sessionId: SessionId, path: string): string {
  return sessionFileAddress(sessionId, path)
}

/** Directory skill roots → `…/SKILL.md` for document preview. */
export function skillDocumentPath(path: string): string {
  const trimmed = path.replace(/[/\\]+$/, '')
  if (/\.md$/i.test(trimmed)) return trimmed
  const sep = path.includes('\\') && !path.includes('/') ? '\\' : '/'
  return `${trimmed}${sep}SKILL.md`
}
