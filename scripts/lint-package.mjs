// Lints the published package: publint checks package.json and its exports against the files
// npm packs, and @arethetypeswrong/cli checks that each entry's types resolve for CommonJS, ES
// module, bundler and node10 consumers.
//
// `iioengine/box2d` is ES only, like box2d3-wasm, which it loads with `import()`; so for that
// entry alone attw ignores cjs-resolves-to-esm (a `require` gets the ES build, which needs a
// dynamic import). Every other rule applies to both entries.
//
//   npm run lint:package               build, then lint
//   npm run lint:package -- --no-build lint the current dist/
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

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

lint(bin('publint'), ['--strict'])

const work = mkdtempSync(join(tmpdir(), 'iioengine-lint-'))
try {
  const packed = JSON.parse(
    execFileSync(npm, ['pack', '--json', '--pack-destination', work], { cwd: root, encoding: 'utf8', shell: win }),
  )
  const tarball = join(work, packed[0].filename)
  lint(bin('attw'), [tarball, '--entrypoints', '.'])
  lint(bin('attw'), [tarball, '--entrypoints', './box2d', '--ignore-rules', 'cjs-resolves-to-esm'])
} finally {
  rmSync(work, { recursive: true, force: true })
}

if (failed) {
  console.error('\nlint:package failed')
  process.exit(1)
}
