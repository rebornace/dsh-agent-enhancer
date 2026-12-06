import { createElement, useEffect, useState, useSyncExternalStore } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { AuxiliaryError } from '../../errors.ts'
import type { SessionMoveTarget } from '../../host/session-move/move.ts'
import {
  agentEnhancerListSessionMoveTargets,
  agentEnhancerMoveSession,
} from './remote.ts'
import {
  getPendingSessionMove,
  settleSessionMoveRequest,
  subscribeSessionMove,
} from './store.ts'
import styles from '../styles.module.css'

export interface SessionMoveOverlayProps {
  readonly remote: unknown
  readonly t: TranslateNS<'agent-enhancer'>
  readonly ctx?: { get?: (key: string) => unknown }
}

function usePendingRequest() {
  return useSyncExternalStore(subscribeSessionMove, getPendingSessionMove, getPendingSessionMove)
}

export function SessionMoveOverlay(props: SessionMoveOverlayProps) {
  const request = usePendingRequest()
  const [targets, setTargets] = useState<readonly SessionMoveTarget[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [moving, setMoving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (toast === null) return
    const timer = window.setTimeout(() => setToast(null), 3200)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    setError(null)
    setMoving(false)
    setSelectedId(null)
    setTargets([])
    if (request === null) return
    let cancelled = false
    setLoading(true)
    void (async () => {
      try {
        if (props.remote === undefined || props.remote === null) {
          throw new AuxiliaryError('SESSION_MOVE_FAILED', 'remote is not ready')
        }
        const listed = await agentEnhancerListSessionMoveTargets.invoke(
          props.remote,
          request.sessionId as SessionId,
        )
        if (cancelled) return
        const others = listed.items.filter(item => !item.current)
        setTargets(others)
        setSelectedId(others[0]?.id ?? null)
        if (others.length === 0) {
          setError(props.t('sessionMoveNoTargets'))
        }
      } catch (reason) {
        if (cancelled) return
        if (reason instanceof AuxiliaryError && reason.message.trim() !== '') {
          setError(props.t('sessionMoveFailedDetail', { message: reason.message }))
        } else {
          setError(props.t('sessionMoveFailed'))
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [request?.sessionId, props.remote, props.t])

  const callMove = async () => {
    if (request === null || selectedId === null || moving) return
    setMoving(true)
    setError(null)
    try {
      if (props.remote === undefined || props.remote === null) {
        throw new AuxiliaryError('SESSION_MOVE_FAILED', 'remote is not ready')
      }
      const result = await agentEnhancerMoveSession.invoke(
        props.remote,
        request.sessionId as SessionId,
        selectedId,
      )
      const title = targets.find(item => item.id === selectedId)?.title ?? selectedId
      setToast(props.t('sessionMoveDone', { workspace: title }))
      settleSessionMoveRequest()
      try {
        const sessions = props.ctx?.get?.('sessions') as { refresh?: () => Promise<unknown> } | undefined
        const refreshed = sessions?.refresh?.()
        if (refreshed !== undefined && typeof refreshed.catch === 'function') {
          void refreshed.catch(() => undefined)
        }
      } catch {
        // Refresh is convenience only.
      }
      void result
    } catch (reason) {
      if (reason instanceof AuxiliaryError && reason.code === 'SESSION_BUSY') {
        setError(props.t('sessionMoveBusyConfirm'))
      } else if (reason instanceof AuxiliaryError && reason.code === 'SESSION_OPEN') {
        setError(props.t('sessionMoveOpen'))
      } else if (reason instanceof AuxiliaryError && reason.message.trim() !== '') {
        setError(props.t('sessionMoveFailedDetail', { message: reason.message }))
      } else {
        setError(props.t('sessionMoveFailed'))
      }
    } finally {
      setMoving(false)
    }
  }

  return createElement(
    'div',
    { className: styles.sessionMoveRoot },
    request !== null
      ? createElement('div', {
        className: styles.sessionMoveOverlay,
        role: 'presentation',
      }, createElement('div', {
        className: styles.sessionMoveDialog,
        role: 'dialog',
        'aria-modal': true,
        'aria-label': props.t('sessionMoveTitle'),
      },
      createElement('h2', { className: styles.sessionMoveTitle }, props.t('sessionMoveTitle')),
      createElement('p', { className: styles.sessionMoveDesc }, props.t('sessionMoveDesc', {
        title: request.displayTitle || request.sessionId,
      })),
      createElement('p', { className: styles.sessionMovePickLabel }, props.t('sessionMovePick')),
      loading
        ? createElement('p', { className: styles.sessionMoveHint }, props.t('sessionMoveMoving'))
        : targets.length === 0
          ? createElement('p', { className: styles.sessionMoveHint }, props.t('sessionMoveEmpty'))
          : createElement('ul', { className: styles.sessionMoveList, role: 'listbox' },
            targets.map(target => createElement('li', { key: target.id },
              createElement('button', {
                type: 'button',
                role: 'option',
                'aria-selected': selectedId === target.id,
                className: selectedId === target.id
                  ? styles.sessionMoveItemSelected
                  : styles.sessionMoveItem,
                disabled: moving,
                onClick: () => setSelectedId(target.id),
              },
              createElement('span', { className: styles.sessionMoveItemTitle }, target.title),
              createElement('span', { className: styles.sessionMoveItemPath }, target.cwd),
              ),
            )),
          ),
      error !== null
        ? createElement('p', { className: styles.sessionMoveWarn }, error)
        : null,
      createElement('div', { className: styles.sessionMoveFooter },
        createElement('button', {
          type: 'button',
          className: styles.sessionMoveBtn,
          disabled: moving,
          onClick: () => { if (!moving) settleSessionMoveRequest() },
        }, props.t('sessionMoveCancel')),
        createElement('button', {
          type: 'button',
          className: styles.sessionMoveBtnPrimary,
          disabled: moving || loading || selectedId === null || targets.length === 0,
          onClick: () => { void callMove() },
        }, moving ? props.t('sessionMoveMoving') : props.t('sessionMoveConfirm')),
      ),
      ))
      : null,
    toast !== null
      ? createElement('div', { className: styles.sessionMoveToast }, toast)
      : null,
  )
}
