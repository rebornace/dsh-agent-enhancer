import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { configDefaults, defineConfig } from 'vitest/config'

const require = createRequire(import.meta.url)

/** 0.3 `/client` artifacts only register with ModuleLoader; Vitest needs the ESM src tree. */
function dshClientSrc(packageName: string) {
  return join(dirname(require.resolve(`${packageName}/package.json`)), 'src/client/index.ts')
}

export default defineConfig({
  esbuild: {
    jsx: 'automatic',
  },
  resolve: {
    alias: [
      {
        find: /^@deepseek-ai\/dsh-client-ui-primitives\/client$/,
        replacement: dshClientSrc('@deepseek-ai/dsh-client-ui-primitives'),
      },
    ],
  },
  test: {
    // Full-suite runs on a loaded Windows box have repeatedly pushed git/fs
    // fixture tests past the 5s default; they pass alone in ~1s. A 20s ceiling
    // keeps genuine hangs visible without failing on machine load.
    testTimeout: 20_000,
    hookTimeout: 20_000,
    exclude: [
      ...configDefaults.exclude,
      '.superpowers/rejected-implementation/**',
      // Archived MV3 bridge — not part of the shipping driver.
      'extensions/chrome-legacy/**',
    ],
    globalSetup: ['vitest.global-setup.ts'],
    server: {
      deps: {
        inline: [
          '@deepseek-ai/dsh-client-ui-primitives',
          '@deepseek-ai/dsh-client-modules',
        ],
      },
    },
  },
})
