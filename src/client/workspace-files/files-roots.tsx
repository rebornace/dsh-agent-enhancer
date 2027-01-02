import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ExtraFolderRoot, ListExtraFoldersResult } from '../../host/workspace-files/types.ts'
import styles from '../styles.module.css'
import type { WorkspaceFileNavigator } from './navigation.ts'
import { agentEnhancerListExtraFolders } from './remote.ts'
import { ExtraFolderTree, extraFolderErrorMessage } from './tree.tsx'

const MOUNT_ATTR = 'data-workspace-extra-roots'
const HIDDEN_ATTR = 'data-workspace-files-official-hidden'
const REFRESH_MS = 2000

export interface WorkspaceFilesExtraRootsProps {
  readonly remote: () => { readonly agentEnhancer: object } | undefined
  readonly sidebarRight: WorkspaceFileNavigator | undefined
  readonly t: TranslateNS<'agent-enhancer'>
  readonly getSessionId: () => SessionId | undefined
  readonly subscribeSession?: (listener: () => void) => () => void
}

interface MountTarget {
  readonly navigator: HTMLElement
  readonly mount: HTMLElement
  readonly root: string
  readonly showHidden: boolean
  readonly searching: boolean
}

function samePath(left: string, right: string): boolean {
  const normalize = (value: string) => value.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
  return normalize(left) === normalize(right)
}

function hiddenShown(navigator: HTMLElement): boolean {
  const button = navigator.querySelector('[data-files-show-hidden]')
  if (button !== null) {
    const shown = button.getAttribute('aria-pressed') === 'true'
    navigator.dataset.workspaceShowHidden = shown ? '1' : '0'
    return shown
  }
  return navigator.dataset.workspaceShowHidden === '1'
}

function searching(navigator: HTMLElement): boolean {
  return navigator.querySelector('[data-files-body]')?.getAttribute('data-files-view') === 'search'
}

function syncOfficialBody(navigator: HTMLElement, hide: boolean): void {
  const body = navigator.querySelector(':scope > [data-files-body]')
  if (!(body instanceof HTMLElement)) return
  body.hidden = hide
  if (hide) body.setAttribute(HIDDEN_ATTR, '')
  else body.removeAttribute(HIDDEN_ATTR)
}

function ensureMount(navigator: HTMLElement): HTMLElement {
  const existing = navigator.querySelector(`:scope > [${MOUNT_ATTR}]`)
  const mount = existing instanceof HTMLElement ? existing : document.createElement('div')
  if (!(existing instanceof HTMLElement)) {
    mount.setAttribute(MOUNT_ATTR, '')
    navigator.append(mount)
  }
  // One explorer column, the same scroll box the official session tree uses.
  mount.style.flex = '1 1 auto'
  mount.style.minHeight = '0'
  mount.style.overflow = 'auto'
  mount.style.marginRight = '2px'
  mount.style.padding = '8px 0 8px 8px'
  return mount
}

function collectTargets(primaryCwd: string | undefined): MountTarget[] {
  const targets: MountTarget[] = []
  for (const node of document.querySelectorAll('aside[data-files-navigator]')) {
    if (!(node instanceof HTMLElement)) continue
    const root = node.getAttribute('data-files-root') ?? ''
    if (primaryCwd !== undefined && root !== '' && !samePath(root, primaryCwd)) continue
    const searchOpen = searching(node)
    syncOfficialBody(node, !searchOpen)
    const mount = ensureMount(node)
    mount.hidden = searchOpen
    targets.push({
      navigator: node,
      mount,
      root,
      showHidden: hiddenShown(node),
      searching: searchOpen,
    })
  }
  return targets
}

function clearMounts(): void {
  for (const node of document.querySelectorAll(`[${MOUNT_ATTR}]`)) node.remove()
  for (const node of document.querySelectorAll(`[${HIDDEN_ATTR}]`)) {
    if (!(node instanceof HTMLElement)) continue
    node.hidden = false
    node.removeAttribute(HIDDEN_ATTR)
  }
}

function targetSignature(targets: readonly MountTarget[]): string {
  return targets.map(target => [
    target.navigator.getAttribute('data-files-navigator') ?? '',
    target.root,
    target.showHidden ? '1' : '0',
    target.searching ? '1' : '0',
  ].join(':')).join('|')
}

function ExtraRootsPanel(props: {
  readonly sessionId: SessionId
  readonly roots: readonly ExtraFolderRoot[]
  readonly remote: () => { readonly agentEnhancer: object } | undefined
  readonly sidebarRight: WorkspaceFileNavigator | undefined
  readonly t: TranslateNS<'agent-enhancer'>
  readonly showHidden: boolean
  readonly error: string | null
}) {
  return (
    <div className={styles.workspaceExtraRoots} data-workspace-extra-roots-panel="">
      {props.error !== null ? (
        <p className={styles.extraFoldersNote}>{props.error}</p>
      ) : null}
      <ul className={styles.extraFoldersLevel}>
        {props.roots.map(root => (
          <ExtraFolderTree
            key={`${root.path}:${props.showHidden ? 'hidden' : 'shown'}`}
            sessionId={props.sessionId}
            rootPath={root.path}
            remote={props.remote}
            sidebarRight={props.sidebarRight}
            t={props.t}
            label={root.title}
            defaultExpanded
            showHidden={props.showHidden}
          />
        ))}
      </ul>
    </div>
  )
}

/**
 * A workspace with more than one folder is one explorer: every folder is a
 * sibling root, session directory first. Official search stays on the session
 * directory, so that view keeps the official tree.
 */
export function WorkspaceFilesExtraRoots(props: WorkspaceFilesExtraRootsProps) {
  const [sessionId, setSessionId] = useState<SessionId | undefined>(() => props.getSessionId())
  const [snapshot, setSnapshot] = useState<ListExtraFoldersResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [targets, setTargets] = useState<readonly MountTarget[]>([])
  const targetKey = useRef('')
  const remote = props.remote
  const t = props.t
  const getSessionId = props.getSessionId
  const subscribeSession = props.subscribeSession

  useEffect(() => {
    const sync = () => setSessionId(getSessionId())
    sync()
    return subscribeSession?.(sync)
  }, [getSessionId, subscribeSession])

  useEffect(() => {
    if (sessionId === undefined) {
      setSnapshot(null)
      setError(null)
      return
    }
    let cancelled = false
    const load = async () => {
      const face = remote()
      if (face === undefined) {
        if (!cancelled) setError(t('extraFoldersUnavailable'))
        return
      }
      try {
        const listed = await agentEnhancerListExtraFolders.invoke(
          face,
          { sessionId },
          new AbortController().signal,
        )
        if (cancelled) return
        setSnapshot(listed)
        setError(null)
      } catch (cause) {
        if (cancelled) return
        setError(extraFolderErrorMessage(cause, t))
      }
    }
    void load()
    const timer = window.setInterval(() => { void load() }, REFRESH_MS)
    const onFocus = () => { void load() }
    window.addEventListener('focus', onFocus)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [sessionId, remote, t])

  const extraRoots = snapshot?.roots ?? []
  const primaryCwd = snapshot?.primaryCwd
  const treeRoots = snapshot === null
    ? []
    : [
      { path: snapshot.primaryCwd, title: snapshot.primaryTitle },
      ...snapshot.roots,
    ]
  const showPanel = sessionId !== undefined && extraRoots.length > 0

  useEffect(() => {
    if (!showPanel) {
      clearMounts()
      setTargets([])
      return
    }
    const sync = () => {
      const next = collectTargets(primaryCwd)
      const key = targetSignature(next)
      if (key === targetKey.current) return
      targetKey.current = key
      setTargets(next)
    }
    targetKey.current = ''
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-pressed', 'data-files-root', 'data-files-view'],
    })
    return () => {
      observer.disconnect()
      clearMounts()
    }
  }, [showPanel, primaryCwd])

  if (!showPanel || sessionId === undefined) return null

  return (
    <>
      {targets.map(target => createPortal(
        <ExtraRootsPanel
          sessionId={sessionId}
          roots={treeRoots}
          remote={remote}
          sidebarRight={props.sidebarRight}
          t={t}
          showHidden={target.showHidden}
          error={error}
        />,
        target.mount,
        target.navigator.getAttribute('data-files-navigator') ?? target.root,
      ))}
    </>
  )
}
