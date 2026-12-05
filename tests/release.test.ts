import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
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

describe('release script on a tarball', () => {
  it('publishes the tarball it is given', () => {
    expect(releasePlan({ version: '2.0.0', tag: 'v2.0.0', tarball: '/tmp/p/iioengine-2.0.0.tgz' }).args.slice(0, 3)).toEqual([
      'publish', '/tmp/p/iioengine-2.0.0.tgz', '--provenance',
    ])
  })

  it('checks the tag against the version inside the tarball', () => {
    const work = mkdtempSync(join(tmpdir(), 'iioengine-release-'))
    try {
      mkdirSync(join(work, 'package'))
      writeFileSync(join(work, 'package', 'package.json'), JSON.stringify({ name: 'iioengine', version: '9.9.9' }))
      execFileSync('tar', ['-czf', join(work, 'p.tgz'), '-C', work, 'package'])
      const script = fileURLToPath(new URL('../scripts/release.mjs', import.meta.url))
      let message = ''
      try {
        execFileSync(process.execPath, [script, '--tag', 'v2.0.0', '--tarball', join(work, 'p.tgz'), '--dry-run'], {
          encoding: 'utf8',
          stdio: 'pipe',
        })
      } catch (e) {
        message = String((e as { stderr?: string }).stderr)
      }
      expect(message).toMatch(/tag "v2.0.0" does not match package.json version 9.9.9/)
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  })
})

describe('release workflow', () => {
  const workflow = readFileSync(new URL('../.github/workflows/release.yml', import.meta.url), 'utf8')
  const job = (name: string) => {
    const start = workflow.indexOf(`\n  ${name}:\n`)
    const next = workflow.slice(start + 1).search(/\n {2}[a-z-]+:\n/)
    return next < 0 ? workflow.slice(start) : workflow.slice(start, start + 1 + next)
  }
  // The shell script of the step with this name in a job's text.
  const stepScript = (jobText: string, name: string) => {
    const step = jobText.slice(jobText.indexOf(`name: ${name}\n`))
    const end = step.indexOf('\n      - ')
    return (end < 0 ? step : step.slice(0, end))
      .slice(step.indexOf('run: |') + 'run: |'.length)
      .split('\n')
      .map((line) => line.slice(10))
      .join('\n')
  }
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' }).trim()

  it('checks out the release as refs/tags/<tag>, which no branch can shadow', () => {
    expect(workflow).toContain("format('refs/tags/{0}', github.event.release.tag_name)")
    expect(workflow).not.toMatch(/ref: \$\{\{ github\.event\.release\.tag_name/)
    expect(job('check')).toContain('ref: ${{ env.REF }}')
    expect(job('check')).toContain('"refs/tags/$TAG^{commit}"')
  })

  it('publishes from the commit the check job packed, and only while the tag still points there', () => {
    expect(job('check')).toContain('sha: ${{ steps.tag.outputs.sha }}')
    const publish = job('publish')
    expect(publish).toContain('ref: ${{ needs.check.outputs.sha }}')
    expect(publish).not.toContain('env.REF')

    // Run the publish job's tag check in a clone whose tag moved after the check job packed.
    const script = stepScript(publish, 'Check the tag still points at the packed commit')
    const work = mkdtempSync(join(tmpdir(), 'iioengine-moved-tag-'))
    const check = (sha: string) => {
      try {
        execFileSync('bash', ['-c', script], { cwd: join(work, 'clone'), env: { ...process.env, TAG: 'v2.0.0', SHA: sha }, stdio: 'pipe' })
        return 'pass'
      } catch (e) {
        return String((e as { stdout?: Buffer }).stdout)
      }
    }
    try {
      const origin = join(work, 'origin')
      mkdirSync(origin)
      git(origin, 'init', '-q', '-b', 'main')
      git(origin, 'commit', '-q', '--allow-empty', '-m', 'A')
      const a = git(origin, 'rev-parse', 'HEAD')
      git(origin, 'tag', '-a', 'v2.0.0', '-m', 'v2.0.0')
      git(work, 'clone', '-q', origin, 'clone')
      expect(check(a)).toBe('pass')

      git(origin, 'commit', '-q', '--allow-empty', '-m', 'B')
      git(origin, 'tag', '-f', '-a', 'v2.0.0', '-m', 'v2.0.0 again')
      expect(check(a)).toMatch(/v2\.0\.0 moved from/)
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  })

  it('gives id-token only to the publish job, which installs nothing', () => {
    const grant = /^\s*id-token:/m
    expect(workflow.slice(0, workflow.indexOf('\njobs:'))).not.toMatch(grant)
    expect(job('check')).not.toMatch(grant)
    expect(job('check')).toContain('./.github/actions/check')
    const publish = job('publish')
    expect(publish).toContain('id-token: write')
    expect(publish).not.toMatch(/npm (ci|install|run)\b(?! --global --ignore-scripts npm@)/)
    expect(publish).not.toContain('./.github/actions/check')
    expect(publish).toContain('--tarball')
  })

  it('builds only the commit the run was started for, on a release or a manual run on a tag', () => {
    const script = stepScript(job('check'), 'Check the tag')
    const work = mkdtempSync(join(tmpdir(), 'iioengine-run-sha-'))
    const output = join(work, 'output')
    const check = (event: string, runSha: string) => {
      try {
        execFileSync('bash', ['-c', script], {
          cwd: join(work, 'clone'),
          env: { ...process.env, TAG: 'v2.0.0', DRY_RUN: 'false', GITHUB_EVENT_NAME: event, GITHUB_SHA: runSha, GITHUB_OUTPUT: output },
          stdio: 'pipe',
        })
        return 'pass'
      } catch (e) {
        return String((e as { stdout?: Buffer }).stdout)
      }
    }
    try {
      const origin = join(work, 'origin')
      mkdirSync(origin)
      git(origin, 'init', '-q', '-b', 'main')
      git(origin, 'commit', '-q', '--allow-empty', '-m', 'A')
      const a = git(origin, 'rev-parse', 'HEAD')
      git(origin, 'tag', '-a', 'v2.0.0', '-m', 'v2.0.0')
      git(work, 'clone', '-q', origin, 'clone')
      git(join(work, 'clone'), 'checkout', '-q', 'refs/tags/v2.0.0')
      for (const event of ['release', 'workflow_dispatch']) expect(check(event, a)).toBe('pass')
      expect(readFileSync(output, 'utf8')).toContain(`sha=${a}`)

      // The tag moves to B on main after the run started for A; the checkout gets B.
      git(origin, 'commit', '-q', '--allow-empty', '-m', 'B')
      git(origin, 'tag', '-f', '-a', 'v2.0.0', '-m', 'v2.0.0 again')
      git(join(work, 'clone'), 'fetch', '-q', '--force', 'origin', 'main', '+refs/tags/v2.0.0:refs/tags/v2.0.0')
      git(join(work, 'clone'), 'checkout', '-q', 'refs/tags/v2.0.0')
      for (const event of ['release', 'workflow_dispatch']) {
        const result = check(event, a)
        expect(result, event).not.toBe('pass')
        expect(result, event).toMatch(/moved since it started/)
      }
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  })
})
