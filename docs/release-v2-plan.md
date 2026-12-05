# Releasing iio Engine 2.0.0: plan (2026-12-05)

Planned 2026-12-05, assuming the Box2D work (`docs/box2d-plan.md`) is finished. The goal is
`iioengine@2.0.0` on npm as the `latest` version, built and published by GitHub Actions from a
`v2.0.0` tag and GitHub Release, with CI on every pull request, a README fit for the first stable
release, and the usual badges.

## Where things stand

- **Tests:** Vitest, about 300 tests in `tests/`, run in Node with happy-dom for browser APIs, plus
  `npm run test:package` (packs and installs the package in an empty project). No coverage report.
- **CI:** none. No `.github/` folder, so nothing checks pull requests; `main` is protected only by
  the "Protect main" ruleset (one approval, no force pushes or deletion).
- **Versions:** `package.json` and `iio.version` in `src/index.ts` both say `2.0.0-alpha.0`, kept
  in step by hand. npm has only iio 1 (`1.0.0` to `1.0.2`, `latest` → `1.0.2`). The repository has
  no git tags or GitHub Releases at all (the design doc mentions a `v1.4.0` tag that does not exist).
- **README:** says the alpha is published under `next`; it never was. The GitHub repo's description
  and homepage still point at iio 1 (`iio.js.org`).
- **Package metadata:** `exports`, `files`, `sideEffects`, `repository`, `homepage`, `bugs` and
  `keywords` are set. No `engines` field.

## Decisions

1. **Version: `2.0.0` straight to `latest`.** Nothing of iio 2 has been on npm, so an alpha number
   would mean nothing to anyone. Optionally publish `2.0.0-rc.1` under `next` first and install it
   in one real project (Varia) for a few days; the release workflow supports both.
2. **Tags and releases, the usual way for npm packages:** each version is an annotated git tag
   `vX.Y.Z` on `main` plus a GitHub Release from that tag with the changelog entry as its notes.
   Publishing the GitHub Release is what triggers the npm publish.
3. **Publish from CI, not a laptop,** with npm's trusted publishing (GitHub Actions OIDC, no
   long-lived npm token in the repo) and provenance, so the npm page shows the package was built
   from this repository at that commit.
4. **iio 1 stays installable:** `npm install iioengine@1` keeps working through semver. Add a `v1`
   dist-tag on `1.0.2` so it is also reachable by name, and tag the last iio 1 commit in git as
   `v1.4.1` (what its README calls itself) so the archive has a release point.
5. **Changelog** in `CHANGELOG.md`, Keep a Changelog format, newest first. `2.0.0` summarises iio 2
   against iio 1; later versions list changes.

## The work, as PRs

PRs 1 to 3 can run in parallel; 4 needs them; then the release itself.

### 1. Test suite and package checks

- `@vitest/coverage-v8`; scripts `test` (run once), `test:watch`, `coverage` (text summary plus an
  `lcov` report for CI). Record the starting coverage; add a floor in `vite.config.ts` a little
  under it so it can only go up.
- Package checks: `publint` (package.json and exports are valid) and `@arethetypeswrong/cli`
  (types resolve for ES module, CommonJS and bundler users, including `iioengine/box2d`), as
  `npm run lint:package`.
- `engines.node` set to what Vite 8 and the build need, checked against the CI matrix.
- A test that `iio.version` equals `package.json`'s version (or inject it at build time with Vite's
  `define`), so the two can't drift.
- README "Running the tests" section: what each command does, that browser tests run in Node under
  happy-dom (no browser needed), that the Box2D tests use the `box2d3-wasm` dev dependency, how to
  run one file or one test (`npx vitest run tests/scene.test.ts -t "timers"`), and how to read
  coverage.

### 2. GitHub CI

- `.github/workflows/ci.yml`, named **CI**, on pull requests and pushes to `main`:
  `npm ci`, `npm run typecheck`, `npm run coverage`, `npm run build`, `npm run test:package`,
  `npm run lint:package`, on Ubuntu with the Node LTS versions in `engines` (a small matrix, for
  example 22 and 24), with npm caching. Upload the coverage report as an artifact (and to Codecov
  if we use its badge; see below).
- Concurrency group so a new push cancels the old run; read-only `contents` permission.
- `.github/dependabot.yml` for npm and GitHub Actions, monthly, grouped, so the actions and the dev
  toolchain stay current.
- After the first green run on `main`: add the CI job as a **required status check** in the
  "Protect main" ruleset, so nothing merges red.

### 3. README, changelog and repository details

- Rewrite the top for the stable release: what iio is (one line), a short animated capture of the
  five views (hosted on `cdn.iioinc.com`, not in git), install (`npm install iioengine`, plus
  `npm install box2d3-wasm` for physics), the quick start, links to the live demos and the design
  doc.
- Keep the concepts and physics sections, trimmed; replace "Status" with a short roadmap; add
  "Coming from iio 1" (what changed, where iio 1 lives, `iioengine@1`), "Contributing" (or a short
  `CONTRIBUTING.md`), "Running the tests" (from PR 1), "Releasing" (the steps below), license.
- Badges, in one row under the title (shields.io):

  | Badge | Source |
  |---|---|
  | CI | GitHub Actions workflow status for `ci.yml` on `main` |
  | npm version | `img.shields.io/npm/v/iioengine` |
  | npm downloads | `img.shields.io/npm/dm/iioengine` |
  | Bundle size (min + gzip) | `img.shields.io/bundlephobia/minzip/iioengine` (works once 2.0.0 is published) |
  | Types | "types included" (TypeScript) |
  | License | `img.shields.io/npm/l/iioengine` (MIT) |
  | Coverage | Codecov, only if we sign up for it; otherwise leave it out rather than show a static number |

- `CHANGELOG.md` with the `2.0.0` entry.
- Repository settings (via `gh`): description "A 2D game engine for the browser: top-down,
  isometric, side-scrolling and racing views, with optional Box2D physics", homepage (the demos
  site, below, or the npm page), and topics (`game-engine`, `canvas`, `typescript`, `2d`,
  `isometric`, `box2d`, `gamedev`).
- Optional but cheap: deploy `demos/` to GitHub Pages from CI (Pages is already enabled on the
  repo), so the README links to demos people can play without cloning.
- Fix the design doc's mention of a `v1.4.0` tag.

### 4. Release workflow and version bump

- `.github/workflows/release.yml`, on a GitHub Release being **published**: check out the tag,
  check the tag matches `package.json`'s version, run the same checks as CI, then
  `npm publish --provenance --access public`, with `--tag next` when the version is a prerelease
  (`-rc.1`) and the default `latest` otherwise. Permissions: `contents: read`, `id-token: write`.
- Set the version to `2.0.0` in `package.json`, `package-lock.json` and `iio.version`, and add the
  `CHANGELOG.md` entry, in this PR. (`main` only takes pull requests, so the bump goes through one
  rather than `npm version` pushing straight to `main`.)

## The release

1. **You, once, on npmjs.com:** add a trusted publisher for `iioengine`: GitHub, repository
   `sbiermanlytle/iioengine`, workflow `release.yml`. This needs your npm login, which I can't do.
   (Fallback if that isn't possible: a granular automation token stored as the `NPM_TOKEN` secret.)
2. Merge PRs 1 to 4; CI green on `main`.
3. Tag and release: `git tag -a v2.0.0 -m "iio Engine 2.0.0"` on the merged commit, push the tag,
   then `gh release create v2.0.0 --title "iio Engine 2.0.0" --notes-file <changelog entry>`.
   Publishing the release starts the release workflow. (I can run these with your go-ahead; they
   publish to npm.)
4. Check: the workflow is green; `npm view iioengine` shows `latest: 2.0.0` with provenance;
   `npm install iioengine` in an empty project works, without Box2D; installing `box2d3-wasm` too
   makes `iioengine/box2d` work; the README badges all render.
5. Housekeeping: `npm dist-tag add iioengine@1.0.2 v1`; tag the last iio 1 commit `v1.4.1` with a
   GitHub Release marked as the old line; close the loop on anything the release turned up.

For every later version: a PR that bumps the version and adds the changelog entry, then tag and
GitHub Release as above. Prereleases (`-rc.N`) go out under `next` automatically.

## Open questions

- Publish `2.0.0-rc.1` under `next` and try it in Varia before `2.0.0`, or go straight to `2.0.0`?
- Coverage badge: sign up for Codecov, or leave the coverage badge out?
- Deploy the demos to GitHub Pages now, and make that the repository's homepage?
- Node versions to support: 22 and 24 (current LTS lines), or also 20?
