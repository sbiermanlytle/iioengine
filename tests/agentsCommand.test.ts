// `npx iioengine agents` (bin/iioengine.mjs), run as a game project would, in temporary folders.
import { execFileSync } from 'node:child_process'
import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const bin = resolve(__dirname, '../bin/iioengine.mjs')
const START = '<!-- iioengine:start -->'
const END = '<!-- iioengine:end -->'
const GUIDE = 'node_modules/iioengine/GUIDE.md'
const SKILL = '.claude/skills/iioengine/SKILL.md'

let work: string
let project: string

/** Runs the command in `cwd`, returning its exit code and output. */
function run(args: string[], cwd = project): { code: number; out: string } {
  try {
    const out = execFileSync(process.execPath, [bin, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return { code: 0, out }
  } catch (e) {
    const err = e as { status: number; stdout: string; stderr: string }
    return { code: err.status, out: err.stdout + err.stderr }
  }
}

const read = (file: string) => readFileSync(join(project, file), 'utf8')
const write = (file: string, text: string) => {
  mkdirSync(join(project, file, '..'), { recursive: true })
  writeFileSync(join(project, file), text)
}
const count = (text: string, part: string) => text.split(part).length - 1

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'iioengine-agents-'))
  project = join(work, 'game')
  mkdirSync(project)
  write('package.json', '{ "name": "game", "private": true }\n')
})
afterEach(() => rmSync(work, { recursive: true, force: true }))

describe('npx iioengine agents', () => {
  it('in an empty project, creates AGENTS.md, CLAUDE.md and the skill', () => {
    const { code, out } = run(['agents'])
    expect(code).toBe(0)
    expect(out).toContain('AGENTS.md: created')
    expect(out).toContain('CLAUDE.md: created, importing AGENTS.md')
    expect(out).toContain(`${SKILL}: created`)

    const agents = read('AGENTS.md')
    expect(count(agents, START)).toBe(1)
    expect(count(agents, END)).toBe(1)
    expect(agents).toContain(GUIDE)
    expect(read('CLAUDE.md')).toBe('@AGENTS.md\n')
    const skill = read(SKILL)
    expect(skill.startsWith('---\nname: iioengine\ndescription: ')).toBe(true)
    expect(skill).toContain(GUIDE)
    // Nothing else is written.
    expect(readdirSync(project).sort()).toEqual(['.claude', 'AGENTS.md', 'CLAUDE.md', 'package.json'])
    expect(readdirSync(join(project, '.claude'))).toEqual(['skills'])
  })

  it('appends to an existing AGENTS.md, keeping its text byte for byte', () => {
    // Trailing blank lines, a missing final newline, and a single one.
    for (const [before, gap] of [
      ['# Rules\n\nUse tabs.\n\n\n', ''],
      ['# Rules\n\nUse tabs.', '\n\n'],
      ['# Rules\n\nUse tabs.\n', '\n'],
    ] as const) {
      write('AGENTS.md', before)
      const { code, out } = run(['agents'])
      expect(code).toBe(0)
      expect(out).toContain('AGENTS.md: added the iioengine section')
      const after = read('AGENTS.md')
      expect(after.startsWith(`${before}${gap}${START}\n`)).toBe(true)
      expect(after.endsWith(`${END}\n`)).toBe(true)
    }
  })

  it('keeps Windows line endings in a file that has them', () => {
    write('AGENTS.md', '# Rules\r\n\r\nUse tabs.\r\n')
    run(['agents'])
    const after = read('AGENTS.md')
    expect(after.replaceAll('\r\n', '')).not.toContain('\n')
    expect(after).toContain(`\r\n${START}\r\n`)
  })

  it('adds the section to a CLAUDE.md with other content, and leaves one that imports AGENTS.md alone', () => {
    write('CLAUDE.md', 'Always run the tests.\n')
    expect(run(['agents']).out).toContain('CLAUDE.md: added the iioengine section')
    const claude = read('CLAUDE.md')
    expect(claude.startsWith('Always run the tests.\n\n')).toBe(true)
    expect(claude).toContain(GUIDE)

    write('CLAUDE.md', 'Always run the tests.\n@AGENTS.md\n')
    expect(run(['agents']).out).toContain('CLAUDE.md: up to date (imports AGENTS.md)')
    expect(read('CLAUDE.md')).toBe('Always run the tests.\n@AGENTS.md\n')
  })

  it('is idempotent: a second run changes nothing', () => {
    write('AGENTS.md', '# Rules\n')
    write('CLAUDE.md', 'Be brief.\n')
    run(['agents'])
    const files = ['AGENTS.md', 'CLAUDE.md', SKILL].map(read)
    const { code, out } = run(['agents'])
    expect(code).toBe(0)
    expect(out).toContain('AGENTS.md: up to date')
    expect(out).toContain('CLAUDE.md: up to date')
    expect(out).toContain(`${SKILL}: up to date`)
    expect(['AGENTS.md', 'CLAUDE.md', SKILL].map(read)).toEqual(files)
  })

  it('on a rerun, rewrites only its own section, keeping text before and after it', () => {
    write('AGENTS.md', `# Rules\n\n${START}\nold advice\n${END}\n\n## Mine\nKeep this.\n`)
    const { out } = run(['agents'])
    expect(out).toContain('AGENTS.md: updated the iioengine section')
    const after = read('AGENTS.md')
    expect(after).not.toContain('old advice')
    expect(after).toContain(GUIDE)
    expect(after.startsWith(`# Rules\n\n${START}\n`)).toBe(true)
    expect(after.endsWith(`${END}\n\n## Mine\nKeep this.\n`)).toBe(true)
  })

  it('keeps the front matter and other text of an existing skill file', () => {
    write(SKILL, '---\nname: iioengine\ndescription: my own words\n---\n\nMy notes.\n')
    run(['agents'])
    const skill = read(SKILL)
    expect(skill.startsWith('---\nname: iioengine\ndescription: my own words\n---\n\nMy notes.\n\n')).toBe(true)
    expect(skill).toContain(GUIDE)
  })

  it('--dry-run reports and writes nothing', () => {
    write('AGENTS.md', '# Rules\n')
    const { code, out } = run(['agents', '--dry-run'])
    expect(code).toBe(0)
    expect(out).toContain('AGENTS.md: would add the iioengine section')
    expect(out).toContain('CLAUDE.md: would create')
    expect(out).toContain(`${SKILL}: would create`)
    expect(out).toContain('Dry run: nothing was written.')
    expect(read('AGENTS.md')).toBe('# Rules\n')
    expect(existsSync(join(project, 'CLAUDE.md'))).toBe(false)
    expect(existsSync(join(project, '.claude'))).toBe(false)
  })

  it('leaves a file with broken markers alone and exits with an error', () => {
    const broken = `# Rules\n${START}\nno end marker\n`
    write('AGENTS.md', broken)
    const { code, out } = run(['agents'])
    expect(code).toBe(1)
    expect(out).toContain('AGENTS.md: left alone')
    expect(read('AGENTS.md')).toBe(broken)
  })

  it('refuses to run outside a project', () => {
    rmSync(join(project, 'package.json'))
    const { code, out } = run(['agents'])
    expect(code).toBe(1)
    expect(out).toContain('no package.json')
    expect(readdirSync(project)).toEqual([])
  })

  it('does not write through links that lead outside the project', () => {
    const outside = join(work, 'elsewhere')
    mkdirSync(outside)
    writeFileSync(join(outside, 'AGENTS.md'), 'shared\n')
    symlinkSync(join(outside, 'AGENTS.md'), join(project, 'AGENTS.md'))
    symlinkSync(outside, join(project, '.claude'))
    const { code, out } = run(['agents'])
    expect(code).toBe(1)
    expect(out).toContain('AGENTS.md: left alone: it leads outside this project')
    expect(out).toContain(`${SKILL}: left alone: it leads outside this project`)
    expect(readFileSync(join(outside, 'AGENTS.md'), 'utf8')).toBe('shared\n')
    expect(readdirSync(outside)).toEqual(['AGENTS.md'])
  })

  it('leaves a broken link alone, including a linked folder on the way, and writes the rest', () => {
    symlinkSync(join(work, 'missing'), join(project, '.claude'))
    symlinkSync(join(work, 'missing.md'), join(project, 'CLAUDE.md'))
    const { code, out } = run(['agents'])
    expect(code).toBe(1)
    expect(out).not.toContain('Error')
    expect(out).toContain('AGENTS.md: created')
    expect(out).toContain('CLAUDE.md: left alone: it is a broken link')
    expect(out).toContain(`${SKILL}: left alone: it is a broken link`)
    expect(existsSync(join(work, 'missing'))).toBe(false)
    expect(existsSync(join(work, 'missing.md'))).toBe(false)
  })

  it('leaves a file with other hard links alone', () => {
    const outside = join(work, 'shared.md')
    writeFileSync(outside, 'shared\n')
    linkSync(outside, join(project, 'AGENTS.md'))
    const { code, out } = run(['agents'])
    expect(code).toBe(1)
    expect(out).toContain('AGENTS.md: left alone: it has other hard links')
    expect(readFileSync(outside, 'utf8')).toBe('shared\n')
  })

  it('follows links that stay inside the project', () => {
    write('docs/agents.md', '# Rules\n')
    symlinkSync(join(project, 'docs/agents.md'), join(project, 'AGENTS.md'))
    const { code } = run(['agents'])
    expect(code).toBe(0)
    expect(read('docs/agents.md')).toContain(GUIDE)
  })

  it('prints usage, the version, and rejects unknown commands', () => {
    expect(run([]).out).toContain('Usage: npx iioengine agents')
    const version = JSON.parse(readFileSync(resolve(__dirname, '../package.json'), 'utf8')).version
    expect(run(['--version']).out.trim()).toBe(version)
    const bad = run(['agnets'])
    expect(bad.code).toBe(1)
    expect(bad.out).toContain('unknown command agnets')
    expect(run(['agents', '--force']).code).toBe(1)
  })
})
