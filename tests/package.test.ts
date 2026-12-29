import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'

const SHARED_RUNTIME = [
  '@deepseek-ai/cordis',
  '@deepseek-ai/dsh-agent-default-model',
  '@deepseek-ai/dsh-api-remotes',
  '@deepseek-ai/dsh-api-session-controller',
  '@deepseek-ai/dsh-api-settings-controller',
  '@deepseek-ai/dsh-fs',
  '@deepseek-ai/dsh-tools',
  '@deepseek-ai/dsh-client-locale',
  '@deepseek-ai/dsh-client-ui-chat',
  '@deepseek-ai/dsh-client-ui-conversation',
  '@deepseek-ai/dsh-client-ui-model-selection',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-renderer',
  '@deepseek-ai/dsh-client-ui-settings',
  '@deepseek-ai/dsh-client-ui-sidebar-right',
  '@deepseek-ai/dsh-client-ui-session',
  '@deepseek-ai/dsh-client-ui-session-status',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-llm',
  '@deepseek-ai/dsh-session',
  '@deepseek-ai/dsh-session-data',
  '@deepseek-ai/dsh-session-projection',
  '@deepseek-ai/dsh-session-store',
  '@deepseek-ai/dsh-token-meter',
  '@deepseek-ai/dsh-typert-protocol',
  '@deepseek-ai/dsh-typert-registry',
  'react',
  'react-dom',
] as const

/**
 * Peers accept every 0.4 prerelease from 0.4.0-rc.1 on; devDeps stay pinned to the
 * newest candidate we build and test against. Exact-mirroring peers is also
 * fine for packages with their own version line (cordis, react).
 */
const PEER_RANGE = '>=0.4.0-rc.1 <0.5.0-0'

it('shares host runtime packages through peer and dev dependencies', async () => {
  const manifest = JSON.parse(await readFile('package.json', 'utf8')) as {
    dependencies: Record<string, string>
    devDependencies: Record<string, string>
    peerDependencies: Record<string, string>
    engines: { readonly dsh?: string }
  }
  for (const name of SHARED_RUNTIME) {
    const dev = manifest.devDependencies[name]
    const peer = manifest.peerDependencies[name]
    expect(peer, `${name} peer`).toBeDefined()
    // Dev pins a concrete build; no `^`, `latest` or `workspace:` drift.
    expect(dev, `${name} dev`).toMatch(/^\d+\.\d+\.\d+/)
    expect(
      peer === dev || peer === PEER_RANGE,
      `${name} peer must mirror dev (${dev}) or accept ${PEER_RANGE}`,
    ).toBe(true)
    expect(manifest.dependencies[name], `${name} must not be duplicated`).toBeUndefined()
  }
  // Host Config + RPC codecs are build externals; the profile pack must ship
  // concrete copies (Desktop does not seed these into plugin resolution).
  expect(manifest.dependencies['@deepseek-ai/schemastery']).toBe('3.21.0')
  expect(manifest.dependencies.zod).toBeDefined()
  expect(manifest.engines.dsh).toBe(PEER_RANGE)
})
