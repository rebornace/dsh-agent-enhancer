import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { expect, it } from 'vitest'
import { resolveBrowserExecutable } from '../src/host/browser-agent/launch.ts'

const resolved = resolveBrowserExecutable('chrome') ?? resolveBrowserExecutable('auto')

it.skipIf(resolved === null)('keeps the optimize icon at 16px when the official small button padding loads later', async () => {
  const buttonCss = await readFile('node_modules/@deepseek-ai/dsh-client-ui-primitives/src/client/Button.module.css', 'utf8')
  const pluginCss = await readFile('src/client/styles.module.css', 'utf8')
  const channel = resolved!.kind === 'edge' ? 'msedge' : 'chrome'
  const browser = await chromium.launch({ channel, headless: true })
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 160 } })
    await page.setContent(`<!doctype html><html><head>
      <style>${pluginCss}</style>
      <style>${buttonCss}</style>
    </head><body>
      <button class="button ghost sm toolbarIcon" type="button">
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 2.5 9.8 6.2 13.5 8 9.8 9.8 8 13.5 6.2 9.8 2.5 8 6.2 6.2 8 2.5Z" />
        </svg>
      </button>
    </body></html>`)
    const size = await page.locator('svg').evaluate(icon => {
      const box = icon.getBoundingClientRect()
      return { width: box.width, height: box.height }
    })
    expect(size).toEqual({ width: 16, height: 16 })
  } finally {
    await browser.close()
  }
})
