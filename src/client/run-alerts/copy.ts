import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { RunAlertEvent } from './types.ts'

function fill(template: string, vars: Record<string, string>): string {
  let out = template
  for (const [key, value] of Object.entries(vars)) {
    out = out.split(`{${key}}`).join(value)
  }
  return out
}

function clip(value: string, max: number): string {
  const text = value.replace(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  return `${text.slice(0, Math.max(0, max - 1))}…`
}

/**
 * OS toast title = status (已完成 / 等待批准 / …).
 * Body (描述) = this turn's conversation content (latest user prompt) —
 * never the durable session / project task title.
 */
export function runAlertCopy(
  t: TranslateNS<'agent-enhancer'>,
  event: RunAlertEvent,
  conversation: string,
  detail?: string,
): { readonly title: string; readonly body: string } {
  const prompt = clip(
    conversation.trim() === '' ? String(event.sessionId) : conversation.trim(),
    160,
  )
  const safeDetail = detail?.trim() ?? ''
  switch (event.kind) {
    case 'finished':
      return {
        title: t('runAlertsFinished'),
        body: prompt,
      }
    case 'pending': {
      switch (event.pendingKind) {
        case 'approval':
          return {
            title: safeDetail === ''
              ? t('runAlertsWaitingApproval')
              : fill(t('runAlertsWaitingApprovalDetail'), { detail: clip(safeDetail, 120) }),
            body: prompt,
          }
        case 'question':
          return {
            title: safeDetail === ''
              ? t('runAlertsWaitingQuestion')
              : fill(t('runAlertsWaitingQuestionDetail'), { detail: clip(safeDetail, 120) }),
            body: prompt,
          }
        case 'plan-review':
          return {
            title: t('runAlertsWaitingPlanReview'),
            body: prompt,
          }
        case 'browser-human':
          return {
            title: t('runAlertsWaitingBrowserHuman'),
            body: prompt,
          }
        default:
          return {
            title: t('runAlertsWaiting'),
            body: prompt,
          }
      }
    }
    case 'error':
      return {
        title: fill(t('runAlertsError'), {
          message: clip(event.message ?? '—', 120),
        }),
        body: prompt,
      }
    default: {
      const _exhaustive: never = event.kind
      return _exhaustive
    }
  }
}
