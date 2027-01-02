# Changelog

All notable changes to iio Engine are listed here, newest first. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **`npx iioengine lint`** checks a game's source against `iio.config.json`: which top-level folder
  may import which, that the source holds only the kinds of file the linter reads, file sizes, that
  the layers marked `pure` type-check with no browser, import iio only as `iioengine/kernel` and
  name no clock, unseeded chance or locale,
  and that `!` is used only as `list[i]!`. It exits 1 when a rule is broken, and `--json` gives each
  finding its rule, file, line, reason and fix. It needs nothing installed but iio, and the game's
  own TypeScript for the purity check.
- **A docs site**, for docs.iioengine.com, built from `docs/` with VitePress: getting started (with
  jsDelivr for pages without a build step), concepts, a page for each view, entities, behaviours,
  collisions, input, assets, the camera, Box2D, coding agents and coming from iio 1, plus an API
  reference generated from the code by TypeDoc. It also serves `llms.txt`, `llms-full.txt`, each
  page as Markdown, and `GUIDE.md`.
- `game.destroyed`, whether `destroy()` has run, for code that awaits something while starting a
  game.
- `GAME_DESTROYED_MESSAGE` from `iioengine/box2d`: the error `box2d()` rejects with when the game is
  destroyed while Box2D loads.
- Every demo is a module, `demos/<name>/demo.ts`, exporting `start(el, { preview, onStatus,
  describedBy })`. It returns a handle at once (`game`, `ready`, `destroy()`), so a page can mount,
  preview and unmount a demo at any point in its startup. In preview mode a demo takes no focus,
  draws no help text and plays itself. Demos import `'iioengine'` and `'iioengine/box2d'`, so a
  copy runs unchanged against the package.
- `demos/catalog.json` lists the demos with their names, summaries, controls and whether they need
  Box2D; `demos/index.html` is built from it.

- **Two new entry points.** `iioengine/kernel` holds the parts that run anywhere: `Clock`, the
  projections, `Camera`, the collision tests, `SpatialHash` and the maths. Its declarations name
  nothing of the browser, so a game's pure layers can import it and still type-check with no
  browser types. `iioengine/browser` holds the parts that need a page: sprites, `CanvasRenderer`,
  `Input`, `Assets` and `Loop`. Both are ES modules only, which `require` loads too in Node.
  `iioengine` exports everything in them, as the same objects in Node and in ES module builds.
- **`iioengine/testkit`**, a new entry point with the tools for showing a change works without a
  person looking: `runHeadless` steps a game with no browser from a state and a command script and
  hashes where it ends; `replay` plays a recording again; `checkDeterminism` runs the same game
  several times and says at which tick two runs part; `Perf` times a frame by span, with
  `perfRun`, `perfAblate`, `perfLive`, `perfGate` and an on-screen `createPerfOverlay`; and
  `frameFingerprint` hashes a canvas. For tests and development builds; ES modules only.
- **Kernel modules for a game with rules of its own**, from `iioengine/kernel` (and `iioengine`):
  - Seeded random numbers: `seededRandom(seed)` gives a `RandomState` (plain data, so it saves
    with the game), `nextRandom(state)` draws from it, `randomInt` draws a whole number, and
    `makeRng(seed)` is the same generator as a function. The same seed gives the same sequence on
    every machine.
  - Noise: `makeNoise(rng)` (2D simplex) and `fbm` (layered).
  - Hex grids (flat-top, odd columns half a tile lower): `hexCenterX`, `hexCenterY`, `hexHalfHeight`, `hexCorners`,
    `hexNeighbor`, `hexDistance`, `hexAt`, `offsetToAxial`, `axialToOffset`, `HEX_DIRECTIONS`.
  - `hashState(state)`: a 16-digit hash of plain data, the same for the same state on every run,
    for comparing two runs of a game. It throws on anything it would have to leave out, such as a
    class instance, a symbol key or a getter.
  - `smoothstep`.
- `Clock`: the fixed-step accounting on its own. Give it the time of each frame and it says how
  many ticks are owed, with a cap on catching up, and how far the time is into the next tick. It
  reads no clock and needs no page; `Loop` is now built on it.
- `CameraTarget`, the type of what `camera.follow()` takes: anything with a `worldPos(out)` and a
  `removed` flag. An `Entity` is one, as before.

- **`npx iioengine init [folder]`** lays out a new game with a custom game state model: the reference game
  below, with an `AGENTS.md` index, topic files in `docs/architecture/`, `iio.config.json` and one
  `npm run check`. It only creates files, and writes nothing if one is in the way. `--dry-run`
  prints what it would create.
- `Input` and `Camera` work with no `Game`: `Input.update()` and `endStep()`, and
  `Camera.savePrev()` and `update()`, are documented public methods, for a game with a loop of
  its own to call at the start and end of each tick.
- **A reference game with a custom game state model**, in `templates/game/` of the repository: islands on
  a hex grid, with its own state, commands, tick, saves and draw loop on `iioengine/kernel`, layers that
  `npx iioengine lint` holds, and tests that run it headless with `iioengine/testkit`.
- `npx iioengine lint` finds the game's TypeScript in a folder above the game too, so a game
  inside a larger repository is checked with that repository's compiler.

### Changed

- The source is in layers, `src/kernel/` (maths, `Clock`, projections, `Camera`, collision
  tests), `src/browser/` (sprites, the renderer, input, assets, `Loop`) and `src/entity/` (`Game`,
  `Scene`, `Entity`, behaviours), each importing only the ones before it, and `src/testkit/`, which
  imports only `src/kernel/`. iio Engine's own
  `npx iioengine lint` holds that in CI, and that the kernel type-checks with no browser. Nothing
  exported from `iioengine` moved or changed.
- `new Loop()` with a `step` of `NaN` now throws, as zero and negative steps do.
- In Node, and in bundlers that read the `module` condition, such as Vite, `require('iioengine')`
  now loads the same ES module as `import`, not the UMD build, so a program that uses both has one
  copy of each class. Other tools still get the UMD build. The exports of an ES module are
  read-only, so a test can no longer replace one on the object `require` returns
  (`mock.method(require('iioengine'), 'start')` throws); mock the module instead.
- `require('iioengine/box2d')` works, where its types said it did and Node refused it.
- `Loop` reads `step` once, when it is created. Changing it on the options object afterwards, which
  was never documented, has no effect.
- `Loop` counts a frame time earlier than the last one as no time passed. It used to draw with an
  alpha below 0 and run its next updates late.

### Docs

- **Tutorials** on the docs site: Quick start, Tic-tac-toe, Snake, Platformer and Isometric
  explorer, each built a step at a time, with every step's code on the page and running below it.
  Each game's last step is its demo's `demo.ts`. The view guides link to their tutorials.
- The Tic-Tac-Toe demo takes clicks with `game.onClick` on its nine squares, as its tutorial
  teaches, instead of finding the square under the pointer itself.
- **An architecture spec** on the docs site, for agents building games: which game state model to build on (the
  iio game state model, a template, or a custom game state model), the kernel, the linter, the test
  kit, formats and MCP, and private layers. It describes iio as designed; each page's Status section
  says what exists today and what is to come.
- The Markdown copies of the docs' pages, which agents read from `/llms.txt`, link to each other
  correctly: a folder's index page (`/architecture.md`, `/tutorials.md`) had relative links that
  led to missing pages, and no page was served at `<folder>/index.md`. The links in
  `/llms-full.txt` are whole addresses.

### Fixed

- `Input.destroy()` gives its element back the `touch-action` it had. Used without `Game`, it left
  `touch-action: none` behind, so touches on that element could no longer scroll or zoom the page.
- `box2d()` no longer creates a physics world for a game destroyed while Box2D was loading; that
  world was never freed. It now rejects with `GAME_DESTROYED_MESSAGE` instead.
- The Color Grid, Drawing, Motion, Shapes and Snow demos describe their canvas with the page's
  controls paragraph (`aria-describedby`), as the others do.

## [2.0.0] - 2026-12-05

The first release of iio 2: a rewrite of iio Engine in TypeScript. It is not compatible with iio 1,
which stays in `archived-v1/` and on npm as `iioengine@1`.

### Added

- **Projections.** One game drawn from five views: `topDown`, `threeQuarter`, `isometric`,
  `sideScroller` and the pseudo-3D `road`. Every position is in world units, and the projection
  decides where things are drawn, what is in front and which world point is under the pointer.
  `game.projection` can be swapped while the game runs.
- **Entities and behaviours.** `game.add({ sprite, collider, pos, tags, behaviors, layer,
  children })`, with sprites and colliders kept separate. Behaviours: `velocity`, `acceleration`,
  `drift`, `spin`, `spinAcceleration`, `fade`, `shrink`, `bounds`, `tween`, `bezier` and
  `animator`, plus `platformer` and `carHandling` for whole games. Entities have `vel`, `spin`,
  `pivot`, `visible`, `clip` and `integrate`.
- **Collisions** between tags with `game.collide`, through a spatial hash, for `box`, `circle`,
  `ellipse`, convex `poly` and `line` colliders, with a `block` response and slope-aware `ground`.
- **Clicking entities** in every view: `game.onClick`, `game.entitiesAt` and `entity.contains`,
  tested on the ground.
- **Sprites and drawing:** images, sprite-sheet animations (grid, Aseprite or TexturePacker JSON),
  shapes (`rect`, `circle`, `ellipse`, `poly`, `line`, `text`), flat shapes on the ground,
  gradients, shadows, dashes, flips, rounded corners and clipping, on a Canvas 2D renderer.
- **Tile maps** (`iio.tilemap`, `iio.cellAt`), with `yUp` for side-scrollers.
- **Camera** with `follow` (easing and a dead zone), `moveTo`, `zoom` and `bounds`.
- **Input** from keyboard, pointer and gamepad, mapped to action names.
- **Assets** loaded with `await game.assets.load(...)`, including audio.
- **A fixed-step loop** with interpolated drawing, `pause`, `resume` and `destroy`; timers on game
  time (`every`, `after`); hooks (`onUpdate`, `onAfterUpdate`, `onRemove`, `onDestroy`,
  `onResize`, `onDraw`).
- **`iio.Scene`**, the simulation without the browser, for tests and servers.
- **Optional Box2D v3 physics** through a separate entry point, `iioengine/box2d`, which needs the
  `box2d3-wasm` peer dependency (`npm install iioengine box2d3-wasm`). Bodies are behaviours whose
  shapes come from colliders, synced with entities in every view; contacts and sensors by tag,
  joints, dragging, raycasts and area queries, and debug drawing. Games that don't import it don't
  install or bundle Box2D.
- **Packaging:** an ES module and a UMD build with type declarations, this changelog, no runtime
  dependencies, provenance on npm, and `engines.node` set to Node 22.12 or later on 22, Node 24,
  or Node 26 and later (`^22.12.0 || ^24.0.0 || >=26.0.0`).
- **A guide for coding agents** building games with iio, `GUIDE.md`, shipped in the package, and
  `npx iioengine agents`, which points a game project's `AGENTS.md`, `CLAUDE.md` and a Claude Code
  skill at it.
- **Demos** for every view, Box2D rain-and-throw and billiards, and iio 1's demos rebuilt.

### Changed

- Everything, compared with iio 1: TypeScript and ES modules instead of a global script, world
  units and projections instead of canvas pixels, entities with behaviours instead of shape
  objects, and Box2D v3 (`box2d3-wasm`) instead of Box2DWeb.

## 1.4.1 and earlier

iio 1, on npm as `iioengine` 1.2.2 to 1.4.1 under the `iio1` dist-tag (`npm install iioengine@1`
installs 1.4.1), with git tags `v1.2.2` to `v1.4.1`. Its code is in `archived-v1/`. Versions 1.0.0 to
1.0.2 on npm are an unrelated 2025 experiment, deprecated.

[Unreleased]: https://github.com/sbiermanlytle/iioengine/compare/v2.0.0...HEAD
[2.0.0]: https://github.com/sbiermanlytle/iioengine/releases/tag/v2.0.0
