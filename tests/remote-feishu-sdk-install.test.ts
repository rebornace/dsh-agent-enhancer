import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ensureFeishuSdkInstalled,
  loadInstalledFeishuSdk,
} from '../src/host/remote/feishu/sdk-install.ts'
import type { FeishuSdkPackage } from '../src/host/remote/feishu/sdk-install.ts'

const execFileAsync = promisify(execFile)
const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

async function tempRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'dsh-feishu-sdk-'))
  roots.push(root)
  return root
}

async function packPackage(root: string, name: string, files: Record<string, string>): Promise<Buffer> {
  const stage = join(root, 'pack', name.replaceAll('/', '-'))
  const packageDir = join(stage, 'package')
  await mkdir(packageDir, { recursive: true })
  for (const [relative, contents] of Object.entries(files)) {
    const target = join(packageDir, relative)
    await mkdir(join(target, '..'), { recursive: true })
    await writeFile(target, contents)
  }
  const tarball = join(stage, 'pkg.tgz')
  await execFileAsync('tar', ['-czf', tarball, '-C', stage, 'package'])
  return readFile(tarball)
}

function integrityOf(bytes: Buffer): string {
  return `sha512-${createHash('sha512').update(bytes).digest('base64')}`
}

async function fixturePackages(root: string): Promise<{
  readonly packages: readonly FeishuSdkPackage[]
  readonly bodies: ReadonlyMap<string, Buffer>
}> {
  const dep = await packPackage(root, 'feishu-dep', {
    'package.json': JSON.stringify({ name: 'feishu-dep', version: '1.0.0', main: 'index.js' }),
    'index.js': 'module.exports = { ok: true }\n',
  })
  const sdk = await packPackage(root, '@larksuiteoapi/node-sdk', {
    'package.json': JSON.stringify({
      name: '@larksuiteoapi/node-sdk',
      version: '1.76.0',
      main: './lib/index.js',
    }),
    'lib/index.js': [
      'const dep = require("feishu-dep")',
      'exports.WSClient = class {}',
      'exports.EventDispatcher = class {}',
      'exports.depOk = dep.ok',
      '',
    ].join('\n'),
  })
  const packages: FeishuSdkPackage[] = [
    {
      name: 'feishu-dep',
      version: '1.0.0',
      tarball: 'https://registry.example/feishu-dep/-/feishu-dep-1.0.0.tgz',
      integrity: integrityOf(dep),
    },
    {
      name: '@larksuiteoapi/node-sdk',
      version: '1.76.0',
      tarball: 'https://registry.example/@larksuiteoapi/node-sdk/-/node-sdk-1.76.0.tgz',
      integrity: integrityOf(sdk),
    },
  ]
  return {
    packages,
    bodies: new Map([
      [packages[0]!.tarball, dep],
      [packages[1]!.tarball, sdk],
    ]),
  }
}

function fixtureFetch(bodies: ReadonlyMap<string, Buffer>) {
  return vi.fn(async (url: string | URL | Request) => {
    const body = bodies.get(String(url))
    if (body === undefined) return new Response('missing', { status: 404 })
    return new Response(new Uint8Array(body), { status: 200 })
  })
}

describe('Feishu SDK on-demand install', () => {
  it('downloads pinned tarballs into the plugin-data runtime and loads the SDK from there', async () => {
    const root = await tempRoot()
    const fixture = await fixturePackages(root)
    const fetchMock = fixtureFetch(fixture.bodies)
    const fetchImpl = fetchMock as unknown as typeof fetch

    const installed = await ensureFeishuSdkInstalled({
      rootDir: join(root, 'runtime'),
      packages: fixture.packages,
      fetchImpl,
    })

    expect(installed.downloaded).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const sdk = await loadInstalledFeishuSdk(join(root, 'runtime')) as { depOk?: boolean }
    expect(sdk.depOk).toBe(true)
    expect(await readFile(join(root, 'runtime', 'node_modules', 'feishu-dep', 'index.js'), 'utf8'))
      .toContain('ok: true')
  })

  it('reuses a matching install and does not download again', async () => {
    const root = await tempRoot()
    const fixture = await fixturePackages(root)
    const fetchMock = fixtureFetch(fixture.bodies)
    const fetchImpl = fetchMock as unknown as typeof fetch
    const options = {
      rootDir: join(root, 'runtime'),
      packages: fixture.packages,
      fetchImpl,
    }

    await ensureFeishuSdkInstalled(options)
    fetchMock.mockClear()
    const second = await ensureFeishuSdkInstalled(options)

    expect(second.downloaded).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects a tarball whose integrity does not match and leaves no ready runtime', async () => {
    const root = await tempRoot()
    const fixture = await fixturePackages(root)
    const tampered = fixture.packages.map((pkg, index) => (
      index === 0 ? { ...pkg, integrity: 'sha512-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==' } : pkg
    ))
    const fetchImpl = fixtureFetch(fixture.bodies) as unknown as typeof fetch
    const runtime = join(root, 'runtime')

    await expect(ensureFeishuSdkInstalled({
      rootDir: runtime,
      packages: tampered,
      fetchImpl,
    })).rejects.toThrow(/完整性|integrity/i)

    await expect(loadInstalledFeishuSdk(runtime)).rejects.toThrow(/还没有准备好|not ready/i)
  })

  it('pins the published Feishu SDK and its runtime packages, without type-only packages', async () => {
    const { FEISHU_SDK_PACKAGES, FEISHU_SDK_VERSION } = await import('../src/host/remote/feishu/sdk-manifest.ts')
    expect(FEISHU_SDK_VERSION).toBe('1.76.0')
    expect(FEISHU_SDK_PACKAGES.some(pkg => pkg.name === '@larksuiteoapi/node-sdk' && pkg.version === '1.76.0')).toBe(true)
    expect(FEISHU_SDK_PACKAGES.some(pkg => pkg.name === 'protobufjs' && pkg.version === '7.6.6')).toBe(true)
    expect(FEISHU_SDK_PACKAGES.every(pkg => pkg.integrity.startsWith('sha512-'))).toBe(true)
    expect(FEISHU_SDK_PACKAGES.every(pkg => pkg.tarball.startsWith('https://registry.npmjs.org/'))).toBe(true)
    expect(FEISHU_SDK_PACKAGES.some(pkg => pkg.name.startsWith('@types/'))).toBe(false)
    expect(FEISHU_SDK_PACKAGES.some(pkg => pkg.name === 'undici-types')).toBe(false)
  })
})
