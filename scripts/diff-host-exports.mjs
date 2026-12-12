/**
 * Given _work-roots.json from compare-host-packages.mjs, extract export /
 * type / slot / service symbols from .d.ts + package.json exports and
 * produce a focused breaking-surface report.
 */
import { readFile, writeFile, readdir, stat } from 'node:fs/promises'
import { join, relative, sep, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const OUT_DIR = resolve(ROOT, 'docs', 'host-diff')
const OLD_VER = process.argv[2] ?? '0.2.2-rc.5'
const NEW_VER = process.argv[3] ?? '0.3.0-rc.1'

const HIGH_SIGNAL = new Set([
  '@deepseek-ai/dsh-session',
  '@deepseek-ai/dsh-session-projection',
  '@deepseek-ai/dsh-tools',
  '@deepseek-ai/dsh-llm',
  '@deepseek-ai/dsh-agent',
  '@deepseek-ai/dsh-agent-loop',
  '@deepseek-ai/dsh-agent-default-model',
  '@deepseek-ai/dsh-api-session-controller',
  '@deepseek-ai/dsh-api-remotes',
  '@deepseek-ai/dsh-compaction',
  '@deepseek-ai/dsh-credentials',
  '@deepseek-ai/dsh-fs',
  '@deepseek-ai/dsh-token-meter',
  '@deepseek-ai/dsh-tool-web',
  '@deepseek-ai/dsh-web',
  '@deepseek-ai/dsh-mcp-client',
  '@deepseek-ai/dsh-client-ui-slots',
  '@deepseek-ai/dsh-client-ui-primitives',
  '@deepseek-ai/dsh-client-ui-chat',
  '@deepseek-ai/dsh-client-ui-conversation',
  '@deepseek-ai/dsh-client-ui-model-selection',
  '@deepseek-ai/dsh-client-ui-settings',
  '@deepseek-ai/dsh-client-ui-settings-models',
  '@deepseek-ai/dsh-client-ui-sidebar-right',
  '@deepseek-ai/dsh-client-ui-workspace',
  '@deepseek-ai/dsh-client-ui-layout',
  '@deepseek-ai/dsh-client-ui-session',
  '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-typert-protocol',
])

const PLUGIN_SYMBOLS = [
  // Session / agent
  'Session.create', 'sessions.create', 'SessionStore', 'appendPluginRecord',
  'SessionSeq', 'deriveMessages', 'parentSource', 'createFromData',
  'agents.create', 'agents.resume', 'agents.createSession', 'agents.list',
  'agents.get', 'turnBoundaryOf', 'agent/pre-step', 'agent/request',
  'agent.model', 'prepareCall',
  // Tools
  'defineTool', 'tools.register', 'ToolRegistry', 'setRoot', 'include',
  'ParameterSchemaSpec',
  // LLM / model
  'LlmAdapter', 'BlockAssembler', 'ReasoningEffortId', 'GenerateOptions',
  'LlmCallConfig', 'deepseekAuth', 'CONTENT_REFUSED',
  // Compaction / projection
  'ManualCompactionError', 'compactNow', 'sessionProjections',
  // UI slots we inject into
  'shell.overlay', 'settings.plugins.tab', 'settings.models.provider-card',
  'sidebar.workspaces.session.menu.item', 'conversation.input.right',
  'conversation.input.overlay', 'conversation.composer.dock',
  'conversation.chat.node', 'sidebar.right.pane.tab',
  'sidebar.right.pane.tab.title', 'sidebar.right.tab.document.actions',
  // Primitives we import
  'Button', 'Toast', 'Tooltip', 'Modal', 'StateDot', 'MarkdownText',
  'FileTypeIcon', 'PathLabel', 'GuideArtworkBrowser',
  'IconSkillOutlineRegular', 'IconLinkOutlineRegular', 'IconGlobeOutlineRegular',
  'IconFolderOutlineRegular', 'IconFolderFilled',
  // Client types
  'ChatNodeViewProps', 'TurnLocation', 'ConfigForm', 'PropsRuntime',
  'TranslateNS', 'MainPanelId', 'ModelCatalog',
  // Session controller / remote
  'SessionController', 'RemoteError', 'createTypertRemoteInfo',
  // MCP
  'connectionStatusOf', 'probeServer',
]

async function walk(dir, pred) {
  const out = []
  async function go(cur) {
    let entries
    try { entries = await readdir(cur, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      const full = join(cur, e.name)
      if (e.isDirectory()) await go(full)
      else if (e.isFile() && pred(full)) out.push(full)
    }
  }
  await go(dir)
  return out
}

function extractDtsSymbols(text) {
  const symbols = new Set()
  const patterns = [
    /\bexport\s+(?:declare\s+)?(?:async\s+)?function\s+([A-Za-z0-9_]+)/g,
    /\bexport\s+(?:declare\s+)?class\s+([A-Za-z0-9_]+)/g,
    /\bexport\s+(?:declare\s+)?(?:abstract\s+)?class\s+([A-Za-z0-9_]+)/g,
    /\bexport\s+(?:declare\s+)?(?:type|interface)\s+([A-Za-z0-9_]+)/g,
    /\bexport\s+(?:declare\s+)?const\s+([A-Za-z0-9_]+)/g,
    /\bexport\s+(?:declare\s+)?enum\s+([A-Za-z0-9_]+)/g,
    /\bexport\s+\{([^}]+)\}/g,
    /\bexport\s+\*\s+as\s+([A-Za-z0-9_]+)/g,
  ]
  for (const re of patterns) {
    let m
    while ((m = re.exec(text))) {
      if (m[1].includes(',') || m[1].includes(' as ')) {
        for (const part of m[1].split(',')) {
          const cleaned = part.trim().split(/\s+as\s+/).pop()?.trim()
          if (cleaned && /^[A-Za-z_]/.test(cleaned)) symbols.add(cleaned)
        }
      } else if (m[1]) {
        symbols.add(m[1].trim())
      }
    }
  }
  return symbols
}

function extractSlotNames(text) {
  const slots = new Set()
  // Common patterns in DSH slot typing: 'foo.bar.baz' string literal unions
  const re = /'([a-z][a-z0-9]*(?:\.[a-z0-9_-]+)+)'/g
  let m
  while ((m = re.exec(text))) {
    const s = m[1]
    if (
      s.startsWith('sidebar.')
      || s.startsWith('conversation.')
      || s.startsWith('settings.')
      || s.startsWith('shell.')
      || s.startsWith('workspace.')
      || s.startsWith('home.')
    ) {
      slots.add(s)
    }
  }
  return slots
}

function extractServiceEvents(text) {
  const events = new Set()
  const re = /['"]((?:agent|session|tools|llm|compact|approval)\/[a-z0-9/_-]+)['"]/gi
  let m
  while ((m = re.exec(text))) events.add(m[1])
  return events
}

async function packageExports(pkgRoot) {
  try {
    const pkg = JSON.parse(await readFile(join(pkgRoot, 'package.json'), 'utf8'))
    return {
      version: pkg.version,
      exports: pkg.exports ?? null,
      main: pkg.main ?? null,
      types: pkg.types ?? null,
      peerDependencies: pkg.peerDependencies ?? {},
      dependencies: Object.keys(pkg.dependencies ?? {}),
    }
  } catch {
    return null
  }
}

async function collectSurface(pkgRoot) {
  const dtsFiles = await walk(pkgRoot, (f) => f.endsWith('.d.ts') && !f.endsWith('.d.ts.map'))
  const symbols = new Set()
  const slots = new Set()
  const events = new Set()
  for (const f of dtsFiles) {
    const text = await readFile(f, 'utf8')
    for (const s of extractDtsSymbols(text)) symbols.add(s)
    for (const s of extractSlotNames(text)) slots.add(s)
    for (const s of extractServiceEvents(text)) events.add(s)
  }
  // Also scan lib/*.js for event string literals when .d.ts is thin
  const jsFiles = await walk(join(pkgRoot, 'lib'), (f) => f.endsWith('.js'))
  for (const f of jsFiles.slice(0, 80)) {
    const text = await readFile(f, 'utf8')
    for (const s of extractServiceEvents(text)) events.add(s)
    for (const s of extractSlotNames(text)) slots.add(s)
  }
  return {
    meta: await packageExports(pkgRoot),
    symbols: [...symbols].sort(),
    slots: [...slots].sort(),
    events: [...events].sort(),
    dtsCount: dtsFiles.length,
  }
}

function diffSets(oldArr, newArr) {
  const o = new Set(oldArr)
  const n = new Set(newArr)
  return {
    added: [...n].filter(x => !o.has(x)).sort(),
    removed: [...o].filter(x => !n.has(x)).sort(),
  }
}

async function main() {
  const roots = JSON.parse(await readFile(join(OUT_DIR, '_work-roots.json'), 'utf8'))
  const treeDiff = JSON.parse(await readFile(join(OUT_DIR, `diff-${OLD_VER}-to-${NEW_VER}.json`), 'utf8'))

  const surfaces = []
  for (const [name, { oldRoot, newRoot }] of Object.entries(roots)) {
    if (!HIGH_SIGNAL.has(name)) continue
    process.stderr.write(`surface ${name}\n`)
    const oldS = await collectSurface(oldRoot)
    const newS = await collectSurface(newRoot)
    surfaces.push({
      name,
      symbols: diffSets(oldS.symbols, newS.symbols),
      slots: diffSets(oldS.slots, newS.slots),
      events: diffSets(oldS.events, newS.events),
      oldMeta: oldS.meta,
      newMeta: newS.meta,
      oldDtsCount: oldS.dtsCount,
      newDtsCount: newS.dtsCount,
    })
  }

  // New packages only present in 0.3
  const newPkgs = treeDiff.packages.filter(p => p.status === 'new-package')

  // Plugin-symbol hits: which removed/added symbols match our watch list
  const pluginHits = {
    removed: [],
    added: [],
    slotsRemoved: [],
    slotsAdded: [],
    eventsRemoved: [],
    eventsAdded: [],
  }
  for (const s of surfaces) {
    for (const sym of s.symbols.removed) {
      if (PLUGIN_SYMBOLS.some(p => p === sym || p.endsWith(`.${sym}`) || p.includes(sym))) {
        pluginHits.removed.push({ package: s.name, symbol: sym })
      }
    }
    for (const sym of s.symbols.added) {
      if (PLUGIN_SYMBOLS.some(p => p === sym || p.endsWith(`.${sym}`) || p.includes(sym))) {
        pluginHits.added.push({ package: s.name, symbol: sym })
      }
    }
    for (const slot of s.slots.removed) {
      if (PLUGIN_SYMBOLS.includes(slot)) pluginHits.slotsRemoved.push({ package: s.name, slot })
    }
    for (const slot of s.slots.added) {
      if (PLUGIN_SYMBOLS.includes(slot) || slot.startsWith('conversation.') || slot.startsWith('sidebar.') || slot.startsWith('settings.') || slot.startsWith('shell.')) {
        pluginHits.slotsAdded.push({ package: s.name, slot })
      }
    }
    for (const ev of s.events.removed) {
      if (PLUGIN_SYMBOLS.includes(ev) || ev.startsWith('agent/') || ev.startsWith('session/') || ev.startsWith('tools/')) {
        pluginHits.eventsRemoved.push({ package: s.name, event: ev })
      }
    }
    for (const ev of s.events.added) {
      if (ev.startsWith('agent/') || ev.startsWith('session/') || ev.startsWith('tools/')) {
        pluginHits.eventsAdded.push({ package: s.name, event: ev })
      }
    }
  }

  const out = {
    generatedAt: new Date().toISOString(),
    oldVersion: OLD_VER,
    newVersion: NEW_VER,
    newPackages: newPkgs.map(p => p.name),
    surfaces,
    pluginHits,
  }
  const jsonPath = join(OUT_DIR, `exports-${OLD_VER}-to-${NEW_VER}.json`)
  await writeFile(jsonPath, JSON.stringify(out, null, 2))
  console.log(jsonPath)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
