/** Monaco colours that follow Desktop tokens and the official GitHub code-viewer palette. */

export interface FileEditMonacoTheme {
  readonly name: string
  readonly base: 'vs' | 'vs-dark'
  readonly inherit: true
  readonly rules: ReadonlyArray<{
    readonly token: string
    readonly foreground?: string
    readonly fontStyle?: string
  }>
  readonly colors: Record<string, string>
}

export interface FileEditMonacoThemeTarget {
  readonly editor: {
    defineTheme?(name: string, data: FileEditMonacoTheme): void
    setTheme(theme: string): void
  }
}

const GITHUB_LIGHT = {
  foreground: '#1f2328',
  keyword: '#cf222e',
  entity: '#8250df',
  constant: '#0550ae',
  string: '#0a3069',
  variable: '#953800',
  tag: '#116329',
  comment: '#6e7781',
  invalid: '#82071e',
} as const

const GITHUB_DARK = {
  foreground: '#e6edf3',
  keyword: '#ff7b72',
  entity: '#d2a8ff',
  constant: '#79c0ff',
  string: '#a5d6ff',
  variable: '#ffa657',
  tag: '#7ee787',
  comment: '#8b949e',
  invalid: '#ffa198',
} as const

const FALLBACK = {
  light: {
    background: '#ffffff',
    foreground: '#1a1a1a',
    gutter: '#8a8a8a',
    selection: '#add6ff',
  },
  dark: {
    background: '#1e1e1e',
    foreground: '#f2f2f2',
    gutter: '#8a8a8a',
    selection: '#264f78',
  },
} as const

export function toMonacoColor(value: string, fallback: string): string {
  const raw = value.trim()
  if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(raw)) {
    if (raw.length === 4) {
      return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`.toLowerCase()
    }
    return raw.toLowerCase()
  }
  const rgb = raw.match(
    /^rgba?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*[, ]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/i,
  )
  if (rgb === null) return fallback
  const channel = (part: string) => {
    const n = Number(part)
    if (!Number.isFinite(n)) return '00'
    return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')
  }
  const hex = `#${channel(rgb[1]!)}${channel(rgb[2]!)}${channel(rgb[3]!)}`
  if (rgb[4] === undefined) return hex
  const alpha = Number(rgb[4])
  if (!Number.isFinite(alpha) || alpha >= 1) return hex
  const a = Math.max(0, Math.min(255, Math.round(alpha * 255))).toString(16).padStart(2, '0')
  return `${hex}${a}`
}

function readCssVar(name: string): string {
  try {
    const fromRoot = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    if (fromRoot !== '') return fromRoot
    return getComputedStyle(document.body).getPropertyValue(name).trim()
  } catch {
    return ''
  }
}

function githubRules(dark: boolean): FileEditMonacoTheme['rules'] {
  const palette = dark ? GITHUB_DARK : GITHUB_LIGHT
  return [
    { token: 'comment', foreground: palette.comment.slice(1), fontStyle: 'italic' },
    { token: 'keyword', foreground: palette.keyword.slice(1) },
    { token: 'string', foreground: palette.string.slice(1) },
    { token: 'number', foreground: palette.constant.slice(1) },
    { token: 'regexp', foreground: palette.string.slice(1) },
    { token: 'type', foreground: palette.variable.slice(1) },
    { token: 'class', foreground: palette.variable.slice(1) },
    { token: 'function', foreground: palette.entity.slice(1) },
    { token: 'variable', foreground: palette.foreground.slice(1) },
    { token: 'tag', foreground: palette.tag.slice(1) },
    { token: 'attribute.name', foreground: palette.variable.slice(1) },
    { token: 'invalid', foreground: palette.invalid.slice(1) },
  ]
}

export function buildFileEditMonacoTheme(dark: boolean): FileEditMonacoTheme {
  const fallback = dark ? FALLBACK.dark : FALLBACK.light
  const background = toMonacoColor(readCssVar('--dsw-alias-bg-base'), fallback.background)
  const foreground = toMonacoColor(readCssVar('--dsw-alias-label-primary'), fallback.foreground)
  const gutter = toMonacoColor(readCssVar('--dsw-alias-label-tertiary'), fallback.gutter)
  const selection = toMonacoColor(readCssVar('--dsw-alias-bg-document-selection'), fallback.selection)
  return {
    name: dark ? 'dsh-file-edit-dark' : 'dsh-file-edit-light',
    base: dark ? 'vs-dark' : 'vs',
    inherit: true,
    rules: githubRules(dark),
    colors: {
      'editor.background': background,
      'editor.foreground': foreground,
      'editorGutter.background': background,
      'editorLineNumber.foreground': gutter,
      'editorLineNumber.activeForeground': foreground,
      'editor.selectionBackground': selection,
      'editor.inactiveSelectionBackground': selection,
      'editor.lineHighlightBackground': background,
      'editorWidget.background': toMonacoColor(readCssVar('--dsw-alias-bg-layer-1'), background),
    },
  }
}

export function applyFileEditMonacoTheme(
  monaco: FileEditMonacoThemeTarget,
  dark: boolean,
): string {
  const fallback = dark ? 'vs-dark' : 'vs'
  if (typeof monaco.editor.defineTheme !== 'function') {
    try {
      monaco.editor.setTheme(fallback)
    } catch { /* ignore */ }
    return fallback
  }
  const theme = buildFileEditMonacoTheme(dark)
  try {
    monaco.editor.defineTheme(theme.name, theme)
    monaco.editor.setTheme(theme.name)
    return theme.name
  } catch {
    try {
      monaco.editor.setTheme(fallback)
    } catch { /* ignore */ }
    return fallback
  }
}

export function readFileEditFont(): { readonly fontFamily: string; readonly fontSize: number; readonly lineHeight: number } {
  const family = readCssVar('--dsw-font-markdown-code-block-font-family')
    || 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
  const sizeRaw = readCssVar('--dsw-font-markdown-code-block-font-size')
  const lineRaw = readCssVar('--dsw-font-markdown-code-block-line-height')
  const fontSize = Number.parseFloat(sizeRaw)
  const lineHeight = Number.parseFloat(lineRaw)
  return {
    fontFamily: family,
    fontSize: Number.isFinite(fontSize) && fontSize > 0 ? fontSize : 13,
    lineHeight: Number.isFinite(lineHeight) && lineHeight > 0 ? lineHeight : 19,
  }
}
