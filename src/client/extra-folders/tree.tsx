import { useCallback, useEffect, useState } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  FileTypeIcon,
  IconFolderCloseRegular,
  IconFolderOpenRegular,
  classifyFileType,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { AuxiliaryError } from '../../errors.ts'
import type { ExtraFolderEntry } from '../../host/extra-folders/types.ts'
import styles from '../styles.module.css'
import { openWorkspaceFile } from '../file-edit/open-tab.ts'
import type { FileEditNavigator } from '../file-edit/open-tab.ts'
import { agentEnhancerListExtraFolderEntries } from './remote.ts'

interface TreeNodeState {
  readonly expanded: boolean
  readonly loading: boolean
  readonly error: string | null
  readonly entries: readonly ExtraFolderEntry[] | null
}

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

function orderEntries(entries: readonly ExtraFolderEntry[]): readonly ExtraFolderEntry[] {
  return [...entries].sort((left, right) => {
    const group = Number(right.kind === 'directory') - Number(left.kind === 'directory')
    return group !== 0 ? group : byName.compare(left.name, right.name)
  })
}

export function extraFolderErrorMessage(error: unknown, t: TranslateNS<'agent-enhancer'>): string {
  if (error instanceof AuxiliaryError) {
    switch (error.code) {
      case 'SESSION_CHANGED':
        return t('extraFoldersSessionChanged')
      case 'FILE_NOT_FOUND':
        return t('extraFoldersNotFound')
      case 'FILE_DENIED':
        return t('extraFoldersDenied')
      default:
        return error.message || t('extraFoldersFailed')
    }
  }
  return error instanceof Error ? error.message : t('extraFoldersFailed')
}

function visibleEntries(
  entries: readonly ExtraFolderEntry[],
  showHidden: boolean,
): readonly ExtraFolderEntry[] {
  if (showHidden) return entries
  return entries.filter(entry => !entry.name.startsWith('.'))
}

/**
 * Directory / file rows mirror `@deepseek-ai/dsh-client-ui-sidebar-files` Entry:
 * folder open/close glyphs + FileTypeIcon(classifyFileType(name)).
 */
export function ExtraFolderTree(props: {
  readonly sessionId: SessionId
  readonly rootPath: string
  readonly remote: () => { readonly agentEnhancer: object } | undefined
  readonly sidebarRight: FileEditNavigator | undefined
  readonly t: TranslateNS<'agent-enhancer'>
  readonly relativePath?: string
  readonly label: string
  readonly defaultExpanded?: boolean
  readonly showHidden?: boolean
}) {
  const [node, setNode] = useState<TreeNodeState>({
    expanded: props.defaultExpanded === true,
    loading: false,
    error: null,
    entries: null,
  })
  const relativePath = props.relativePath ?? ''
  const remote = props.remote
  const t = props.t
  const sessionId = props.sessionId
  const rootPath = props.rootPath
  const showHidden = props.showHidden === true
  const folderTitle = relativePath === ''
    ? props.rootPath
    : `${props.rootPath.replace(/[\\/]+$/, '')}/${relativePath.replace(/\\/g, '/')}`

  const load = useCallback(async () => {
    const face = remote()
    if (face === undefined) {
      setNode(prev => ({ ...prev, loading: false, error: t('extraFoldersUnavailable') }))
      return
    }
    setNode(prev => ({ ...prev, loading: true, error: null }))
    try {
      const result = await agentEnhancerListExtraFolderEntries.invoke(face, {
        sessionId,
        rootPath,
        relativePath: relativePath === '' ? undefined : relativePath,
      }, new AbortController().signal)
      setNode({
        expanded: true,
        loading: false,
        error: null,
        entries: orderEntries(result.entries),
      })
    } catch (error) {
      setNode(prev => ({
        ...prev,
        loading: false,
        error: extraFolderErrorMessage(error, t),
        entries: prev.entries,
      }))
    }
  }, [remote, t, sessionId, rootPath, relativePath])

  useEffect(() => {
    if (props.defaultExpanded === true && node.entries === null && !node.loading) {
      void load()
    }
  }, [props.defaultExpanded, node.entries, node.loading, load])

  const toggle = () => {
    if (node.expanded) {
      setNode(prev => ({ ...prev, expanded: false }))
      return
    }
    if (node.entries === null) void load()
    else setNode(prev => ({ ...prev, expanded: true }))
  }

  const FolderGlyph = node.expanded ? IconFolderOpenRegular : IconFolderCloseRegular
  const entries = node.entries === null ? null : visibleEntries(node.entries, showHidden)

  return (
    <li className={styles.extraFoldersItem} data-extra-folders-entry="directory">
      <div className={styles.extraFoldersRowWrap}>
        <button
          type="button"
          className={styles.extraFoldersRow}
          aria-expanded={node.expanded}
          onClick={toggle}
          title={folderTitle}
        >
          <FolderGlyph className={styles.extraFoldersFolderIcon} />
          <span className={styles.extraFoldersName}>{props.label}</span>
        </button>
      </div>
      {node.expanded ? (
        <ul className={styles.extraFoldersLevel}>
          {node.loading && node.entries === null ? (
            <li className={styles.extraFoldersNote}>{props.t('extraFoldersLoading')}</li>
          ) : null}
          {node.error !== null ? (
            <li className={styles.extraFoldersNote}>{node.error}</li>
          ) : null}
          {entries !== null && entries.length === 0 ? (
            <li className={styles.extraFoldersNote}>{props.t('extraFoldersEmptyDir')}</li>
          ) : null}
          {entries?.map(entry => (
            entry.kind === 'directory' ? (
              <ExtraFolderTree
                key={entry.absolutePath}
                sessionId={props.sessionId}
                rootPath={props.rootPath}
                remote={props.remote}
                sidebarRight={props.sidebarRight}
                t={props.t}
                relativePath={entry.path}
                label={entry.name}
                showHidden={showHidden}
              />
            ) : (
              <li
                key={entry.absolutePath}
                className={styles.extraFoldersItem}
                data-extra-folders-entry="file"
              >
                <button
                  type="button"
                  className={styles.extraFoldersRow}
                  title={entry.absolutePath}
                  onClick={() => openWorkspaceFile(props.sidebarRight, props.sessionId, entry.absolutePath)}
                >
                  <FileTypeIcon
                    kind={classifyFileType(entry.name)}
                    size={16}
                    className={styles.extraFoldersFileIcon}
                  />
                  <span className={styles.extraFoldersName}>{entry.name}</span>
                </button>
              </li>
            )
          ))}
        </ul>
      ) : null}
    </li>
  )
}
