import type { Context } from '@deepseek-ai/cordis'
import { ToastQuestionHub } from './toast-question-hub.ts'

interface HostAgent {
  readonly session?: { readonly id?: string }
}

interface QuestionLike {
  readonly id?: string
  readonly header?: string
  readonly detail?: string
  readonly options?: ReadonlyArray<{ readonly label?: string } | string>
}

interface QuestionRequestLike {
  readonly agent?: HostAgent
  readonly sessionId?: string
  readonly questions?: readonly QuestionLike[]
  /** Aborted when the caller cancels or the Host deadline expires (0.3.0-rc.4+). */
  readonly signal?: AbortSignal
  readonly timeout?: { readonly id?: string }
}

interface LooseContext {
  on(
    name: string,
    listener: (...args: never[]) => unknown,
    options?: { prepend?: boolean; global?: boolean },
  ): () => void
}

function sessionIdOf(request: QuestionRequestLike): string | undefined {
  const fromAgent = request.agent?.session?.id
  if (typeof fromAgent === 'string' && fromAgent !== '') return fromAgent
  const fromRequest = request.sessionId
  return typeof fromRequest === 'string' && fromRequest !== '' ? fromRequest : undefined
}

function labelsOf(question: QuestionLike): string[] {
  if (!Array.isArray(question.options)) return []
  const out: string[] = []
  for (const option of question.options) {
    if (typeof option === 'string' && option.trim() !== '') out.push(option.trim())
    else if (option !== null && typeof option === 'object' && typeof option.label === 'string') {
      const label = option.label.trim()
      if (label !== '') out.push(label)
    }
  }
  return out
}

function never<T>(): Promise<T> {
  return new Promise(() => {})
}

function pickAnswer(
  labels: readonly string[],
  text: string,
): { readonly label?: string; readonly text: string } {
  const trimmed = text.trim()
  const match = labels.find(label => label === trimmed || label.toLowerCase() === trimmed.toLowerCase())
  if (match !== undefined) return { label: match, text: match }
  return { text: trimmed }
}

function hasAnswer(answer: unknown): boolean {
  if (answer === null || answer === undefined || typeof answer !== 'object') return false
  const answers = (answer as { answers?: unknown }).answers
  return Array.isArray(answers) && answers.length > 0
}

export interface ToastQuestionBridge {
  readonly hub: ToastQuestionHub
  dispose(): void
}

/**
 * Race a toast-reply deferred against the rest of the question waterfall.
 * If no toast ever answers, desktop / remote / official still win via next().
 */
export function installToastQuestionBridge(ctx: Context): ToastQuestionBridge {
  const hub = new ToastQuestionHub()
  const loose = ctx as unknown as LooseContext

  const onQuestionRequest = async (
    request: QuestionRequestLike,
    next: () => Promise<unknown>,
  ): Promise<unknown> => {
    const sessionId = sessionIdOf(request)
    const questions = Array.isArray(request.questions) ? request.questions : []
    if (sessionId === undefined || questions.length !== 1) return next()
    if (request.signal?.aborted === true) return next()
    const question = questions[0]
    if (question === undefined) return next()
    const questionId = typeof question.id === 'string' ? question.id : undefined
    if (questionId === undefined) return next()
    const labels = labelsOf(question)
    const prompt = typeof question.header === 'string' && question.header.trim() !== ''
      ? question.header.trim()
      : (typeof question.detail === 'string' && question.detail.trim() !== ''
        ? question.detail.trim()
        : '需要你回答')

    const toast = hub.begin({
      sessionId,
      questionId,
      prompt,
      ...(labels.length === 0 ? {} : { options: labels }),
    })

    // 0.3.0-rc.4+: a timed question can be aborted by the Host deadline. Drop
    // the toast entry and settle the race so no stale short-answer awaits it.
    const signal = request.signal
    let rejectAbort: ((error: unknown) => void) | undefined
    let aborted: Promise<never> | undefined
    let onAbort: (() => void) | undefined
    const cleanup = (): void => {
      if (signal !== undefined && onAbort !== undefined) signal.removeEventListener('abort', onAbort)
    }
    if (signal !== undefined) {
      onAbort = () => {
        hub.drop(sessionId, 'aborted')
        cleanup()
        const reason = signal.reason
        rejectAbort?.(reason instanceof Error ? reason : new Error('user question aborted'))
      }
      aborted = new Promise<never>((_, reject) => {
        rejectAbort = reject
      })
      signal.addEventListener('abort', onAbort, { once: true })
    }

    const toastWait = toast.wait.then(
      text => ({
        source: 'toast' as const,
        answer: {
          answers: [{ id: questionId, ...pickAnswer(labels, text) }],
        },
      }),
      () => never<{ source: 'toast'; answer: unknown }>(),
    )
    const desktopWait = Promise.resolve(next()).then(
      answer => {
        // Official / remote often settle immediately with an empty payload when
        // no card was shown — keep the toast waiter alive in that case.
        if (!hasAnswer(answer)) return never<{ source: 'desktop'; answer: unknown }>()
        hub.drop(sessionId, 'desktop')
        return { source: 'desktop' as const, answer }
      },
      () => never<{ source: 'desktop'; answer: unknown }>(),
    )
    const race = aborted === undefined ? [toastWait, desktopWait] : [toastWait, desktopWait, aborted]
    try {
      const winner = await Promise.race(race)
      return winner.answer
    } finally {
      cleanup()
    }
  }

  const disposeListener = loose.on(
    'user-questions/request',
    onQuestionRequest as (...args: never[]) => unknown,
    { prepend: true, global: true },
  )

  return {
    hub,
    dispose() {
      hub.clear()
      try {
        disposeListener()
      } catch {
        // unload must not throw
      }
    },
  }
}
