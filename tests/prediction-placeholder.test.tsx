// @vitest-environment jsdom
import { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { apply } from '../src/client/index.ts'
import { PredictionPlaceholder } from '../src/client/dsh/prediction-placeholder.tsx'
import type { PromptSession } from '../src/client/prompt/session.ts'
import {
  PredictionPlaceholderStore,
  selectPredictionPlaceholder,
} from '../src/client/prompt/prediction-placeholder.ts'
import { DEFAULT_SETTINGS, resolveSettings } from '../src/config.ts'

vi.mock('../src/client/styles.module.css', () => ({ default: {}, installCss: () => () => {} }))

const contexts: Context[] = []

afterEach(async () => {
  cleanup()
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  vi.restoreAllMocks()
})

it('elects the official placeholder only for the session that holds a suggestion', () => {
  const store = new PredictionPlaceholderStore()
  const sessionId = 'session-1' as SessionId
  expect(selectPredictionPlaceholder(store, { sessionId })).toBeNull()

  store.publish(sessionId, 'next prompt')
  expect(selectPredictionPlaceholder(store, { sessionId })).toBe('next prompt')
  expect(selectPredictionPlaceholder(store, { sessionId: 'session-2' as SessionId })).toBeNull()

  store.publish(sessionId, null)
  expect(selectPredictionPlaceholder(store, { sessionId })).toBeNull()
})

it('renders the suggestion as noninteractive placeholder text', () => {
  const { container } = render(<PredictionPlaceholder matched="next prompt" />)
  const placeholder = container.querySelector('[data-agent-enhancer-prediction]')
  expect(placeholder?.textContent).toBe('next prompt')
  expect(placeholder?.querySelector('kbd')).toBeNull()
})

it('registers the official placeholder chain and elects a live suggestion', async () => {
  const ctx = new Context()
  contexts.push(ctx)
  const form = {
    getSnapshot: () => ({
      status: 'ready' as const,
      value: resolveSettings(DEFAULT_SETTINGS),
      base: undefined,
      user: undefined,
      revision: 1,
      writable: true,
    }),
    subscribe: () => () => {},
    set: vi.fn(async () => true),
    unset: vi.fn(async () => true),
    mutate: vi.fn(async () => true),
  }
  const registrations: Array<{
    name: string
    select?: (owner: { sessionId: SessionId }) => string | null
    inject?: (sessionId: SessionId) => { session: PromptSession }
  }> = []
  ctx.provide('sidebarRight', { openResource: vi.fn(), openTab: vi.fn() } as never)
  ctx.provide('sidebarRightTabs', { register: vi.fn(() => () => {}) } as never)
  ctx.provide('uiSession', { registerPendingInteraction: () => () => () => {} } as never)
  ctx.provide('remote', {
    $mount: async () => () => {},
    session: { modelCatalog: async () => ({ ok: true, value: { default: { provider: '', model: '' }, routableProviders: [], groups: [], failures: [] } }) },
    pluginInventory: { list: async () => { throw new Error('inventory unavailable') } },
  } as never)
  ctx.provide('remote:session', { modelCatalog: async () => ({ ok: true, value: { default: { provider: '', model: '' }, routableProviders: [], groups: [], failures: [] } }) } as never)
  ctx.provide('remote:agentEnhancer', { call: vi.fn() } as never)
  ctx.provide('remote:checkpointRollback', { preview: vi.fn(), execute: vi.fn() } as never)
  ctx.provide('remote:pluginInventory', { list: vi.fn() } as never)
  ctx.provide('configForms', { get: () => form, whileServed: () => () => {} } as never)
  ctx.provide('locale', { register: () => () => {}, bind: () => (key: string) => key, getLocale: () => ({ active: 'zh', locales: [], revision: 0 }) } as never)
  ctx.provide('slots', {
    inject: (_key: string, registerEntry: () => () => void) => { registerEntry(); return () => {} },
    register: (options: {
      name: string
      select?: (owner: { sessionId: SessionId }) => string | null
      inject?: (sessionId: SessionId) => { session: PromptSession }
    }) => {
      registrations.push(options)
      return () => {
        const index = registrations.indexOf(options)
        if (index >= 0) registrations.splice(index, 1)
      }
    },
  } as never)
  await ctx.plugin({ apply })
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })

  const sessionId = 'session-1' as SessionId
  const right = registrations.find(entry => entry.name === 'conversation.input.right')
  const session = right!.inject!(sessionId).session
  session.attach({ replace: () => false, setDraft: () => {} })
  session.sync({
    sessionId, draft: '', draftRev: 1, selection: { start: 0, end: 0 }, occurrences: [], running: false,
  }, [], false)

  const placeholder = () => registrations.filter(entry => entry.name === 'conversation.input.placeholder').at(-1)
  expect(placeholder()?.select?.({ sessionId })).toBeNull()

  expect(session.coordinator.showPrediction({
    text: 'next prompt',
    guard: { sessionId, draftRev: 1 },
  })).toBe(true)
  expect(placeholder()?.select?.({ sessionId })).toBe('next prompt')

  session.coordinator.dismissPrediction()
  expect(placeholder()?.select?.({ sessionId })).toBeNull()
})

it('keeps the elected suggestion after the composer detaches', async () => {
  const ctx = new Context()
  contexts.push(ctx)
  const form = {
    getSnapshot: () => ({
      status: 'ready' as const,
      value: resolveSettings(DEFAULT_SETTINGS),
      base: undefined,
      user: undefined,
      revision: 1,
      writable: true,
    }),
    subscribe: () => () => {},
    set: vi.fn(async () => true),
    unset: vi.fn(async () => true),
    mutate: vi.fn(async () => true),
  }
  const registrations: Array<{
    name: string
    select?: (owner: { sessionId: SessionId }) => string | null
    inject?: (sessionId: SessionId) => { session: PromptSession }
  }> = []
  ctx.provide('sidebarRight', { openResource: vi.fn(), openTab: vi.fn() } as never)
  ctx.provide('sidebarRightTabs', { register: vi.fn(() => () => {}) } as never)
  ctx.provide('uiSession', { registerPendingInteraction: () => () => () => {} } as never)
  ctx.provide('remote', {
    $mount: async () => () => {},
    session: { modelCatalog: async () => ({ ok: true, value: { default: { provider: '', model: '' }, routableProviders: [], groups: [], failures: [] } }) },
    pluginInventory: { list: async () => { throw new Error('inventory unavailable') } },
  } as never)
  ctx.provide('remote:session', { modelCatalog: async () => ({ ok: true, value: { default: { provider: '', model: '' }, routableProviders: [], groups: [], failures: [] } }) } as never)
  ctx.provide('remote:agentEnhancer', { call: vi.fn() } as never)
  ctx.provide('remote:checkpointRollback', { preview: vi.fn(), execute: vi.fn() } as never)
  ctx.provide('remote:pluginInventory', { list: vi.fn() } as never)
  ctx.provide('configForms', { get: () => form, whileServed: () => () => {} } as never)
  ctx.provide('locale', { register: () => () => {}, bind: () => (key: string) => key, getLocale: () => ({ active: 'zh', locales: [], revision: 0 }) } as never)
  ctx.provide('slots', {
    inject: (_key: string, registerEntry: () => () => void) => { registerEntry(); return () => {} },
    register: (options: {
      name: string
      select?: (owner: { sessionId: SessionId }) => string | null
      inject?: (sessionId: SessionId) => { session: PromptSession }
    }) => {
      registrations.push(options)
      return () => {
        const index = registrations.indexOf(options)
        if (index >= 0) registrations.splice(index, 1)
      }
    },
  } as never)
  await ctx.plugin({ apply })
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })

  const sessionId = 'session-1' as SessionId
  const right = registrations.find(entry => entry.name === 'conversation.input.right')
  const session = right!.inject!(sessionId).session
  const detach = session.attach({ replace: () => false, setDraft: () => {} })
  session.sync({
    sessionId, draft: '', draftRev: 1, selection: { start: 0, end: 0 }, occurrences: [], running: false,
  }, [], false)
  expect(session.coordinator.showPrediction({
    text: 'next prompt',
    guard: { sessionId, draftRev: 1 },
  })).toBe(true)

  const placeholder = () => registrations.filter(entry => entry.name === 'conversation.input.placeholder').at(-1)
  expect(placeholder()?.select?.({ sessionId })).toBe('next prompt')

  detach()
  expect(placeholder()?.select?.({ sessionId })).toBe('next prompt')
})
