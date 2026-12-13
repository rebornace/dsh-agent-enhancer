import { describe, expect, it } from 'vitest'
import { formatElapsed } from '../src/client/tool-alive/clock.ts'

describe('formatElapsed', () => {
  it('formats seconds under a minute', () => {
    expect(formatElapsed(0)).toBe('0s')
    expect(formatElapsed(8_000)).toBe('8s')
    expect(formatElapsed(59_999)).toBe('59s')
  })

  it('formats minutes and leftover seconds', () => {
    expect(formatElapsed(60_000)).toBe('1m 0s')
    expect(formatElapsed(83_000)).toBe('1m 23s')
    expect(formatElapsed(125_500)).toBe('2m 5s')
  })
})
