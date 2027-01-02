import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  fileAddressFor,
  fileAddressOf,
  skillDocumentPath,
} from './address.ts'

export interface WorkspaceFileNavigator {
  openResource?(
    address: string,
    options?: {
      readonly kind?: string
      readonly replaceTab?: string
      readonly revealIfOpened?: boolean
    },
  ): void
}

/**
 * Open a file the way official 工作区文件 does: no forced `kind`, so the
 * document-preview registry (text / image / pdf / …) claims the address.
 */
export function openWorkspaceFile(
  sidebarRight: WorkspaceFileNavigator | undefined,
  sessionId: SessionId,
  path: string,
): void {
  if (sidebarRight === undefined || typeof sidebarRight.openResource !== 'function') return
  sidebarRight.openResource(fileAddressOf(sessionId, path), { revealIfOpened: true })
}

/**
 * Open a skill SKILL.md for document preview.
 * Uses the same session-scoped address grammar as the workspace file tree
 * (`fileAddressFor`) — absolute-scope URIs are not how Desktop opens files.
 *
 * When called from a main panel, the session right-bar may not be mounted yet;
 * we poll briefly (same pattern as `openContextInspectTab`).
 */
export function scheduleOpenSkillDocument(options: {
  readonly getSidebarRight: () => WorkspaceFileNavigator | undefined
  readonly sessionId: SessionId
  readonly path: string
  readonly cwd?: string
  readonly beforeOpen?: () => void
}): () => void {
  const documentPath = skillDocumentPath(options.path)
  const address = fileAddressFor(options.sessionId, options.cwd, documentPath)

  let cancelled = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let attempts = 0
  const maxAttempts = 40

  const clear = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  const finish = () => {
    cancelled = true
    clear()
  }

  options.beforeOpen?.()

  const run = () => {
    if (cancelled) return
    attempts += 1
    const sidebarRight = options.getSidebarRight()
    if (sidebarRight === undefined || typeof sidebarRight.openResource !== 'function') {
      if (attempts >= maxAttempts) return finish()
      timer = setTimeout(run, 150)
      return
    }
    try {
      sidebarRight.openResource(address, { revealIfOpened: true })
      finish()
    } catch {
      if (attempts >= maxAttempts) return finish()
      timer = setTimeout(run, 200)
    }
  }

  // First tick after leaving the main panel so conversation + right bar can mount.
  timer = setTimeout(run, 0)
  return finish
}
