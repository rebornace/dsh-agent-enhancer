/**
 * Desktop 0.4 workspace records no longer own a directory. The main directory
 * lives on the workspace's default environment
 * (`workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)`).
 */

export type WorkspaceCwdRecord = {
  readonly defaultEnvironmentId?: string
  readonly path?: string
  readonly cwd?: string
}

export type WorkspaceEnvironmentStore = {
  readonly mainDirectory?: (id: string) => string
  readonly get?: (id: string) => {
    readonly resources?: ReadonlyArray<{ readonly kind?: string, readonly path?: string }>
  } | undefined
}

export type WorkspaceRegistryCwdFace = {
  readonly environments?: WorkspaceEnvironmentStore
}

function nonEmpty(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined
}

function directoryFromEnvironment(record: unknown): string | undefined {
  if (record === null || typeof record !== 'object') return undefined
  const resources = (record as { resources?: unknown }).resources
  if (!Array.isArray(resources) || resources.length === 0) return undefined
  const first = resources[0]
  if (first === null || typeof first !== 'object') return undefined
  const row = first as { kind?: unknown, path?: unknown }
  if (row.kind !== undefined && row.kind !== 'dir') return undefined
  return nonEmpty(row.path)
}

/** Resolve the directory a workspace starts Sessions in. */
export function workspaceMainDirectory(
  registry: WorkspaceRegistryCwdFace | undefined,
  workspace: WorkspaceCwdRecord | undefined,
): string | undefined {
  if (workspace === undefined) return undefined
  const envId = nonEmpty(workspace.defaultEnvironmentId)
  const environments = registry?.environments
  if (envId !== undefined && environments !== undefined) {
    try {
      if (typeof environments.mainDirectory === 'function') {
        const dir = nonEmpty(environments.mainDirectory(envId))
        if (dir !== undefined) return dir
      }
      const fromGet = directoryFromEnvironment(environments.get?.(envId))
      if (fromGet !== undefined) return fromGet
    } catch {
      return undefined
    }
  }
  return undefined
}

/**
 * Read a workspace directory from the durable domain when the live registry is
 * empty. Domain v3 stores `defaultEnvironmentId` plus an `environments` table;
 * a version 2 record still carries `path` until the registry rewrites it.
 */
export function workspaceCwdFromStorage(
  record: WorkspaceCwdRecord | undefined,
  environment: unknown,
): string | undefined {
  const fromEnvironment = directoryFromEnvironment(environment)
  if (fromEnvironment !== undefined) return fromEnvironment
  return nonEmpty(record?.path) ?? nonEmpty(record?.cwd)
}
