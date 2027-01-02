import type { SessionId } from '@deepseek-ai/dsh-session/types'

export type ExtraFoldersErrorCode =
  | 'SESSION_CHANGED'
  | 'FILE_NOT_FOUND'
  | 'FILE_DENIED'
  | 'FILE_FAILED'

export class ExtraFoldersError extends Error {
  constructor(
    readonly code: ExtraFoldersErrorCode,
    message?: string,
  ) {
    super(message ?? code)
    this.name = 'ExtraFoldersError'
  }
}

export interface ExtraFolderRoot {
  readonly path: string
  readonly title: string
}

export interface ExtraFolderEntry {
  readonly name: string
  readonly path: string
  readonly absolutePath: string
  readonly kind: 'directory' | 'file'
}

export interface ListExtraFoldersRequest {
  readonly sessionId: SessionId
}

export interface ListExtraFoldersResult {
  readonly primaryCwd: string
  readonly primaryTitle: string
  readonly roots: readonly ExtraFolderRoot[]
}

export interface ListExtraFolderEntriesRequest {
  readonly sessionId: SessionId
  /** Absolute root path (primary or attached). */
  readonly rootPath: string
  /** Relative path under the root; empty = root itself. */
  readonly relativePath?: string
}

export interface ListExtraFolderEntriesResult {
  readonly rootPath: string
  readonly relativePath: string
  readonly entries: readonly ExtraFolderEntry[]
}
