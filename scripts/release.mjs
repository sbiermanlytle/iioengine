// Publishes the built package to npm: the last step of the release workflow
// (.github/workflows/release.yml), and a dry run of that same command in CI.
//
//   node scripts/release.mjs --tag v2.0.0 --tarball t.tgz   check the tag, publish the tarball
//   node scripts/release.mjs --tag v2.0.0 --dry-run         publish this folder, without publishing
//   node scripts/release.mjs --dry-run                      (CI) no tag to check
//
// It expects `npm run build` and the checks to have run already, so it publishes with
// `--ignore-scripts`: the files published are the ones the checks tested. With `--tarball`, it
// publishes a tarball from `npm pack`, and the name and version are read from the tarball itself;
// the release workflow packs in a job without `id-token: write` and publishes in one that installs
// nothing, so no dependency's install script can request an OIDC token. A version with a
// prerelease part (`2.1.0-rc.1`) goes out under the `next` dist-tag, any other under `latest`.
//
// Authentication is npm's trusted publishing: in GitHub Actions with `id-token: write`, npm 11.5.1
// or later trades the workflow's OIDC token for a one-time publish token, and adds provenance. If
// that is not set up, npm falls back to the token in NODE_AUTH_TOKEN (the NPM_TOKEN secret).
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/

/** The oldest npm that does trusted publishing. */
export const TRUSTED_PUBLISHING_NPM = '11.5.1'

/**
 * What to publish and how: the dist-tag and the `npm publish` arguments. Throws when the tag is
 * not `v` + the version, or when a real publish has no tag to check.
 */
export function releasePlan({ version, tag, tarball, dryRun = false, published = false }) {
  const parts = SEMVER.exec(version)
  if (!parts) throw new Error(`release: package.json version "${version}" is not a semver version`)
  if (tag !== undefined && tag !== `v${version}`) {
    throw new Error(`release: tag "${tag}" does not match package.json version ${version}; expected v${version}`)
  }
  if (tag === undefined && !dryRun) throw new Error('release: a real publish needs --tag vX.Y.Z')
  if (published && !dryRun) throw new Error(`release: iioengine@${version} is already on npm; bump the version`)

  const distTag = parts[4] ? 'next' : 'latest'
  const args = ['publish', ...(tarball ? [tarball] : []), '--provenance', '--access', 'public', '--tag', distTag, '--ignore-scripts']
  if (dryRun) args.push('--dry-run')
  // npm's dry run still refuses a version that is already on npm. CI dry-runs every pull request,
  // including the ones after a release and before the next bump, so it skips that one check.
  if (dryRun && published) args.push('--force')
  return { distTag, args }
}

/** Whether this npm version can publish through trusted publishing. */
export function supportsTrustedPublishing(npmVersion) {
  const have = npmVersion.split('.').map((n) => parseInt(n, 10))
  const need = TRUSTED_PUBLISHING_NPM.split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    if ((have[i] ?? 0) !== need[i]) return (have[i] ?? 0) > need[i]
  }
  return true
}

function main(argv) {
  const root = resolve(fileURLToPath(import.meta.url), '../..')
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const shell = process.platform === 'win32'
  const read = (args) =>
    execFileSync(npm, args, { cwd: root, encoding: 'utf8', shell, stdio: ['ignore', 'pipe', 'ignore'] }).trim()

  const dryRun = argv.includes('--dry-run')
  const tagAt = argv.indexOf('--tag')
  const tag = tagAt >= 0 ? argv[tagAt + 1] || '' : undefined
  const tarballAt = argv.indexOf('--tarball')
  const tarball = tarballAt >= 0 ? resolve(argv[tarballAt + 1] || '') : undefined

  let manifest
  if (tarball) {
    if (!existsSync(tarball)) throw new Error(`release: no tarball at ${tarball}`)
    manifest = execFileSync('tar', ['-xzOf', tarball, 'package/package.json'], { encoding: 'utf8' })
  } else {
    if (!existsSync(resolve(root, 'dist', 'iio.js'))) throw new Error('release: dist/ is missing; run `npm run build` first')
    manifest = readFileSync(resolve(root, 'package.json'), 'utf8')
  }
  const { name, version } = JSON.parse(manifest)
  releasePlan({ version, tag, tarball, dryRun }) // the tag and version, before asking npm anything

  const npmVersion = read(['--version'])
  if (!dryRun && !supportsTrustedPublishing(npmVersion)) {
    throw new Error(`release: npm ${npmVersion} cannot use trusted publishing; it needs npm ${TRUSTED_PUBLISHING_NPM} or later`)
  }

  let published = false
  try {
    published = read(['view', `${name}@${version}`, 'version', '--json']) !== ''
  } catch {
    // npm view exits non-zero (E404) when the version is not on npm. On any other failure, a real
    // publish of a version that is already there fails in npm publish itself.
  }

  const { distTag, args } = releasePlan({ version, tag, tarball, dryRun, published })
  console.log(`release: ${name}@${version} under "${distTag}" with npm ${npmVersion}${dryRun ? ' (dry run)' : ''}`)
  if (published) console.log(`release: ${name}@${version} is already on npm; the dry run passes --force`)
  execFileSync(npm, args, { cwd: root, stdio: 'inherit', shell })
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    main(process.argv.slice(2))
  } catch (e) {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  }
}
