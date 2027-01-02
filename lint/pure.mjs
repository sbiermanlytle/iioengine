// The purity rules of `npx iioengine lint`, for the layers marked `pure` in iio.config.json.
//
// Two rules together hold a pure layer to running anywhere and giving the same result:
//
// - `browserFindings` type-checks the pure layers with the game's own compiler, but with only the
//   language's library and no ambient types. A name such as `document`, `Image`, `setTimeout` or
//   `performance` does not exist there, however it is reached.
// - `nameFindings` refuses, by name, what is part of the language itself: the clock, unseeded
//   chance, formatting by the machine's language, and the ways of reaching those without naming
//   them.
//
// Test files (`*.test.ts`) are left out of both: they may use the test runner and the clock.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, parse, relative, resolve, sep } from 'node:path'
import { mayHoldJsx, readsImports } from './layers.mjs'
import { importsOf, isMethod, openedBy, startsMember, tokens } from './scan.mjs'

/** What each rule is for and the plain way to satisfy it, by rule id. */
export const RULES = {
  'pure/browser': {
    why: 'A pure layer runs with no browser, so the simulation runs in tests, on a server and in a worker.',
    fix: 'Move the code that needs the page to a layer that is not pure, and pass the pure layer plain values.',
  },
  'pure/library': {
    why: 'A library beyond the language\'s own makes names of the browser or of Node exist in the pure layers.',
    fix: 'Remove the `/// <reference>`, or the import of the package that asks for it or declares them.',
  },
  'pure/engine': {
    why: 'Of iio Engine, only `iioengine/kernel` runs with no browser and reads no clock.',
    fix: 'Import it from `iioengine/kernel`, which has the maths, the clock, the projections and the collision tests; move code that needs the rest to a layer that is not pure.',
  },
  'pure/declare': {
    why: '`declare` tells the compiler that a value exists and adds none, so a name the pure layers may not use passes the check and fails when the code runs.',
    fix: 'Remove the `declare` and take the value as a parameter from a layer that is not pure.',
  },
  'pure/reference': {
    why: 'A `/// <reference>` brings in names the pure layers may not use, whatever the compiler options say.',
    fix: 'Remove the directive.',
  },
  'pure/unchecked': {
    why: 'The comment hides the compiler\'s errors, and with them any name of the browser.',
    fix: 'Remove the comment and give the code the types it needs.',
  },
  'pure/compiler': {
    why: 'The pure layers are checked with the game\'s own TypeScript compiler.',
    fix: 'Install TypeScript in the game: npm install --save-dev typescript.',
  },
  'pure/clock': {
    why: 'A pure layer gives the same result on every run; time there is a count of ticks.',
    fix: 'Take the tick number, or pass the time in as a value from a layer that is not pure.',
  },
  'pure/chance': {
    why: 'A pure layer gives the same result on every run; unseeded chance cannot be replayed.',
    fix: 'Use a seeded generator kept in the game\'s state. `Math` is written only as `Math.name`, so the linter can see what is read from it.',
  },
  'pure/locale': {
    why: 'The result would depend on the language and time zone of the machine.',
    fix: 'Format in a layer that is not pure, or compare and format without the locale.',
  },
  'pure/reach': {
    why: 'This reaches any name by a route the linter cannot follow, the clock and the page included.',
    fix: 'Name what is used directly.',
  },
}

/** A finding of `rule` at `file`. */
function finding(rule, file, message, line) {
  return { rule, severity: 'error', file, ...(line === undefined ? {} : { line }), message, ...RULES[rule] }
}

/** File names of the parts of the language's library: the language, and nothing of a browser or a host. */
const LANGUAGE_LIBRARY = /^lib\.(es\d+|esnext|es\d+\.[a-z.\d]+|esnext\.[a-z.\d]+|decorators|decorators\.legacy)\.d\.ts$/
const TEST_FILE = /\.test\.[^.]+$/

/** Whether `path` is a source file the purity rules read. */
export const isPureSource = (path) => readsImports(path) && !/\.css$|\.d\.[cm]?ts$/.test(path) && !TEST_FILE.test(path)

/** Names of the language that a pure layer does not write, by rule. */
const REFUSED_NAMES = {
  Date: ['pure/clock', '`Date` reads the clock'],
  Intl: ['pure/locale', '`Intl` reads the machine\'s language and time zone'],
  Reflect: ['pure/reach', '`Reflect` reads any member by a name put together when the code runs'],
  Function: ['pure/reach', '`Function` builds code from text'],
  eval: ['pure/reach', '`eval` builds code from text'],
  globalThis: ['pure/reach', '`globalThis` reaches every global'],
}
/** Member names a pure layer does not write, wherever they appear: as a member, taken apart, or as text. */
const LOCALE_MEMBER = /^(toLocale[A-Za-z]*|localeCompare)$/
const DESCRIPTOR_MEMBER = /^getOwnPropertyDescriptors?$/

const is = (token, kind, text) => token !== undefined && token.kind === kind && token.text === text

/**
 * Whether the word at `i` is the name of a property, a field or a method: `{ Date: 1 }`, `readonly
 * Date?: number` or `Date() {}`. In `x ? Date : y` and `x ? new Date : y` it is a value.
 */
function isKey(list, i) {
  // `#Date` is a name of the class's own.
  if (is(list[i - 1], 'punct', '#')) return true
  if (is(list[i + 1], 'punct', '(')) return isMethod(list, i)
  const optional = is(list[i + 1], 'punct', '?') ? 1 : 0
  return is(list[i + 1 + optional], 'punct', ':') && !is(list[i - 1], 'punct', '*') && startsMember(list, i)
}

/**
 * Findings for the names of the language a pure file may not use. `path` is a `.ts` file in a pure
 * layer. A name is read where it is written: `o.Date` and `{ Date: 1 }` are a property's name and
 * pass; a local variable that happens to be called `Date` is refused.
 */
export function nameFindings(path, source) {
  const list = tokens(source, undefined, mayHoldJsx(path))
  const out = []
  for (let i = 0; i < list.length; i++) {
    const token = list[i]
    const prev = list[i - 1]
    const next = list[i + 1]
    if (token.kind === 'string' || (token.kind === 'template' && token.plain)) {
      // A member is read by a key, so the names are refused as text too.
      if (LOCALE_MEMBER.test(token.text)) out.push(finding('pure/locale', path, `"${token.text}" names a method that formats by the machine's language`, token.line))
      else if (DESCRIPTOR_MEMBER.test(token.text) || token.text === 'constructor') out.push(finding('pure/reach', path, `"${token.text}" names a member that hands over others`, token.line))
      continue
    }
    if (token.kind !== 'word') continue
    const member = is(prev, 'punct', '.')
    const key = isKey(list, i)
    if (LOCALE_MEMBER.test(token.text)) {
      out.push(finding('pure/locale', path, `\`${token.text}\` formats by the machine's language`, token.line))
    } else if (DESCRIPTOR_MEMBER.test(token.text)) {
      out.push(finding('pure/reach', path, `\`${token.text}\` hands over any member`, token.line))
    } else if (token.text === 'constructor') {
      // A class declares `constructor(`; read as a member or taken apart, as in `{ constructor }` or
      // `{ constructor: a }`, it reaches `Date` and `Function`.
      const apart = is(next, 'punct', ':') || ([',', '}', '='].includes(next?.text) && (is(prev, 'punct', '{') || is(prev, 'punct', ',')) && is(list[openedBy(list, i)], 'punct', '{'))
      if (member || apart) out.push(finding('pure/reach', path, '`constructor` reaches `Date` and `Function` without naming them', token.line))
    } else if (member || key) {
      continue
    } else if (token.text === 'Math') {
      const name = list[i + 2]
      if (!is(next, 'punct', '.') || name?.kind !== 'word') {
        out.push(finding('pure/chance', path, '`Math` is given another name, passed along or indexed', token.line))
      } else if (name.text === 'random') {
        out.push(finding('pure/chance', path, '`Math.random()` is unseeded chance', token.line))
      }
    } else if (Object.hasOwn(REFUSED_NAMES, token.text)) {
      const [rule, message] = REFUSED_NAMES[token.text]
      out.push(finding(rule, path, message, token.line))
    }
  }
  return out
}

/** Findings for `/// <reference>` directives in a pure file. */
export function referenceFindings(path, source) {
  const out = []
  tokens(source, (text, line) => {
    if (/^\/\/\/\s*<reference\b/.test(text)) out.push(finding('pure/reference', path, 'a /// <reference> directive', line))
  }, mayHoldJsx(path))
  return out
}

/**
 * Findings for the comments that stop the compiler's errors in a pure file, `@ts-nocheck`,
 * `@ts-ignore` and `@ts-expect-error`. The compiler reads one at the start of a line of a comment.
 */
export function uncheckedFindings(path, source) {
  const out = []
  tokens(source, (text, line) => {
    for (const [at, row] of text.split('\n').entries()) {
      const name = /^[\s/*]*@(ts-nocheck|ts-ignore|ts-expect-error)\b/.exec(row)?.[1]
      if (name) out.push(finding('pure/unchecked', path, `\`@${name}\` hides the compiler's errors`, line + at))
    }
  }, mayHoldJsx(path))
  return out
}

/** A path to a stylesheet, in any of the languages a build turns into CSS. */
const STYLESHEET = /\.(css|pcss|postcss|scss|sass|less|styl|stylus)(\?.*)?$/

/**
 * Findings for stylesheets a pure file imports. The compiler takes one that has its types beside it
 * (`a.css.d.ts`), and only a browser's build can load it.
 */
export function stylesheetFindings(path, source) {
  return importsOf(source, mayHoldJsx(path))
    .filter((item) => item.kind === 'exact' && STYLESHEET.test(item.specifier))
    .map((item) => finding('pure/browser', path, `imports "${item.specifier}", a stylesheet`, item.line))
}

/**
 * Findings for the parts of iio Engine a pure file may not import: all but `iioengine/kernel`. The
 * compiler sees them only when it checks the types of packages, which `skipLibCheck` turns off.
 */
export function engineFindings(path, source) {
  return importsOf(source, mayHoldJsx(path))
    .filter((item) => item.kind === 'exact' && /^iioengine(\/|$)/.test(item.specifier) && item.specifier !== 'iioengine/kernel')
    .map((item) => finding('pure/engine', path, `imports "${item.specifier}"`, item.line))
}

/**
 * Findings for values a pure file says exist: `declare const document`, or a value in `declare
 * global` or `declare namespace`. Types alone pass, and so does a `unique symbol`, which is a type's
 * mark and never read.
 */
export function declareFindings(path, source) {
  const list = tokens(source, undefined, mayHoldJsx(path))
  const starts = (i) => {
    const prev = list[i - 1]
    return !prev || prev.line < list[i].line || ';{}'.includes(prev.text) || ['declare', 'export', 'abstract'].includes(prev.text)
  }
  /**
   * The token that names the value declared by the declaration at `i`: `a` of `const a`, `const { a }`
   * or `const mark: unique symbol, a: number`. Undefined when it declares none, as where `const` is the
   * name of a member.
   */
  const valueAt = (i) => {
    if (list[i]?.kind !== 'word' || !VALUE_DECLARATION.has(list[i].text) || !starts(i)) return undefined
    let k = i + 1
    // `const enum A` is named after both words.
    if (is(list[k], 'word', 'enum')) k++
    while (is(list[k + 1], 'punct', ':') && is(list[k + 2], 'word', 'unique') && is(list[k + 3], 'word', 'symbol')) {
      if (!is(list[k + 4], 'punct', ',')) return undefined
      k += 5
    }
    if (is(list[k], 'punct', '{') || is(list[k], 'punct', '[')) return list.slice(k).find((token) => token.kind === 'word')
    return list[k]?.kind === 'word' ? list[k] : undefined
  }
  const out = []
  for (let i = 0; i < list.length; i++) {
    if (!is(list[i], 'word', 'declare') || !starts(i)) continue
    const at = is(list[i + 1], 'word', 'abstract') ? i + 2 : i + 1
    let found = valueAt(at)
    const block = is(list[at], 'word', 'global') || (['namespace', 'module'].includes(list[at]?.text) && list[at + 1]?.kind === 'word')
    if (block) {
      let depth = 0
      for (let k = at + 1; k < list.length && !found; k++) {
        if (is(list[k], 'punct', '{')) depth++
        else if (is(list[k], 'punct', '}')) {
          if (--depth === 0) break
        } else if (depth > 0) found = valueAt(k)
      }
    }
    if (found) out.push(finding('pure/declare', path, `\`${found.text}\` is declared, and nothing here gives it a value`, found.line))
  }
  return out
}

/**
 * The path of the game's TypeScript compiler, or null when it is not installed. Looked for in
 * `dir` and then in each folder above it, as Node finds a package, so a game inside a larger
 * repository uses that repository's compiler.
 */
export function findCompiler(dir) {
  let at = resolve(dir)
  for (;;) {
    const tsc = join(at, 'node_modules', 'typescript', 'bin', 'tsc')
    if (existsSync(tsc)) return tsc
    const up = dirname(at)
    if (up === at) return null
    at = up
  }
}

/** Words that declare a value, not only a type. */
const VALUE_DECLARATION = new Set(['var', 'let', 'const', 'function', 'class', 'enum'])

/**
 * Whether a declaration file gives every file a value to use by name with no import: a `declare
 * var` in a file that is no module, or one inside `declare global`. Types alone do not count: a
 * type does nothing when the code runs. `isModule` says the file is a module whatever it holds, and
 * `jsx` that it may hold JSX.
 */
export function declaresGlobals(source, { isModule = false, jsx = false } = {}) {
  const list = tokens(source, undefined, jsx)
  let depth = 0
  const starts = (i) => {
    const prev = list[i - 1]
    return !prev || prev.line < list[i].line || ';{}'.includes(prev.text) || prev.text === 'declare' || prev.text === 'export' || prev.text === 'abstract'
  }
  let atTop = false
  let inGlobal = false
  /** For each `{` open here, whether what is straight inside it is declared globally, and by what. */
  const scopes = []
  for (let i = 0; i < list.length; i++) {
    const { kind, text } = list[i]
    if (is(list[i], 'punct', '{')) {
      const scope = scopes[depth - 1] ?? (depth === 0 ? 'top' : null)
      const prev = list[i - 1]
      let inside = null
      if (is(prev, 'word', 'global') && starts(i - 1)) inside = 'global'
      else {
        // `namespace A.B {` is declared where it stands.
        let word = i - 1
        while (word > 0 && (is(list[word], 'punct', '.') || is(list[word - 1], 'punct', '.'))) word--
        if (is(list[word - 1], 'word', 'namespace')) inside = scope
      }
      scopes[depth++] = inside
    } else if (is(list[i], 'punct', '}')) {
      depth = Math.max(0, depth - 1)
    } else if (kind === 'word' && starts(i)) {
      if (depth === 0 && (text === 'export' || (text === 'import' && !is(list[i + 1], 'punct', '(')))) isModule = true
      if (!VALUE_DECLARATION.has(text)) continue
      const scope = depth === 0 ? 'top' : scopes[depth - 1]
      if (scope === 'global') inGlobal = true
      else if (scope === 'top') atTop = true
    }
  }
  return inGlobal || (atTop && !isModule)
}

/** What `tsc --showConfig` says of the config at `path`, or null when it cannot be read. */
function resolvedConfig(tsc, path) {
  const run = spawnSync(process.execPath, [tsc, '--showConfig', '-p', path], { cwd: dirname(path), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  try {
    return JSON.parse(run.stdout)
  } catch {
    return null
  }
}

/** The configs that the one at `path` leads to through `references`, itself first, each with the files it holds. */
function projectsFrom(tsc, path, seen = new Set()) {
  if (seen.has(path) || !existsSync(path)) return []
  seen.add(path)
  const config = resolvedConfig(tsc, path)
  const held = new Set((config?.files ?? []).map((file) => resolve(dirname(path), file)))
  const next = (config?.references ?? []).flatMap((reference) => {
    const to = resolve(dirname(path), reference.path)
    return projectsFrom(tsc, existsSync(to) && statSync(to).isDirectory() ? join(to, 'tsconfig.json') : to, seen)
  })
  return [{ path, held }, ...next]
}

/**
 * `files` (full paths) by the config whose options the game compiles them with, as `{ base, files }`;
 * `base` is null when the game has none. It is the game's tsconfig.json or, when that points at other
 * projects as Vite lays one out, the one of those that holds the file: of several, the one that
 * holds the most of `files`. A file that none holds goes with the most.
 */
function groupsOf(tsc, root, files) {
  const base = join(root, 'tsconfig.json')
  if (!existsSync(base)) return [{ base: null, files }]
  if (!readFileSync(base, 'utf8').includes('"references"')) return [{ base, files }]
  const projects = projectsFrom(tsc, base).map((project) => ({ ...project, count: files.filter((file) => project.held.has(file)).length }))
  projects.sort((a, b) => b.count - a.count)
  const groups = new Map()
  for (const file of files) {
    const { path } = projects.find((project) => project.held.has(file)) ?? projects[0]
    groups.set(path, [...(groups.get(path) ?? []), file])
  }
  return [...groups].map(([path, held]) => ({ base: path, files: held }))
}

/** Options of the game's own that stop the check, or cannot stand beside the ones it sets. */
function overrides(tsc, root) {
  let version = ''
  try {
    version = JSON.parse(readFileSync(join(dirname(dirname(tsc)), 'package.json'), 'utf8')).version
  } catch {
    // A compiler installed half-way: running it says so.
  }
  const [major = 0, minor = 0] = String(version).split('.').map(Number)
  const since = (a, b) => major > a || (major === a && minor >= b)
  return {
    noEmit: true,
    incremental: false,
    composite: false,
    tsBuildInfoFile: null,
    declaration: false,
    declarationMap: false,
    declarationDir: null,
    // A project's own folder would leave out what it imports of another's. Nothing is written, so any will do.
    rootDir: parse(root).root,
    emitDeclarationOnly: false,
    // A source file with no import or export keeps its names to itself, as it does when it runs.
    ...(since(4, 7) ? { moduleDetection: 'force' } : {}),
    // An older compiler refuses an option it does not know.
    ...(since(5, 5) ? { isolatedDeclarations: false } : {}),
    // `import './a.css'` names a file that only a browser's build can load.
    ...(since(5, 6) ? { noCheck: false, noUncheckedSideEffectImports: true } : {}),
  }
}

/**
 * Type errors in `files` (paths from `dir`, in pure layers), and in what they import, when there
 * is no browser: the game's compiler options, but only the language's library and no ambient
 * types. Runs the game's own `tsc`, so it works with whatever version the game uses; once for each
 * of the game's projects that holds some of them.
 */
export function browserFindings(dir, files, config) {
  if (files.length === 0) return []
  const tsc = findCompiler(dir)
  if (!tsc) return [finding('pure/compiler', 'package.json', 'TypeScript is not installed here, so the pure layers were not type-checked')]
  const root = resolve(dir)
  // Beside the compiler that will read it, so a game with no node_modules of its own gets none.
  const work = join(dirname(dirname(dirname(tsc))), '.cache', 'iioengine')
  const groups = groupsOf(tsc, root, files.map((file) => join(root, file)))
  const out = new Map()
  for (const group of groups) {
    // A file another project holds is read here when one of these imports it, and checked there.
    const elsewhere = new Set(groups.filter((other) => other !== group).flatMap((other) => other.files.map((file) => relative(root, file).split(sep).join('/'))))
    for (const item of projectFindings(tsc, root, work, group, config)) {
      // A package read for two projects is said once.
      if (!elsewhere.has(item.file)) out.set(`${item.rule} ${item.file} ${item.line} ${item.message}`, item)
    }
  }
  return [...out.values()]
}

/** The findings of one run of the compiler, over the files of one of `groupsOf`. */
function projectFindings(tsc, root, work, { base, files }, config) {
  const project = join(work, `tsconfig.pure.${process.pid}.json`)
  // The compiler passes over JavaScript unless it is asked to check it.
  const script = files.some((file) => /\.([cm]?js|jsx)$/.test(file)) ? { allowJs: true, checkJs: true, noImplicitAny: false } : {}
  mkdirSync(work, { recursive: true })
  writeFileSync(
    project,
    JSON.stringify({
      ...(base ? { extends: base } : {}),
      compilerOptions: { ...overrides(tsc, root), lib: [config.pureLib], types: [], ...script },
      include: [],
      files,
    }),
  )
  let run
  try {
    run = spawnSync(process.execPath, [tsc, '-p', project, '--pretty', 'false', '--listFiles'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  } finally {
    rmSync(project, { force: true })
  }
  if (run.error) return [finding('pure/compiler', 'package.json', `the compiler could not be run: ${run.error.message}`)]
  /** A path the compiler printed, as a path from the project with forward slashes. */
  const local = (path) => relative(root, resolve(root, path)).split(sep).join('/')
  const out = []
  let read = 0
  const leaking = new Set()
  for (const text of `${run.stdout}\n${run.stderr}`.split('\n')) {
    const line = text.trim()
    if (line === '') continue
    const diagnostic = /^(.+?)\((\d+),\d+\): error TS\d+: (.*)$/.exec(line)
    if (diagnostic) {
      out.push(finding('pure/browser', local(diagnostic[1]), diagnostic[3], Number(diagnostic[2])))
    } else if (/^error TS\d+: /.test(line)) {
      out.push(finding('pure/browser', 'tsconfig.json', line.replace(/^error TS\d+: /, '')))
    } else if (/\.d\.[cm]?ts$/.test(line) && /^lib\..*\.d\.ts$/.test(basename(line))) {
      // A `/// <reference lib="dom" />`, in these files or in a package they import, loads the
      // browser's library whatever the options say.
      if (!LANGUAGE_LIBRARY.test(basename(line))) out.push(finding('pure/library', 'tsconfig.json', `${basename(line)} is loaded: something reached from the pure layers asks for a library beyond the language's own`))
    } else if (/\.([cm]?[jt]s|[jt]sx)$/.test(line)) {
      read++
      const path = local(line)
      // A package's types may declare what its host has, `process` or `Bun`, for every file. They are
      // in its `.d.ts` files or, when it ships its source, in the `.ts` files outside the game's own.
      const isSource = !/\.d\.[cm]?ts$/.test(path)
      if (isSource && (!/\.([cm]?ts|tsx)$/.test(path) || path.startsWith(`${config.root}/`))) continue
      const owner = /^(?:.*\/)?node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(path)?.[1] ?? path
      if (leaking.has(owner) || !declaresGlobals(readFileSync(resolve(root, line), 'utf8'), { isModule: isSource, jsx: mayHoldJsx(path) })) continue
      leaking.add(owner)
      out.push(finding('pure/library', 'tsconfig.json', `${owner} is loaded: something reached from the pure layers brings in its types, which declare names beyond the language's own`))
    }
  }
  // No file listed and no error means the compiler did not do the work: say so instead of passing.
  if (read === 0 && out.length === 0) out.push(finding('pure/compiler', 'package.json', `the compiler read no files (exit ${run.status}): ${`${run.stdout}${run.stderr}`.trim().slice(0, 300)}`))
  return out
}
