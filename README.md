# iio Engine 2

A 2D game engine for the browser that draws the same game from different views: top-down,
three-quarter, isometric, side-scrolling and a pseudo-3D racer. Written in TypeScript with no runtime
dependencies.

> **Alpha.** `2.0.0-alpha` is published under the npm `next` tag. The API will still change.
> iio Engine 1 is in [`archived-v1/`](archived-v1/) and remains `iioengine@1` on npm.

```bash
npm install iioengine@next
```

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

## Concepts

- **World coordinates.** Every position is in world units. `pos: [x, y]` is on the ground and
  `pos: [x, y, z]` adds height. The projection turns world units into pixels.
- **Projections.** `iio.topDown({ unit })`, `iio.threeQuarter({ unit, tilt })`,
  `iio.sideScroller({ unit, gravity })`, `iio.isometric({ tile })` and `iio.road({ track })` decide where things are drawn, what is in front, and which world
  point is under the pointer. `game.projection` can be swapped while the game runs.
- **Entities.** `game.add({...})` takes a sprite, a collider, tags, behaviours, a layer and
  children, and returns the `Entity`. Sprite and collider are separate.
- **Behaviours.** `velocity`, `acceleration`, `spin`, `fade`, `shrink`, `bounds` and `tween`.
  They update with `dt`, so speed does not depend on frame rate. A behaviour is a plain object with
  `init` and `update`, so writing your own is easy. `fade` and `shrink` remove the entity when they
  finish, or hand it to an `onDone` callback instead. Entities also have `vel` and `spin` fields and
  an `onUpdate` callback.
- **Motion.** `spinAcceleration(a)` speeds up `spin` as `acceleration` does `vel`. `bezier(points,
  { speed | seconds, ease, face, onDone })` moves along a straight line, quadratic or cubic curve from
  where the entity is. Several `acceleration` behaviours add up; `drift(vel, acc?)` adds a separate
  velocity of its own (a conveyor belt, wind) that can be changed or removed on its own.
- **Pivot and visibility.** `pivot: [x, y]` turns an entity's drawing about a point other than `pos`.
  `visible: false` skips drawing an entity and its children while they keep updating.
- **Collisions.** `game.collide(tagA, tagB, fn, { response })` checks colliders through a spatial
  hash: `box`, `circle`, `ellipse`, convex `poly` and `line`. Ellipses, polygons and lines turn
  with the entity's `rotation`; boxes and circles stay upright. `response: 'block'` pushes the
  first entity out of the second by the shortest way; add `ground: { up, maxSlope }` so surfaces
  steeper than `maxSlope` push sideways, as walls.
- **Clicking entities.** `game.onClick('unit', (e) => ...)` (a tag or an entity) runs when the
  pointer is pressed on it; only the topmost entity under the pointer with a handler gets the
  press. `game.entitiesAt()` lists everything under the pointer, topmost first, and
  `entity.contains(point)` tests one entity. Hits are tested on the ground, against the collider
  or else the sprite's footprint, so in isometric and three-quarter views a tall sprite is found
  on the ground it stands on, not up its art.
- **Sprites.** Images, sprite-sheet animations (grid, Aseprite or TexturePacker JSON) and shapes:
  `rect`, `circle`, `ellipse`, `poly`, `line`, `text`. A `flat: true` shape lies on the ground, so a
  square becomes a diamond in isometric.
- **Drawing.** Anywhere a shape takes a colour it also takes `iio.linearGradient(from, to, stops)` or
  `iio.radialGradient(center, radius, stops)`, placed in the shape's own units so it turns and
  scales with it. Shapes take `shadow: { color, blur, offset }`, `dash`, `dashOffset`, `lineCap` and
  `lineJoin`. Images and animations take `flipX`, `flipY`, `cornerRadius`, `shadow` and `smooth`
  (per-sprite image smoothing). An entity with `clip: true` draws its children only inside its
  sprite.
- **Animation control.** `const anim = iio.animator({ idle, walk, jump }, 'idle')` as a behaviour,
  then `anim.play('jump', { repeat: 1, speed: -1, onComplete })`, `stop()`, `resume()`, `next()`,
  `prev()` and `anim.frame = 2`. Without it, an entity's `animSpeed` slows, holds or reverses its
  animation.
- **Tile maps.** `iio.tilemap({ rows: ['#..#'], tiles: { '#': { sprite, solid: true } } })`. Add
  `yUp: true` in a side-scroller so the first row is still the top.
  `iio.cellAt(game.input.pointer.world)` gives the [column, row] under the pointer.
- **Platformer.** `iio.platformer({ controls, speed, jump, gravity })` runs, jumps (with coyote time,
  a jump buffer and shorter jumps when the button is let go early) and lands on `solid` tiles.
- **Racing.** `iio.road({ track: [{ length, curve, hill }] })` draws a pseudo-3D track from behind
  the car, `iio.roadSurface(road)` lays the road, and `iio.carHandling({ controls, road })` drives
  on it. Give image sprites a `size` in world units so they shrink with distance.
- **Camera.** `follow` (with easing and a dead zone), `moveTo`, `zoom` and `bounds`.
- **Input.** Keyboard, pointer and gamepad, with action names: `game.input.map({ jump: ['space', 'pad:a'] })`,
  then `isDown`, `wasPressed` or `on('press', 'jump', fn)`. `game.input.pointer.world` is the ground
  point under the pointer; `pointer:right` and `pointer:middle` are the other mouse buttons. Keys reach the game while its canvas has focus (a click focuses it, or call
  `game.canvas.focus()`).
- **Assets.** `await game.assets.load({ hero: 'hero.png', run: { sheet: 'run.png', grid: { w: 32, h: 32 } }, jump: 'jump.ogg' })`.
- **Loop.** One fixed-step loop per game, drawing with interpolation. `game.pause()`,
  `game.resume()` and `game.destroy()`, so games can be mounted and unmounted (in React, for example).
- **Timers.** `game.every(seconds, fn)` and `game.after(seconds, fn)` run on game time, so they pause
  with the game. Set a timer's `seconds` to speed it up. `game.onResize((w, h) => ...)` hears about
  size changes.
- **Hooks.** Each update runs `onUpdate` listeners, timers, entity updates, `onAfterUpdate`
  listeners, collision rules, then removals. `game.onRemove(fn)` hears once about every entity leaving (removed, or moved out of the scene),
  and `game.onDestroy(fn)` about the game ending. `game.onDraw((overlay) => overlay.path(points, style))`
  draws world-space lines over the entities each frame. An entity with `integrate: false` keeps its
  `vel` and `spin` but leaves moving to something else, such as a physics engine.
- **Scene.** `iio.Scene` is the simulation without the browser, for tests and servers.

The full design and roadmap is in [docs/iio2-design.md](docs/iio2-design.md).

## Physics (optional)

Rigid-body physics comes from Box2D v3 through a separate entry point, `iioengine/box2d`. Box2D is
not installed with iio and is not in games that never import it; install it alongside iio:

```bash
npm install iioengine@next box2d3-wasm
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

- **Bodies.** `physics.body(options)` takes `type` (`dynamic`, the default, `kinematic` or `static`),
  `density`, `friction`, `restitution`, `linearDamping`, `angularDamping`, `gravityScale`,
  `fixedRotation`, `bullet`, `sensor` and `enabled`. Give each entity its own.
- **Shapes from colliders.** `box`, `circle`, convex `poly` (Box2D allows up to 8 points; more throws),
  `line` (a segment) and `ellipse` (an 8-point polygon of the same area, so approximate), each with
  its `offset`. While an entity has a body its `box` collider is swapped for the same rectangle as a
  `poly`, and an offset `circle` for an equal-radii `ellipse`, so clicking turns with the body as
  Box2D does. Assigning a new `collider` rebuilds the shape at the next step.
- **Syncing.** The world steps once per fixed update, after entity updates and before collision
  rules. Dynamic and kinematic bodies write `pos` (relative to the parent, parents first), `rotation`,
  `vel` and `spin` back to the entity; kinematic bodies move by `vel` and `spin`; static bodies follow
  their entity when it moves. Setting `pos`, `rotation`, `vel` or `spin` from game code passes the
  change on to the body. `rotation` turns the same way as Box2D's angle in every view. `z` is left
  alone, so physics works on the ground plane of any view.
- **The body handle.** `physics.bodyOf(entity)` has `velocity`, `angularVelocity`, `applyForce`,
  `applyImpulse`, `applyTorque`, `setTransform`, `awake`, `enabled` and `type`.
- **Contacts.** `physics.onContact(a, b, fn)` calls `fn(a, b, { point, points, normal })` when bodies
  tagged `a` and `b` start touching (the normal points from the first to the second);
  `onContactEnd`, `onSensor(sensor, visitor, fn)` and `onSensorEnd` work the same way. On ground from
  `solids()` each tile counts on its own, with its own tags: sliding from one tile onto the next
  begins a contact with the new tile and ends the one with the old. Collision rules
  (`game.collide`) skip entities with bodies, and iio warns once if a rule names one.
- **Joints.** `physics.joint.revolute`, `prismatic`, `wheel`, `distance`, `weld` and `motor` join two
  entities' bodies, or one and the world (`null`), at world anchors, with limits, motors and
  springs. Revolute, prismatic and wheel joints have a settable `motorSpeed`; distance joints a
  settable `length`, and with `limits` they go slack between them, like a rope. A joint goes when either body does.
- **Dragging.** `physics.drag(point)` grabs the dynamic body under a point and pulls it with a spring
  towards wherever `moveTo` says until `release()`.
- **Queries.** `physics.raycast(from, to)` gives the closest hit's entity, point and normal;
  `physics.at(point)` and `physics.inBox(min, max)` give entities, tiles from `solids()` included.
- **Debug drawing.** `physics.debugDraw = true` draws Box2D's shapes and joints over the game,
  through its projection, so it lines up in every view; pass `{ contacts: true, bounds: true }` for
  more.
- **Freeing.** Removing an entity destroys its body, removing the behaviour takes the body off and
  gives the entity its own collider back, and destroying the game frees the whole world
  (`physics.destroy()` does that sooner). iio deletes every Box2D value it makes.
- **Without a canvas.** `box2d()` needs only a game's `projection`, `scene`, `onAfterUpdate`,
  `onRemove` and `onDestroy`, so a server can run physics on an `iio.Scene`.

`box2d()` loads Box2D's `compat` build when called (about 240 KB gzipped: 212 KB of wasm and 27 KB
of JavaScript). `box2d(game, { threads: true })` uses the faster `deluxe` build on cross-origin
isolated pages, `box2d(game, { subSteps })` sets Box2D's sub-steps per update (4 by default), and
`box2d(game, { factory })` takes a Box2D factory loaded some other way, such as from a CDN. Without
`box2d3-wasm` installed, `box2d()` rejects with a message saying to install it. Vite serves and
bundles the wasm file with no extra configuration. The design is in
[docs/box2d-plan.md](docs/box2d-plan.md).

Two demos use it: `box2d` (iio 1's Box2D demo rebuilt: shapes rain into a box in the side-scroller,
and you grab and throw them with `drag()`) and `billiards` (top-down, no gravity, pockets are
sensors).

## Status

Done in this alpha: the core, top-down, three-quarter, isometric (basic depth sorting),
side-scroller and road projections, box, circle, ellipse, polygon and line collisions with
`block`, clicking on entities, the `platformer` and
`carHandling` behaviours, the Canvas 2D renderer, input, assets, the camera and optional Box2D
physics (`iioengine/box2d`). Demos: `explore` (top-down and isometric), `platformer`, `garden`
(three-quarter), `racer`, `shapes`, `drawing`, `box2d` and `billiards`.

Still to come: `slide`, isometric footprint sorting, a WebGL renderer and
parallax layers for side-scrollers.

## Using iio with coding agents

The package ships a guide for coding agents building games with iio: [`GUIDE.md`](GUIDE.md), at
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

## Developing

Node 22.12 or later (22, 24 or 26+, the versions Vitest 5 supports).

```bash
npm install
npm run dev         # demos at http://localhost:5173/demos/
npm run typecheck   # tsc over src, tests and demos
npm run build       # dist/: ES build, UMD build and type declarations
```

## Running the tests

| Command | What it does |
|---|---|
| `npm test` | Runs every test in `tests/` once with Vitest. |
| `npm run test:watch` | Vitest in watch mode: reruns the tests a change affects. |
| `npm run coverage` | Runs the tests once with V8 coverage; fails if coverage drops under the floor in `vite.config.ts`. |
| `npm run test:package` | Builds, packs the tarball and installs it in an empty project, as a game would: checks both entries load, and that Box2D stays optional. |
| `npm run lint:package` | Builds, then checks the package with [publint](https://publint.dev) and [Are the types wrong?](https://arethetypeswrong.github.io) (types resolve for ES module, CommonJS, bundler and node10 users, for `iioengine` and `iioengine/box2d`). |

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

On GitHub, the [CI workflow](.github/workflows/ci.yml) runs the type check, `coverage`, the build,
`test:package` and `lint:package` on Node 22 and 24 for every pull request and push to `main`;
pull requests need it green to merge.

## License

MIT. See [LICENSE](LICENSE). iio 1 in `archived-v1/` keeps its BSD 2-Clause license.
