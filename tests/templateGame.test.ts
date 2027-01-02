// templates/game, the reference game with a custom game state model: the linter passes on it as it is
// written, and fails on it the moment a layer rule is broken. Its own tests (templates/game/tests)
// run with iio's.
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { lint } from '../lint/index.mjs'

const repo = resolve(__dirname, '..')
let game: string

beforeEach(() => {
  game = mkdtempSync(join(tmpdir(), 'iioengine-template-'))
  cpSync(join(repo, 'templates/game'), game, { recursive: true })
  symlinkSync(join(repo, 'node_modules'), join(game, 'node_modules'))
  // In a real game `iioengine` is installed; here its entries are read from this repository's source.
  const tsconfig = JSON.parse(readFileSync(join(game, 'tsconfig.json'), 'utf8')) as { compilerOptions: Record<string, unknown> }
  tsconfig.compilerOptions['paths'] = Object.fromEntries(['kernel', 'browser', 'testkit'].map((entry) => [`iioengine/${entry}`, [join(repo, `src/${entry}/index.ts`)]]))
  writeFileSync(join(game, 'tsconfig.json'), JSON.stringify(tsconfig))
})
afterEach(() => rmSync(game, { recursive: true, force: true }))

const rules = () => lint(game).findings.map((item) => `${item.rule} ${item.file}`)

describe('templates/game', () => {
  it('passes the linter, its pure layer type-checked with no browser', () => {
    expect(lint(game)).toEqual({ ok: true, findings: [], files: 10 })
  })

  it('fails when the simulation imports drawing', () => {
    writeFileSync(join(game, 'src/sim/bad.ts'), "import { RADIUS } from '../render/layout'\nexport const r = RADIUS\n")
    expect(rules()).toEqual(['layers/import src/sim/bad.ts'])
  })

  it('fails when the session imports drawing, which main.ts hands to it', () => {
    writeFileSync(join(game, 'src/game/bad.ts'), "import { RADIUS } from '../render/layout'\nexport const r = RADIUS\n")
    expect(rules()).toEqual(['layers/import src/game/bad.ts'])
  })

  it('names every package its tests and scripts need', () => {
    const { devDependencies } = JSON.parse(readFileSync(join(game, 'package.json'), 'utf8')) as { devDependencies: Record<string, string> }
    expect(Object.keys(devDependencies).sort()).toEqual(['happy-dom', 'typescript', 'vite', 'vitest'])
  })

  it('fails when the simulation reads the page, the clock or unseeded chance', () => {
    writeFileSync(join(game, 'src/sim/bad.ts'), 'export const wide = () => window.innerWidth\nexport const now = () => Date.now()\nexport const roll = () => Math.random()\n')
    expect(rules().sort()).toEqual(['pure/browser src/sim/bad.ts', 'pure/chance src/sim/bad.ts', 'pure/clock src/sim/bad.ts'])
  })

  it('lets the layer that owns the page use it', () => {
    writeFileSync(join(game, 'src/game/title.ts'), 'export const title = () => document.title + Date.now()\n')
    expect(rules()).toEqual([])
  })
})
