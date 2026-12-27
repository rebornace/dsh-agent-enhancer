import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * The Feishu SDK is ~30 MB with its own HTTP and protobuf stack. Plugin install
 * must not pull it: DSH's pnpm treats protobufjs's postinstall as a blocked
 * build. The SDK is downloaded only when Feishu actually connects, then loaded
 * from plugin-data. A static import would tax every user who never uses Feishu.
 */
describe('Feishu SDK stays lazy', () => {
  it('never imports the SDK package name at module scope', () => {
    const source = readFileSync('src/host/remote/feishu/transport.ts', 'utf8')
    expect(source).not.toMatch(/from\s+['"]@larksuiteoapi\/node-sdk['"]/)
    expect(source).not.toContain("import('@larksuiteoapi/node-sdk')")
    expect(source).toContain('loadInstalledFeishuSdk')
  })

  it('does not declare the SDK as an install-time dependency', () => {
    const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as {
      dependencies?: Record<string, string>
      optionalDependencies?: Record<string, string>
    }
    expect(manifest.dependencies?.['@larksuiteoapi/node-sdk']).toBeUndefined()
    expect(manifest.optionalDependencies?.['@larksuiteoapi/node-sdk']).toBeUndefined()
  })
})
