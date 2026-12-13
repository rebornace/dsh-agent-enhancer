/**
 * Lets a Windows interactive toast reply settle an official user-questions ask
 * without replacing the desktop / remote race — toast is one more racer.
 */

export interface ToastQuestionPending {
  readonly sessionId: string
  readonly questionId: string
  readonly prompt: string
  readonly options: readonly string[]
  readonly createdAt: number
}

interface Entry {
  readonly pending: ToastQuestionPending
  readonly resolve: (text: string) => void
  readonly reject: (error: Error) => void
}

export class ToastQuestionHub {
  private readonly entries = new Map<string, Entry>()

  current(sessionId?: string): ToastQuestionPending | null {
    if (sessionId !== undefined) {
      return this.entries.get(sessionId)?.pending ?? null
    }
    const first = this.entries.values().next().value as Entry | undefined
    return first?.pending ?? null
  }

  begin(input: {
    readonly sessionId: string
    readonly questionId: string
    readonly prompt: string
    readonly options?: readonly string[]
  }): { readonly wait: Promise<string> } {
    this.drop(input.sessionId, 'replaced')
    let settle!: (text: string) => void
    let fail!: (error: Error) => void
    const wait = new Promise<string>((resolve, reject) => {
      settle = resolve
      fail = reject
    })
    this.entries.set(input.sessionId, {
      pending: {
        sessionId: input.sessionId,
        questionId: input.questionId,
        prompt: input.prompt,
        options: input.options ?? [],
        createdAt: Date.now(),
      },
      resolve: settle,
      reject: fail,
    })
    return { wait }
  }

  answer(sessionId: string, text: string): boolean {
    const entry = this.entries.get(sessionId)
    if (entry === undefined) return false
    const trimmed = text.trim()
    if (trimmed === '') return false
    this.entries.delete(sessionId)
    entry.resolve(trimmed)
    return true
  }

  drop(sessionId: string, reason = 'cancelled'): void {
    const entry = this.entries.get(sessionId)
    if (entry === undefined) return
    this.entries.delete(sessionId)
    entry.reject(new Error(`toast question ${reason}`))
  }

  clear(): void {
    for (const sessionId of [...this.entries.keys()]) {
      this.drop(sessionId, 'clear')
    }
  }
}
