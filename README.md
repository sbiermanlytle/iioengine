# iio Engine

[![CI](https://github.com/sbiermanlytle/iioengine/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/sbiermanlytle/iioengine/actions/workflows/ci.yml?query=branch%3Amain)
[![npm version](https://img.shields.io/npm/v/iioengine)](https://www.npmjs.com/package/iioengine)
[![npm downloads](https://img.shields.io/npm/dm/iioengine)](https://www.npmjs.com/package/iioengine)
[![minzipped size](https://img.shields.io/bundlephobia/minzip/iioengine)](https://bundlephobia.com/package/iioengine)
[![types included](https://img.shields.io/npm/types/iioengine)](https://www.npmjs.com/package/iioengine)
[![license](https://img.shields.io/npm/l/iioengine)](LICENSE)

A 2D game engine for browser games. Includes a lightweight physics engine and optional Box2D
integration. Supports 5 camera perspectives: top-down, three-quarter, isometric, side-scrolling and
a pseudo-3D racer. Free and open source under the MIT license.

![The same engine in five views: a map seen top-down, then switched to isometric; a three-quarter garden with a player walking behind a tree; a side-scrolling platformer; and a pseudo-3D racer](https://raw.githubusercontent.com/sbiermanlytle/iioengine/main/.github/assets/views.gif)

```bash
npm install iioengine
```

## Quick start

```ts
import * as iio from 'iioengine'

const game = iio.start('#game', { projection: iio.isometric({ tile: [64, 32] }) })

const car = game.add({
  sprite: iio.rect([1, 2], 'tomato'),   // what you see
  collider: { box: [1, 2] },            // what collides, in world units
  pos: [4, 7],                          // world coordinates; the projection maps them to the screen
  tags: ['car'],
  behaviors: [iio.velocity([0, 2])],
})

game.collide('car', 'wall', undefined, { response: 'block' })
game.camera.follow(car)
```

Swap `iio.isometric(...)` for `iio.topDown(...)` and the same game is drawn from above.

iio Engine ships as an ES module with type declarations, plus a UMD build (`dist/iio.umd.cjs`) for
`<script>` tags and older tools. `require` works too: in Node and in bundlers such as Vite it loads
the ES module.

## Demos

The demos are in [`demos/`](demos/); run them with `npm run dev` from a clone (see
[Developing](#developing)). Each is a module, `demos/<name>/demo.ts`, whose `start(el, options)`
mounts it in any element and returns a handle to destroy it, so a page can embed it or run it as a
small self-playing preview. [`demos/catalog.json`](demos/catalog.json) lists them with their
controls.

| Demo | Shows |
|---|---|
| [`explore`](demos/explore/demo.ts) | One game drawn top-down and isometric, switching while it runs |
| [`garden`](demos/garden/demo.ts) | The three-quarter view, walking behind trees, tilting the camera |
| [`platformer`](demos/platformer/demo.ts) | The side-scroller and the `platformer()` behaviour |
| [`racer`](demos/racer/demo.ts) | The pseudo-3D `road` projection and `carHandling()` |
| [`shapes`](demos/shapes/demo.ts), [`drawing`](demos/drawing/demo.ts), [`motion`](demos/motion/demo.ts) | Collider shapes, gradients, shadows and clipping, Bézier paths and pivots |
| [`box2d`](demos/box2d/demo.ts), [`billiards`](demos/billiards/demo.ts) | Box2D physics in the side-scroller and top-down views |

Those are all built on the iio game state model. [`templates/game/`](templates/game/) is the other kind: a
small game with a custom game state model (its own state, commands, tick and draw loop, on
`iioengine/kernel`), in layers that `npx iioengine lint` holds, with tests that run it headless.
`npm run dev` serves it at `/templates/game/`.

Plus iio Engine 1's demos rebuilt: scroll shooter, snake, minesweeper, color grid, Conway's Game of Life,
snow and tic-tac-toe.

How a game is built on iio Engine, from a small one on the iio game state model to one with a custom game state model,
is in [the architecture spec](docs/architecture/index.md).

## Concepts

- **World coordinates.** Every position is in world units: `pos: [x, y]` is on the ground and
  `pos: [x, y, z]` adds height. The projection turns world units into pixels.
- **Projections.** `iio.topDown({ unit })`, `iio.threeQuarter({ unit, tilt })`,
  `iio.sideScroller({ unit, gravity })`, `iio.isometric({ tile })` and `iio.road({ track })` decide
  where things are drawn, what is in front, and which world point is under the pointer.
  `game.projection` can be swapped while the game runs.
- **Entities.** `game.add({...})` takes a sprite, a collider, tags, behaviours, a layer and
  children, and returns the `Entity`. Sprite and collider are separate. `pivot` turns the drawing
  about another point; `visible: false` skips drawing while the entity keeps updating.
- **Behaviours.** `velocity`, `acceleration`, `drift`, `spin`, `spinAcceleration`, `fade`, `shrink`,
  `bounds`, `tween` and `bezier`. They update with `dt`, so speed does not depend on frame rate. A
  behaviour is a plain object with `init` and `update`, so writing your own is easy. Entities also
  have `vel` and `spin` fields and an `onUpdate` callback.
- **Collisions.** `game.collide(tagA, tagB, fn, { response })` checks `box`, `circle`, `ellipse`,
  convex `poly` and `line` colliders through a spatial hash. `response: 'block'` pushes the first
  entity out of the second; add `ground: { up, maxSlope }` so steep surfaces act as walls.
- **Clicking entities.** `game.onClick('unit', (e) => ...)` (a tag or an entity) runs for the
  topmost entity under the pointer with a handler; `game.entitiesAt()` lists everything there.
  Hits are tested on the ground, so in isometric and three-quarter views a tall sprite is found on
  the ground it stands on.
- **Sprites and drawing.** Images, sprite-sheet animations (grid, Aseprite or TexturePacker JSON)
  and shapes: `rect`, `circle`, `ellipse`, `poly`, `line`, `text`. A `flat: true` shape lies on the
  ground, so a square becomes a diamond in isometric. Colours can be `iio.linearGradient` or
  `iio.radialGradient`; shapes take shadows and dashes; images take flips, rounded corners and
  smoothing; `clip: true` draws children only inside the sprite. `iio.animator()` plays, stops,
  reverses and steps named animations.
- **Tile maps.** `iio.tilemap({ rows: ['#..#'], tiles: { '#': { sprite, solid: true } } })`, with
  `yUp: true` in a side-scroller so the first row is still the top.
- **Platformer and racing.** `iio.platformer({ controls, speed, jump, gravity })` runs and jumps
  (with coyote time and a jump buffer) on `solid` tiles. `iio.road({ track })`,
  `iio.roadSurface(road)` and `iio.carHandling({ controls, road })` make a pseudo-3D racer.
- **Camera.** `follow` (with easing and a dead zone), `moveTo`, `zoom` and `bounds`.
- **Input.** Keyboard, pointer and gamepad, with action names:
  `game.input.map({ jump: ['space', 'pad:a'] })`, then `isDown`, `wasPressed` or
  `on('press', 'jump', fn)`. `game.input.pointer.world` is the ground point under the pointer. Keys
  reach the game while its canvas has focus (a click focuses it, or call `game.canvas.focus()`).
- **Assets.** `await game.assets.load({ hero: 'hero.png', run: { sheet: 'run.png', grid: { w: 32, h: 32 } }, jump: 'jump.ogg' })`.
- **Loop, timers and hooks.** One fixed-step loop per game, drawing with interpolation.
  `game.pause()`, `game.resume()` and `game.destroy()`, so games can be mounted and unmounted (in
  React, for example). `game.every(seconds, fn)` and `game.after(seconds, fn)` run on game time.
  Each update runs `onUpdate` listeners, timers, entity updates, `onAfterUpdate` listeners,
  collision rules, then removals; `onRemove`, `onDestroy`, `onResize` and `onDraw` complete the
  hooks.
- **Scene.** `iio.Scene` is the simulation without the browser, for tests and servers.

## Physics (optional)

Rigid-body physics comes from Box2D v3 through a separate entry point, `iioengine/box2d`. It is
optional: Box2D is not installed with iio Engine, and adds its wasm (about 700 KB, 240 KB gzipped) only to
games that import `iioengine/box2d`. Install it alongside iio:

```bash
npm install iioengine box2d3-wasm
```

```ts
import * as iio from 'iioengine'
import { box2d, type Drag } from 'iioengine/box2d'

const game = iio.start('#game', { projection: iio.sideScroller({ unit: 32 }) })
const physics = await box2d(game)  // gravity from a side-scroller's projection, none in other views

// A falling crate: physics is a behaviour, and the body's shape is the entity's collider.
const crate = game.add({
  pos: [4, 10],
  sprite: iio.rect(1, '#d08770'),
  collider: { box: [1, 1] },
  behaviors: [physics.body({ density: 1, friction: 0.5, restitution: 0.2 })],
})

// Solid tiles become static ground, merged into chains so bodies slide along them smoothly.
game.add(iio.tilemap({ rows, tiles: { '#': { sprite, solid: true } }, yUp: true }))
physics.solids('solid')

physics.bodyOf(crate)!.applyImpulse([0, 5])
physics.onContact('crate', 'spikes', (crate, spikes, contact) => crate.remove())
physics.joint.revolute(wheel, car, { motor: { speed: -10, maxTorque: 50 } })

// Grab and throw things.
let grab: Drag | null = null
game.input.on('press', 'pointer', () => (grab = physics.drag(game.input.pointer.world)))
game.onUpdate(() => grab?.moveTo(game.input.pointer.world))
game.input.on('release', 'pointer', () => grab?.release())
```

- **Bodies.** `physics.body(options)` is a behaviour: `type` (`dynamic`, `kinematic` or `static`),
  `density`, `friction`, `restitution`, damping, `gravityScale`, `fixedRotation`, `bullet` and
  `sensor`. Its shape comes from the entity's collider (`box`, `circle`, convex `poly` of up to 8
  points, `line`, and `ellipse` as an 8-point polygon). Give each entity its own.
- **Syncing.** The world steps once per fixed update, after entity updates and before collision
  rules, and writes `pos`, `rotation`, `vel` and `spin` back to the entity; setting them from game
  code moves the body. Physics works on the ground plane of any view. `physics.bodyOf(entity)`
  gives forces, impulses, torque and velocities.
- **Contacts, joints and queries.** `onContact`, `onContactEnd`, `onSensor` and `onSensorEnd` by
  tag; `revolute`, `prismatic`, `wheel`, `distance`, `weld` and `motor` joints with limits, motors
  and springs; `drag(point)` to grab and throw; `raycast`, `at` and `inBox`.
  `physics.debugDraw = true` draws Box2D's shapes through the projection.
- **Loading.** `box2d()` loads Box2D's single-threaded `compat` build; `{ threads: true }` uses the
  faster `deluxe` build on cross-origin isolated pages, and `{ factory }` takes Box2D loaded some
  other way. Without `box2d3-wasm` installed, `box2d()` rejects with a message saying to install it.
  If the game is destroyed while Box2D loads, `box2d()` creates no world and rejects with
  `GAME_DESTROYED_MESSAGE`; check `game.destroyed` after awaiting it. Vite serves and bundles the wasm with no extra configuration. Removing an entity or destroying
  the game frees its Box2D values.

The full API is in the [physics guide](docs/guide/physics.md) and the doc comments of `src/box2d/index.ts`.

## Roadmap

- Isometric footprint sorting, for buildings wider than one tile.
- Parallax layers for side-scrollers.
- A `slide` collision response.
- A WebGL renderer behind the same `Renderer` interface.

Changes in each release are in [CHANGELOG.md](CHANGELOG.md).

## Coming from iio Engine 1

iio Engine 2 is a rewrite, not an upgrade: iio 1 code does not run on it. What changed:

- **TypeScript and ES modules**, from npm, instead of a global `iio` script.
- **World units and projections** instead of canvas pixels, so one game can be drawn top-down,
  isometric, side-on or as a racer.
- **Entities with behaviours** (`game.add({ sprite, collider, behaviors })`) instead of shape
  objects (`new iio.Quad(...)`) with their own velocities; sprites and colliders are separate.
- **Input with action names**, assets loaded with `await`, a fixed-step loop, and games that can
  be paused and destroyed.
- **Box2D v3 through `iioengine/box2d`**, in place of iio Engine 1's Box2D demo built on Box2DWeb.
- Collisions are still declared once per pair, now between tags rather than objects or arrays
  (`game.collide('laser', 'meteor', fn)` for iio Engine 1's `app.collision(lasers, meteors, fn)`).

iio Engine 1 is kept in [`archived-v1/`](archived-v1/), with its demos, and stays on npm:

```bash
npm install iioengine@1
```

## Using iio Engine with coding agents

The package ships a guide for coding agents building games with iio Engine: [`GUIDE.md`](GUIDE.md), at
`node_modules/iioengine/GUIDE.md` once installed, so it always matches your version. It covers the
mental model, a recipe for each kind of game and the mistakes to avoid. To point your project's
agents at it, run this in your game's folder:

```bash
npx iioengine agents
```

It adds a short marked section to your `AGENTS.md` (creating it, and a `CLAUDE.md` containing
`@AGENTS.md`, if they are missing) and a `.claude/skills/iioengine/SKILL.md`. It never changes your
own text, running it again only updates its section, and `--dry-run` shows what it would do. Or add
this line to your `AGENTS.md` (or `CLAUDE.md`) by hand:

```md
This game uses iio Engine: read `node_modules/iioengine/GUIDE.md` before writing game code.
```

To start a game with a custom game state model (its own state, tick and draw loop on `iioengine/kernel`,
in checked layers, with rules for agents):

```bash
npx iioengine init my-game
```

A game with layers of its own can hold them to their rules with `npx iioengine lint`, which reads
the layer table and size limits from an `iio.config.json` in the game's root and exits 1 when a
folder imports one it may not. [The linter](https://docs.iioengine.com/architecture/linter)
describes the file and what each rule holds.

## Developing

Coding agents (and people) working on the engine: start with [AGENTS.md](AGENTS.md).

Node 22.12 or later (22, 24 or 26+, the versions Vitest 5 supports).

```bash
npm install
npm run dev         # demos at http://localhost:5173/demos/
npm run typecheck   # tsc over src, tests, demos, templates and the tutorials' steps
npm run build       # dist/: ES build, UMD build and type declarations
npm run docs:dev    # the docs site, with its API reference generated from the code
```

The docs site, docs.iioengine.com, is in [`docs/`](docs/): VitePress guide pages, tutorials that
run each step in the page, and a TypeDoc API reference, built by `npm run docs:build` into
`docs/.vitepress/dist/`.

## Contributing

Issues and pull requests are welcome. A change comes with tests for what it does (see
[Running the tests](#running-the-tests)), keeps the README, the docs
and the demos true to the code, and adds no runtime dependencies. Images, audio and other media
are hosted on `cdn.iioinc.com`, not committed; the one exception is the README's own image in
`.github/assets/`. Pull requests go to `main` and need CI to pass.

## Running the tests

| Command | What it does |
|---|---|
| `npm test` | Runs every test in `tests/` and `templates/` once with Vitest. |
| `npm run test:watch` | Vitest in watch mode: reruns the tests a change affects. |
| `npm run coverage` | Runs the tests once with V8 coverage; fails if coverage drops under the floor in `vite.config.ts`. |
| `npm run lint` | Runs iio Engine's own `npx iioengine lint` on `src/`, against `iio.config.json`: each layer imports only the layers below it, `src/kernel/` type-checks with no browser and names no clock or unseeded chance, and files stay under the size limit. |
| `npm run test:package` | Builds, packs the tarball and installs it in an empty project, as a game would: checks every entry loads, that `iioengine/kernel` type-checks with no browser types, and that Box2D stays optional. |
| `npm run lint:package` | Builds, then checks the package with [publint](https://publint.dev) and [Are the types wrong?](https://arethetypeswrong.github.io) (types resolve for ES module, CommonJS, bundler and node10 users, for every entry). |

The tests run in Node; no browser is needed. Tests that touch the DOM (canvas, input, clicks)
start with `// @vitest-environment happy-dom`, which runs them under
[happy-dom](https://github.com/capricorn86/happy-dom); since happy-dom does not draw, they give
the canvas a stand-in 2D context. The Box2D tests
(`tests/box2d.test.ts`) run real physics with `box2d3-wasm`, which `npm install` adds as a dev
dependency.

Run one file, or the tests whose name matches a pattern:

```bash
npx vitest run tests/scene.test.ts
npx vitest run tests/scene.test.ts -t "timers"
```

`npm run coverage` prints a summary (statements, branches, functions, lines) and writes an HTML
and `lcov` report to `coverage/` (not committed): open `coverage/lcov-report/index.html` to see
each file with its uncovered lines highlighted. For a per-file table in the terminal, run
`npx vitest run --coverage --coverage.reporter=text`.

`test:package` and `lint:package` build first; pass `-- --no-build` to reuse the current `dist/`.

On GitHub, the [CI workflow](.github/workflows/ci.yml) runs the type check, `lint`, `coverage`, the build,
`test:package`, `lint:package`, the docs build (`docs:build`, which fails on a dead link or a TypeDoc
warning) and a dry run of the npm publish on Node 22 and 24 for every pull
request and push to `main`; pull requests need it green to merge.

## Releasing

Each version is an annotated `vX.Y.Z` tag on `main` and a GitHub Release from that tag; publishing
the release is what publishes to npm, from GitHub Actions, never from a laptop.

1. Open a pull request that sets the version and dates the changelog:
   `npm version 2.1.0 --no-git-tag-version` (updates `package.json` and `package-lock.json`), the
   same version in `iio.version` in `src/index.ts`, and the `Unreleased` entries in
   [CHANGELOG.md](CHANGELOG.md) moved under `## [2.1.0] - YYYY-MM-DD`, with its compare link.
   Merge it once CI is green.
2. Tag the merged commit on `main` and push the tag:
   `git tag -a v2.1.0 -m "iio Engine 2.1.0" && git push origin v2.1.0`.
3. Create the GitHub Release from the tag, with the changelog entry as its notes:
   `gh release create v2.1.0 --title "iio Engine 2.1.0" --notes-file notes.md`.
4. Publishing the release starts the [release workflow](.github/workflows/release.yml). Its first
   job checks out `refs/tags/vX.Y.Z`, checks that the tag is `v` + the version in `package.json`,
   still points at the commit the run started for (the one the provenance names) and is on `main`, runs the same checks as CI and packs the tarball. Its second job, the only one
   that can request an OIDC token, installs nothing, checks out the commit the first job packed,
   checks the tag still points at it, and publishes that tarball with
   [`scripts/release.mjs`](scripts/release.mjs) (`npm publish --provenance --access public`)
   through npm's trusted publishing: no npm token in the repository, and the npm page links the
   package to the commit and workflow run that built it.

5. Deploy the docs: in Leviathan, Actions → Deploy iio Engine docs, version `2.1.0`. It builds
   docs.iioengine.com from the tag (`npm ci && npm run docs:build`) and uploads it.

Versions with a prerelease part, such as `2.1.0-rc.1`, go out under the `next` dist-tag
(`npm install iioengine@next`); other versions become `latest`.

The publish command is tested before a release: CI runs it with `--dry-run` on every pull request,
and the release workflow can be run by hand (Actions → Release → Run workflow, "dry-run" ticked) to
run every step of a release, npm login included, without publishing; if its log warns "This
command requires you to be logged in", trusted publishing is not set up yet. If a release's workflow
fails, fix the cause and re-run it; run by hand on the tag with "dry-run" unticked, it publishes that
tag.

**One-time setup on npmjs.com.** In the `iioengine` package's Settings → Trusted publishing, add a
GitHub Actions publisher: user `sbiermanlytle`, repository `iioengine`, workflow `release.yml`, no
environment. Then, under Publishing access, choose "Require two-factor authentication and disallow
tokens"; trusted publishing still works. Trusted publishing needs npm 11.5.1 or later, which the
workflow checks for. As a fallback only, a granular npm access token with publish rights for
`iioengine` in the `NPM_TOKEN` repository secret is used when trusted publishing is not set up
(and not at all once tokens are disallowed).

## License

MIT. See [LICENSE](LICENSE).
