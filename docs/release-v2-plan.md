# Releasing iio Engine 2.0.0: plan (2026-12-05)

Planned 2026-12-05, updated once the Box2D work (`docs/box2d-plan.md`) had merged. The goal is
`iioengine@2.0.0` on npm as the `latest` version, built and published by GitHub Actions from a
`v2.0.0` tag and GitHub Release, with CI on every pull request, a README fit for the first stable
release, the usual badges, and two sets of instructions for coding agents: one for agents
developing the engine in this repository, and one, shipped in the npm package, for agents building
games with it.

## Where things stand

- **Box2D physics** is merged: the `iioengine/box2d` entry point (#65), bodies and syncing (#66),
  contacts, joints, drag, queries and debug draw (#69). Its demos, rain-and-throw and billiards, are
  in #70. `box2d3-wasm` is an optional peer dependency (`^6.0.0`) and a dev dependency. The Box2D
  plan's last step ("publish `2.0.0-alpha.0` under `next`") is replaced by this plan: the first
  release is `2.0.0`.
- **Tests:** done in PR 1 (#68). About 366 Vitest tests in Node with happy-dom, including the Box2D
  ones against the real `box2d3-wasm`; `npm run coverage` with a floor; `npm run lint:package`
  (`publint`, `arethetypeswrong`) for both entry points; `npm run test:package`; `engines.node`
  `^22.12.0 || ^24.0.0 || >=26.0.0`; a test keeping `iio.version` equal to `package.json`.
- **CI:** PR 2 (#71) runs all of that on Node 22 and 24, and `Test (Node 22)` and `Test (Node 24)`
  are already required checks in the "Protect main" ruleset. Waiting for review.
- **Versions:** `package.json` and `iio.version` say `2.0.0-alpha.0`. npm has only iio 1 (`1.0.0` to
  `1.0.2`, `latest` → `1.0.2`). No git tags or GitHub Releases yet.
- **Still saying "alpha" or `@next`:** the README (its banner, `npm install iioengine@next`, and the
  physics install line `npm install iioengine@next box2d3-wasm`), `docs/iio2-design.md` (iio 2
  "published as `2.0.0-alpha.*` under the `next` tag") and `docs/box2d-plan.md` (its opening and last
  step). The GitHub repo's description and homepage still point at iio 1 (`iio.js.org`).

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

PRs 1, 2, 3, 5 and 6 can run in parallel; 4 needs 1 to 3; then the release itself.

### 1. Test suite and package checks (done: #68)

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

### 2. GitHub CI (in review: #71)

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

- `CHANGELOG.md` with the `2.0.0` entry, including optional Box2D physics (`iioengine/box2d`,
  needs `box2d3-wasm`).
- Every install line becomes plain `npm install iioengine` (and `npm install iioengine box2d3-wasm`
  for physics); remove the alpha banner; fix the "alpha under `next`" lines in
  `docs/iio2-design.md` and `docs/box2d-plan.md`.
- Keep the README's physics section, saying plainly that physics is optional, needs `box2d3-wasm`,
  and adds about 700 KB of wasm only to games that use it. The bundle-size badge measures the core
  entry, which is right: physics is not in it.
- Repository settings (via `gh`): description "A 2D game engine for the browser: top-down,
  isometric, side-scrolling and racing views, with optional Box2D physics", homepage (the demos
  site, below, or the npm page), and topics (`game-engine`, `canvas`, `typescript`, `2d`,
  `isometric`, `box2d`, `gamedev`).
- Optional but cheap: deploy `demos/` to GitHub Pages from CI (Pages is already enabled on the
  repo), so the README links to demos people can play without cloning. The Box2D demos need the
  `box2d3-wasm` files in that build, and must use its `compat` build there: GitHub Pages can't send
  the cross-origin isolation headers the threaded `deluxe` build needs.
- Fix the design doc's mention of a `v1.4.0` tag.

### 4. Release workflow and version bump

- `.github/workflows/release.yml`, on a GitHub Release being **published**: check out the tag,
  check the tag matches `package.json`'s version, run the same checks as CI, then
  `npm publish --provenance --access public`, with `--tag next` when the version is a prerelease
  (`-rc.1`) and the default `latest` otherwise. Permissions: `contents: read`, `id-token: write`.
- Set the version to `2.0.0` in `package.json`, `package-lock.json` and `iio.version`, and add the
  `CHANGELOG.md` entry, in this PR. (`main` only takes pull requests, so the bump goes through one
  rather than `npm version` pushing straight to `main`.)

### 5. Agent instructions for developing iioengine

For agents working **in this repository**, pushing PRs to the engine. They live in the repo, so
everyone who clones it gets them; they are not in the npm package.

The rules agents must always follow go where every agent reads them without being asked. A skill
alone would not do: agents load a skill only when they judge it relevant, so a quick fix could skip
it. So the rules are plain Markdown, loaded every session, with one source of truth:

- **`AGENTS.md`** at the root, read automatically by Codex, Copilot, Cursor and most coding agents,
  and **`CLAUDE.md`** containing only `@AGENTS.md`, so Claude Code reads the same file. It holds, kept
  short because it is loaded every session:
  - what iio 2 is and the layout (`src/`, `tests/`, `demos/`, `docs/`, `archived-v1/` left alone);
  - the commands (`npm test`, `npm run coverage`, `npm run typecheck`, `npm run build`,
    `npm run test:package`, `npm run lint:package`, `npm run dev`);
  - the must-follow rules, one line each: tests with every change; docs and the demos page kept
    true; no runtime dependencies; Box2D only under `src/box2d`; no images, audio or fonts in git;
    one behaviour object per entity, never shared; world units, never pixels, outside `fixed`
    entities; nothing allocated per frame in draw paths; respect `yUp`; no DOM in `Scene`;
    positions moved after `savePrev` so they interpolate; validate scales with `checkScale`;
  - how PRs and releases work, and "when a rule and the code disagree, say so instead of picking
    one", as in Leviathan;
  - a table of which `docs/architecture/` file to read for which kind of change.
- **`docs/architecture.md`**, an index like Leviathan's `app-architecture.md` (file, what it covers,
  read it when you…), and **`docs/architecture/*.md`**, one file per topic with each rule's reason
  and a don't/do example:

  | File | Covers |
  |---|---|
  | `world-and-projections.md` | World units and `[x, y, z]`, what a `Projection` must provide, `yUp`, `visible`, depth, picking, adding a view |
  | `entities-and-behaviours.md` | Entities, children, tags, behaviours as plain per-entity objects, `dt` in seconds, `vel`/`spin`/`integrate`, removal |
  | `update-order-and-hooks.md` | The fixed-step loop, interpolation, the order inside one update, timers, `onAfterUpdate`, `onRemove`, `onDestroy` |
  | `rendering.md` | `Game` projects and sorts, the `Renderer` only sees screen pixels, shapes as data, flat shapes, caching in hot paths, the WebGL-ready boundary |
  | `collisions-and-physics.md` | Colliders, tag rules and responses, the spatial hash, when to use Box2D, the optional-dependency rules for `iioengine/box2d` |
  | `input-and-assets.md` | Input names and mapping, focus, pointer buttons, assets and audio unlock; media hosted on `cdn.iioinc.com` |
  | `public-api-and-versioning.md` | What `src/index.ts` exports, typed options objects, errors (`RangeError` with `iio:` messages), semver, the changelog |
  | `testing.md` | What must be tested, Node plus happy-dom, the Box2D tests, the coverage floor, the packaging checks |
  | `docs-and-demos.md` | README, design doc and plans, one `main.ts` per demo, demo accessibility (label, controls description, live region) |
  | `code-style.md` | Strict TypeScript, NodeNext `.js` imports, file naming, comments that describe the code as it is, no inline imports |

  Rules and examples are seeded from what reviews of PRs #47 onward caught more than once.
  `docs/iio2-design.md` stays the design record; these files are the rules and link to it.
- **A thin `iio-dev` skill** (`.claude/skills/iio-dev/SKILL.md`): a few lines saying to follow
  `AGENTS.md` and read the `docs/architecture/` files for what is being changed. It exists so people
  can run `/iio-dev`, for example to check a change before opening a PR; it holds no rules itself.
- **Momus**: nothing goes into Leviathan for this repository. Once Momus has repository profiles
  (Leviathan's `docs/features/momus-repo-profiles.md`, sbiermanlytle/leviathan#539), run
  `momus init sbiermanlytle/iioengine`; its profile points Momus at `AGENTS.md` and
  `docs/architecture/` in this repository, read from each PR's checkout, and its TypeScript and
  `library_api` specialties review the engine's code.
- Before relying on folder names, check where Codex and other agents look for instructions and
  skills today, and note it in `AGENTS.md`.

### 6. Agent instructions for building games with iioengine

For agents in **someone else's game project** that installs `iioengine` from npm. The guide is
written and versioned in this repository, next to the API it describes, but it is meant to end up in
game projects, not to govern this repository: it ships in the npm package and is wired into a game
project on request.

- **The guide**, `docs/guide/` (or one `GUIDE.md`), written for an agent making a game:
  - the mental model: world units, projections and swapping them, entities and behaviours, the
    update order, layers and drawing order;
  - recipes per kind of game: top-down, three-quarter, platformer, isometric, racer, a board or grid
    game, and physics with `iioengine/box2d` (including installing `box2d3-wasm`);
  - the mistakes to avoid, in game-maker terms (a behaviour object per entity; world units, not
    pixels; assets awaited before use; keys need the canvas focused; `integrate: false` when
    something else moves an entity);
  - where to look things up: the type definitions in `node_modules/iioengine/dist/`, the README,
    and the demos (linked, since demos are not in the package).
- **Shipped in the package**: add the guide to `package.json` `files`, so
  `node_modules/iioengine/<guide>` always matches the installed version. Covered by
  `test:package`.
- **Wired into a game project on request**: a small command, `npx iioengine agents`, that adds a
  short section to the project's own `AGENTS.md` (creating it, and `CLAUDE.md` with `@AGENTS.md`, if
  missing) telling agents to read the guide in `node_modules/iioengine/`, and adds a thin
  `.claude/skills/iioengine/SKILL.md` pointing at the same file. It changes nothing without being
  run, never overwrites existing text, and is idempotent. The README's "Using iio with coding
  agents" section shows it, and the one line to add by hand instead.
- **Published on the web too**: the same guide on the demos site, plus an `llms.txt` there linking
  it, for agents that read documentation online rather than from `node_modules`.
- Good JSDoc on every export, since an agent reading the `.d.ts` files sees it; checked as part of
  this PR for the public API.

## The release

1. **You, once, on npmjs.com:** add a trusted publisher for `iioengine`: GitHub, repository
   `sbiermanlytle/iioengine`, workflow `release.yml`. This needs your npm login, which I can't do.
   (Fallback if that isn't possible: a granular automation token stored as the `NPM_TOKEN` secret.)
2. Merge PRs 1 to 4; CI green on `main`.
3. Tag and release: `git tag -a v2.0.0 -m "iio Engine 2.0.0"` on the merged commit, push the tag,
   then `gh release create v2.0.0 --title "iio Engine 2.0.0" --notes-file <changelog entry>`.
   Publishing the release starts the release workflow. (I can run these with your go-ahead; they
   publish to npm.)
4. Check: the workflow is green; `npm view iioengine` shows `latest: 2.0.0` with provenance and
   `box2d3-wasm` as an optional peer; `npm install iioengine` in an empty project installs no
   Box2D, and `import('iioengine/box2d')` there fails with the install message; adding
   `npm install box2d3-wasm` makes the README's physics example run; the README badges all render.
5. Housekeeping: `npm dist-tag add iioengine@1.0.2 v1`; tag the last iio 1 commit `v1.4.1` with a
   GitHub Release marked as the old line; close the loop on anything the release turned up.

For every later version: a PR that bumps the version and adds the changelog entry, then tag and
GitHub Release as above. Prereleases (`-rc.N`) go out under `next` automatically.

## Open questions

- Publish `2.0.0-rc.1` under `next` and try it in Varia before `2.0.0`, or go straight to `2.0.0`?
- Coverage badge: sign up for Codecov, or leave the coverage badge out?
- Deploy the demos to GitHub Pages now, and make that the repository's homepage?
- Node versions to support: 22 and 24 (current LTS lines), or also 20?
- The game-maker guide: one `GUIDE.md` or a `docs/guide/` folder, and is `npx iioengine agents`
  worth adding a `bin` to the package, or is the README's one-line instruction enough?
