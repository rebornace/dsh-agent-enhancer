/**
 * Pull two npm versions of each @deepseek-ai package we depend on,
 * hash-compare the published trees, and write a machine-readable report.
 *
 * Usage:
 *   node scripts/compare-host-packages.mjs [oldVer] [newVer]
 * Defaults: 0.2.2-rc.5 → 0.3.0-rc.1
 */
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import {
  mkdir, mkdtemp, readdir, readFile, rm, writeFile, stat,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'

const execFileAsync = promisify(execFile)

const OLD_VER = process.argv[2] ?? '0.2.2-rc.5'
const NEW_VER = process.argv[3] ?? '0.3.0-rc.1'

const ROOT = resolve(import.meta.dirname, '..')
const OUT_DIR = resolve(ROOT, 'docs', 'host-diff')
const REPORT_JSON = join(OUT_DIR, `diff-${OLD_VER}-to-${NEW_VER}.json`)
const REPORT_MD = join(OUT_DIR, `breaking-api-${OLD_VER}-to-${NEW_VER}.md`)

const SKIP_NAME = new Set([
  'package.json', // version bump always differs
  'LICENSE',
  'LICENSE.md',
  'README.md',
  'README.zh.md',
  'CHANGELOG.md',
])

const SKIP_EXT = new Set(['.map'])

/** Packages we pin / peer against (plus extras that Desktop 0.3 may require). */
const PACKAGES = [
  '@deepseek-ai/dsh-agent-default-model',
  '@deepseek-ai/dsh-api-remotes',
  '@deepseek-ai/dsh-api-session-controller',
  '@deepseek-ai/dsh-client-locale',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-chat',
  '@deepseek-ai/dsh-client-ui-context-menu',
  '@deepseek-ai/dsh-client-ui-conversation',
  '@deepseek-ai/dsh-client-ui-layout',
  '@deepseek-ai/dsh-client-ui-model-selection',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-renderer',
  '@deepseek-ai/dsh-client-ui-session',
  '@deepseek-ai/dsh-client-ui-settings',
  '@deepseek-ai/dsh-client-ui-settings-models',
  '@deepseek-ai/dsh-client-ui-sidebar-right',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-workspace',
  '@deepseek-ai/dsh-compaction',
  '@deepseek-ai/dsh-credentials',
  '@deepseek-ai/dsh-fs',
  '@deepseek-ai/dsh-llm',
  '@deepseek-ai/dsh-mcp-client',
  '@deepseek-ai/dsh-session',
  '@deepseek-ai/dsh-session-projection',
  '@deepseek-ai/dsh-token-meter',
  '@deepseek-ai/dsh-tool-web',
  '@deepseek-ai/dsh-tools',
  '@deepseek-ai/dsh-typert-protocol',
  '@deepseek-ai/dsh-typert-registry',
  '@deepseek-ai/dsh-util-code-language',
  '@deepseek-ai/dsh-web',
  // Likely new / renamed peers for 0.3
  '@deepseek-ai/dsh-client-ui-session-status',
  '@deepseek-ai/dsh-tool-registry-native',
  '@deepseek-ai/dsh-tool-registry-ptc',
  '@deepseek-ai/dsh-session-data',
  '@deepseek-ai/dsh-session-data-persisted',
  '@deepseek-ai/dsh-agent',
  '@deepseek-ai/dsh-agent-loop',
]

async function fetchPackument(name) {
  const url = `https://registry.npmjs.org/${encodeURIComponent(name)}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`packument ${name}: HTTP ${res.status}`)
  return res.json()
}

async function downloadTarball(url, dest) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`tarball ${url}: HTTP ${res.status}`)
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest))
}

async function extractTarball(tgz, dest) {
  await mkdir(dest, { recursive: true })
  // npm pack layout: package/...
  await execFileAsync('tar', ['-xzf', tgz, '-C', dest], { windowsHide: true })
}

async function walkFiles(dir) {
  const out = []
  async function walk(cur) {
    const entries = await readdir(cur, { withFileTypes: true })
    for (const e of entries) {
      const full = join(cur, e.name)
      if (e.isDirectory()) await walk(full)
      else if (e.isFile()) out.push(full)
    }
  }
  await walk(dir)
  return out
}

function shouldSkip(relPath) {
  const base = relPath.split(/[/\\]/).pop() ?? ''
  if (SKIP_NAME.has(base)) return true
  const dot = base.lastIndexOf('.')
  if (dot >= 0 && SKIP_EXT.has(base.slice(dot))) return true
  return false
}

async function hashTree(pkgRoot) {
  const files = await walkFiles(pkgRoot)
  /** @type {Map<string, string>} */
  const map = new Map()
  for (const full of files) {
    const rel = relative(pkgRoot, full).split(sep).join('/')
    if (shouldSkip(rel)) continue
    const buf = await readFile(full)
    map.set(rel, createHash('sha256').update(buf).digest('hex'))
  }
  return map
}

function compareMaps(oldMap, newMap) {
  const added = []
  const removed = []
  const changed = []
  for (const [path, hash] of newMap) {
    if (!oldMap.has(path)) added.push(path)
    else if (oldMap.get(path) !== hash) changed.push(path)
  }
  for (const path of oldMap.keys()) {
    if (!newMap.has(path)) removed.push(path)
  }
  added.sort()
  removed.sort()
  changed.sort()
  return { added, removed, changed }
}

function classifyPath(path) {
  if (path.startsWith('lib/') || path.endsWith('.d.ts') || path.includes('.d.ts')) return 'types-or-lib'
  if (path.endsWith('.js') || path.endsWith('.mjs') || path.endsWith('.cjs')) return 'runtime'
  if (path.endsWith('.css') || path.includes('.module.')) return 'styles'
  if (path === 'cordis.yml' || path.endsWith('.yml') || path.endsWith('.yaml')) return 'manifest'
  return 'other'
}

async function compareOne(name, workRoot) {
  const packument = await fetchPackument(name)
  const oldMeta = packument.versions?.[OLD_VER]
  const newMeta = packument.versions?.[NEW_VER]
  const result = {
    name,
    oldVersion: OLD_VER,
    newVersion: NEW_VER,
    oldPresent: Boolean(oldMeta),
    newPresent: Boolean(newMeta),
    status: 'ok',
    added: [],
    removed: [],
    changed: [],
    byKind: {},
  }

  if (!oldMeta && !newMeta) {
    result.status = 'missing-both'
    return result
  }
  if (!oldMeta && newMeta) {
    result.status = 'new-package'
    return result
  }
  if (oldMeta && !newMeta) {
    result.status = 'removed-package'
    return result
  }

  const slug = name.replace('@', '').replace('/', '__')
  const oldDir = join(workRoot, `${slug}__old`)
  const newDir = join(workRoot, `${slug}__new`)
  const oldTgz = join(workRoot, `${slug}__old.tgz`)
  const newTgz = join(workRoot, `${slug}__new.tgz`)

  await downloadTarball(oldMeta.dist.tarball, oldTgz)
  await downloadTarball(newMeta.dist.tarball, newTgz)
  await extractTarball(oldTgz, oldDir)
  await extractTarball(newTgz, newDir)

  const oldRoot = join(oldDir, 'package')
  const newRoot = join(newDir, 'package')
  const diff = compareMaps(await hashTree(oldRoot), await hashTree(newRoot))
  Object.assign(result, diff)

  const byKind = {}
  for (const kind of ['added', 'removed', 'changed']) {
    byKind[kind] = {}
    for (const p of result[kind]) {
      const k = classifyPath(p)
      byKind[kind][k] = (byKind[kind][k] ?? 0) + 1
    }
  }
  result.byKind = byKind
  result.oldFileCount = (await hashTree(oldRoot)).size
  result.newFileCount = (await hashTree(newRoot)).size

  // Keep extracted trees for follow-up symbol greps on high-signal packages
  result.oldRoot = oldRoot
  result.newRoot = newRoot
  return result
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true })
  const workRoot = await mkdtemp(join(tmpdir(), 'dsh-host-diff-'))
  console.error(`work: ${workRoot}`)
  console.error(`compare ${OLD_VER} → ${NEW_VER}`)

  const results = []
  for (const name of PACKAGES) {
    process.stderr.write(`… ${name}\n`)
    try {
      const r = await compareOne(name, workRoot)
      results.push(r)
      const tag = r.status === 'ok'
        ? `+${r.added.length} -${r.removed.length} ~${r.changed.length}`
        : r.status
      process.stderr.write(`  ${tag}\n`)
    } catch (err) {
      results.push({
        name,
        oldVersion: OLD_VER,
        newVersion: NEW_VER,
        status: 'error',
        error: String(err?.message ?? err),
        added: [],
        removed: [],
        changed: [],
      })
      process.stderr.write(`  ERROR ${err?.message ?? err}\n`)
    }
  }

  const serializable = results.map(({ oldRoot, newRoot, ...rest }) => rest)
  await writeFile(REPORT_JSON, JSON.stringify({
    generatedAt: new Date().toISOString(),
    oldVersion: OLD_VER,
    newVersion: NEW_VER,
    packages: serializable,
  }, null, 2))

  // Stash roots map for the follow-up symbol pass
  await writeFile(join(OUT_DIR, '_work-roots.json'), JSON.stringify(
    Object.fromEntries(
      results
        .filter(r => r.oldRoot && r.newRoot)
        .map(r => [r.name, { oldRoot: r.oldRoot, newRoot: r.newRoot }]),
    ),
    null,
    2,
  ))

  console.log(REPORT_JSON)
  console.log(`work roots: ${join(OUT_DIR, '_work-roots.json')}`)
  console.log(`tmpdir kept: ${workRoot}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
