/**
 * Launches the visible acceptance demo (dashboard + headed browser windows).
 * It stays alive with the dashboard window; close that window to finish.
 */
import { spawn } from 'node:child_process'
import process from 'node:process'

const child = spawn(
  'pnpm',
  ['exec', 'vitest', 'run', 'tests/visual-acceptance.test.ts', '--reporter=verbose'],
  {
    cwd: process.cwd(),
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, VISUAL_ACCEPTANCE: '1' },
  },
)
child.on('error', error => {
  console.error(error)
  process.exitCode = 1
})
child.on('exit', code => {
  process.exitCode = code ?? 1
})
