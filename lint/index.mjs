// `npx iioengine lint`: runs every rule on the project in a folder and reports what it finds.
// Plain Node, no dependencies. bin/iioengine.mjs calls `runLintCommand`; tests call `lint`.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { CONFIG_FILE, loadConfig } from './config.mjs'
import { assertionFindings, hasAssertions } from './assertions.mjs'
import { importFindings, kindFinding, layerFinding, layerOf, readsImports, sizeFinding } from './layers.mjs'
import { browserFindings, declareFindings, engineFindings, isPureSource, nameFindings, referenceFindings, stylesheetFindings, uncheckedFindings } from './pure.mjs'

/** Folders under the source root that are never source. */
const SKIPPED = new Set(['node_modules', '.git'])

/** Every file under `dir` (a path from `base`), as paths from `base` with forward slashes, sorted. */
export function listFiles(base, dir) {
  const found = []
  for (const name of readdirSync(join(base, dir)).sort()) {
    if (SKIPPED.has(name)) continue
    const path = `${dir}/${name}`
    if (statSync(join(base, path)).isDirectory()) found.push(...listFiles(base, path))
    else found.push(path)
  }
  return found
}

/**
 * Lints the project in `dir`. Returns `{ ok, findings, files }`: `ok` is false when any finding
 * is an error; `files` is how many files were read. A missing or broken config is one finding of
 * rule `config`.
 */
export function lint(dir) {
  const loaded = loadConfig(dir)
  if (!loaded.config) {
    const findings = loaded.errors.map((message) => ({
      rule: 'config',
      severity: 'error',
      file: CONFIG_FILE,
      message,
      why: 'The linter reads the layout of the source from this file.',
      fix: `Write ${CONFIG_FILE} in the project's root; https://docs.iioengine.com/architecture/linter describes it.`,
    }))
    return { ok: false, findings, files: 0 }
  }
  const config = loaded.config
  const findings = []
  let files
  try {
    files = listFiles(dir, config.root)
  } catch {
    return { ok: false, files: 0, findings: [{ rule: 'config', severity: 'error', file: CONFIG_FILE, message: `"root" is "${config.root}", which is not a folder here`, why: 'The linter reads the source under this folder.', fix: 'Set "root" to the folder the game\'s source is in.' }] }
  }
  const pure = []
  for (const path of files) {
    const unknown = layerFinding(path, config)
    if (unknown) findings.push(unknown)
    const kind = kindFinding(path, config)
    if (kind) {
      findings.push(kind)
      continue
    }
    const source = readFileSync(join(dir, path), 'utf8')
    const size = sizeFinding(path, source, config)
    if (size) findings.push(size)
    if (!readsImports(path)) continue
    findings.push(...importFindings(path, source, config, files))
    if (hasAssertions(path)) findings.push(...assertionFindings(path, source))
    if (config.layers[layerOf(path, config) ?? '']?.pure && isPureSource(path)) {
      pure.push(path)
      findings.push(...nameFindings(path, source), ...referenceFindings(path, source), ...stylesheetFindings(path, source), ...engineFindings(path, source), ...declareFindings(path, source), ...uncheckedFindings(path, source))
    }
  }
  // The compiler may refuse the same import of a stylesheet: one finding says it.
  const said = findings.filter((item) => item.rule === 'pure/browser')
  const isSaid = (item) => said.some((other) => other.file === item.file && other.line === item.line && /^Cannot find module\b[^']*'(.+?)'/.exec(item.message)?.[1] === /"(.+)"/.exec(other.message)?.[1])
  findings.push(...browserFindings(dir, pure, config).filter((item) => !isSaid(item)))
  // An exception is written in the config, where a review sees it; it lets through one rule in one file.
  const kept = findings.filter((item) => !(config.allow[item.rule] ?? []).includes(item.file))
  return { ok: !kept.some((item) => item.severity === 'error'), findings: kept, files: files.length }
}

/** One finding as a line of text: `error  src/a.ts:3: message [rule]`. */
export function formatFinding(item) {
  const where = item.line === undefined ? item.file : `${item.file}:${item.line}`
  return `${item.severity === 'error' ? 'error  ' : 'warning'}  ${where}: ${item.message} [${item.rule}]`
}

/**
 * Runs the `lint` command for the project in `cwd` with the command's own arguments (`--json`).
 * Returns the exit code: 0 when nothing is an error, 1 otherwise.
 */
export function runLintCommand(args, cwd, out = console) {
  const json = args.includes('--json')
  const unknown = args.filter((arg) => arg !== '--json')
  if (unknown.length > 0) {
    out.error(`iioengine lint: unknown option ${unknown.join(' ')}. Options: --json`)
    return 1
  }
  const result = lint(cwd)
  if (json) {
    out.log(JSON.stringify(result, null, 2))
    return result.ok ? 0 : 1
  }
  const shown = new Set()
  for (const item of result.findings) {
    out.log(formatFinding(item))
    // Each rule's reason and fix once, under its first finding.
    if (!shown.has(item.rule)) {
      shown.add(item.rule)
      out.log(`         why: ${item.why}`)
      out.log(`         fix: ${item.fix}`)
    }
  }
  const errors = result.findings.filter((item) => item.severity === 'error').length
  out.log(`iioengine lint: ${result.files} file(s), ${errors} error(s), ${result.findings.length - errors} warning(s)`)
  return result.ok ? 0 : 1
}
