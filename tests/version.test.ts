import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as iio from '../src'

describe('version', () => {
  it('iio.version matches package.json', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    expect(iio.version).toBe(pkg.version)
  })
})
