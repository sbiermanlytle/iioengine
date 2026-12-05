import { describe, expect, it } from 'vitest'
import { releasePlan, supportsTrustedPublishing } from '../scripts/release.mjs'

describe('release script', () => {
  it('publishes a release under latest and a prerelease under next', () => {
    expect(releasePlan({ version: '2.0.0', tag: 'v2.0.0' })).toEqual({
      distTag: 'latest',
      args: ['publish', '--provenance', '--access', 'public', '--tag', 'latest', '--ignore-scripts'],
    })
    expect(releasePlan({ version: '2.1.0-rc.1', tag: 'v2.1.0-rc.1' }).distTag).toBe('next')
    expect(releasePlan({ version: '2.1.0+build.5', tag: 'v2.1.0+build.5' }).distTag).toBe('latest')
  })

  it('refuses a tag that is not v + the package version', () => {
    expect(() => releasePlan({ version: '2.0.0', tag: '2.0.0' })).toThrow(/expected v2\.0\.0/)
    expect(() => releasePlan({ version: '2.0.0', tag: 'v2.0.1' })).toThrow(/does not match/)
    expect(() => releasePlan({ version: '2.0.0', tag: '' })).toThrow(/does not match/)
    expect(() => releasePlan({ version: '2.0', tag: 'v2.0' })).toThrow(/not a semver version/)
  })

  it('needs a tag, and an unpublished version, for a real publish', () => {
    expect(() => releasePlan({ version: '2.0.0' })).toThrow(/needs --tag/)
    expect(() => releasePlan({ version: '2.0.0', tag: 'v2.0.0', published: true })).toThrow(/already on npm/)
  })

  it('dry-runs without a tag, forcing past a version already on npm', () => {
    expect(releasePlan({ version: '2.0.0', dryRun: true }).args).toEqual([
      'publish', '--provenance', '--access', 'public', '--tag', 'latest', '--ignore-scripts', '--dry-run',
    ])
    const after = releasePlan({ version: '2.0.0', dryRun: true, published: true }).args
    expect(after.slice(-2)).toEqual(['--dry-run', '--force'])
  })

  it('knows which npm versions do trusted publishing', () => {
    expect(supportsTrustedPublishing('11.5.1')).toBe(true)
    expect(supportsTrustedPublishing('11.13.0')).toBe(true)
    expect(supportsTrustedPublishing('12.0.0')).toBe(true)
    expect(supportsTrustedPublishing('11.5.0')).toBe(false)
    expect(supportsTrustedPublishing('10.9.4')).toBe(false)
  })
})
