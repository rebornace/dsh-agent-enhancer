import { createElement } from 'react'
import {
  IconFolderOpenOutlineRegular,
  MenuItemButton,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { requestSessionMove } from './store.ts'

type SessionMenuProps = PropsRuntime<'sidebar.workspaces.session.menu.item'> & {
  readonly t: TranslateNS<'agent-enhancer'>
  readonly ctx?: { get?: (key: string) => unknown }
}

function isBusyStatus(status: unknown): boolean {
  if (status === null || typeof status !== 'object') return false
  const face = status as { running?: unknown, pendingInteraction?: unknown }
  if (face.running === true) return true
  return face.pendingInteraction !== undefined && face.pendingInteraction !== null
}

export function SessionMoveMenuItem(props: SessionMenuProps) {
  const [, setMenuOpen] = props.useMenuOpenState()
  const status = typeof props.useSessionStatus === 'function'
    ? props.useSessionStatus(snapshot => {
      if (snapshot instanceof Map) return snapshot.get(props.sessionId)
      if (snapshot !== null && typeof snapshot === 'object') {
        return Reflect.get(snapshot, props.sessionId)
      }
      return undefined
    })
    : undefined
  const busy = isBusyStatus(status)
  const workspaceId = typeof props.useWorkspaces === 'function'
    ? props.useWorkspaces(state => {
      const items = Array.isArray((state as { items?: unknown })?.items)
        ? (state as { items: readonly { workspaceId?: string, sessionIds?: readonly string[] }[] }).items
        : []
      return items.find(workspace => (workspace.sessionIds ?? []).includes(props.sessionId))?.workspaceId
    }) as string | undefined
    : undefined

  return createElement(MenuItemButton, {
    separatorBefore: true,
    disabled: busy,
    disabledReason: busy ? props.t('sessionMoveBusy') : undefined,
    icon: createElement(IconFolderOpenOutlineRegular),
    onSelect: () => {
      setMenuOpen(false)
      requestSessionMove({
        sessionId: props.sessionId,
        displayTitle: props.displayTitle,
        workspaceId,
      })
    },
    children: props.t('sessionMove'),
  })
}
