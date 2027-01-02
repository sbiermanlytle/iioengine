# iio Engine: for agents

Instructions for any agent writing or reviewing code in this repository. Codex, Copilot, Cursor and
most agents read this file; Claude Code reads it through `CLAUDE.md`. When a rule here and the code
disagree, say so instead of picking one.

## What this is

iio Engine 2 is a 2D game engine for the browser in TypeScript: one entity model drawn through a
projection (top-down, three-quarter, side-scroller, isometric, or a pseudo-3D road), with
collisions, input, assets and a Canvas 2D renderer, published to npm as `iioengine`. Optional Box2D
physics is a second entry point, `iioengine/box2d`; the kernel on its own is `iioengine/kernel`,
the parts that need a page are `iioengine/browser`, and the tools for checking a game (headless
runs, replay, perf) are `iioengine/testkit`. How a game is built on
iio (which game state model to use, the kernel, the linter, the test kit, formats) is the spec in
[`docs/architecture/`](docs/architecture/index.md), written for agents building games.

| Path | What is there |
|---|---|
| `src/` | The engine, in layers that `iio.config.json` lists and `npm run lint` holds: `kernel/` (pure: maths, `Clock`, projections, `Camera`, collision tests; runs with no browser), `browser/` (sprites, the renderer, input, assets, `Loop`), `entity/` (the iio game state model: Game, Scene, Entity, behaviours, `CollisionSystem`, tilemaps), `testkit/` (`iioengine/testkit`: headless runs, replay, perf tools; imports only `kernel/`), and `index.ts` (the public API). `kernel/index.ts` and `browser/index.ts` are the entries `iioengine/kernel` and `iioengine/browser`, and `index.ts` re-exports both |
| `src/box2d/` | `iioengine/box2d`, the only code that knows about Box2D |
| `tests/` | Vitest, in Node; DOM tests under happy-dom; Box2D tests against the real `box2d3-wasm` |
| `demos/` | One folder per demo (`demo.ts`, a mountable module, plus `index.html` and `main.ts`), listed in `demos/catalog.json` |
| `templates/game/` | The reference game with a custom game state model: `src/sim/` (pure), `src/render/`, `src/game/`, its `iio.config.json` and its tests, which run with iio Engine's. It imports iio by package name only, and ships in the package: `npx iioengine init` copies it, with its `AGENTS.md` and `docs/architecture/`, as a new game |
| `docs/` | The docs site, docs.iioengine.com (VitePress guide pages, `.vitepress/`, TypeDoc's config; a workspace of its own), including the spec for agents building games in `docs/architecture/`; plus the rules for changing the engine in `docs/dev-guides/` and the dated records in `docs/dev-logs/` (the design as first written, plans), which the site leaves out and nothing links to |
| `bin/`, `lint/` | The `iioengine` command a game runs (`agents`, `lint`, and `init`, which copies `templates/game/`) and the linter behind `lint`: plain Node `.mjs` with `.d.mts` types beside them, shipped in the package |
| `scripts/` | `test-package.mjs`, `lint-package.mjs`, and `release.mjs` (the npm publish the release workflow runs) |
| `archived-v1/` | iio Engine 1, kept as it was. Never edit it |

## Commands

Node `^22.12.0 || ^24.0.0 || >=26.0.0`. `npm ci` first.

| Command | What it does |
|---|---|
| `npm test` | Every test once (`npx vitest run tests/scene.test.ts -t "timers"` for one) |
| `npm run coverage` | The tests with coverage; fails under the floor in `vite.config.ts` |
| `npm run typecheck` | `tsc` over `src`, `tests`, `demos`, `templates` and `docs/tutorials` |
| `npm run lint` | iio Engine's own `iioengine lint` on `src`: the layers, that `kernel/` needs no browser, clock or chance, file sizes, and `!` |
| `npm run build` | `dist/`: ES build of the five entries, UMD build of the core, declarations |
| `npm run test:package` | Packs and installs the package in an empty project, as a game would |
| `npm run lint:package` | `publint` and Are the Types Wrong for every entry |
| `npm run dev` | The demos at `http://localhost:5173/demos/` |
| `npm run docs:dev` | The docs site at `http://localhost:5173/`, with the API reference generated first |
| `npm run docs:build` | The docs site into `docs/.vitepress/dist/`; fails on a dead link or a TypeDoc warning |

Before opening a PR, run `npm run typecheck`, `npm run lint`, `npm run coverage` and `npm run build`; run
`test:package` and `lint:package` too when you touch `package.json`, `src/index.ts`, `src/box2d/`
or the build config, and `docs:build` when you touch `docs/` or the doc comments of exports.

## Rules every change follows

The reasons and examples are in the files below.

1. Tests come with every change; a bug fix comes with a test that fails without it.
2. The README, the docs site's pages (the spec in `docs/architecture/` among them), `docs/dev-guides/` and `demos/catalog.json` stay true in the same PR; what is not built says "to come".
3. No runtime `dependencies`. Box2D (`box2d3-wasm`) is an optional peer, imported only under `src/box2d/`.
4. No new images, audio or fonts in git; media goes on `cdn.iioinc.com` (demos may reuse `archived-v1/` files). The one exception is README media in `.github/assets/`, which is not in the npm package.
5. One behaviour object per entity, never shared: behaviours keep state.
6. Positions, sizes and speeds are world units, never pixels, except on `fixed` entities.
7. Nothing avoidable allocated per frame or per pair in draw and collision paths: reuse scratch vectors, cache derived shapes.
8. Respect `yUp`: anything that turns world y into screen y, or draws points or rotations, works in y-up views too.
9. No DOM or browser APIs in `Scene`, `Entity`, behaviours or collisions; they run in Node. Nothing in `src/kernel/` names the browser, the clock or unseeded chance, and each layer imports only the layers below it; `npm run lint` holds both.
10. Move entities during the update (behaviours, `onUpdate`, timers, `onAfterUpdate`, collision handlers), after `savePrev`, so drawing interpolates.
11. Validate every scale (unit, tile size, zoom, lengths divided by) with `checkScale`; reject bad numbers with a `RangeError` saying `iio: …`.
12. A feature works in every projection, including y-up `sideScroller` and perspective `road`, and has a test there.
13. Callbacks (handlers, listeners, `onComplete`) may move, remove, untag or reshape anything: re-read state after each one.
14. Where a hook promises it (`onRemove`, moves, `onDestroy`, Box2D contact handlers), a throwing listener leaves nothing half done: finish, run the rest, rethrow the first error.
15. A game leaves the page as it found it: listeners on its canvas, nothing left after `destroy()`, the host's attributes restored.
16. Public API changes go through an entry file (`src/index.ts`, or `src/kernel/index.ts` or `src/browser/index.ts` for what belongs to that layer, which `src/index.ts` re-exports) with typed options objects, and are listed in `CHANGELOG.md`.
17. Nothing from a private project (any game built on iio Engine that is not public) is copied, ported or closely rewritten here until its owner has approved that code; ask first, and say in the PR where it came from and that it was approved.

## Which file to read

Read [`docs/dev-guides.md`](docs/dev-guides.md), then the files for what you are changing:

| You are changing | Read |
|---|---|
| A projection, the camera, depth or picking | [world-and-projections](docs/dev-guides/world-and-projections.md) |
| Entities, behaviours, children, removal | [entities-and-behaviours](docs/dev-guides/entities-and-behaviours.md) |
| The loop, `Scene.step`, timers, hooks | [update-order-and-hooks](docs/dev-guides/update-order-and-hooks.md) |
| `Game.render`, the renderer, sprites, shapes | [rendering](docs/dev-guides/rendering.md) |
| Colliders, collision rules, `src/box2d/` | [collisions-and-physics](docs/dev-guides/collisions-and-physics.md) |
| Input, clicks, assets, audio | [input-and-assets](docs/dev-guides/input-and-assets.md) |
| Exports, options, errors, versions | [public-api-and-versioning](docs/dev-guides/public-api-and-versioning.md) |
| Any code | [testing](docs/dev-guides/testing.md) and [code-style](docs/dev-guides/code-style.md) |
| The README, docs or a demo | [docs-and-demos](docs/dev-guides/docs-and-demos.md) |

## Pull requests and releases

- `main` takes pull requests only. CI (`.github/workflows/ci.yml`) runs typecheck, lint, coverage, build,
  `test:package`, `lint:package`, `docs:build` and a publish dry run on Node 22 and 24, through the shared
  `.github/actions/check`; `Test (Node 22)` and `Test (Node 24)` are required checks, and a PR
  needs one approving review.
- One topic per PR. Say what changed and why, and list the checks you ran with their results.
- A change people will notice goes in `CHANGELOG.md` under `## [Unreleased]`.
- Releases: a PR bumps the version (`package.json`, `package-lock.json`, `version` in
  `src/index.ts`) and dates the changelog entry; then an annotated tag `vX.Y.Z` on `main` and a
  GitHub Release from it, whose workflow (`.github/workflows/release.yml`) publishes to npm.
  Agents don't tag, release or publish unless asked.

## Skill

The `iio-dev` skill (`/iio-dev` in Claude Code) checks a change against these rules before a PR.
It lives in `.claude/skills/iio-dev/SKILL.md` (Claude Code, Copilot, Cursor) and, as an identical
copy, in `.agents/skills/iio-dev/SKILL.md` (Codex, Gemini CLI and others that read `.agents/skills`);
edit both, and `tests/agentSkills.test.ts` checks they match. It holds no rules of its
own: this file and `docs/dev-guides/` are the source.
