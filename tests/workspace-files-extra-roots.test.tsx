// @vitest-environment jsdom
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { WorkspaceFilesExtraRoots } from '../src/client/workspace-files/files-roots.tsx'

vi.mock('../src/client/styles.module.css', () => ({
  default: new Proxy({}, { get: (_target, key) => String(key) }),
}))

vi.mock('../src/client/workspace-files/remote.ts', () => ({
  agentEnhancerListExtraFolders: {
    invoke: async () => ({
      primaryCwd: '/work/main',
      primaryTitle: 'main',
      roots: [{ path: '/work/extra', title: 'extra' }],
    }),
  },
  agentEnhancerListExtraFolderEntries: {
    invoke: async (_face: unknown, request: { rootPath: string, relativePath?: string }) => ({
      rootPath: request.rootPath,
      relativePath: request.relativePath ?? '',
      entries: request.relativePath === undefined
        ? request.rootPath === '/work/main'
          ? [{ name: 'README.md', path: 'README.md', absolutePath: '/work/main/README.md', kind: 'file' }]
          : [
            { name: '.secret', path: '.secret', absolutePath: '/work/extra/.secret', kind: 'file' },
            { name: 'notes.md', path: 'notes.md', absolutePath: '/work/extra/notes.md', kind: 'file' },
          ]
        : [],
    }),
  },
}))

const sessionId = 'session-1' as SessionId

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
})

function mountNavigator(): HTMLElement {
  const navigator = document.createElement('aside')
  navigator.setAttribute('data-files-navigator', 'pane-1')
  navigator.setAttribute('data-files-root', '/work/main')
  const body = document.createElement('div')
  body.setAttribute('data-files-body', '')
  body.setAttribute('data-files-view', 'tree')
  body.textContent = 'official-main'
  navigator.append(body)
  document.body.append(navigator)
  return navigator
}

it('lists every workspace folder as a sibling root in one tree', async () => {
  const navigator = mountNavigator()
  const view = render(
    <WorkspaceFilesExtraRoots
      remote={() => ({ agentEnhancer: {} })}
      sidebarRight={undefined}
      t={key => key}
      getSessionId={() => sessionId}
    />,
  )

  await waitFor(() => {
    const panel = navigator.querySelector('[data-workspace-extra-roots]')
    expect(panel?.textContent).toContain('main')
    expect(panel?.textContent).toContain('README.md')
    expect(panel?.textContent).toContain('extra')
    expect(panel?.textContent).toContain('notes.md')
  })
  expect(navigator.querySelector('[data-workspace-extra-roots]')?.textContent).not.toContain('.secret')
  expect(navigator.querySelector('[data-files-body]')?.hasAttribute('data-workspace-files-official-hidden')).toBe(true)
  view.unmount()
  expect(navigator.querySelector('[data-workspace-extra-roots]')).toBeNull()
  expect(navigator.querySelector('[data-files-body]')?.hasAttribute('data-workspace-files-official-hidden')).toBe(false)
})

it('keeps the official tree while search results are showing', async () => {
  const navigator = mountNavigator()
  const body = navigator.querySelector('[data-files-body]')
  body?.setAttribute('data-files-view', 'search')
  const view = render(
    <WorkspaceFilesExtraRoots
      remote={() => ({ agentEnhancer: {} })}
      sidebarRight={undefined}
      t={key => key}
      getSessionId={() => sessionId}
    />,
  )

  await waitFor(() => {
    expect(navigator.querySelector('[data-workspace-extra-roots]')).not.toBeNull()
  })
  expect(body?.hasAttribute('data-workspace-files-official-hidden')).toBe(false)
  expect((navigator.querySelector('[data-workspace-extra-roots]') as HTMLElement | null)?.hidden).toBe(true)
  view.unmount()
})
