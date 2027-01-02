// The layer, file-kind and size rules of `npx iioengine lint`. Each function takes a file's path
// (with forward slashes, from the project's root) and its text, and returns findings.
//
// The rules read the plain ways of importing and refuse the rest. What they leave unread on
// purpose is listed in docs/architecture/linter.md.
import { posix } from 'node:path'
import { cssImportsOf, importsOf, LINE_END } from './scan.mjs'

/** A file whose imports the linter reads as code. */
const CODE_FILE = /\.([cm]?[jt]s|[jt]sx)$/
/** The endings an import may put on a module's name, such as ".js" for a .ts file. */
const MODULE_EXTENSION = CODE_FILE
/** A file that may hold JSX. */
export const mayHoldJsx = (path) => /\.[jt]sx$/.test(path)
/** What follows a path to say how it is loaded, as in "./draw.ts?raw". */
const QUERY = /[?#].*$/
/** A test file: what the test runner runs, and what the game never loads. */
const TEST_FILE = /\.test(\.[cm]?[jt]sx?)?$/

/** What each rule is for and the plain way to satisfy it, by rule id. */
export const RULES = {
  'layers/import': {
    why: 'A folder imports only from the layers its row allows, so the pure layers never come to depend on drawing, input or the page.',
    fix: 'Move the code to a layer both can import, pass the value in, or add the layer to "imports" in iio.config.json if the design allows it.',
  },
  'layers/unknown': {
    why: 'Every top-level folder of the source is a layer with a row, so nothing sits outside the rule.',
    fix: 'Add the folder to "layers" in iio.config.json, or move the file into a layer that is listed.',
  },
  'layers/root-file': {
    why: 'Files directly in the source folder wire the layers together and may import anything, so a layer importing one would import everything.',
    fix: 'Move what is needed into a layer.',
  },
  'layers/outside': {
    why: 'The linter reads only the source folder, so code outside it could import any layer and hand it on.',
    fix: 'Move the code into a layer, or name the file in the layer\'s "files" in iio.config.json.',
  },
  'layers/unreadable': {
    why: 'An import worked out when the code runs can lead to any folder, so the linter cannot say which layer it reaches.',
    fix: 'Name the module in a plain string.',
  },
  'layers/glob': {
    why: 'import.meta.glob imports whatever files match when the game is built, so the linter cannot say which folders or tests it takes in.',
    fix: 'Import each module by name.',
  },
  'layers/test-import': {
    why: 'A test file may use the test runner, the clock and chance; the game importing one would bring all of that in.',
    fix: 'Move the shared code out of the test file into a module both import.',
  },
  'files/kind': {
    why: 'The linter reads the kinds of file the config lists; code in a file with another ending would be built into the game unchecked.',
    fix: 'Give the file one of the listed endings, or add its ending to "kinds" in iio.config.json. Imports are read in TypeScript, JavaScript and CSS files; of any other kind only the length is.',
  },
  'sizes/max': {
    why: 'A file an agent cannot read whole is changed with part of it unseen.',
    fix: 'Find the second job the file has taken on and move that out. Do not split by line count.',
  },
  'sizes/warn': {
    why: 'A file an agent cannot read whole is changed with part of it unseen.',
    fix: 'Split it by job before it reaches the limit.',
  },
}

/** A finding of `rule` at `file` (and `line`, when one is known). */
function finding(rule, file, message, line) {
  return { rule, severity: rule === 'sizes/warn' ? 'warning' : 'error', file, ...(line === undefined ? {} : { line }), message, ...RULES[rule] }
}

/** The layer of `config` a path is in: the top-level folder of the root, or null for a file directly in the root or outside it. */
export function layerOf(path, config) {
  const normal = posix.normalize(path)
  if (!normal.startsWith(`${config.root}/`)) return null
  const parts = normal.slice(config.root.length + 1).split('/')
  return parts.length > 1 ? (parts[0] ?? null) : null
}

/** Whether the linter reads the imports of the file at `path`: TypeScript, JavaScript and CSS. */
export const readsImports = (path) => CODE_FILE.test(path) || path.endsWith('.css')

/** A finding for a file in a top-level folder that is not a layer, or null. */
export function layerFinding(path, config) {
  const layer = layerOf(path, config)
  return layer === null || config.layers[layer] ? null : finding('layers/unknown', path, `folder "${layer}" is not a layer in iio.config.json`)
}

/**
 * Findings for one file's imports under the layer rule. `path` is a file under the root that
 * `readsImports`. `files` are the paths of every file under the root: with them, `"../sim"` is
 * told from a file `sim.ts` beside the folder, which a bundler takes first.
 */
export function importFindings(path, source, config, files = []) {
  const layer = layerOf(path, config)
  const css = path.endsWith('.css')
  const imports = css ? cssImportsOf(source) : importsOf(source, mayHoldJsx(path))
  const out = []
  for (const item of imports) {
    if (item.kind === 'glob') out.push(finding('layers/glob', path, 'import.meta.glob is not used in the source', item.line))
    if (item.kind === 'unreadable') out.push(finding('layers/unreadable', path, `imports ${item.specifier}, which cannot be read`, item.line))
  }
  if (!css && !TEST_FILE.test(path)) {
    for (const item of imports) {
      // A query, as in "./clock.test?raw", still loads the file.
      if (item.kind === 'exact' && TEST_FILE.test(item.specifier.replace(QUERY, ''))) {
        out.push(finding('layers/test-import', path, `imports "${item.specifier}", a test file; only tests import tests`, item.line))
      }
    }
  }
  // A file directly in the root may import from any layer, but still names what it imports.
  if (layer === null) return out
  const row = config.layers[layer]
  if (!row) return out
  // The files named are code; a stylesheet beside one, reached as "../render/pick", is not it.
  const allowedFiles = css ? [] : row.files
  for (const item of imports) {
    if (item.kind !== 'exact') continue
    // In a stylesheet "//fonts.example.com/a.css" is an address, with the page's own protocol.
    if (css && item.specifier.startsWith('//')) continue
    // Several slashes at the start are read as one: "//src/ui/x" is "/src/ui/x".
    const specifier = item.specifier.replace(/^\/+/, '/')
    // A bundler reads a path that starts with "/" from the project's root.
    const fromRoot = specifier.startsWith('/')
    if (!fromRoot && !specifier.startsWith('.')) continue
    const named = specifier.replace(QUERY, '')
    const target = posix.normalize(fromRoot ? named.slice(1) : posix.join(posix.dirname(path), named)).replace(/\/$/, '')
    const allowed = allowedFiles.some((file) => isNamed(file, target, files, config.root))
    if (!`${target}/`.startsWith(`${config.root}/`)) {
      // A picture or a data file, as "/public/art.png", imports nothing. A test may use its helpers.
      if (!allowed && isCode(target) && !TEST_FILE.test(path)) out.push(finding('layers/outside', path, `imports "${specifier}", code outside ${config.root}/`, item.line))
      continue
    }
    const targetLayer = layerOf(target, config) ?? folderOf(target, config, files)
    if (targetLayer === null) {
      out.push(finding('layers/root-file', path, `imports "${specifier}", a file directly in ${config.root}/`, item.line))
    } else if (targetLayer !== layer && !row.imports.includes(targetLayer) && !allowed) {
      const others = allowedFiles.filter((file) => (layerOf(file, config) ?? folderOf(file, config, [])) === targetLayer)
      const except = others.length > 0 ? `, except ${others.join(' and ')}` : ''
      out.push(finding('layers/import', path, `"${layer}" may not import from "${targetLayer}"${except} ("${specifier}")`, item.line))
    }
  }
  return out
}

/** Whether `target`, a path as an import gives it, has the ending of code or none. */
const isCode = (target) => CODE_FILE.test(target) || target.endsWith('.css') || !posix.basename(target).includes('.')

/** Whether a file called `target`, less its ending, is among `files`. */
const isFile = (target, files) => files.some((file) => file.replace(CODE_FILE, '') === target)

/**
 * Whether an import of `target` is of `file`, one a row names: itself, or the index of a folder.
 * `files` are those under the root `root`; outside it, nothing says whether `"../../lib/x"` is a file
 * or a folder, so there a row names it as the import does.
 */
function isNamed(file, target, files, root) {
  const module = target.replace(MODULE_EXTENSION, '')
  return file === module || (file === `${module}/index` && module.startsWith(`${root}/`) && !isFile(module, files))
}

/** The layer whose own folder `target` is, as `"../sim"` names `src/sim/index.ts`, or null. */
function folderOf(target, config, files) {
  const name = target.slice(config.root.length + 1)
  if (!config.layers[name]) return null
  return isFile(target, files) ? null : name
}

/**
 * A finding for the kind of file `path` is, or null. A `.module.css` file is a CSS Module, whose
 * `composes` and `@value` import other stylesheets in ways the layer rule does not read.
 */
export function kindFinding(path, config) {
  if (path.endsWith('.module.css')) return finding('files/kind', path, 'the source does not use CSS Modules; name the file .css and pull in others with @import')
  const ending = path.slice(path.lastIndexOf('.') + 1)
  return path.includes('.') && config.kinds.includes(ending) ? null : finding('files/kind', path, `the source holds ${config.kinds.map((kind) => `.${kind}`).join(', ')} files; this one is not read`)
}

/** Lines of `source`, as an editor counts them. */
export function lineCount(source) {
  if (source === '') return 0
  const lines = source.replace(LINE_END, '\n').split('\n')
  return lines.length - (lines[lines.length - 1] === '' ? 1 : 0)
}

/** A finding for the length of a file, or null. A file that is not text has no lines to count. */
export function sizeFinding(path, source, config) {
  if (source.includes('\0')) return null
  const lines = lineCount(source)
  const { warn, max, allow } = config.sizes
  if (lines > max && !allow.includes(path)) return finding('sizes/max', path, `${lines} lines, over the limit of ${max}`)
  if (lines > warn && lines <= max) return finding('sizes/warn', path, `${lines} lines, over ${warn}; the limit is ${max}`)
  return null
}
