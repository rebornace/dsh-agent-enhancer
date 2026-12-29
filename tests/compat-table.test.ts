import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'

const DOCS = [
  'README.md',
  'README.en.md',
  'docs/development.md',
  'docs/development.en.md',
] as const

it('keeps the DSH compatibility table aligned with the current plugin', async () => {
  const manifest = JSON.parse(await readFile('package.json', 'utf8')) as {
    version: string
    engines: { readonly dsh?: string }
  }
  expect(manifest.engines.dsh).toBeDefined()
  for (const path of DOCS) {
    const text = await readFile(path, 'utf8')
    expect(text, path).toContain(manifest.version)
    expect(text, path).toContain(manifest.engines.dsh)
    expect(text, path).toContain('0.4.1-alpha.1')
    expect(text, path).toContain('0.6.5')
    expect(text, path).toContain('0.5.4')
  }
})
