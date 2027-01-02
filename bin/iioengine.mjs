#!/usr/bin/env node
// The `iioengine` command, shipped in the npm package. Plain Node, no dependencies.
//
//   npx iioengine agents            point the game project's coding agents at GUIDE.md
//   npx iioengine agents --dry-run  print what it would change, change nothing
//   npx iioengine check             check the game's source against iio.config.json
//   npx iioengine check --json      the same, as JSON
//   npx iioengine init [folder]     lay out a new game with a custom game state model (./init.mjs)
//
// `check` changes nothing in the project (its one temporary file is under node_modules/.cache,
// beside the TypeScript it runs);
// the checks are in ../checks/.
//
// `agents` works in the current directory, which must be the game project (it has a package.json).
// It only ever writes AGENTS.md, CLAUDE.md and .claude/skills/iioengine/SKILL.md there:
//
// - AGENTS.md: adds a short section between `<!-- iioengine:start -->` and `<!-- iioengine:end -->`
//   saying to read node_modules/iioengine/GUIDE.md, creating the file if there is none.
// - CLAUDE.md: created containing `@AGENTS.md` if there is none. An existing one that does not
//   import AGENTS.md gets the same marked section, so Claude Code sees it too.
// - .claude/skills/iioengine/SKILL.md: a thin skill pointing at the same guide.
//
// Text outside the markers is never changed. Running it again updates the marked sections and
// changes nothing if they are current. Files whose markers are broken, symbolic links that lead
// outside the project or nowhere, and files with hard links (another name for the same file, maybe
// outside the project) are left alone with a warning.
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runCheckCommand } from '../checks/index.mjs'
import { init } from './init.mjs'

const START = '<!-- iioengine:start -->'
const END = '<!-- iioengine:end -->'
const GUIDE = 'node_modules/iioengine/GUIDE.md'

const SECTION = `${START}
## iio Engine

This game is built with iio Engine (the \`iioengine\` npm package). Before writing or changing
game code, read \`${GUIDE}\`: the mental model, a recipe for each kind
of game and the mistakes to avoid, for the installed version. Look up exact options in
\`node_modules/iioengine/dist/index.d.ts\` (and \`dist/box2d/index.d.ts\` for physics) instead of
guessing.
${END}`

const SKILL_HEAD = `---
name: iioengine
description: Use when writing or changing game code that uses iio Engine (the iioengine package) - entities, sprites, projections, collisions, input, physics.
---
`

const SKILL_SECTION = `${START}
Read \`${GUIDE}\` before writing game code, and follow it. It matches
the installed version of iioengine. Exact options and their units are in
\`node_modules/iioengine/dist/index.d.ts\` and \`node_modules/iioengine/dist/box2d/index.d.ts\`.
${END}`

const USAGE = `Usage: npx iioengine agents [--dry-run]
       npx iioengine check [--json]
       npx iioengine init [folder] [--dry-run]

agents  Points the coding agents in this game project at iioengine's guide (${GUIDE}):
        adds a marked section to AGENTS.md (creating it, and CLAUDE.md with @AGENTS.md, if missing)
        and a .claude/skills/iioengine/SKILL.md. Never changes text outside its own section; safe
        to run again.
check   Checks the game's source against iio.config.json: which folder imports which, the kinds
        of file, file sizes, that the pure layers need no browser, clock or chance, and that \`!\`
        is used only as list[i]!. Exits 1 when a rule is broken.

init    Lays out a new game with a custom game state model in the folder (this one when none is given):
        layers with an iio.config.json, a small game that runs, its tests, AGENTS.md and
        docs/architecture/. Only creates files; if one is in the way it writes nothing.

  --dry-run   agents, init: print what would change without writing anything
  --json      check: print the result as JSON, each finding with its rule, reason and fix
  --help      show this message
  --version   print the installed iioengine version`

/** Whether `path` (resolved through any links) is inside `root`, which is already a real path. */
const inside = (root, path) => path === root || path.startsWith(root + sep)

/**
 * Why `file` (relative to `root`, a real path) must be left alone, or null if it is safe to read and
 * write. Follows the path one name at a time, so a symbolic link anywhere along it (a linked
 * `.claude` folder, say) is caught, whether it leads outside the project or nowhere. An existing file
 * with more than one hard link is refused too: writing it would change the other names as well.
 */
function hazard(root, file) {
  const parts = file.split('/')
  let at = root
  for (const [i, part] of parts.entries()) {
    at = join(at, part)
    let stat
    try {
      stat = lstatSync(at)
    } catch {
      return null // Nothing here, so nothing below it either: it will be created inside the project.
    }
    if (stat.isSymbolicLink()) {
      try {
        at = realpathSync(at)
      } catch {
        return 'it is a broken link'
      }
      if (!inside(root, at)) return 'it leads outside this project'
      stat = lstatSync(at)
    }
    if (i === parts.length - 1 && stat.isFile() && stat.nlink > 1) {
      return 'it has other hard links, which would change too'
    }
  }
  return null
}

/** The text with the marked section put in, or null when its markers are broken. */
function withSection(text, section) {
  const start = text.indexOf(START)
  const end = text.indexOf(END)
  const starts = text.split(START).length - 1
  const ends = text.split(END).length - 1
  if (starts === 0 && ends === 0) {
    const eol = text.includes('\r\n') ? '\r\n' : '\n'
    const body = section.replaceAll('\n', eol)
    if (text === '') return `${body}${eol}`
    // Existing text stays exactly as it is: only line breaks are added, for a blank line before the section.
    let gap = text.endsWith('\n') ? '' : eol
    if (!/\n\s*\n$/.test(text + gap) && text.trim() !== '') gap += eol
    return `${text}${gap}${body}${eol}`
  }
  if (starts !== 1 || ends !== 1 || end < start) return null
  const eol = text.slice(start, end).includes('\r\n') ? '\r\n' : '\n'
  return text.slice(0, start) + section.replaceAll('\n', eol) + text.slice(end + END.length)
}

/** Whether a CLAUDE.md already pulls in AGENTS.md. */
const importsAgents = (text) => /^\s*@(\.\/)?AGENTS\.md\s*$/m.test(text)

function agents(cwd, dryRun) {
  const root = realpathSync(cwd)
  if (!existsSync(join(root, 'package.json'))) {
    console.error(`iioengine agents: no package.json in ${root}. Run it in your game project's root folder.`)
    return 1
  }
  const verb = (done, would) => (dryRun ? would : done)
  let problems = 0
  const report = (file, message) => console.log(`${file}: ${message}`)

  /**
   * Writes `text` to `file` (relative to the project), creating folders, unless this is a dry run.
   * Returns false, after reporting why, if it could not.
   */
  function write(file, text) {
    if (dryRun) return true
    const path = join(root, file)
    try {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, text)
      return true
    } catch (e) {
      report(file, `not written: ${e instanceof Error ? e.message : String(e)}`)
      problems++
      return false
    }
  }

  /** Reads `file`, or returns null if it is missing; undefined (after a warning) if it must be left alone. */
  function read(file) {
    const why = hazard(root, file)
    if (why) {
      report(file, `left alone: ${why}`)
      problems++
      return undefined
    }
    const path = join(root, file)
    return existsSync(path) ? readFileSync(path, 'utf8') : null
  }

  /** Puts the section into an existing file, or creates the file with `fresh` if it is missing. */
  function ensure(file, section, fresh) {
    const text = read(file)
    if (text === undefined) return
    if (text === null) {
      if (write(file, fresh)) report(file, verb('created', 'would create'))
      return
    }
    const next = withSection(text, section)
    if (next === null) {
      report(file, `left alone: its ${START} / ${END} markers are missing, repeated or out of order. Fix them and run again.`)
      problems++
    } else if (next === text) {
      report(file, 'up to date')
    } else if (write(file, next)) {
      report(file, text.includes(START) ? verb('updated the iioengine section', 'would update the iioengine section') : verb('added the iioengine section', 'would add the iioengine section'))
    }
  }

  ensure('AGENTS.md', SECTION, `# Agent instructions\n\n${SECTION}\n`)

  const claude = read('CLAUDE.md')
  if (claude === null) {
    if (write('CLAUDE.md', '@AGENTS.md\n')) report('CLAUDE.md', verb('created, importing AGENTS.md', 'would create, importing AGENTS.md'))
  } else if (claude !== undefined) {
    if (importsAgents(claude) && !claude.includes(START)) report('CLAUDE.md', 'up to date (imports AGENTS.md)')
    else ensure('CLAUDE.md', SECTION, '')
  }

  ensure('.claude/skills/iioengine/SKILL.md', SKILL_SECTION, `${SKILL_HEAD}\n${SKILL_SECTION}\n`)

  if (!existsSync(join(root, GUIDE))) {
    console.log(`\nNote: ${GUIDE} is not there yet. Install iioengine in this project: npm install iioengine`)
  }
  if (dryRun) console.log('\nDry run: nothing was written.')
  return problems ? 1 : 0
}

function version() {
  const pkg = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8'))
  return pkg.version
}

const args = process.argv.slice(2)
const flags = new Set(args.filter((a) => a.startsWith('-')))
const commands = args.filter((a) => !a.startsWith('-'))
// `init` takes the folder to write to as a second word; no other command takes one.
const command = commands.length === 1 || (commands.length === 2 && commands[0] === 'init') ? commands[0] : undefined
/** The options each command takes, besides --help and --version. */
const OPTIONS = { agents: ['--dry-run'], check: ['--json'], init: ['--dry-run'] }
const allowed = ['--help', '-h', '--version', '-v', ...(OPTIONS[command] ?? [])]
const unknown = [...flags].filter((f) => !allowed.includes(f))

if (flags.has('--version') || flags.has('-v')) {
  console.log(version())
} else if (flags.has('--help') || flags.has('-h') || commands.length === 0) {
  console.log(USAGE)
} else if (!(command in OPTIONS) || unknown.length) {
  console.error(`iioengine: unknown ${unknown.length ? `option ${unknown[0]}` : `command ${commands.join(' ')}`}\n\n${USAGE}`)
  process.exitCode = 1
} else if (command === 'check') {
  process.exitCode = runCheckCommand([...flags], process.cwd())
} else if (command === 'init') {
  process.exitCode = init(commands[1] ?? '.', flags.has('--dry-run'))
} else {
  process.exitCode = agents(process.cwd(), flags.has('--dry-run'))
}
