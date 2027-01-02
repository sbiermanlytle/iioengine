// Checks the published package the way a game installs it: builds, packs the tarball, installs it
// into an empty project without box2d3-wasm, and checks that Box2D is neither installed nor
// referenced by the core entry, and that `iioengine/box2d` explains how to install it. Then it
// installs box2d3-wasm and checks that `box2d()` loads it, that GUIDE.md ships and its code
// typechecks against the package, and that `npx iioengine agents` works.
//
//   npm run test:package               build, pack, install, check
//   npm run test:package -- --no-build reuse the current dist/
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(import.meta.url), '../..')
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
const run = (args, cwd) => execFileSync(npm, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })

let failures = 0
function check(ok, message) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${message}`)
  if (!ok) failures++
}

if (!process.argv.includes('--no-build')) run(['run', 'build'], root)

const work = mkdtempSync(join(tmpdir(), 'iioengine-package-'))
try {
  const packed = JSON.parse(run(['pack', '--json', '--pack-destination', work], root))
  const tarball = join(work, packed[0].filename)

  const app = join(work, 'app')
  mkdirSync(app)
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'app', private: true, type: 'module' }))
  run(['install', '--no-audit', '--no-fund', tarball], app)

  const pkg = join(app, 'node_modules', 'iioengine')
  check(existsSync(pkg), 'iioengine is installed')
  check(!existsSync(join(app, 'node_modules', 'box2d3-wasm')), 'box2d3-wasm is not installed')

  // Every built file except the box2d entry: the core entry, the UMD build and any shared chunk.
  const dist = join(pkg, 'dist')
  const scripts = readdirSync(dist).filter((f) => /\.(m?js|cjs)$/.test(f) && f !== 'box2d.js')
  check(scripts.includes('iio.js') && scripts.includes('iio.umd.cjs'), `core builds are present (${scripts.join(', ')})`)
  for (const file of scripts) {
    check(!readFileSync(join(dist, file), 'utf8').includes('box2d3-wasm'), `dist/${file} does not reference box2d3-wasm`)
  }
  for (const entry of ['kernel', 'browser', 'testkit']) {
    check(existsSync(join(dist, `${entry}.js`)) && existsSync(join(dist, entry, 'index.d.ts')), `dist/${entry}.js and its declarations are present`)
  }
  check(existsSync(join(dist, 'box2d.js')), 'dist/box2d.js is present')
  check(existsSync(join(dist, 'box2d', 'index.d.ts')), 'dist/box2d/index.d.ts is present')

  // Node resolves the package from the app, as a game would.
  writeFileSync(
    join(app, 'check.mjs'),
    `
import * as iio from 'iioengine'
import { box2d } from 'iioengine/box2d'
if (typeof iio.sideScroller !== 'function') throw new Error('core entry did not load')
// A game without a canvas: a scene, a projection and the hooks physics uses.
const scene = new iio.Scene()
const game = {
  projection: iio.sideScroller({ gravity: 10 }),
  scene,
  onAfterUpdate: (fn) => scene.onAfterUpdate(fn),
  onRemove: (fn) => scene.onRemove(fn),
  onDestroy: () => () => {},
}
try {
  const physics = await box2d(game)
  const crate = scene.add({ pos: [0, 5], collider: { box: [1, 1] }, behaviors: [physics.body()] })
  for (let i = 0; i < 30; i++) scene.step(1 / 60)
  physics.destroy()
  console.log(crate.pos.y < 5 ? 'RESOLVED' : 'body did not fall')
} catch (e) {
  console.log(String(e && e.message))
}
`,
  )
  const box2dResult = () => execFileSync(process.execPath, ['check.mjs'], { cwd: app, encoding: 'utf8' }).trim()
  const missing = box2dResult()
  check(missing.includes('npm install box2d3-wasm'), `box2d() without box2d3-wasm rejects with the install message (got: ${missing})`)

  const peer = JSON.parse(readFileSync(join(root, 'node_modules', 'box2d3-wasm', 'package.json'), 'utf8')).version
  run(['install', '--no-audit', '--no-fund', `box2d3-wasm@${peer}`], app)
  const installed = box2dResult()
  check(installed === 'RESOLVED', `box2d() loads box2d3-wasm once it is installed, and a body falls (got: ${installed})`)

  // A CommonJS TypeScript game: requires the core, imports the ES-only Box2D entry, and passes it
  // the core's Game. Both entries must describe Game with the same declarations.
  writeFileSync(
    join(app, 'check.cts'),
    `
import iio = require('iioengine')
async function main() {
  const { box2d } = await import('iioengine/box2d')
  const game: iio.Game = iio.start(document.createElement('canvas'), { projection: iio.sideScroller() })
  await box2d(game)
}
void main()
`,
  )
  const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc')
  let typecheck = ''
  try {
    execFileSync(
      process.execPath,
      [tsc, '--ignoreConfig', '--noEmit', '--strict', '--skipLibCheck', '--module', 'nodenext', '--target', 'es2022', '--lib', 'es2022,dom', 'check.cts'],
      { cwd: app, encoding: 'utf8' },
    )
  } catch (e) {
    typecheck = String(e.stdout || e.message)
  }
  check(typecheck === '', `a CommonJS game typechecks with the core from require and Box2D from import()${typecheck ? `\n${typecheck}` : ''}`)

  // The kernel entry in a pure layer: it runs in plain Node, and it type-checks with only the
  // language's library, its own declarations included (no --skipLibCheck), so no browser name is
  // reached through it.
  writeFileSync(
    join(app, 'kernel.mts'),
    `
import { Clock, SpatialHash, Vec2, isometric, overlap } from 'iioengine/kernel'
const clock = new Clock({ step: 1 / 60 })
clock.frame(0)
clock.frame(50)
let ticks = 0
while (clock.owed()) {
  ticks++
  clock.take()
}
const view = isometric({ tile: [64, 32] })
const hit = overlap({ kind: 'circle', x: 0, y: 0, r: 1 }, { kind: 'circle', x: 1, y: 0, r: 1 })
export const result: [number, string, boolean, number] = [ticks, typeof view.toScreen, hit !== null, new Vec2(3, 4).length()]
export const hash = new SpatialHash(4)
`,
  )
  let kernelTypes = ''
  try {
    execFileSync(
      process.execPath,
      [tsc, '--ignoreConfig', '--noEmit', '--strict', '--module', 'nodenext', '--target', 'es2022', '--lib', 'es2022', '--types', '', 'kernel.mts'],
      { cwd: app, encoding: 'utf8' },
    )
  } catch (e) {
    kernelTypes = String(e.stdout || e.message)
  }
  check(kernelTypes === '', `iioengine/kernel typechecks with no browser types${kernelTypes ? `\n${kernelTypes}` : ''}`)

  // The test kit in a Node test of a game: the same strict type-check, and it runs.
  writeFileSync(
    join(app, 'testkit.mts'),
    `
import { checkDeterminism, type FingerprintCanvas, type PerfOverlayParent } from 'iioengine/testkit'
const result = checkDeterminism({ create: () => ({ tick: 0 }), step: (state) => void state.tick++, ticks: 5, hashEvery: 1 })
if (!result.ok) throw new Error('the same game ran two ways')
export type Uses = [FingerprintCanvas, PerfOverlayParent]
`,
  )
  let testkitOut = ''
  try {
    execFileSync(
      process.execPath,
      [tsc, '--ignoreConfig', '--strict', '--module', 'nodenext', '--target', 'es2022', '--lib', 'es2022', '--types', '', 'testkit.mts'],
      { cwd: app, encoding: 'utf8' },
    )
    execFileSync(process.execPath, ['testkit.mjs'], { cwd: app, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (e) {
    testkitOut = String(e.stdout || e.stderr || e.message)
  }
  check(testkitOut === '', `iioengine/testkit typechecks with no browser types and runs in Node${testkitOut ? `\n${testkitOut}` : ''}`)
  writeFileSync(
    join(app, 'kernel.mjs'),
    `
import * as kernel from 'iioengine/kernel'
import * as iio from 'iioengine'
const clock = new kernel.Clock({ step: 0.1 })
clock.frame(0)
clock.frame(100)
// One copy of each class, whichever entry it came from.
console.log(clock.owed() && kernel.Vec2 === iio.Vec2 && kernel.Clock === iio.Clock ? 'OK' : 'DIFFERENT')
`,
  )
  const kernelRun = execFileSync(process.execPath, ['kernel.mjs'], { cwd: app, encoding: 'utf8' }).trim()
  check(kernelRun === 'OK', `iioengine/kernel runs in Node and shares its classes with iioengine (got: ${kernelRun})`)
  writeFileSync(join(app, 'browser.mjs'), "import * as browser from 'iioengine/browser'\nimport * as iio from 'iioengine'\nconsole.log(browser.Input === iio.Input && typeof browser.Loop === 'function' ? 'OK' : 'DIFFERENT')\n")
  const browserRun = execFileSync(process.execPath, ['browser.mjs'], { cwd: app, encoding: 'utf8' }).trim()
  check(browserRun === 'OK', `iioengine/browser loads and shares its classes with iioengine (got: ${browserRun})`)

  // A CommonJS game: `require` of every entry type-checks, runs, and gives the objects `import` gives.
  writeFileSync(
    join(app, 'require.cts'),
    `
import iio = require('iioengine')
import kernel = require('iioengine/kernel')
import browser = require('iioengine/browser')
import physics = require('iioengine/box2d')
import testkit = require('iioengine/testkit')
async function main() {
  const imported = await import('iioengine')
  const shared = iio.Vec2 === kernel.Vec2 && iio.Input === browser.Input && iio.Vec2 === imported.Vec2
  const css: string = iio.Color.parse(new kernel.Color(1, 2, 3)).toCss()
  console.log(shared && css === 'rgba(1,2,3,1)' && typeof physics.box2d === 'function' && typeof testkit.replay === 'function' ? 'OK' : 'DIFFERENT')
}
void main()
`,
  )
  let required = ''
  try {
    execFileSync(
      process.execPath,
      [tsc, '--ignoreConfig', '--strict', '--skipLibCheck', '--module', 'nodenext', '--target', 'es2022', '--lib', 'es2022,dom', '--rootDir', '.', '--outDir', 'required', 'require.cts'],
      { cwd: app, encoding: 'utf8' },
    )
    required = execFileSync(process.execPath, [join('required', 'require.cjs')], { cwd: app, encoding: 'utf8' }).trim()
  } catch (e) {
    required = String(e.stdout || e.message)
  }
  check(required === 'OK', `a CommonJS game can require every entry, and shares classes with import (got: ${required})`)

  // A bundled page whose CommonJS dependency requires iioengine: one copy of each class there too.
  const dependency = join(app, 'node_modules', 'commonjs-dependency')
  mkdirSync(dependency)
  writeFileSync(join(dependency, 'package.json'), JSON.stringify({ name: 'commonjs-dependency', version: '1.0.0', main: 'index.js' }))
  writeFileSync(join(dependency, 'index.js'), "exports.Color = require('iioengine').Color\n")
  writeFileSync(
    join(app, 'bundle.js'),
    `
import { Color } from 'iioengine/kernel'
import dependency from 'commonjs-dependency'
console.log(dependency.Color === Color && dependency.Color.parse(new Color(1, 2, 3)).toCss() === 'rgba(1,2,3,1)' ? 'OK' : 'DIFFERENT')
`,
  )
  writeFileSync(
    join(app, 'vite.config.mjs'),
    `export default { build: { outDir: 'bundled', lib: { entry: 'bundle.js', formats: ['es'], fileName: () => 'bundle.mjs' } } }\n`,
  )
  let bundled = ''
  try {
    // In a process of its own: a build sets NODE_ENV to production, and npm would then install no dev dependencies.
    execFileSync(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--logLevel', 'error'], { cwd: app, encoding: 'utf8', stdio: 'pipe' })
    bundled = execFileSync(process.execPath, [join('bundled', 'bundle.mjs')], { cwd: app, encoding: 'utf8' }).trim()
  } catch (e) {
    bundled = String(e.stdout || e.stderr || e.message)
  }
  check(bundled === 'OK', `a Vite build shares classes with a CommonJS dependency (got: ${bundled})`)

  // The guide for coding agents ships at the path `npx iioengine agents` points them to.
  const guide = join(pkg, 'GUIDE.md')
  check(existsSync(guide), 'GUIDE.md is in the package')
  check(
    readFileSync(guide, 'utf8') === readFileSync(join(root, 'GUIDE.md'), 'utf8'),
    'the installed GUIDE.md matches the repository',
  )

  // Every TypeScript block in the guide compiles against the installed package, as in a game.
  const lines = readFileSync(guide, 'utf8').split('\n')
  const snippets = []
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] !== '```ts') continue
    const start = i + 1
    while (i + 1 < lines.length && lines[i + 1] !== '```') i++
    const name = `guide-line-${start + 1}.ts`
    writeFileSync(join(app, name), `${lines.slice(start, i + 1).join('\n')}\nexport {}\n`)
    snippets.push(name)
  }
  let guideErrors = ''
  try {
    execFileSync(
      process.execPath,
      [tsc, '--ignoreConfig', '--noEmit', '--strict', '--noUncheckedIndexedAccess', '--skipLibCheck', '--module', 'esnext', '--moduleResolution', 'bundler', '--target', 'es2022', '--lib', 'es2022,dom,dom.iterable', ...snippets],
      { cwd: app, encoding: 'utf8' },
    )
  } catch (e) {
    guideErrors = String(e.stdout || e.message)
  }
  check(snippets.length > 0 && guideErrors === '', `the guide's ${snippets.length} TypeScript blocks typecheck against the package${guideErrors ? `\n${guideErrors}` : ''}`)

  // `npx iioengine agents` runs from the installed package and points at the installed guide.
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
  const agentsOut = execFileSync(npx, ['--no-install', 'iioengine', 'agents'], { cwd: app, encoding: 'utf8' })
  const agentsMd = existsSync(join(app, 'AGENTS.md')) ? readFileSync(join(app, 'AGENTS.md'), 'utf8') : ''
  check(agentsOut.includes('AGENTS.md: created') && agentsMd.includes('node_modules/iioengine/GUIDE.md'), 'npx iioengine agents writes AGENTS.md pointing at the guide')
  check(!agentsOut.includes('is not there yet'), 'npx iioengine agents finds the installed guide')
  check(existsSync(join(app, '.claude', 'skills', 'iioengine', 'SKILL.md')), 'npx iioengine agents writes the skill')

  // `npx iioengine lint` runs from the installed package, with nothing else installed for it.
  mkdirSync(join(app, 'src', 'sim'), { recursive: true })
  mkdirSync(join(app, 'src', 'render'), { recursive: true })
  writeFileSync(join(app, 'iio.config.json'), JSON.stringify({ layers: { sim: { pure: true }, render: { imports: ['sim'] } } }))
  writeFileSync(join(app, 'src', 'sim', 'state.ts'), 'export const state = { tick: 0 }\n')
  writeFileSync(join(app, 'src', 'render', 'draw.ts'), "import { state } from '../sim/state'\nexport const shown = state.tick\n")
  let lintOut = ''
  try {
    lintOut = execFileSync(npx, ['--no-install', 'iioengine', 'lint'], { cwd: app, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (e) {
    lintOut = String(e.stdout)
  }
  // The project has no compiler of its own, so the pure layer cannot be type-checked: the linter says so.
  check(lintOut.includes('[pure/compiler]') && lintOut.includes('1 error(s)'), 'npx iioengine lint reads the layout and asks for a compiler to check the pure layer')
  writeFileSync(join(app, 'iio.config.json'), JSON.stringify({ layers: { sim: {}, render: { imports: ['sim'] } } }))
  lintOut = execFileSync(npx, ['--no-install', 'iioengine', 'lint'], { cwd: app, encoding: 'utf8' })
  check(lintOut.includes('0 error(s)'), 'npx iioengine lint passes a sound layout')
  writeFileSync(join(app, 'src', 'sim', 'bad.ts'), "import { shown } from '../render/draw'\nexport const copy = shown\n")
  let lintCode = 0
  try {
    execFileSync(npx, ['--no-install', 'iioengine', 'lint', '--json'], { cwd: app, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (e) {
    lintCode = e.status
  }
  check(lintCode === 1, 'npx iioengine lint exits 1 when a layer imports one it may not')

  // `npx iioengine init` lays out a game from the installed package. Installed the way its README
  // says, with this tarball as its iioengine, the game passes its own `npm run check`: its type
  // check, the linter, its tests and its build. That needs every package it uses in its package.json.
  execFileSync(npx, ['--no-install', 'iioengine', 'init', 'islands'], { cwd: app, encoding: 'utf8' })
  const islands = join(app, 'islands')
  check(existsSync(join(islands, 'AGENTS.md')) && existsSync(join(islands, '.gitignore')) && existsSync(join(islands, 'src', 'sim', 'step.ts')), 'npx iioengine init lays out a game')
  const islandsPackage = JSON.parse(readFileSync(join(islands, 'package.json'), 'utf8'))
  islandsPackage.dependencies.iioengine = `file:${tarball}`
  writeFileSync(join(islands, 'package.json'), JSON.stringify(islandsPackage, null, 2))
  let initCheck = ''
  let initPassed = true
  try {
    run(['install', '--no-audit', '--no-fund'], islands)
    initCheck = execFileSync(npm, ['run', 'check'], { cwd: islands, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (e) {
    initPassed = false
    initCheck = String(e.stdout) + String(e.stderr)
    console.error(initCheck)
  }
  check(initPassed && initCheck.includes('10 file(s), 0 error(s), 0 warning(s)'), 'the game init lays out installs and passes its own npm run check')
} finally {
  rmSync(work, { recursive: true, force: true })
}

if (failures) {
  console.error(`\n${failures} packaging check(s) failed`)
  process.exit(1)
}
console.log('\npackaging checks passed')
