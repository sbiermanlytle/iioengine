// `npx iioengine init [folder]`: lays out a new game with a custom game state model, from templates/game in
// the package. Plain Node, no dependencies. It only ever creates files: one that exists is never
// changed, and if any file it would write is already there it writes nothing.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TEMPLATE = join(PACKAGE, 'templates', 'game')

/** Template names written under another name: npm leaves a `.gitignore` out of a package. */
const RENAMED = { gitignore: '.gitignore' }

/** Every file of the template, as paths from it with forward slashes, sorted. */
function templateFiles(dir = '') {
  const found = []
  for (const entry of readdirSync(join(TEMPLATE, dir), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue
    const path = dir ? `${dir}/${entry.name}` : entry.name
    if (entry.isDirectory()) found.push(...templateFiles(path))
    else found.push(path)
  }
  return found
}

/** A package name made from a folder's name: lower case, with anything npm refuses turned into `-`. */
export function packageName(folder) {
  const name = folder
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[._-]+|-+$/g, '')
  return name || 'my-game'
}

/**
 * Lays the template out in `target`. Returns the exit code: 0 when the files were written (or
 * would be, on a dry run), 1 when something is in the way.
 */
export function init(target, dryRun, out = console) {
  const version = JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8')).version
  const root = resolve(target)
  if (existsSync(root) && !lstatSync(root).isDirectory()) {
    out.error(`iioengine init: ${root} is not a folder`)
    return 1
  }
  const files = templateFiles().map((from) => ({ from, to: RENAMED[from] ?? from }))
  // A project that already has a package.json keeps it; everything else must be free.
  const keepsPackage = existsSync(join(root, 'package.json'))
  const wanted = files.filter((file) => !(keepsPackage && file.to === 'package.json'))
  const taken = wanted.filter((file) => existsSync(join(root, file.to)))
  if (taken.length > 0) {
    out.error(`iioengine init: these files are already in ${root}, and init never changes a file:`)
    for (const file of taken) out.error(`  ${file.to}`)
    out.error('Nothing was written. Run it in an empty folder, or give it a new one: npx iioengine init my-game')
    return 1
  }
  for (const file of wanted) {
    let text = readFileSync(join(TEMPLATE, file.from), 'utf8')
    if (file.to === 'package.json') {
      const pkg = JSON.parse(text)
      pkg.name = packageName(basename(root))
      pkg.dependencies.iioengine = `^${version}`
      text = `${JSON.stringify(pkg, null, 2)}\n`
    }
    if (!dryRun) {
      const path = join(root, file.to)
      mkdirSync(dirname(path), { recursive: true })
      // 'wx' fails if the file appeared since the check above, so nothing is ever overwritten.
      writeFileSync(path, text, { flag: 'wx' })
    }
    out.log(`${file.to}: ${dryRun ? 'would create' : 'created'}`)
  }
  if (keepsPackage) {
    const pkg = JSON.parse(readFileSync(join(TEMPLATE, 'package.json'), 'utf8'))
    out.log('\npackage.json: left as it is. Add these to it by hand:')
    out.log(`  "scripts": ${JSON.stringify(pkg.scripts)}`)
    out.log(`  "devDependencies": ${JSON.stringify(pkg.devDependencies)}`)
    out.log(`  "dependencies": {"iioengine":"^${version}"}`)
  }
  if (dryRun) {
    out.log('\nDry run: nothing was written.')
    return 0
  }
  const there = root === resolve('.') ? '' : `cd ${target} && `
  out.log(`\nA game with a custom game state model is in ${root}. Next:`)
  out.log(`  ${there}npm install`)
  out.log('  npm run check   # type check, layer checks, tests and build')
  out.log('  npm run dev     # the game, in a browser')
  out.log('Read AGENTS.md first: it says how the code is laid out.')
  return 0
}
