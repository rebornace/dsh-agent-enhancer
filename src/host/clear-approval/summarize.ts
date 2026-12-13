/**
 * Build a Cursor/Claude-style approval summary from tool name + call args.
 * Official approval/request carries no arguments — join tool/call by callId.
 *
 * Headline = what the user must understand (intent). Command = the script /
 * path / URL kept secondary for power users.
 */

export type ClearApprovalRisk = 'fullAccess' | 'workspaceWrite' | 'readOnly' | 'other'

export interface ClearApprovalSummary {
  readonly toolName: string
  /** Human one-liner of intent — never the raw script dump. */
  readonly headline: string
  /** Concrete command / path / URL shown under the headline; empty when none. */
  readonly command: string
  readonly risk: ClearApprovalRisk
  /** Pretty raw args for the expandable section; empty when unknown. */
  readonly raw: string
}

const HEADLINE_KEYS = [
  'command', 'cmd', 'script', 'code',
  'path', 'file_path', 'filePath', 'filepath', 'target', 'filename',
  'url', 'uri', 'href', 'target_url', 'targetUrl',
  'query', 'pattern', 'content', 'text', 'message', 'prompt',
] as const

const RISK_FULL = /danger[-_]?full|full[-_]?access|unrestricted/i
const RISK_WRITE = /workspace[-_]?write|write[-_]?access/i
const RISK_READ = /read[-_]?only|readonly/i

function clip(value: string, max: number): string {
  const text = value.replace(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  return `${text.slice(0, Math.max(0, max - 1))}…`
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

export function parseToolArguments(raw: string | undefined): Record<string, unknown> | null {
  if (raw === undefined || raw.trim() === '') return null
  try {
    const parsed: unknown = JSON.parse(raw)
    return asRecord(parsed)
  } catch {
    return null
  }
}

function stringField(record: Record<string, unknown>, key: string): string | null {
  const value = record[key]
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text === '' ? null : text
}

function concreteFromArgs(args: Record<string, unknown> | null): string | null {
  if (args === null) return null
  for (const key of HEADLINE_KEYS) {
    const value = stringField(args, key)
    if (value !== null) return clip(value, 320)
  }
  return null
}

function riskFromText(...parts: Array<string | undefined>): ClearApprovalRisk {
  const blob = parts.filter(part => part !== undefined && part !== '').join('\n')
  if (RISK_FULL.test(blob)) return 'fullAccess'
  if (RISK_WRITE.test(blob)) return 'workspaceWrite'
  if (RISK_READ.test(blob)) return 'readOnly'
  return 'other'
}

function riskFromArgs(args: Record<string, unknown> | null): ClearApprovalRisk | null {
  if (args === null) return null
  for (const key of ['permission', 'permissions', 'sandbox', 'sandbox_permissions', 'risk']) {
    const value = args[key]
    if (typeof value === 'string' && value.trim() !== '') {
      const risk = riskFromText(value)
      if (risk !== 'other') return risk
    }
  }
  return null
}

function prettyRaw(args: Record<string, unknown> | null, fallback: string | undefined): string {
  if (args !== null) {
    try {
      return clip(JSON.stringify(args, null, 2), 2_000)
    } catch {
      // fall through
    }
  }
  if (fallback !== undefined && fallback.trim() !== '') return clip(fallback, 2_000)
  return ''
}

/** Permission / escalation noise is not a user-facing description. */
export function looksLikePermissionNoise(text: string): boolean {
  const t = text.trim()
  if (t === '') return true
  if (RISK_FULL.test(t) || RISK_WRITE.test(t) || RISK_READ.test(t)) return true
  if (/escalat|permission|sandbox|privileged|越权|审批|approval/i.test(t) && t.length < 80) {
    return true
  }
  return false
}

function shellLead(toolName: string, locale: 'zh' | 'en'): string {
  const lower = toolName.toLowerCase()
  if (locale === 'zh') {
    if (lower.includes('pwsh') || lower.includes('powershell')) return '运行 PowerShell'
    if (lower.includes('bash') || lower === 'shell' || lower === 'zsh') return '运行终端命令'
    if (lower === 'write' || lower === 'edit' || lower === 'apply_patch') return '写入文件'
    if (lower === 'read' || lower === 'read_file') return '读取文件'
    if (lower.includes('browser')) return '浏览器操作'
    return `使用 ${toolName}`
  }
  if (lower.includes('pwsh') || lower.includes('powershell')) return 'Run PowerShell'
  if (lower.includes('bash') || lower === 'shell' || lower === 'zsh') return 'Run a shell command'
  if (lower === 'write' || lower === 'edit' || lower === 'apply_patch') return 'Write a file'
  if (lower === 'read' || lower === 'read_file') return 'Read a file'
  if (lower.includes('browser')) return 'Browser action'
  return `Use ${toolName}`
}

interface IntentRule {
  readonly match: RegExp
  readonly zh: string
  readonly en: string
  readonly pathGroup?: number
}

const INTENT_RULES: readonly IntentRule[] = [
  { match: /\bTest-Path\b/i, zh: '检查路径是否存在', en: 'check whether a path exists' },
  { match: /\bGet-Location\b|\bpwd\b/i, zh: '查看当前目录', en: 'show the current directory' },
  { match: /\bGet-Content\b|\bGet-Item\b|\btype\b|\bcat\b/i, zh: '读取文件内容', en: 'read file contents' },
  { match: /\bSet-Content\b|\bOut-File\b|\bAdd-Content\b/i, zh: '写入文件', en: 'write a file' },
  { match: /\bRemove-Item\b|\brm\b|\bdel\b|\brmdir\b/i, zh: '删除文件或目录', en: 'delete files or folders' },
  { match: /\bNew-Item\b|\bmkdir\b|\bmd\b/i, zh: '创建文件或目录', en: 'create a file or folder' },
  { match: /\bCopy-Item\b|\bcp\b|\bcopy\b/i, zh: '复制文件', en: 'copy files' },
  { match: /\bMove-Item\b|\bmv\b|\bmove\b|\brename\b/i, zh: '移动或重命名', en: 'move or rename' },
  { match: /\bInvoke-WebRequest\b|\bInvoke-RestMethod\b|\bcurl\b|\bwget\b/i, zh: '发起网络请求', en: 'make a network request' },
  { match: /\bSelect-String\b|\bgrep\b|\bfindstr\b/i, zh: '搜索文本', en: 'search text' },
  { match: /\bGet-ChildItem\b|\bls\b|\bdir\b/i, zh: '列出目录', en: 'list a directory' },
  { match: /\bgit\b/i, zh: '执行 git 操作', en: 'run a git command' },
  { match: /\b(npm|pnpm|yarn|npx)\b/i, zh: '运行包管理命令', en: 'run a package-manager command' },
  { match: /\b(node|python|py|python3)\b/i, zh: '运行脚本', en: 'run a script' },
]

function extractPathHint(command: string): string | null {
  const quoted = command.match(/['"]([^'"]{2,120})['"]/u)
  if (quoted?.[1] !== undefined) {
    const base = quoted[1].replace(/\\/gu, '/').split('/').filter(Boolean).pop()
    if (base !== undefined && base !== '') return base
  }
  const bare = command.match(/(?:^|[\s=])([A-Za-z]:\\[^\s'"]+)/u)
  if (bare?.[1] !== undefined) {
    const base = bare[1].replace(/\\/gu, '/').split('/').filter(Boolean).pop()
    if (base !== undefined && base !== '') return base
  }
  return null
}

/** Split a shell blob into statements so multi-step scripts get multi-part intents. */
export function splitShellStatements(command: string): readonly string[] {
  const normalized = command.replace(/\r\n/gu, '\n').trim()
  if (normalized === '') return []
  // Keep pipelines (`a | b`) as one statement; only cut on newlines / `;`.
  // Also cut when a new cmdlet starts mid-line after a path (common model glue).
  const parts = normalized
    .split(/\n+|;(?=\s*\S)/u)
    .flatMap(line => {
      const glued = line.match(
        /^(.+?)\s+(?=(?:Test-Path|Get-|Set-|Remove-|New-|Copy-|Move-|Invoke-|Select-String)\b)/iu,
      )
      if (glued?.[1] !== undefined && glued.index === 0) {
        const rest = line.slice(glued[1].length).trim()
        return rest === '' ? [glued[1]] : [glued[1], rest]
      }
      return [line]
    })
    .map(part => part.trim())
    .filter(part => part !== '')
  return parts.length > 0 ? parts : [normalized]
}

function intentForStatement(statement: string, locale: 'zh' | 'en'): string {
  for (const rule of INTENT_RULES) {
    if (!rule.match.test(statement)) continue
    const path = extractPathHint(statement)
    if (path !== null) {
      return locale === 'zh' ? `${rule.zh}（${path}）` : `${rule.en} (${path})`
    }
    return locale === 'zh' ? rule.zh : rule.en
  }
  const path = extractPathHint(statement)
  if (path !== null) {
    return locale === 'zh' ? `操作「${path}」` : `act on “${path}”`
  }
  return locale === 'zh' ? '执行一段命令' : 'run a command'
}

/**
 * Turn a concrete command into a short human intent line (Cursor-style).
 * Pure — unit-tested.
 */
export function describeCommandIntent(
  toolName: string,
  command: string,
  locale: 'zh' | 'en' = 'zh',
): string {
  const statements = splitShellStatements(command)
  const intents: string[] = []
  const seen = new Set<string>()
  for (const statement of statements.slice(0, 4)) {
    const intent = intentForStatement(statement, locale)
    if (seen.has(intent)) continue
    seen.add(intent)
    intents.push(intent)
  }
  const joined = intents.length === 0
    ? (locale === 'zh' ? '执行一段命令' : 'run a command')
    : locale === 'zh'
      ? intents.join('，并')
      : intents.join(', then ')
  const lead = shellLead(toolName, locale)
  return clip(`${lead}：${joined}`, 180)
}

export function looksLikeHumanDescription(text: string, concrete: string | null): boolean {
  const t = text.trim()
  if (t === '' || looksLikePermissionNoise(t)) return false
  if (concrete !== null && t === concrete.trim()) return false
  if (concrete !== null && concrete.includes(t) && t.length > 40) return false
  // Raw script blobs: many operators / paths, little prose.
  const operators = (t.match(/[|;]|&&|\bGet-|\bSet-|\bTest-|\bRemove-/gu) ?? []).length
  if (operators >= 2 && t.length > 60) return false
  return true
}

export interface SummarizeApprovalInput {
  readonly toolName: string
  readonly reason?: string
  readonly displayReason?: string
  readonly argumentsJson?: string
  readonly locale?: 'zh' | 'en'
}

export function summarizeApproval(input: SummarizeApprovalInput): ClearApprovalSummary {
  const toolName = input.toolName.trim() === '' ? 'tool' : input.toolName.trim()
  const locale = input.locale ?? 'zh'
  const args = parseToolArguments(input.argumentsJson)
  const concrete = concreteFromArgs(args)
  const fromDisplay = input.displayReason?.trim() || undefined
  const fromReason = input.reason?.trim() || undefined

  let headline: string
  if (fromDisplay !== undefined && looksLikeHumanDescription(fromDisplay, concrete)) {
    headline = clip(fromDisplay, 180)
  } else if (fromReason !== undefined && looksLikeHumanDescription(fromReason, concrete)) {
    headline = clip(fromReason, 180)
  } else if (concrete !== null) {
    headline = describeCommandIntent(toolName, concrete, locale)
  } else {
    headline = shellLead(toolName, locale)
  }

  const risk = riskFromArgs(args)
    ?? riskFromText(fromDisplay, fromReason, toolName)
  return {
    toolName,
    headline,
    command: concrete ?? '',
    risk,
    raw: prettyRaw(args, fromDisplay ?? fromReason),
  }
}
