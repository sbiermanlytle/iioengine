// Reads and checks `iio.config.json`, the one file that says how a game's source is laid out:
// its layers and which may import which, which layers are pure, and the size limits.
import { existsSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import { layerOf } from './layers.mjs'

/** The config file's name, in the project's root. */
export const CONFIG_FILE = 'iio.config.json'

/** Size limits used when the config gives none: lines at which a file warns, and fails. */
export const DEFAULT_SIZES = { warn: 800, max: 1000, allow: [] }

/** The library the pure layers are type-checked against when the config gives none. */
export const DEFAULT_PURE_LIB = 'es2022'

/** The endings of the files a source folder may hold when the config gives none. */
export const DEFAULT_KINDS = ['ts', 'css', 'md']

const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
const isStrings = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string')
const isLines = (value) => Number.isInteger(value) && value > 0

/**
 * Turns the parsed JSON of a config into a checked config, or a list of what is wrong with it.
 * Returns `{ config }` or `{ errors }`; never throws and never casts.
 *
 * A config is `{ root, layers, sizes, kinds }`:
 *
 * - `root`: the source folder, `"src"` by default;
 * - `layers`: for each top-level folder of `root`, `{ imports, files, pure }`: the layers it may
 *   import from, single files (no extension) it may import from layers it otherwise may not, and
 *   whether it must type-check with no browser;
 * - `sizes`: `{ warn, max, allow }`, in lines, with `allow` listing files let over `max`;
 * - `kinds`: the file endings `root` may hold;
 * - `pureLib`: the language library the pure layers are type-checked against, `"es2022"` by default;
 * - `allow`: for a rule id, the files whose findings of that rule are let through.
 */
export function parseConfig(raw) {
  const errors = []
  if (!isObject(raw)) return { errors: ['the config is not an object'] }
  const written = raw.root ?? 'src'
  // "./src" and "src/" are "src": every path is compared with the root as text.
  const root = typeof written === 'string' ? posix.normalize(written).replace(/\/+$/, '') : ''
  if (root === '' || root === '.' || /^\/|\\/.test(root) || root.split('/').includes('..')) {
    errors.push('"root" must be a folder inside the project, such as "src"')
  }
  if (!isObject(raw.layers) || Object.keys(raw.layers).length === 0) {
    return { errors: [...errors, '"layers" must name at least one folder'] }
  }
  const names = Object.keys(raw.layers)
  // No prototype, so a folder named "constructor" has no row unless the config gives it one.
  const layers = Object.create(null)
  for (const name of names) {
    const layer = raw.layers[name]
    if (!isObject(layer)) {
      errors.push(`layer "${name}" must be an object with "imports"`)
      continue
    }
    const imports = layer.imports ?? []
    const files = layer.files ?? []
    if (!isStrings(imports)) errors.push(`layer "${name}": "imports" must be a list of layer names`)
    else for (const other of imports) if (!names.includes(other)) errors.push(`layer "${name}" imports "${other}", which is not a layer`)
    if (!isStrings(files)) errors.push(`layer "${name}": "files" must be a list of paths`)
    if (layer.pure !== undefined && typeof layer.pure !== 'boolean') errors.push(`layer "${name}": "pure" must be true or false`)
    layers[name] = { imports: isStrings(imports) ? imports : [], files: isStrings(files) ? files : [], pure: layer.pure === true }
  }
  // A pure layer that imports one that is not would bring the browser in through it.
  for (const name of names) {
    const layer = layers[name]
    if (!layer?.pure) continue
    for (const other of layer.imports) if (layers[other] && !layers[other].pure) errors.push(`layer "${name}" is pure but imports "${other}", which is not`)
    for (const file of layer.files) {
      // "src/render" is that folder's index.
      const other = layerOf(`${posix.normalize(file).replace(/\/$/, '')}/index`, { root })
      if (!layers[other ?? '']?.pure) errors.push(`layer "${name}" is pure but may import "${file}", which is not in a pure layer`)
    }
  }
  const sizes = { ...DEFAULT_SIZES, ...(isObject(raw.sizes) ? raw.sizes : {}) }
  if (raw.sizes !== undefined && !isObject(raw.sizes)) errors.push('"sizes" must be an object')
  if (!isLines(sizes.warn) || !isLines(sizes.max) || sizes.warn > sizes.max) errors.push('"sizes": "warn" and "max" must be line counts, with "warn" no more than "max"')
  if (!isStrings(sizes.allow)) errors.push('"sizes": "allow" must be a list of paths')
  const kinds = raw.kinds ?? DEFAULT_KINDS
  if (!isStrings(kinds) || kinds.length === 0) errors.push('"kinds" must be a list of file endings, such as ["ts", "css", "md"]')
  const allow = raw.allow ?? {}
  if (!isObject(allow) || !Object.values(allow).every(isStrings)) errors.push('"allow" must give, for a rule id, a list of files')
  const pureLib = raw.pureLib ?? DEFAULT_PURE_LIB
  // A name of the language alone: "dom" and "webworker" are what a pure layer does without.
  if (typeof pureLib !== 'string' || !/^(es\d+|esnext)$/i.test(pureLib)) errors.push('"pureLib" must be a version of the language, such as "es2022"')
  if (errors.length > 0) return { errors }
  return { config: { root, layers, sizes: { warn: sizes.warn, max: sizes.max, allow: sizes.allow }, kinds, pureLib: pureLib.toLowerCase(), allow } }
}

/** Reads the config of the project in `dir`. Returns `{ config }` or `{ errors }`. */
export function loadConfig(dir) {
  const path = join(dir, CONFIG_FILE)
  if (!existsSync(path)) return { errors: [`no ${CONFIG_FILE} in ${dir}`] }
  let raw
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    return { errors: [`${CONFIG_FILE} is not valid JSON: ${e instanceof Error ? e.message : String(e)}`] }
  }
  return parseConfig(raw)
}
