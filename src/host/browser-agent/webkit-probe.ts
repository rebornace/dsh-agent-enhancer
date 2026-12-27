/**
 * Playwright WebKit presence for Mac Safari / Auto diagnosis.
 * Loaded lazily so Desktop boot still skips playwright-core until a browser
 * surface actually needs the answer.
 */
import { existsSync } from 'node:fs'

let executable: string | null | undefined

export async function playwrightWebkitInstalled(): Promise<boolean> {
  if (executable === undefined) {
    try {
      const { webkit } = await import('playwright-core')
      executable = webkit.executablePath()
    } catch {
      executable = null
    }
  }
  return executable !== null && existsSync(executable)
}

/** `undefined` until the first probe finishes. */
export function cachedPlaywrightWebkitInstalled(): boolean | undefined {
  if (executable === undefined) return undefined
  return executable !== null && existsSync(executable)
}
