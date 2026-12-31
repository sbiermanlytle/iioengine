// `npx iioengine init` (bin/init.mjs), run as a person would, in temporary folders.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { packageName } from '../bin/init.mjs'
import { version } from '../src'

const bin = resolve(__dirname, '../bin/iioengine.mjs')
const template = resolve(__dirname, '../templates/game')
let work: string

function run(args: string[], cwd = work): { code: number; out: string } {
  try {
    return { code: 0, out: execFileSync(process.execPath, [bin, ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }
  } catch (e) {
    const err = e as { status: number; stdout: string; stderr: string }
    return { code: err.status, out: err.stdout + err.stderr }
  }
}
/** Every file under `dir`, as sorted paths from it. */
function filesIn(dir: string, at = ''): string[] {
  return readdirSync(join(dir, at), { withFileTypes: true })
    .flatMap((entry) => (entry.isDirectory() ? filesIn(dir, join(at, entry.name)) : [join(at, entry.name)]))
    .sort()
}

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'iioengine-init-'))
})
afterEach(() => rmSync(work, { recursive: true, force: true }))

describe('npx iioengine init', () => {
  it('lays the whole template out in a new folder, named for it', () => {
    const { code, out } = run(['init', 'My Game'])
    expect(code).toBe(0)
    const game = join(work, 'My Game')
    expect(filesIn(game)).toEqual(filesIn(template).map((file) => (file === 'gitignore' ? '.gitignore' : file)).sort())
    for (const file of ['AGENTS.md', 'iio.config.json', 'src/sim/step.ts', 'tests/sim.test.ts', 'docs/architecture/overview.md']) {
      expect(readFileSync(join(game, file), 'utf8')).toBe(readFileSync(join(template, file), 'utf8'))
    }
    const pkg = JSON.parse(readFileSync(join(game, 'package.json'), 'utf8')) as { name: string; dependencies: Record<string, string>; scripts: Record<string, string> }
    expect(pkg.name).toBe('my-game')
    expect(pkg.dependencies['iioengine']).toBe(`^${version}`)
    expect(pkg.scripts['check']).toContain('iioengine check')
    expect(out).toContain('cd My Game && npm install')
    expect(out).toContain('Read AGENTS.md first')
  })

  it('writes into the current folder when none is given', () => {
    expect(run(['init']).code).toBe(0)
    expect(existsSync(join(work, 'src/main.ts'))).toBe(true)
    expect(readFileSync(join(work, '.gitignore'), 'utf8')).toContain('node_modules')
  })

  it('writes nothing on a dry run', () => {
    const { code, out } = run(['init', 'game', '--dry-run'])
    expect(code).toBe(0)
    expect(out).toContain('src/main.ts: would create')
    expect(out).toContain('Dry run: nothing was written.')
    expect(existsSync(join(work, 'game'))).toBe(false)
  })

  it('writes nothing at all when a file is in the way, and says which', () => {
    mkdirSync(join(work, 'src'))
    writeFileSync(join(work, 'src/main.ts'), 'mine\n')
    writeFileSync(join(work, 'AGENTS.md'), 'mine too\n')
    const { code, out } = run(['init'])
    expect(code).toBe(1)
    expect(out).toContain('  AGENTS.md')
    expect(out).toContain('  src/main.ts')
    expect(out).toContain('Nothing was written')
    expect(filesIn(work)).toEqual(['AGENTS.md', 'src/main.ts'])
    expect(readFileSync(join(work, 'src/main.ts'), 'utf8')).toBe('mine\n')
  })

  it('keeps a package.json that is already there, and says what to add to it', () => {
    writeFileSync(join(work, 'package.json'), '{ "name": "theirs" }\n')
    const { code, out } = run(['init'])
    expect(code).toBe(0)
    expect(readFileSync(join(work, 'package.json'), 'utf8')).toBe('{ "name": "theirs" }\n')
    expect(out).toContain('package.json: left as it is')
    expect(out).toContain(`"iioengine":"^${version}"`)
    expect(existsSync(join(work, 'iio.config.json'))).toBe(true)
  })

  it('refuses a path that is a file, more than one folder, and an option it does not know', () => {
    writeFileSync(join(work, 'taken'), '')
    expect(run(['init', 'taken'])).toMatchObject({ code: 1 })
    expect(run(['init', 'a', 'b']).out).toContain('unknown command init a b')
    expect(run(['init', '--json']).out).toContain('unknown option --json')
    expect(run(['agents', 'extra']).out).toContain('unknown command')
  })

  it('makes a package name npm accepts from any folder name', () => {
    expect(packageName('My Game')).toBe('my-game')
    expect(packageName('hex_colony.2')).toBe('hex_colony.2')
    expect(packageName('.Hidden!!')).toBe('hidden')
    expect(packageName('日本')).toBe('my-game')
  })
})
