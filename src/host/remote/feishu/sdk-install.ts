import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { pluginDataRoot } from '../../session-move/paths.ts'
import { FEISHU_SDK_PACKAGES, FEISHU_SDK_VERSION, type FeishuSdkPackage } from './sdk-manifest.ts'

export type { FeishuSdkPackage }

const execFileAsync = promisify(execFile)
const DOWNLOAD_TIMEOUT_MS = 60_000
const inflight = new Map<string, Promise<{ downloaded: boolean }>>()

export interface EnsureFeishuSdkOptions {
  readonly rootDir?: string
  readonly packages?: readonly FeishuSdkPackage[]
  readonly fetchImpl?: typeof fetch
}

export function defaultFeishuSdkRoot(): string {
  return join(pluginDataRoot(), 'feishu-sdk')
}

function sdkEntry(rootDir: string): string {
  return join(rootDir, 'node_modules', '@larksuiteoapi', 'node-sdk', 'lib', 'index.js')
}

function readyPath(rootDir: string): string {
  return join(rootDir, 'ready.json')
}

function packageDir(rootDir: string, name: string): string {
  if (name.includes('..') || name.startsWith('/') || name.includes('\\')) {
    throw new Error(`飞书组件包名无效：${name}`)
  }
  return join(rootDir, 'node_modules', ...name.split('/'))
}

function markerOf(packages: readonly FeishuSdkPackage[]): string {
  return JSON.stringify({
    version: FEISHU_SDK_VERSION,
    packages: packages.map(pkg => `${pkg.name}@${pkg.version}`),
  })
}

async function isReady(rootDir: string, packages: readonly FeishuSdkPackage[]): Promise<boolean> {
  if (!existsSync(sdkEntry(rootDir)) || !existsSync(readyPath(rootDir))) return false
  try {
    return (await readFile(readyPath(rootDir), 'utf8')) === markerOf(packages)
  } catch {
    return false
  }
}

function assertIntegrity(bytes: Buffer, integrity: string, name: string): void {
  if (!integrity.startsWith('sha512-')) {
    throw new Error(`飞书组件 ${name} 缺少 sha512 完整性校验`)
  }
  const actual = createHash('sha512').update(bytes).digest('base64')
  if (actual !== integrity.slice('sha512-'.length)) {
    throw new Error(`飞书组件 ${name} 完整性校验失败`)
  }
}

async function download(fetchImpl: typeof fetch, pkg: FeishuSdkPackage): Promise<Buffer> {
  if (!pkg.tarball.startsWith('https://')) {
    throw new Error(`飞书组件 ${pkg.name} 的下载地址无效`)
  }
  let response: Response
  try {
    response = await fetchImpl(pkg.tarball, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`暂时无法下载飞书组件：${detail}`)
  }
  if (!response.ok) {
    throw new Error(`暂时无法下载飞书组件（HTTP ${response.status}）`)
  }
  return Buffer.from(await response.arrayBuffer())
}

async function extractPackage(tarball: string, destination: string): Promise<void> {
  await mkdir(dirname(destination), { recursive: true })
  const stage = await mkdtemp(join(dirname(destination), '.extract-'))
  try {
    await execFileAsync('tar', ['-xzf', tarball, '-C', stage])
    const unpacked = join(stage, 'package')
    if (!existsSync(join(unpacked, 'package.json'))) {
      throw new Error('飞书组件压缩包缺少 package.json')
    }
    await rm(destination, { recursive: true, force: true })
    try {
      await rename(unpacked, destination)
    } catch {
      await cp(unpacked, destination, { recursive: true })
    }
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

async function installNow(
  rootDir: string,
  packages: readonly FeishuSdkPackage[],
  fetchImpl: typeof fetch,
): Promise<{ downloaded: boolean }> {
  if (await isReady(rootDir, packages)) return { downloaded: false }

  const staging = `${rootDir}.staging`
  await rm(staging, { recursive: true, force: true })
  await mkdir(join(staging, 'node_modules'), { recursive: true })
  try {
    for (const pkg of packages) {
      const bytes = await download(fetchImpl, pkg)
      assertIntegrity(bytes, pkg.integrity, pkg.name)
      const tarball = join(staging, `${pkg.name.replaceAll('/', '__')}.tgz`)
      await writeFile(tarball, bytes)
      await extractPackage(tarball, packageDir(staging, pkg.name))
    }
    if (!existsSync(sdkEntry(staging))) {
      throw new Error('飞书组件下载后缺少 SDK 入口')
    }
    await writeFile(readyPath(staging), markerOf(packages))
    await rm(rootDir, { recursive: true, force: true })
    await rename(staging, rootDir)
    return { downloaded: true }
  } catch (error) {
    await rm(staging, { recursive: true, force: true })
    throw error
  }
}

/** Download the pinned Feishu SDK runtime into plugin-data when it is missing. */
export async function ensureFeishuSdkInstalled(
  options: EnsureFeishuSdkOptions = {},
): Promise<{ downloaded: boolean }> {
  const rootDir = options.rootDir ?? defaultFeishuSdkRoot()
  const packages = options.packages ?? FEISHU_SDK_PACKAGES
  const fetchImpl = options.fetchImpl ?? fetch
  const pending = inflight.get(rootDir)
  if (pending !== undefined) return pending
  const task = installNow(rootDir, packages, fetchImpl).finally(() => {
    inflight.delete(rootDir)
  })
  inflight.set(rootDir, task)
  return task
}

/** Load the SDK that `ensureFeishuSdkInstalled` wrote under plugin-data. */
export async function loadInstalledFeishuSdk(rootDir = defaultFeishuSdkRoot()): Promise<unknown> {
  const entry = sdkEntry(rootDir)
  if (!existsSync(entry)) {
    throw new Error('飞书组件还没有准备好')
  }
  const loaded = await import(pathToFileURL(entry).href) as {
    default?: { WSClient?: unknown }
    WSClient?: unknown
  }
  if (loaded.default?.WSClient !== undefined) return loaded.default
  return loaded
}
