# iio Engine 2 — design (2026-11-29)

iio 2 is a new version of iio Engine for 2D games that can be drawn from four camera views:
top-down, side-scroller, isometric and a 2D racer. It keeps what made iio 1 pleasant (one call to
start, declarative motion, collisions declared once, good defaults) and replaces the object model
underneath it. It is not backwards-compatible with iio 1.

Its first user is iio Varia, which generates game art in these views and needs to show that art in a
playable scene.

## Goals

- One engine, four views. Switching view is one option on `iio.start`; game code does not change
  for anything except the rules that are specific to a view (gravity, road curves).
- Keep iio's feel: short, declarative, chainable, sensible defaults.
- Typed from the start: TypeScript, ES modules, an npm package that a React page can import.
- Several games on one page, each created and destroyed cleanly.
- Fast enough for an isometric city with thousands of sprites.

## Non-goals

- 3D. The racer is a pseudo-3D road made of scaled 2D sprites, not a 3D scene.
- An editor or level-design tool.
- Compatibility with iio 1 code. iio 1 stays available in `archived-v1/` and on npm as `iioengine@1`.
- Rigid-body physics in the core. The core has collision detection with simple responses; Box2D
  physics is the optional `iioengine/box2d` entry point (see Physics below).

## The shape of the API

```ts
const game = iio.start(canvas, { projection: iio.isometric({ tile: [64, 32] }) })

const car = game.add({
  sprite: assets.car,                 // what you see
  collider: { box: [1, 2] },          // what collides, in world units
  pos: [4, 7],                        // world coordinates; the projection maps them to the screen
  behaviors: [iio.velocity([0, 2]), iio.fade(0.5)],
})

game.collide('bullet', 'enemy', (b, e) => { b.remove(); e.hit() })
game.camera.follow(car)
```

What this shows:

- `iio.start` takes a canvas (or a container element) and options, and returns a `Game`.
- The projection is the only thing that says which view this is. Swap `iio.isometric(...)` for
  `iio.topDown(...)`, `iio.sideScroller(...)` or `iio.road(...)` and the same entity is drawn in that view.
- An entity is plain data: what it looks like, what it collides with, where it is, and what it does.
- Behaviours replace iio 1's `vel`, `acc`, `rVel`, `fade` and `shrink` properties. They are small
  objects updated with `dt`, so they run at the same speed at any frame rate.
- Collisions are declared once between tags, as in iio 1 (`app.collision(a, b, fn)`).
- The camera follows an entity in world space; the projection turns that into screen pixels.

## Core concepts

### Game

```ts
const game = iio.start(target, {
  projection,               // required: which view
  background?: Color,
  pixelRatio?: number,      // defaults to devicePixelRatio
  fixedStep?: number,       // seconds per update; default 1/60
  cellSize?: number,        // collision grid cell size in world units
  pixelArt?: boolean,       // keep pixel art sharp when scaled
  paused?: boolean,         // create without starting the loop
  label?: string,           // accessible name for the canvas; default "Game"
  // to come: renderer?: 'canvas' | 'webgl', once the WebGL renderer exists
})

game.add(entityOptions): Entity
game.remove(entity)
game.collide(tagA, tagB, fn, options?)
game.camera
game.input
game.assets
game.pause() / game.resume()
game.destroy()           // stops the loop, removes listeners, frees textures
game.destroyed           // whether destroy() has run
```

A `Game` owns its loop, renderer, camera, input and assets. There is no global list of games and no
listeners on `window` that outlive `destroy()`, so React can mount and unmount games freely.

### World coordinates

Every position is in **world units**, never pixels. The projection decides what a unit is on screen.

- `pos: [x, y]` is the position on the ground plane.
- `pos: [x, y, z]` adds height above the ground. Top-down and side-scroller ignore `z` for placement
  but can use it for shadows; isometric lifts the sprite; the racer uses it for hills.
- Draw order comes from the projection (see below). `layer` overrides it for things like UI and
  backgrounds.

This is the main break from iio 1, where `pos` was in canvas pixels.

### Projection

```ts
interface Projection {
  readonly name: string
  readonly anchor: readonly [number, number]                // default sprite anchor for this view
  toScreen(p: XYZ, view: CameraView, out?: Vec2): Vec2       // CSS pixels
  toWorld(s: XY, view: CameraView, out?: Vec3): Vec3         // for picking: the ground point under s
  depth(p: XYZ, view?: CameraView): number                   // sort key within a layer; higher draws in front
  visible?(p: XYZ, view: CameraView): boolean                // left out: everything is drawn
  pixelsPerUnit(view: CameraView, p?: XYZ): number           // for sizing sprites measured in world units
}
```

| View | Constructor | World → screen | Draw order |
|---|---|---|---|
| Top-down | `iio.topDown({ unit: 32 })` | `x·unit, y·unit` | `layer`, then `y` |
| Three-quarter | `iio.threeQuarter({ unit: 32, tilt: 0.75 })` | `x·unit, (y·tilt − z)·unit` | `layer`, then `y` |
| Side-scroller | `iio.sideScroller({ unit: 32, gravity: 30 })` | `x·unit, −y·unit` (y up) | `layer`, parallax layers back to front |
| Isometric | `iio.isometric({ tile: [64, 32] })` | `(x−y)·w/2, (x+y)·h/2 − z·h` | `x + y`, then `z` |
| 2D racer | `iio.road({ track: [{ length, curve, hill }] })` | Perspective divide, with bends and hills along the track | Far to near |

A projection can also add rules specific to its view. `sideScroller` supplies gravity to the
`iio.platformer()` behaviour, and `road` owns the track (curves and hills per segment).

### Entity

```ts
game.add({
  pos: [x, y, z?],
  sprite?: Sprite | Animation | Shape,
  collider?: { box: [w, h] } | { circle: r } | { ellipse: [rx, ry] } | { poly: [x, y][] } | { line: [[x, y], [x, y]] },
  tags?: string[],
  behaviors?: Behavior[],
  layer?: number,
  anchor?: [ax, ay],        // which point of the sprite sits on `pos`; default set by the projection: centre for top-down and side-scroller, bottom-centre for isometric
  rotation?: number, pivot?: [px, py],   // drawing turns about pos + pivot (iio 1's `origin`), in world units scaled with the entity
  visible?: boolean,        // false skips drawing it and its children; they still update (iio 1's `hidden`)
  animSpeed?: number,       // how fast animTime runs; 0 holds, -1 plays backwards
  children?: EntityOptions[],
  onUpdate?(e: Entity, dt: number): void,
})
```

- **Sprite and collider are separate.** In isometric, a building's art is tall but its footprint is
  a diamond on the ground; in a side-scroller, a character's hitbox is narrower than its art.
- **Tags** drive collisions and lookups: `game.find('enemy')`.
- **Children** move with their parent (a turret on a tank).
- Entities are typed objects, not property bags. Setting an unknown option is a type error.

`Shape` (rect, circle, ellipse, polygon, line, text) is still a kind of sprite, so iio 1's quick
geometric drawing keeps working: `sprite: iio.rect([1, 1], 'red')`.

### Behaviours

```ts
interface Behavior {
  init?(entity: Entity): void
  update?(entity: Entity, dt: number): void | 'remove' | 'done'   // 'done' detaches the behaviour
}
```

Built in:

| Behaviour | Replaces in iio 1 | Notes |
|---|---|---|
| `iio.velocity(v)` | `vel` | Units per second |
| `iio.acceleration(a)` | `acc` | |
| `iio.spin(radiansPerSecond)` | `rVel` | |
| `iio.spinAcceleration(a)` | `rAcc` | Changes `spin` by `a` radians per second² |
| `iio.drift(vel, acc?)` | `vels`, `accs` | A velocity of its own on top of `vel`; several `acceleration`s already add up on `vel` |
| `iio.bezier(points, { speed \| seconds, ease, relative, face, onDone })` | — | Along a line, quadratic or cubic curve from the entity's position, at a steady speed along its length |
| `iio.animator(animations, initial?)` | `playAnim`, `stopAnim`, `nextFrame`, `prevFrame`, `animRepeats`, `onAnimComplete` | `play(name, { repeat, speed, frame, onComplete })`, `stop`, `resume`, `next`, `prev`, `frame` |
| `iio.fade(seconds, onDone?)` | `fade` | Removes the entity at alpha 0, or calls `onDone` instead |
| `iio.shrink(seconds, onDone?)` | `shrink` | Same, at scale 0 |
| `iio.bounds(rect, onExit)` | `bounds` | |
| `iio.platformer({ controls, speed, jump, gravity })` | — | Gravity, ground check, jumping (coyote time, jump buffer, short hops); side-scroller |
| `iio.carHandling({ controls, road, accel, grip })` | — | Speed, steering, bends, off-road slowdown; racer |
| `iio.gridMove({ speed })` | — | Tile-to-tile movement; top-down and isometric |
| `iio.tween(props, seconds, ease)` | — | Animate any number |

A behaviour is a plain object, so games write their own without subclassing anything.

**Animation control.** An `Animation` shows `frameAt(anim, entity.animTime)`, and `animTime`
advances by `dt × entity.animSpeed`, so a looping animation needs nothing else. `animator` takes a
named set of animations and runs `animTime` itself (it sets `animSpeed` to 0): it keeps time within
one pass, counts passes for `repeat`, holds the last frame (the first when playing backwards) when
they run out and calls `onComplete`. Calling `play` with the animation already playing the same way
changes nothing, so it can be called every update. iio 1's negative `fps` is `speed: -1`.

**Pivot.** iio 1's `origin` becomes `pivot`: an offset from `pos`, scaled with the entity, that
drawing turns about. Upright sprites get their screen position moved by `pivot − R(pivot)` (with y
flipped in y-up views); flat shapes turn their ground points about it before projecting, so it holds
in every view. Colliders do not turn, so `pivot` does not move them.

**Curves.** iio 1's `bezier` control points bent the edges of lines and polygons; iio 2 uses Bézier
curves for movement instead. `bezier` measures the curve in 64 straight pieces to move along it by
distance, so `speed` is steady and `ease` shapes distance, not the curve parameter.

### Collisions

```ts
game.collide('player', 'wall', fn, { response: 'block' })
game.collide('bullet', 'enemy', (b, e) => { b.remove(); e.hit() })
```

- Colliders are boxes, circles, ellipses, convex polygons and line segments, with a spatial hash
  in front so each entity is only tested against its neighbours. Ellipses, polygons and lines turn
  with the entity's `rotation` (offset included) and their hash bounds follow; boxes and circles
  stay upright, so a box is always axis-aligned (write a turning box as a four-point `poly`). A
  `poly` must be convex; a concave or self-crossing one throws when first used.
- `overlap(a, b)` returns the minimum translation vector: box and circle pairs by direct tests,
  everything else by the separating axis test. Against an ellipse the shortest push can lie
  between the axes the test needs, so more are tried and the best is refined; every push returned
  separates the shapes. Shapes that only touch do not overlap. This replaces iio 1's
  `collision.js` and its known problems: its tests only answered yes or no, so nothing could be
  pushed apart; a polygon checked against a line passed them to the line test the wrong way round,
  and a line wholly inside a polygon was missed; line crossings went through slopes, special-casing
  vertical lines; and the ellipse test answered "no collision" when it ran out of iterations.
- `response` is `'none'` (default: just call `fn`) or `'block'` (push out of the other collider).
  `ground: { up, maxSlope }` on a block rule makes upward-facing surfaces steeper than `maxSlope`
  push out sideways only, so a platformer slides down a steep curve instead of being lifted up it.
  Surfaces within 30° of flat always push straight out, so the sideways push is at most twice the
  overlap.
  Each push's surface normal is recorded in `entity.contacts` for the next update.
  `'slide'` (block, keeping the movement along the surface) is to come. Platformers and racers need
  these.
- Collisions happen in world space, so they work the same in every view.

### Camera

```ts
game.camera.follow(entity, { lerp: 0.1, deadzone: [2, 1] })
game.camera.moveTo([x, y])
game.camera.zoom = 2
game.camera.bounds = { min: [0, 0], max: [100, 60] }
```

The camera lives in world space. The projection uses it to turn world positions into screen
positions. Zoom, panning and limits work the same in every view.

### Loop

One loop per game, using `requestAnimationFrame` with a fixed update step:

1. Add the elapsed time to an accumulator.
2. While the accumulator holds at least `fixedStep`: run behaviours, `onUpdate` and collisions with
   `dt = fixedStep`.
3. Draw once, interpolating positions between the last two updates.

Nothing else redraws. Unlike iio 1, `add()` and `set()` do not trigger a draw, and entities do not
run their own loops.

### Rendering

```ts
interface Renderer {
  resize(width: number, height: number, pixelRatio: number): void
  begin(background: ColorLike | undefined): void
  drawFrame(frame: Frame, width: number, height: number, p: DrawParams, style?: ImageStyle): void
  drawShape(shape: Shape, p: DrawParams): void
  drawPath(points: readonly XY[], closed: boolean, style: ShapeStyle, alpha: number, toScreen?: (x, y) => XY): void  // flat shapes on the ground
  pushClip(region: ClipRegion): void  // a placed shape, or screen points of a flat one
  popClip(): void
  end(): void
  destroy(): void
}
// DrawParams: screen x, y, scale (pixels per world unit), rotation, alpha and anchor.
// Game does the projection, so a renderer only deals in screen pixels.
```

- **Styles are data on the sprite.** `color` and `outline` take a colour or a gradient
  (`iio.linearGradient`, `iio.radialGradient`) whose points are in the shape's own units: from the
  centre of a rect, circle or ellipse, in the points' coordinates for a poly or line. `Game` mirrors
  them with the shape in a y-up view, and for a flat shape passes `toScreen`, the projection from
  shape units to the screen, so a gradient lies on the ground with it. Canvas gradients are affine,
  so the renderer fits one through each gradient's own points (its ends, or its centre and radii);
  under perspective (`road`) those land exactly and the rest is a close fit. A radial gradient on a
  ground shape squashed by the view fills as an ellipse, but its outline uses circles of the same
  area, since stroking under the squash would stretch the line width and dashes too. Shadows (`color`, `blur`, `offset`),
  `dash`, `dashOffset` and line width are in screen pixels, so they look the same at any zoom.
  Images take `flipX`, `flipY`, `cornerRadius`, `shadow` and `smooth`; `Game` turns `cornerRadius`
  into pixels before the renderer sees it.
- **Clipping.** An entity with `clip: true` clips its descendants to its sprite's outline (an image
  clips to its rectangle). Draw order stays the global sort, so `Game` wraps each clipped entity's
  draw in `pushClip` / `popClip` for every clipping ancestor, outermost first.
- **Canvas 2D** backend first: no dependencies, enough for top-down and side-scroller demos.
- **WebGL** backend on PixiJS when isometric cities and the racer need it. Game code does not change.
- Both scale for high-DPI screens.

### Assets

```ts
const assets = await game.assets.load({
  car: 'car.png',
  explosion: { sheet: 'explosion.png', frames: 'explosion.json' },  // Aseprite or TexturePacker
  engine: 'engine.ogg',
})
```

- Promise-based, with progress events.
- Sprite sheets from Aseprite or TexturePacker JSON, plus iio 1's simple grid-of-frames form.
- Audio: one `AudioContext` per game, created when sounds first load. Browsers keep it suspended until
  a user gesture, so it is resumed on the first key or pointer press on the game, and again by
  `sound.play()` if it is still suspended (a Play button outside the canvas, for example).

### Input

```ts
game.input.isDown('left')
game.input.on('press', 'jump', fn)
game.input.map({ jump: ['space', 'w', 'pad:a'], left: ['a', 'arrowleft', 'pad:left'] })
game.input.pointer.world        // pointer position in world coordinates, via the projection
game.input.on('press', 'pointer:right', fn)   // also 'pointer:middle'
game.onClick('unit', (e) => select(e))        // a tag or an entity; { button: 'pointer:right' } for others
game.entitiesAt()                             // everything under the pointer, topmost first
entity.contains(game.input.pointer.world)
```

Clicking entities lives on `Game`, not `Input`, because finding what is under the pointer needs
the scene, the projection and the draw order, and `Input` knows none of them. A press goes to the
topmost entity under the pointer that has a click handler, and to every handler for it (entities
beneath do not get it); topmost is what draws in front: fixed entities, then higher layers, then
nearer depth.

"Under the pointer" is decided on the ground, in world units, so it works the same in every view.
The pointer's ground point at the entity's height (`pos.z`) must be inside its collider or, without
one, its sprite's footprint (turning about its `pivot`, as drawn): a `flat` shape as it lies; an upright sprite's bounding box centred on
its position, whatever its anchor. In isometric and three-quarter views upright art stands on that
footprint, so pressing a tree's canopy finds the ground behind the tree. Give a tall entity a
collider as big as its base to make that base the target. Fixed entities are tested in pixels:
a sprite placed by its anchor as drawn, a collider on the position plus its `offset` as always
(the anchor never moves a collider, so a top-left-anchored button's collider needs an `offset` of
half its size). Text, and image sprites without a `size`, need a collider to be
clickable.

Pointer events (mouse, touch and pen together), keyboard by `KeyboardEvent.key`, and gamepads. Input
listeners are attached to the game's canvas, so keys reach a game while its canvas has focus, and are
removed by `destroy()`. Once `pointer:right` is mapped or listened for, right clicks on the game do
not open the browser's context menu.

### Timers

```ts
const tick = game.every(0.2, step)   // on game time, so it pauses with the game
tick.seconds = 0.1                   // speed up: the next run comes 0.1 s after the last
game.after(3, () => game.add(boss))
tick.cancel()
```

`Scene` owns timers, so they run in tests without a browser. A long update runs a timer as many times
as it fell due, in order.

### Update order and hooks

Each fixed update runs: `savePrev` on every entity, `onUpdate` listeners, timers, entity updates
(behaviours, `onUpdate`, then `vel` and `spin` unless `integrate` is false), `onAfterUpdate`
listeners, collision rules, then removals, when `onRemove` listeners hear about each entity leaving.
`game.onDestroy` runs once as the game is destroyed. These are what an optional system such as
physics (see Physics (optional) below) plugs into: it steps after entity updates, owns the positions of
entities with `integrate: false`, and frees its own objects on removal and destroy.

## The four views

### Top-down

Ground tiles plus entities sorted by `y`, so things lower on screen draw in front. `iio.tilemap()`
draws a grid of tiles from a sprite sheet and gives each tile a collider when it is solid.

`iio.threeQuarter({ unit, tilt })` is the angled top-down view of many RPGs. Ground depth is
squashed by `tilt` and `z` lifts things up, so walls and trees show their fronts. Sprites stand on
their footprint (anchor bottom-centre) and sort by `y`, so a character walks behind a tree whose
trunk is further down the screen. A wall is a flat top face at `z = 1` plus an upright front face
on its near edge; the garden demo builds them this way.

### Side-scroller

Gravity is set on the projection, and the game passes it to `iio.platformer({ gravity:
projection.gravity, controls })`, which handles running, jumping and landing using `'block'` (with `ground: { up: [0, 1] }`)
collisions against tiles tagged `solid`. `controls` is a function read each update, so the same
behaviour works for keyboard, gamepad or an AI. `iio.tilemap({ yUp: true })` keeps the first row of
a level at the top. Background layers scrolling at fractions of the camera's speed (`parallax: 0.3`)
are to come; the platformer demo moves its scenery by hand for now.

### Isometric

Tiles are diamonds; `z` lifts sprites for height. Draw order is `x + y`, then `z`, with each entity's
footprint considered so tall buildings sort correctly against things behind them. `toWorld` turns a
click into a tile, using the diamond shape rather than the sprite's rectangle. The city builder's
Canvas 2D renderer (tile caching, depth sorting) is the starting point for this projection.

### 2D racer

`iio.road({ track })` builds a track from sections, each with a length, a curvature and a height
change. World `pos` for things on the road is `[sideways offset from the middle, distance along the
track, height above the road]`, so anything placed on the track follows its bends and hills. The
camera's position is the point it follows (the player's car); the eye sits `behind` it and `height`
above the road. Points are scaled by `1 / distance` (sprites too: `pixelsPerUnit` takes the
position), nearer things draw in front, and only things between the eye and `drawDistance` are drawn
(the `visible` hook on `Projection`). Bends are drawn relative to the way the camera faces, so a road
that keeps turning keeps sweeping away. A looping track (the default) joins its end to its start.

`iio.roadSurface(road)` lays flat strips for the road, rumble strips, lanes and grass. Each strip's
position is its far edge, so it sorts behind what stands on it and a hill crest hides what is beyond.

`iio.carHandling({ controls, road })` drives the player: throttle, brake and drag, steering that
quickens with speed, bends pushing the car outwards (`curve × speed² / grip`), and a lower top speed
off the road. A `block` collision that stops the car takes its speed. A top-down racer, steering by
heading in the top-down view, is to come.

## What carries over from iio 1

| iio 1 | iio 2 |
|---|---|
| `iio.Vector`, `iio.Color` | Ported to TypeScript almost unchanged |
| `iio.Gradient`, shadows, dashes, `clip`, `flip`, `rounding` | Sprite style data: `linearGradient` / `radialGradient` in shape units, `shadow`, `dash`, `clip: true` on the entity, `flipX` / `flipY` / `cornerRadius` on images |
| `iio.Ellipse` (`vRadius`) | `iio.ellipse([rx, ry])`, also `flat` on the ground |
| `iio.collision` shape tests | Rewritten as minimum-translation tests for every shape pair, behind a spatial hash |
| Shape geometry (`contains`, bounds, vertices) | Ported into `Shape` sprites and colliders |
| `SpriteMap` frame animation | Becomes `Animation`; also reads Aseprite and TexturePacker JSON |
| `Grid` | Becomes `iio.tilemap()` |
| `iio.start`, `add`, collisions declared once, motion as data | Same ideas, new signatures |
| `iio.loop`, per-object loops, redraw on `add`/`set` | Replaced by the single fixed-step loop |
| Pixel `pos`, shapes as game objects | Replaced by world coordinates, separate sprite and collider |
| Argument-guessing `create(...)` | Replaced by typed options |
| Grunt build, globals | TypeScript, ES modules, Vite |

## Repository layout

```
archived-v1/       iio 1.4 source, build and demos, unchanged
src/
  core/            Game, Loop, Scene, Entity, Camera
  math/            vec (Vec2, Vec3), colorMath (Color), ease
  projection/      projection.ts: topDown, threeQuarter, sideScroller, isometric; road.ts: road, roadSurface
  collision/       collider (shape tests), spatialHash, collisionSystem (rules and responses)
  render/          renderer (Renderer interface), canvasRenderer (pixi to come)
  assets/          loader, sprite sheets, audio
  input/
  behaviors.ts     velocity, acceleration, spin, spinAcceleration, drift, fade, shrink, bounds, tween, bezier, animator, platformer, carHandling
  sprite.ts        images, animations and shapes
  tilemap.ts       iio.tilemap()
  index.ts         the `iio` export
  box2d/           the optional `iioengine/box2d` entry point (Box2D physics)
templates/         whole games published as `iioengine/templates/<name>`: platformer, from a manifest of images
                   and settings
demos/             one demo per view, plus ports of iio 1 demos and the Box2D demos (box2d, billiards);
                   each a module, demo.ts, with start(el, options), listed in catalog.json
tests/             Vitest unit tests (math, collision, projections, loop, Box2D in Node)
docs/
```

### Physics (optional)

Box2D v3 physics lives in a second entry point of the same package, `iioengine/box2d`, built from
`src/box2d/`. Its Box2D, the `box2d3-wasm` package, is an optional peer dependency: `npm install
iioengine` does not install it, and a game that wants physics runs `npm install box2d3-wasm` too.
`box2d(game)` imports it only when called, so the core entry never references it, and the ES build
shares common code between the two entries in one chunk. The UMD build is the core only.
`npm run test:package` packs the package, installs it into an empty project and checks all of this.

**Why `box2d3-wasm`** (chosen in December 2026): it is Erin Catto's Box2D v3 compiled to WebAssembly,
maintained, typed and MIT-licensed, and it runs in Node, so the integration is tested against the
real engine. Box2D v3 stacks and settles far more stably than v2, handles fast objects better and is
much faster. The alternatives were older: `planck` (an actively maintained TypeScript port of Box2D
v2, the best plain-JavaScript option), `phaser-box2d` (a Box2D v3.0 port, unmaintained),
`@box2d/core` and `box2d-wasm` (v2.4, stale), and iio 1's `box2dweb` (v2.1, GPL). Its costs are
handled here: it loads asynchronously, so only `box2d()` is async; its C values must be freed, which
`src/box2d/` does so games never see them; it has one maintainer, so the API is iio's own and a
`planck` backend could stand in without changing games; and its threaded build needs a
cross-origin-isolated page, so `compat` is the default.

```ts
const physics = await box2d(game, { gravity, subSteps, threads, factory })
// Rejects with GAME_DESTROYED_MESSAGE, creating no world, if the game is destroyed while Box2D loads.
game.add({ collider: { box: [1, 1] }, behaviors: [physics.body({ type: 'dynamic', density: 1 })] })
physics.solids('solid')            // static chain ground from tagged tiles
physics.bodyOf(entity)             // the body handle, or null
physics.onContact('a', 'b', fn)    // and onContactEnd, onSensor, onSensorEnd
physics.joint.revolute(a, b, { at }) // prismatic, wheel, distance, weld, motor
physics.drag(point)                // grab and pull with a spring
physics.raycast(from, to); physics.at(point); physics.inBox(min, max)
physics.debugDraw = true
physics.destroy()                  // also run by game.destroy()
```

- `src/box2d/index.ts` loads Box2D and creates the world; `physics.ts` holds bodies, stepping,
  syncing, contacts, joints, dragging and queries; `joints.ts` joint options and frames; `shapes.ts`
  turns colliders into Box2D shapes; `solids.ts` outlines merged tiles; `debugDraw.ts` decodes
  Box2D's draw commands.
- **Bodies are behaviours.** `physics.body()` records the entity, turns off `integrate`, puts the
  entity on the collision system's ignore list, and swaps a `box` collider for the same rectangle as
  a `poly` (and an offset `circle` for an equal-radii `ellipse`), which turn with `rotation`, so
  iio's hit tests match the body at any angle. The Box2D body is created once the entity is in the game's scene, since only then are its
  parents, and so its world position, known. Removing the behaviour, removing the entity or
  destroying physics undoes all of it.
- **Collider to shape.** `box` → offset box polygon, `circle` → circle, convex `poly` (up to 8
  points) → polygon, `line` → segment, `ellipse` → 8-point polygon of equal area. Replacing
  `entity.collider` rebuilds the shape before the next step.
- **Each fixed update**, from `game.onAfterUpdate`: bodies whose behaviour is gone are taken off;
  each body takes in what game code changed (a moved `pos` or `rotation` teleports a moving body,
  a changed `vel` or `spin` sets its velocity; kinematic bodies always take `vel` and `spin`;
  static bodies follow their entity's world position); the world steps with the game's `dt` and
  `subSteps`; then every moving body's world position and angle are read, and written back parents
  first, each `pos` relative to its parent as just written. `rotation` continues past ±π instead
  of jumping, so drawing interpolates smoothly.
- **Collision rules ignore bodies.** `scene.collisions.ignore(entity)` returns a function that
  undoes it, counting callers; every rule skips ignored entities on both sides. Physics warns once
  if a rule names a body's tag.
- **`solids(tag)`** finds the tagged entities, merges their box colliders on a grid of their edges
  and traces the outline with the solid side on the left (anticlockwise, holes clockwise), which
  is the side Box2D's one-sided chains collide on. Each loop is one chain, so there are no inner
  corners to snag on. Other colliders become static shapes of their own.
- **Contacts and sensors.** After the step and write-back, physics reads Box2D's contact and sensor
  events (only for kinds with a rule), names each shape's entity, and then runs the matching handlers, so handlers can change the world. A
  handler that throws does not stop the others; its error is rethrown after. Box2D sees a merged run
  of `solids()` tiles as one shape, so a contact with it lasts while a body slides along the whole
  run. Physics follows each such contact every step, finds the tiles along the edge between its
  (at most two) points, and reports the change: a begin for each tile the body has moved onto, an
  end for each it has left, nothing for a tile it still touches. When the first contact rule is
  added, bodies already resting on such ground start being followed as they are, so their later
  moves onto other tiles are reported. Non-box colliders in `solids()` ground are Box2D shapes of
  their own, so a contact with one names that entity directly.
- **Joints and dragging.** Anchors and axes are given in world coordinates and turned into each
  body's local frame. The world end of a joint (`null`) is a shapeless static body at the origin.
  `drag()` is a Box2D motor joint from that body whose target frame moves; Box2D v3.2 has no mouse
  joint. Box2D destroys a body's joints with it, and the handles notice.
- **Queries** read Box2D's broadphase (`b2World_CastRayClosest`, `OverlapAABB` and a point test,
  `OverlapShape` with a box), and test `solids()` tiles with iio's own shapes. A body whose entity
  has just been added is created first, since behaviours start before `game.add` puts the entity in
  the scene.
- **Debug drawing** has Box2D write draw commands into a buffer in wasm memory, decodes them, and
  draws each as world points through `game.onDraw`, so it follows the projection.
- **Memory.** Every Box2D value iio creates is deleted straight after use, or reused (one scratch
  vector and rotation per world). A test creates and removes thousands of bodies and checks the
  wasm heap does not grow.

The npm package is `iioengine` (iio 1 is `iioengine@1`). iio 2 is published from `2.0.0` as the `latest` tag; changes are listed in `CHANGELOG.md`.

## Milestones

1. **Core.** Project setup, math, loop, entities, behaviours, Canvas 2D renderer, top-down projection,
   camera, input and assets. Port snake and the scroll shooter as demos.
2. **Collisions.** Shape tests from iio 1, spatial hash and responses, with unit tests.
3. **Isometric.** Projection, depth sorting, picking, tilemap, and the PixiJS renderer. A small city
   demo using the city builder's approach.
4. **Side-scroller.** Gravity, `platformer`, parallax layers. Port the platformer demo.
5. **2D racer.** `road` projection, track segments, `carHandling`.
6. **Varia.** Embed in a Kamino page and show Varia's generated assets in each view.

## Open questions

- Should the WebGL (PixiJS) renderer become the only one once it exists, or should Canvas 2D stay for
  small games with no dependency?
- How does Varia describe a scene: an iio 2 JSON scene format the engine loads, or code that Kamino
  writes against the API?
- Is a top-down racer worth its own projection, or is it always top-down plus `carHandling`?
