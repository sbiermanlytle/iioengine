#!/usr/bin/env node
// The `iioengine` command, shipped in the npm package. Plain Node, no dependencies.
//
//   npx iioengine agents            point the game project's coding agents at GUIDE.md
//   npx iioengine agents --dry-run  print what it would change, change nothing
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
// changes nothing if they are current. Files whose markers are broken, and links leading outside the
// project, are left alone with a warning.
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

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

Points the coding agents in this game project at iioengine's guide (${GUIDE}):
adds a marked section to AGENTS.md (creating it, and CLAUDE.md with @AGENTS.md, if missing) and a
.claude/skills/iioengine/SKILL.md. Never changes text outside its own section; safe to run again.

  --dry-run   print what would change without writing anything
  --help      show this message
  --version   print the installed iioengine version`

/** Whether `path` (resolved through any links) is inside `root`, which is already a real path. */
function inside(root, path) {
  let existing = path
  while (!existsSync(existing)) existing = dirname(existing)
  const real = realpathSync(existing)
  const rest = relative(existing, path)
  const full = rest ? join(real, rest) : real
  return full === root || full.startsWith(root + sep)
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
    if (text.trim() === '') return `${body}${eol}`
    const trimmed = text.replace(/(\r?\n)*$/, '')
    return `${trimmed}${eol}${eol}${body}${eol}`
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

  /** Writes `text` to `file` (relative to the project), creating folders, unless this is a dry run. */
  function write(file, text) {
    if (dryRun) return
    const path = join(root, file)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)
  }

  /** Reads `file`, or returns null if it is missing; undefined (after a warning) if it must be left alone. */
  function read(file) {
    const path = join(root, file)
    if (!inside(root, path)) {
      report(file, 'left alone: it leads outside this project')
      problems++
      return undefined
    }
    if (!existsSync(path)) {
      // A link to nowhere is still something the user made: don't write through it.
      try {
        if (lstatSync(path).isSymbolicLink()) {
          report(file, 'left alone: it is a broken link')
          problems++
          return undefined
        }
      } catch {
        // Nothing there at all.
      }
      return null
    }
    return readFileSync(path, 'utf8')
  }

  /** Puts the section into an existing file, or creates the file with `fresh` if it is missing. */
  function ensure(file, section, fresh) {
    const text = read(file)
    if (text === undefined) return
    if (text === null) {
      write(file, fresh)
      report(file, verb('created', 'would create'))
      return
    }
    const next = withSection(text, section)
    if (next === null) {
      report(file, `left alone: its ${START} / ${END} markers are missing, repeated or out of order. Fix them and run again.`)
      problems++
    } else if (next === text) {
      report(file, 'up to date')
    } else {
      write(file, next)
      report(file, text.includes(START) ? verb('updated the iioengine section', 'would update the iioengine section') : verb('added the iioengine section', 'would add the iioengine section'))
    }
  }

  ensure('AGENTS.md', SECTION, `# Agent instructions\n\n${SECTION}\n`)

  const claude = read('CLAUDE.md')
  if (claude === null) {
    write('CLAUDE.md', '@AGENTS.md\n')
    report('CLAUDE.md', verb('created, importing AGENTS.md', 'would create, importing AGENTS.md'))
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
const unknown = [...flags].filter((f) => !['--dry-run', '--help', '-h', '--version', '-v'].includes(f))

if (flags.has('--version') || flags.has('-v')) {
  console.log(version())
} else if (flags.has('--help') || flags.has('-h') || commands.length === 0) {
  console.log(USAGE)
} else if (commands.length !== 1 || commands[0] !== 'agents' || unknown.length) {
  console.error(`iioengine: unknown ${unknown.length ? `option ${unknown[0]}` : `command ${commands.join(' ')}`}\n\n${USAGE}`)
  process.exitCode = 1
} else {
  process.exitCode = agents(process.cwd(), flags.has('--dry-run'))
}
