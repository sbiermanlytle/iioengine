# Releasing iio Engine 2.0.0: plan (2026-12-05)

Planned 2026-12-05, assuming the Box2D work (`docs/box2d-plan.md`) is finished. The goal is
`iioengine@2.0.0` on npm as the `latest` version, built and published by GitHub Actions from a
`v2.0.0` tag and GitHub Release, with CI on every pull request, a README fit for the first stable
release, the usual badges, and agent files that tell Claude, Codex and other coding agents how the
engine is built and what its rules are.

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

PRs 1 to 3 and 5 can run in parallel; 4 needs 1 to 3; then the release itself.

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

### 5. Agent files: architecture, conventions and rules

The same shape as Leviathan's: a short entry file every agent reads, an architecture index with one
file per topic, and a coding skill with the rules reviews keep enforcing.

- **`AGENTS.md`** at the root, read by Codex and most other agents, and **`CLAUDE.md`** containing
  `@AGENTS.md` so Claude Code reads the same file. It covers: what iio 2 is and the layout
  (`src/`, `tests/`, `demos/`, `docs/`, `archived-v1/` untouched); the commands (`npm test`,
  `npm run coverage`, `npm run typecheck`, `npm run build`, `npm run test:package`,
  `npm run lint:package`, `npm run dev`); the rules every change follows (tests with the change, docs
  and demos page kept true, no runtime dependencies, Box2D only under `src/box2d`, no images, audio
  or fonts in git, iio 1's archive left alone); how PRs and releases work; and a table pointing to
  the architecture files below. "When a rule and the code disagree, say so instead of picking one",
  as in Leviathan.
- **`docs/architecture.md`**, an index like Leviathan's `app-architecture.md` (file, what it
  covers, read it when you…), with a file per topic in **`docs/architecture/`**:

  | File | Covers |
  |---|---|
  | `world-and-projections.md` | World units and `[x, y, z]`, what a `Projection` must provide, `yUp`, `visible`, depth, picking, adding a view |
  | `entities-and-behaviours.md` | Entities, children, tags, behaviours as plain per-entity objects, `dt` in seconds, `vel`/`spin`/`integrate`, removal |
  | `update-order-and-hooks.md` | The fixed-step loop, interpolation, the order inside one update, timers, `onAfterUpdate`, `onRemove`, `onDestroy` |
  | `rendering.md` | `Game` projects and sorts, the `Renderer` only sees screen pixels, shapes as data, flat shapes, caching in hot paths, the WebGL-ready boundary |
  | `collisions-and-physics.md` | Colliders, tag rules and responses, the spatial hash, and when to use Box2D instead; the optional-dependency rules for `iioengine/box2d` |
  | `input-and-assets.md` | Input names and mapping, focus, pointer buttons, assets and audio unlock; media hosted on `cdn.iioinc.com` |
  | `public-api-and-versioning.md` | What `src/index.ts` exports, typed options objects, errors (`RangeError` with `iio:` messages, `checkScale`), semver, the changelog |
  | `testing.md` | What must be tested, Node plus happy-dom, the Box2D tests, the coverage floor, the packaging checks |
  | `docs-and-demos.md` | README, design doc and plans, one `main.ts` per demo, demo accessibility (label, controls description, live region) |
  | `code-style.md` | Strict TypeScript, NodeNext `.js` imports, file naming, comments that describe the code as it is, no inline imports |

  `docs/iio2-design.md` stays the design record; the architecture files are the rules, kept short,
  and link to it rather than repeat it.
- **An `iio-dev` coding skill** (`SKILL.md`, the format Claude Code's skills and Codex's agent
  skills share), like `py-dev` and `ui-dev`: numbered rules with a short why and a don't/do example,
  for writing and reviewing engine code. Seed it from what the reviews of PRs #47 to #68 found more
  than once (for example: a behaviour object per entity, never shared; world units, never pixels,
  outside `fixed` entities; validate scales with `checkScale`; nothing allocated per frame in draw
  paths; positions changed after `savePrev` so they interpolate; respect `yUp`; no DOM in `Scene`).
  It lives in the repo (`.claude/skills/iio-dev/`, linked from `AGENTS.md` so agents without skill
  support can still read it), and a copy or pointer goes in the user's `llm-skills` repository beside
  `py-dev` and `ui-dev`.
- **Momus**: in Leviathan, map a TypeScript specialty for this repository to the `iio-dev` skill
  and add the repository's review rules file, so Momus reviews of iioengine check these rules. That
  is a small Leviathan PR alongside this one.
- Check before relying on it: which folders Codex and other agents read skills from today; put the
  skill where they look, or say in `AGENTS.md` where it is.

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
- Agent files: keep the `iio-dev` skill in the iioengine repository only, or in `llm-skills` as
  well (where `py-dev` and `ui-dev` live) with the repository copy as the source?
