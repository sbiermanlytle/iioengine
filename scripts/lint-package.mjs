// Lints the published package: publint checks package.json and its exports against the files
// npm packs, and @arethetypeswrong/cli checks that each entry's types resolve for CommonJS, ES
// module, bundler and node10 consumers. Two findings are expected and skipped, each for the
// entries named below only; every other rule applies to every entry.
//
// - `iioengine`: `require` loads the ES build in Node (`module-sync`) and in bundlers (`module`), but
//   a tool that knows neither condition gets the UMD build, with the ES declarations (publint
//   EXPORTS_TYPES_INVALID_FORMAT at exports["."].types, attw false-esm). One declaration tree
//   keeps one `Game` type, so a CommonJS game can pass the core's Game to `iioengine/box2d`, whose
//   declarations are ES; a second, CommonJS tree would make the two Games incompatible.
//   TypeScript's node20/nodenext modes read a require of ES declarations as Node's require(esm),
//   which gives the same namespace shape as the UMD exports.
// - `iioengine/box2d`, `iioengine/kernel`, `iioengine/browser` and `iioengine/testkit`: ES builds
//   only, which `require` loads too in every Node version `engines` allows, so attw's cjs-resolves-to-esm (a `require`
//   gets the ES build) is expected.
//
//   npm run lint:package               build, then lint
//   npm run lint:package -- --no-build lint the current dist/
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { publint } from 'publint'
import { formatMessage } from 'publint/utils'

const root = resolve(fileURLToPath(import.meta.url), '../..')
const win = process.platform === 'win32'
const npm = win ? 'npm.cmd' : 'npm'
const bin = (name) => join(root, 'node_modules', '.bin', win ? `${name}.cmd` : name)
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit', shell: win })

if (!process.argv.includes('--no-build')) run(npm, ['run', 'build'])

let failed = false
function lint(cmd, args) {
  try {
    run(cmd, args)
  } catch {
    failed = true
  }
}

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const expected = (m) =>
  m.code === 'EXPORTS_TYPES_INVALID_FORMAT' && m.args.condition === 'require' && m.path.join('/') === 'exports/./types'
const { messages } = await publint({ pkgDir: root, strict: true })
const problems = messages.filter((m) => m.type !== 'suggestion' && !expected(m))
for (const m of messages) {
  const tag = expected(m) ? 'expected' : m.type
  console.log(`publint ${tag}: ${formatMessage(m, pkg)}`)
}
if (problems.length) failed = true
else console.log(`publint: no problems${messages.length ? ' (besides the above)' : ''}`)

const work = mkdtempSync(join(tmpdir(), 'iioengine-lint-'))
try {
  const packed = JSON.parse(
    execFileSync(npm, ['pack', '--json', '--pack-destination', work], { cwd: root, encoding: 'utf8', shell: win }),
  )
  const tarball = join(work, packed[0].filename)
  lint(bin('attw'), [tarball, '--entrypoints', '.', '--ignore-rules', 'false-esm'])
  lint(bin('attw'), [tarball, '--entrypoints', './box2d', './kernel', './browser', './testkit', '--ignore-rules', 'cjs-resolves-to-esm'])
} finally {
  rmSync(work, { recursive: true, force: true })
}

if (failed) {
  console.error('\nlint:package failed')
  process.exit(1)
}
