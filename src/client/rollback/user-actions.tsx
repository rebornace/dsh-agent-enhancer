import type { ChatConversationViewNode, ChatSnapshot } from '@deepseek-ai/dsh-client-ui-chat/client'
import type { ConversationLocation, TurnLocation } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { MessageId } from '@deepseek-ai/dsh-llm/types'
import type { PropsRuntime, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import { RollbackMessageActions } from './actions.tsx'
import type { RollbackController } from './controller.ts'
import { isRollbackMarkerMessage, turnFromRollbackMarkerId } from './marker.ts'

export type CheckpointUserActionsProps = PropsRuntime<'conversation.chat.user-actions'> & {
  readonly rollback: RollbackController | undefined
  readonly tEnhancer: TranslateNS<'agent-enhancer'>
  readonly onOpenTimeline?: (turn: number) => void
}

function turnOf(location: ConversationLocation): TurnLocation | null {
  return location.kind === 'turn' || location.kind === 'step' ? location.turn : null
}

function userNodeForMessage(chat: ChatSnapshot, messageId: MessageId): ChatConversationViewNode | undefined {
  for (const key of chat.order) {
    const node = chat.nodes.get(key)
    if (node?.kind !== 'user') continue
    const data = node.data as { readonly messageId?: string, readonly id?: string }
    if (data.messageId === messageId || data.id === messageId) return node
  }
  return undefined
}

/** Official user-action slot: restore / timeline beside Copy. */
export function CheckpointUserActions(props: CheckpointUserActionsProps) {
  const found = props.useChat(chat => userNodeForMessage(chat, props.messageId))
  const data = found?.kind === 'user'
    ? found.data as { readonly messageId?: string, readonly id?: string, readonly source?: unknown }
    : undefined
  const messageId = data?.messageId ?? data?.id
  const isMarker = isRollbackMarkerMessage(data?.source, messageId)
  const turn = found === undefined ? null : turnOf(found.location)
  const rollbackTurn = turnFromRollbackMarkerId(messageId) ?? turn?.turn

  if (found === undefined) return null

  return props.rollback !== undefined && turn !== null && rollbackTurn !== undefined && !isMarker
    ? <RollbackMessageActions
      rollback={props.rollback}
      t={props.tEnhancer}
      turn={turn}
      useSession={props.useSession}
      useAccess={props.useAccess}
      onOpenTimeline={props.onOpenTimeline}
    />
    : null
}
