# Building games with iio Engine 2: a guide for coding agents

This file is for an agent writing a game that **uses** `iioengine` from npm. It ships inside the
package, so `node_modules/iioengine/GUIDE.md` always describes the version that is installed
(iioengine 2.x). It is not about developing the engine itself.

Read the mental model first, then the recipe closest to the game you are making, then the list of
mistakes. Every code block here typechecks against the package.

- [Setup](#setup)
- [The mental model](#the-mental-model)
- [Recipes](#recipes): [top-down](#top-down), [three-quarter](#three-quarter),
  [platformer](#platformer-side-scroller), [isometric](#isometric), [racer](#racer),
  [grid or board game](#grid-or-board-game), [physics with Box2D](#physics-with-box2d),
  [sprites, sounds and animation](#sprites-sounds-and-animation),
  [a platformer from a manifest](#a-platformer-from-a-manifest), [your own behaviour](#your-own-behaviour), [mounting in a framework](#mounting-in-react-or-another-framework)
- [Mistakes to avoid](#mistakes-to-avoid)
- [Where to look things up](#where-to-look-things-up)

## Setup

```bash
npm install iioengine            # the engine; no runtime dependencies
npm install box2d3-wasm          # only if the game uses physics (iioengine/box2d)
```

iio is an ES module with TypeScript types. Any bundler works; Vite needs no configuration, including
for Box2D's wasm. A page needs only an element to draw in:

```html
<div id="game" style="position: fixed; inset: 0"></div>
<script type="module" src="./main.ts"></script>
```

```ts
import * as iio from 'iioengine'

const game = iio.start('#game', { projection: iio.topDown({ unit: 32 }), background: '#14161c' })
game.add({ pos: [0, 0], sprite: iio.rect(1, 'tomato'), behaviors: [iio.spin(1)] })
```

`iio.start` takes a CSS selector, a container (iio adds a canvas that fills it) or a `<canvas>`. The
camera starts at world `[0, 0]`, which is the middle of the screen.

## The mental model

**World units, not pixels.** Every position, size, speed and collider is in world units. `pos: [x,
y]` is a point on the ground; `pos: [x, y, z]` lifts it `z` units up. A sensible unit is "one tile"
or "one metre". The projection decides how many pixels a unit is. Only `fixed` entities (HUD) use
pixels.

**Projections are the view.** A projection turns world positions into screen pixels, says what
draws in front of what, and turns the pointer back into a ground point
(`game.input.pointer.world`).

| Projection | World axes | Default anchor | Draw order inside a layer |
|---|---|---|---|
| `iio.topDown({ unit })` | x right, y **down** | centre | lower on screen in front |
| `iio.threeQuarter({ unit, tilt })` | x right, y down, z up | bottom centre | lower on screen in front |
| `iio.isometric({ tile: [w, h] })` | x down-right, y down-left, z up | bottom centre | higher `x + y` in front |
| `iio.sideScroller({ unit, gravity })` | x right, y **up** | centre | layers only |
| `iio.road({ track })` | x across the road, y along it, z up | bottom centre | nearer in front |

`unit` is pixels per world unit (default 32); isometric's `tile` is the pixel size of one ground
diamond (default `[64, 32]`). `game.projection = other` swaps the view while the game runs: the
same entities, positions and rules, drawn another way. Top-down, three-quarter and isometric share
axes (x, y on the ground), so one game can switch between them. The side-scroller is y-up and the
road is its own world, so games are written for those.

**Entities.** `game.add({...})` returns an `Entity`. Its options: `pos`, `sprite` (what you see),
`collider` (what collides, separate from the sprite), `tags`, `behaviors`, `layer`, `rotation`
(radians), `scale`, `alpha`, `anchor`, `pivot`, `visible`, `fixed`, `children`, `onUpdate`,
`integrate` and `data`. Children's `pos` is relative to their parent and they move with it.
`entity.remove()` (or a behaviour returning `'remove'`) removes it and its children at the end of
the update. `game.find('tag')` lists entities with a tag, children included.

**Sprites are data.** `iio.rect(size, color)`, `circle`, `ellipse`, `poly`, `line`, `text`, images
and animations are plain objects; assign `entity.sprite = ...` to change what an entity looks like.
Shapes stand upright facing the screen; `{ flat: true }` lays a shape on the ground, so a square
tile becomes a diamond in isometric and squashes in three-quarter. Ground tiles should be flat.

**Behaviours.** A behaviour is an object `{ init?(entity), update?(entity, dt) }` attached to one
entity. Built in: `velocity`, `acceleration`, `drift`, `spin`, `spinAcceleration`, `fade`, `shrink`,
`bounds`, `tween`, `bezier`, `animator`, `platformer` and `carHandling`. `dt` is seconds. Each
factory call makes a new object: call it once per entity. Entities also have `vel` (units per
second) and `spin` (radians per second) that move them after behaviours run, and an `onUpdate(e,
dt)` callback.

**Collisions are rules between tags.** `game.collide('player', 'coin', (player, coin) => ...)` runs
the handler whenever an entity tagged `player` overlaps one tagged `coin`. `{ response: 'block' }`
also pushes the **first** entity out of the second. Colliders: `{ box: [w, h] }`, `{ circle: r }`,
`{ ellipse: [rx, ry] }`, `{ poly: [[x, y], ...] }` (convex), `{ line: [[x1, y1], [x2, y2]] }`, each
with an optional `offset`. Boxes and circles never rotate; the others turn with `rotation`.
Tilemap tiles with `solid: true` get a 1×1 box and the tag `solid`.

**One fixed-step update, drawn with interpolation.** The game updates 60 times a second (change
with `fixedStep`) whatever the frame rate, and draws between the last two updates. One update runs,
in order:

1. input: `input.on('press' | 'release', ...)` handlers and `game.onClick` handlers;
2. `game.onUpdate(dt)` listeners;
3. timers due (`game.every`, `game.after`, on game time, so they pause with the game);
4. each entity: its behaviours in order, then its `onUpdate`, then `pos += vel * dt` and
   `rotation += spin * dt` (unless `integrate: false`);
5. `game.onAfterUpdate(dt)` listeners (Box2D steps here);
6. collision rules (`game.collide`), which push and call handlers;
7. removals, reported to `game.onRemove` listeners; then the camera follows.

**Layers and draw order.** Entities are sorted: `fixed` entities on top of everything; then by
`layer` (higher in front; tilemaps default to `-1`); then by the projection's depth; then the
higher `z`; then the one created later. Use layers for "always under" (floors, shadows) and "always
over" (effects); let depth handle walking in front of and behind things.

**The camera.** `game.camera.follow(entity, { lerp, deadzone })`, `moveTo([x, y])`, `zoom` and
`bounds: { min, max }` (limits for the camera's centre, in world units). `game.width` and
`game.height` are the canvas size in CSS pixels; `game.onResize((w, h) => ...)` hears changes.

**Input.** Name actions, then ask about them:
`game.input.map({ jump: ['space', 'w', 'pad:a'] })`, then `isDown('jump')`, `wasPressed('jump')`
(true for one update) or `game.input.on('press', 'jump', fn)`. Key names are
`KeyboardEvent.key` in lower case (`'arrowleft'`, `'a'`, `'space'`, `'enter'`); the pointer is
`'pointer'`, `'pointer:right'`, `'pointer:middle'`; gamepad buttons are `'pad:a'` … `'pad:right'`.
`game.input.pointer` has `x`, `y` (CSS pixels) and `world` (the ground point under it). Keys reach
the game only while its canvas has focus.

**HUD.** An entity with `fixed: true` is drawn in screen pixels over the world, ignoring the camera:
`pos` is pixels from the top-left, text `size` is pixels.

## Recipes

Each recipe is a complete `main.ts`. They assume a page with `<div id="game">` filling the window.

### Top-down

Walk around a walled map collecting coins. The pattern for most 2D games: a tilemap for the level,
a player moved by setting `vel`, `block` against walls, a handler for pickups, a following camera
and a HUD.

```ts
import * as iio from 'iioengine'

const MAP = [
  '############',
  '#@...o.....#',
  '#.####..o..#',
  '#....#.....#',
  '#.o..#..####',
  '#..........#',
  '############',
]

const game = iio.start('#game', { projection: iio.topDown({ unit: 40 }), background: '#14161c' })
game.canvas.focus() // keys only reach a focused canvas
game.input.map({
  left: ['arrowleft', 'a', 'pad:left'],
  right: ['arrowright', 'd', 'pad:right'],
  up: ['arrowup', 'w', 'pad:up'],
  down: ['arrowdown', 's', 'pad:down'],
})

// One child entity per tile, tile (col, row) covering x col..col+1 and y row..row+1.
game.add(
  iio.tilemap({
    rows: MAP.map((row) => row.replace(/[@o]/g, '.')),
    tiles: {
      '#': { sprite: iio.rect(1, '#4c566a', { flat: true }), solid: true },
      '.': { sprite: iio.rect(1, '#232733', { flat: true }) },
    },
  }),
)

/** Calls fn with the centre of every cell holding ch. */
const each = (ch: string, fn: (x: number, y: number) => void) =>
  MAP.forEach((row, y) => [...row].forEach((c, x) => c === ch && fn(x + 0.5, y + 0.5)))

each('o', (x, y) => {
  game.add({ pos: [x, y], sprite: iio.circle(0.25, '#ebcb8b'), collider: { circle: 0.25 }, tags: ['coin'] })
})

let start: [number, number] = [1.5, 1.5]
each('@', (x, y) => (start = [x, y]))
const player = game.add({
  pos: start,
  sprite: iio.rect(0.6, '#88c0d0'),
  collider: { box: [0.6, 0.6] },
  tags: ['player'],
  onUpdate(e) {
    const dx = Number(game.input.isDown('right')) - Number(game.input.isDown('left'))
    const dy = Number(game.input.isDown('down')) - Number(game.input.isDown('up'))
    e.vel.set(dx, dy).normalize().scale(5) // 5 world units per second
  },
})

let score = 0
const hud = game.add({ fixed: true, pos: [16, 24], sprite: iio.text('Coins 0', { size: 16, align: 'left' }) })

game.collide('player', 'solid', undefined, { response: 'block' }) // the player stops at walls
game.collide('player', 'coin', (_player, coin) => {
  coin.untag('coin') // so the rule does not fire again while it fades
  coin.collider = null
  coin.addBehavior(iio.fade(0.3)) // removes the coin when it has faded
  score++
  hud.sprite = iio.text(`Coins ${score}`, { size: 16, align: 'left' })
})

game.camera.follow(player, { lerp: 0.15 })
game.camera.moveTo(start)
```

Swap the projection for `iio.isometric({ tile: [64, 32] })` and the same code is an isometric game
(see [Isometric](#isometric)).

### Three-quarter

The view of many top-down RPGs: ground seen at an angle (`tilt`), things with height show their
fronts, and a character can walk behind a tree. Same axes as top-down plus `z`. Upright sprites
stand on their `pos` (anchor bottom centre), so give tall things a small collider at their base.

```ts
import * as iio from 'iioengine'

const game = iio.start('#game', { projection: iio.threeQuarter({ unit: 48, tilt: 0.75 }), background: '#14161c' })
game.canvas.focus()
game.input.map({ left: ['arrowleft', 'a'], right: ['arrowright', 'd'], up: ['arrowup', 'w'], down: ['arrowdown', 's'] })

// Flat grass under everything.
game.add({ pos: [0, 0], layer: -1, sprite: iio.rect([20, 14], '#46623f', { flat: true }) })

/** A shadow on the ground, under its parent's other parts. */
const shadow = (radius: number): iio.EntityOptions => ({ sprite: iio.circle(radius, '#00000040', { flat: true }), layer: -0.5 })

// A tree: the trunk blocks; the canopy floats 0.55 units up and hides whoever walks behind it.
function tree(x: number, y: number): void {
  game.add({
    pos: [x, y],
    sprite: iio.rect([0.25, 0.7], '#6b4f3a'),
    collider: { box: [0.4, 0.3] },
    tags: ['solid'],
    children: [shadow(0.55), { pos: [0, 0, 0.55], sprite: iio.circle(0.7, '#5e8c4f') }],
  })
}
tree(-3, -1)
tree(2, 2)
tree(4, -2)

// A wall block: a flat top face one unit up, and an upright front face on its near edge.
function wall(x: number, y: number): void {
  game.add({
    pos: [x, y],
    collider: { box: [1, 1] },
    tags: ['solid'],
    children: [
      { pos: [0, 0, 1], sprite: iio.rect(1, '#8a94a6', { flat: true }) },
      { pos: [0, 0.5], sprite: iio.rect(1, '#5d6678') },
    ],
  })
}
for (let x = -2; x <= 2; x++) wall(x + 0.5, -4.5)

const player = game.add({
  pos: [0, 0],
  sprite: iio.rect([0.55, 0.9], '#88c0d0'),
  collider: { box: [0.5, 0.4] }, // the feet, not the whole drawing
  tags: ['player'],
  children: [shadow(0.35)],
  onUpdate(e) {
    const dx = Number(game.input.isDown('right')) - Number(game.input.isDown('left'))
    const dy = Number(game.input.isDown('down')) - Number(game.input.isDown('up'))
    e.vel.set(dx, dy).normalize().scale(5)
  },
})
game.collide('player', 'solid', undefined, { response: 'block' })
game.camera.follow(player, { lerp: 0.15 })
```

A bobbing pickup floats with a child whose `pos.z` changes: `onUpdate(e) { e.pos.z = 0.3 +
Math.sin(e.animTime * 3) * 0.08 }`.

### Platformer (side-scroller)

The side-scroller is **y-up**: positive y is up the screen, gravity pulls towards -y. Write the
level top row first and pass `yUp: true` to the tilemap so it is the right way up. The `platformer`
behaviour runs, jumps (with coyote time, a jump buffer and short hops when jump is let go early) and
needs a `block` rule against the ground with `ground: { up: [0, 1] }`.

```ts
import * as iio from 'iioengine'

const LEVEL = [
  '..............................',
  '..........o.o.................',
  '.........=====.......o........',
  '...o..................==......',
  '..===.......o.............F...',
  '.@.........===.........#######',
  '#########......################',
]
const H = LEVEL.length
/** The centre of the cell at (col, row), row 0 being the top row as written. */
const cell = (col: number, row: number): [number, number] => [col + 0.5, H - 1 - row + 0.5]
const find = (ch: string): [number, number] => {
  const row = LEVEL.findIndex((r) => r.includes(ch))
  return cell(LEVEL[row]!.indexOf(ch), row)
}

const projection = iio.sideScroller({ unit: 40, gravity: 32 })
const game = iio.start('#game', { projection, background: '#1d2433' })
game.canvas.focus()
game.input.map({ left: ['arrowleft', 'a', 'pad:left'], right: ['arrowright', 'd', 'pad:right'], jump: ['space', 'arrowup', 'w', 'pad:a'] })

game.add(
  iio.tilemap({
    rows: LEVEL.map((r) => r.replace(/[o@F]/g, '.')),
    yUp: true, // first row at the top
    tiles: {
      '#': { sprite: iio.rect(1, '#5b4a3f'), solid: true },
      '=': { sprite: iio.rect(1, '#d08770'), solid: true },
    },
  }),
)
LEVEL.forEach((row, r) =>
  [...row].forEach((ch, c) => {
    if (ch === 'o') game.add({ pos: cell(c, r), sprite: iio.circle(0.25, '#ebcb8b'), collider: { circle: 0.25 }, tags: ['coin'] })
  }),
)
game.add({ pos: find('F'), sprite: iio.rect([0.2, 1], '#bf616a'), collider: { box: [1, 1] }, tags: ['goal'] })

const start = find('@')
const run = iio.platformer({
  speed: 7,
  jump: 3.6, // world units high
  gravity: projection.gravity, // keep them equal
  controls: () => ({
    move: Number(game.input.isDown('right')) - Number(game.input.isDown('left')),
    jump: game.input.isDown('jump'),
  }),
})
const player = game.add({ pos: start, sprite: iio.rect([0.7, 0.9], '#88c0d0'), collider: { box: [0.7, 0.9] }, tags: ['player'], behaviors: [run] })

game.collide('player', 'solid', undefined, { response: 'block', ground: { up: [0, 1] } })
game.collide('player', 'coin', (_p, coin) => coin.remove())
game.collide('player', 'goal', () => game.pause())

game.onUpdate(() => {
  if (player.pos.y < -3) {
    // Fell off the world: back to the start.
    player.pos.set(...start)
    player.vel.set(0, 0)
    player.savePrev() // a teleport, not a move: don't draw it sliding there
  }
})
game.camera.follow(player, { lerp: 0.12, deadzone: [1.5, 1] })
game.camera.moveTo(start)
```

`run.grounded` says whether the player is standing. For parallax, move background entities in
`onUpdate` by a fraction of `game.camera.pos` and give them low layers.

### Isometric

Isometric uses the same ground axes as top-down: x runs down-right on screen, y down-left, z up.
Draw floors with `flat: true` so squares become diamonds; upright sprites stand on their `pos`.
`iio.cellAt(game.input.pointer.world)` gives the tile under the pointer. This example also switches
between isometric and top-down with a key, the same entities drawn two ways.

```ts
import * as iio from 'iioengine'

const SIZE = 8
const views = [iio.isometric({ tile: [64, 32] }), iio.topDown({ unit: 40 })]
let view = 0

const game = iio.start('#game', { projection: views[0]!, background: '#14161c' })
game.canvas.focus()
game.input.map({ switch: ['p'] })

const rows = Array.from({ length: SIZE }, () => '.'.repeat(SIZE))
game.add(iio.tilemap({ rows, tiles: { '.': { sprite: iio.rect(1, '#3b4252', { flat: true, outline: '#4c566a' }) } } }))

// A pillar on tile (2, 3): pos is the tile's centre; the upright sprite stands on it (anchor
// bottom centre), with a flat shadow on the ground under it.
game.add({
  pos: [2.5, 3.5],
  sprite: iio.rect([0.8, 2], '#d08770'),
  collider: { box: [1, 1] },
  tags: ['pillar'],
  children: [{ sprite: iio.circle(0.5, '#00000040', { flat: true }), layer: -0.5 }],
})

// Click a tile to put a marker on it.
game.input.on('press', 'pointer', () => {
  const [col, row] = iio.cellAt(game.input.pointer.world)
  if (col < 0 || row < 0 || col >= SIZE || row >= SIZE) return
  game.add({ pos: [col + 0.5, row + 0.5], sprite: iio.circle(0.3, '#ebcb8b', { flat: true }), layer: -0.5 })
})

game.input.on('press', 'switch', () => {
  view = (view + 1) % views.length
  game.projection = views[view]!
})

game.camera.moveTo([SIZE / 2, SIZE / 2])
```

Clicking finds things on the ground: `game.onClick('pillar', (pillar) => ...)` hits the pillar's
collider (or the footprint of its sprite), not the art rising above it. Give tall sprites a
collider the size of their base.

### Racer

`iio.road` is a pseudo-3D track seen from behind the car. World x is across the road (0 is the
middle), y is the distance along the track, z is height above the road. `roadSurface` draws the
road; `carHandling` drives on it. Things placed on the track follow its bends and hills. Image
sprites need a `size` in world units here so they shrink with distance.

```ts
import * as iio from 'iioengine'

const projection = iio.road({
  track: [
    { length: 200 },
    { length: 300, curve: 0.006, hill: 20 },
    { length: 250, curve: -0.01, hill: -20 }, // hills add up to 0 so the loop joins
    { length: 250 },
  ],
  halfWidth: 6,
})
const game = iio.start('#game', { projection, background: '#2b3a55' })
game.canvas.focus()
game.input.map({ throttle: ['arrowup', 'w'], brake: ['arrowdown', 's'], left: ['arrowleft', 'a'], right: ['arrowright', 'd'] })

game.add(iio.roadSurface(projection, { lanes: 3 }))
for (let y = 0; y < projection.length; y += 30) {
  for (const side of [-1, 1]) game.add({ pos: [side * (projection.halfWidth + 1.5), y], sprite: iio.rect([0.3, 1.2], '#eceff4') })
}

/** A car seen from behind, in world units. */
const car = (color: string): iio.EntityOptions[] => [
  { pos: [0, 0, 0.2], sprite: iio.rect([2, 0.75], color) },
  { pos: [0, 0, 0.95], sprite: iio.rect([1.3, 0.5], '#00000055') },
]

const traffic = game.add({ pos: [3, 120], collider: { box: [2, 3.5] }, tags: ['traffic'], behaviors: [iio.velocity([0, 35])], children: car('#a3be8c') })

const drive = iio.carHandling({
  road: projection,
  maxSpeed: 70,
  controls: () => ({
    throttle: game.input.isDown('throttle') ? 1 : 0,
    brake: game.input.isDown('brake') ? 1 : 0,
    steer: Number(game.input.isDown('right')) - Number(game.input.isDown('left')),
  }),
})
const player = game.add({ pos: [0, 0], collider: { box: [2, 3.5] }, tags: ['player'], behaviors: [drive], children: car('#bf616a') })
game.collide('player', 'traffic', undefined, { response: 'block' })

const hud = game.add({ fixed: true, pos: [16, 24], sprite: iio.text('', { size: 16, align: 'left' }) })
game.onUpdate(() => {
  // Laps: bring cars back to the start of the track without drawing them flying back.
  for (const e of [player, traffic]) {
    if (e.pos.y < projection.length) continue
    e.pos.y -= projection.length
    e.savePrev()
    if (e === player) game.camera.moveTo([game.camera.pos.x, game.camera.pos.y - projection.length])
  }
  hud.sprite = iio.text(`${Math.round(drive.speed * 3.6)} km/h${drive.offRoad ? ' (off road)' : ''}`, { size: 16, align: 'left' })
})
game.camera.follow(player)
```

### Grid or board game

A board game is a top-down game where one world unit is one square, and the board is fitted to the
screen by changing the projection's `unit` on resize. Clicks go through `iio.cellAt`. Keep the game
state in plain arrays; entities are only how it looks.

```ts
import * as iio from 'iioengine'

const COLS = 8
const ROWS = 8
const game = iio.start('#game', { projection: iio.topDown(), background: 'black', label: 'Board' })

// The board: squares are entities; the state is a plain array.
const pieces: (iio.Entity | null)[] = Array(COLS * ROWS).fill(null)
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    game.add({ pos: [c + 0.5, r + 0.5], sprite: iio.rect(1, (c + r) % 2 ? '#4c566a' : '#d8dee9') })
  }
}

// Click a square to place or remove a piece.
game.input.on('press', 'pointer', () => {
  const [c, r] = iio.cellAt(game.input.pointer.world)
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return
  const i = r * COLS + c
  const piece = pieces[i]
  if (piece) {
    piece.remove()
    pieces[i] = null
  } else {
    pieces[i] = game.add({
      pos: [c + 0.5, r + 0.5],
      layer: 1, // over the squares
      scale: 0.4,
      sprite: iio.circle(0.4, '#bf616a'),
      behaviors: [iio.tween({ scale: 1 }, 0.15, iio.easeOut)],
    })
  }
})

/** Fits the board to the canvas, centred. */
function fit(width: number, height: number): void {
  game.projection = iio.topDown({ unit: Math.max(1, Math.min(width / COLS, height / ROWS) * 0.9) })
  game.camera.moveTo([COLS / 2, ROWS / 2])
}
game.onResize(fit)
fit(game.width, game.height)
```

Turn-based games don't need `onUpdate` at all: change state in input handlers and update sprites
there. For a game loop on a grid (snake, falling blocks), use `game.every(seconds, tick)`; set the
timer's `seconds` to speed it up.

### Physics with Box2D

Rigid-body physics is a separate entry point, `iioengine/box2d`, backed by Box2D v3 from the
`box2d3-wasm` package, which **you must install**: `npm install box2d3-wasm`. Games that never
import `iioengine/box2d` don't load it. `box2d(game)` is async (it loads the wasm) and rejects with
an install message if `box2d3-wasm` is missing.

A body is a behaviour, `physics.body(options)`, shaped by the entity's collider. While an entity has
a body, Box2D moves it and writes `pos`, `rotation`, `vel` and `spin` back each update. Setting
those from game code passes the change on to the body (a teleport, or a new velocity), but don't
steer it every update with iio movement (`acceleration`, `platformer`, `block` rules): push it with
the body handle's `applyForce` and `applyImpulse`. `game.collide` rules skip bodies; use
`physics.onContact`. Gravity comes from a side-scroller's `gravity`; other views have
none (billiards, space).

```ts
import * as iio from 'iioengine'
import { box2d, type Drag } from 'iioengine/box2d'

const game = iio.start('#game', { projection: iio.sideScroller({ unit: 32, gravity: 20 }), background: '#0b0d12' })
const physics = await box2d(game) // gravity [0, -20] from the projection

// Static ground from solid tiles, merged so bodies slide along it smoothly.
game.add(
  iio.tilemap({
    rows: ['#..................#', '#..................#', '####################'],
    yUp: true,
    tiles: { '#': { sprite: iio.rect(1, '#4c566a'), solid: true, tags: ['ground'] } },
  }),
)
physics.solids('solid')

/** A crate: each one gets its own body behaviour. */
function crate(x: number, y: number): iio.Entity {
  return game.add({
    pos: [x, y],
    sprite: iio.rect(1, '#d08770'),
    collider: { box: [1, 1] },
    tags: ['crate'],
    behaviors: [physics.body({ density: 1, friction: 0.5, restitution: 0.2 })],
  })
}
for (let i = 0; i < 5; i++) crate(4 + i * 1.5, 6 + i)

const ball = game.add({
  pos: [10, 10],
  sprite: iio.circle(0.5, '#88c0d0'),
  collider: { circle: 0.5 },
  tags: ['ball'],
  behaviors: [physics.body({ restitution: 0.6 })],
})
physics.bodyOf(ball)?.applyImpulse([2, 0]) // body handle: velocity, applyForce, applyImpulse, setTransform...

physics.onContact('ball', 'crate', (_ball, crate, contact) => {
  crate.alpha = 0.6 // contact.point and contact.normal are in world units
})

// Grab and throw anything with the pointer.
let grab: Drag | null = null
game.input.on('press', 'pointer', () => (grab = physics.drag(game.input.pointer.world)))
game.onUpdate(() => grab?.moveTo(game.input.pointer.world))
game.input.on('release', 'pointer', () => {
  grab?.release()
  grab = null
})

game.camera.moveTo([10, 5])
```

More: `type: 'static' | 'kinematic' | 'dynamic'`, `sensor: true` with `physics.onSensor(sensorTag,
visitorTag, fn)` for triggers (pockets, goals), `physics.joint.revolute | prismatic | wheel |
distance | weld | motor`, `physics.raycast(from, to)`, `physics.at(point)`, and `physics.debugDraw =
true` to see the bodies. Box2D polygons have at most 8 points. Without gravity (top-down), give
bodies `linearDamping` so they slow down. For cross-origin-isolated pages, `box2d(game, { threads:
true })` uses the faster threaded build.

### Sprites, sounds and animation

Load assets before using them; `load` resolves with the same keys, typed: image paths become image
sprites, `{ sheet, grid }` becomes an animation, audio paths become sounds. Give images a `size` in
world units so they scale with the view (without one they draw at their pixel size times the
camera zoom, which suits pixel art at a fixed scale).

```ts
import * as iio from 'iioengine'

const game = iio.start('#game', { projection: iio.sideScroller({ unit: 48 }), pixelArt: true })
game.canvas.focus()
game.input.map({ left: ['arrowleft'], right: ['arrowright'], jump: ['space'] })

game.assets.basePath = '/assets/'
const art = await game.assets.load({
  idle: { sheet: 'hero-idle.png', grid: { w: 32, h: 32, fps: 6 } },
  walk: { sheet: 'hero-walk.png', grid: { w: 32, h: 32, fps: 12 } },
  coin: 'coin.png',
  jump: 'jump.ogg',
})

// Sizes in world units: the 32-pixel frames fill one unit.
const idle = { ...art.idle, size: [1, 1] as const }
const walk = { ...art.walk, size: [1, 1] as const }
const walkLeft = { ...walk, flipX: true } // mirrored, for walking left
const anim = iio.animator({ idle, walk, walkLeft }, 'idle')

const hero = game.add({ pos: [0, 0], collider: { box: [0.6, 1] }, behaviors: [anim] })
game.add({ pos: [3, 0], sprite: { ...art.coin, size: [0.5, 0.5] } })

game.onUpdate(() => {
  const move = Number(game.input.isDown('right')) - Number(game.input.isDown('left'))
  hero.vel.x = move * 4
  anim.play(move > 0 ? 'walk' : move < 0 ? 'walkLeft' : 'idle') // replaying the current one changes nothing
})
game.input.on('press', 'jump', () => art.jump.play({ volume: 0.5 }))
```

Audio starts after the player's first key or click (browsers require a gesture); iio unlocks it for
you. Images, audio and fonts belong in the game's own assets, not in code.

### A platformer from a manifest

`iioengine/templates/platformer` is a whole platformer to start from: give it images and a level and
it plays. Anything without an image, or whose image fails to load, is drawn with shapes, so an empty
`images` works too.

```ts
import { DEFAULT_SETTINGS, start, type PlatformerManifest } from 'iioengine/templates/platformer'

const manifest: PlatformerManifest = {
  version: 1,
  images: [
    // A sheet is a single row of even frames, drawn facing right.
    { role: 'player', animation: 'idle', url: '/art/hero-idle.png', frame: { w: 64, h: 64, count: 4, fps: 6 } },
    { role: 'player', animation: 'run', url: '/art/hero-run.png', frame: { w: 64, h: 64, count: 8, fps: 12 } },
    { role: 'enemy', animation: 'walk', url: '/art/slime.png', frame: { w: 48, h: 48, count: 4, fps: 8 } },
    { role: 'ground', url: '/art/grass.png' }, // the lower half also fills the ground beneath
    { role: 'background', url: '/art/sky.png', order: 0 }, // 0 is the farthest
    { role: 'background', url: '/art/trees.png', order: 1 },
  ],
  settings: {
    // '#' ground, '=' platform, 'o' coin, '@' start, 'F' flag, 'e' enemy, '.' empty.
    level: [
      '........o.o.........',
      '.......=====........',
      '.@............e...F.',
      '######...###########',
    ],
    speed: DEFAULT_SETTINGS.speed * 1.2,
  },
}

const el = document.querySelector<HTMLElement>('#game')!
const { ready, destroy } = start(el, manifest, { onStatus: (message) => console.log(message) })
await ready // the images have loaded, or failed and left their shapes
window.addEventListener('pagehide', destroy)
```

The other roles are `platform` and `pickup` (the coins); `npc` images are accepted but not drawn. A
character's animations are `idle`, `walk`, `run`, `jump` and `die`, and one that is missing is
replaced by another. To change the images or settings, call `destroy()` and `start()` again.
`preview: true` makes the game play itself. For a game that needs more than this, start from the
[platformer recipe](#platformer-side-scroller) instead.

### Your own behaviour

A behaviour is a plain object. Write a factory that returns a new one each call, keeping state in
the closure; return `'remove'` to remove the entity or `'done'` to drop just the behaviour.

```ts
import * as iio from 'iioengine'

/** Walks back and forth between minX and maxX at speed world units per second. */
function patrol(minX: number, maxX: number, speed: number): iio.Behavior {
  let dir = 1
  return {
    init(e) {
      e.vel.x = speed
    },
    update(e) {
      if (e.pos.x > maxX) dir = -1
      if (e.pos.x < minX) dir = 1
      e.vel.x = dir * speed // iio moves pos by vel after behaviours run
    },
  }
}

/** Removes its entity after seconds of game time. */
function lifetime(seconds: number): iio.Behavior {
  let left = seconds
  return {
    update(_e, dt) {
      left -= dt
      return left <= 0 ? 'remove' : undefined
    },
  }
}

const game = iio.start('#game', { projection: iio.topDown() })
for (let i = 0; i < 3; i++) {
  // A new behaviour object for each entity.
  game.add({ pos: [0, i * 2], sprite: iio.rect(1, '#bf616a'), behaviors: [patrol(-4, 4, 3), lifetime(10)] })
}
```

Built-ins compose the same way: `behaviors: [iio.velocity([0, -2]), iio.fade(1)]` floats a label up
while it fades out and is removed; `iio.tween({ x: 5, alpha: 0 }, 0.5, iio.easeOut, onDone)` eases
properties; `iio.bezier([[2, -3], [4, 0]], { seconds: 1, face: true })` moves along a curve;
`iio.bounds({ min: [0, 0], max: [20, 15] }, (e) => e.remove())` acts when it leaves an area.

### Mounting in React or another framework

One `Game` per mount, destroyed on unmount. `destroy()` stops the loop, removes listeners and the
canvas iio created.

```ts
import * as iio from 'iioengine'

/** Starts the game in `el` and returns a function that tears it down (a React effect's cleanup). */
export function mountGame(el: HTMLElement): () => void {
  const game = iio.start(el, { projection: iio.topDown(), label: 'My game' })
  game.add({ sprite: iio.circle(1, 'tomato') })
  return () => game.destroy()
}
```

`iio.Scene` is the simulation without a browser: `new iio.Scene()`, `scene.add(...)`,
`scene.step(1 / 60)`. Use it for tests of game rules and for servers.

## Mistakes to avoid

- **Sharing a behaviour between entities.** Behaviours keep state. `const fade = iio.fade(1)` added
  to ten entities fades one and breaks the rest. Call the factory once per entity.
- **Pixels instead of world units.** `pos`, sprite sizes, colliders and speeds are world units. A
  32-pixel tile at `unit: 32` is `iio.rect(1, ...)`, not `iio.rect(32, ...)`; a speed of 5 is five
  tiles a second. Only `fixed` entities (HUD), `lineWidth` and `dash` are pixels.
- **Using an asset before it loads.** `await game.assets.load({...})` first, then use what it
  returns. Don't build `new Image()` sprites by hand and draw them before `onload`.
- **Keys do nothing.** Keyboard input goes to the canvas only while it has focus. Call
  `game.canvas.focus()` after `start` (a click on the canvas also focuses it). Map keys as
  lower-case `KeyboardEvent.key` names: `'arrowleft'`, not `'ArrowLeft'` or `'left'`.
- **Two things moving one entity.** If something else sets `pos` (physics, a tween you drive by
  hand, a network update), set `integrate: false` so `vel` and `spin` don't also move it. Box2D bodies
  do this for you.
- **Teleports drawn as slides.** iio draws between the last two updates. After a jump in position
  (respawn, wrap-around, level change) call `entity.savePrev()`, and `camera.moveTo(...)` instead of
  letting a following camera swoop.
- **Moving by frame instead of by time.** Use `vel` (units per second) or multiply by `dt` (seconds)
  in `update`/`onUpdate`. Use `game.every`/`game.after`, not `setInterval`/`setTimeout`, so timers
  pause with the game.
- **Forgetting the side-scroller is y-up.** Up is +y there: jumps are positive `vel.y`, floors face
  `[0, 1]`, the tilemap needs `yUp: true`, and the `block` rule wants `ground: { up: [0, 1] }`. In
  every other view y goes down the screen.
- **A collision rule the wrong way round.** `game.collide(a, b, fn, { response: 'block' })` pushes
  entities tagged `a` out of those tagged `b`; `b` never moves. Put the mover first, and give both
  entities colliders: a sprite is not a collider.
- **A handler that fires every update.** A rule runs while the two overlap. For a pickup, `untag`
  it, clear its `collider`, or `remove()` it in the handler.
- **Upright ground.** Floors, shadows and markers on the ground need `{ flat: true }`; otherwise
  they stand up facing the screen in isometric and three-quarter views.
- **Rotating boxes.** `box` and `circle` colliders never turn. For a hitbox that turns with
  `rotation`, use a four-point `poly`.
- **Clicking tall sprites.** Clicks hit the ground under the pointer. In isometric and three-quarter
  views give tall things a collider the size of their base; text and images without `size` have no
  footprint, so give them a collider to make them clickable.
- **Drawing order fights.** Use `layer` for "always under/over" (tilemaps default to layer -1) and
  let the projection's depth handle the rest. Within a layer the side-scroller has no depth order:
  use layers there.
- **Rebuilding sprites every update.** Sprites are data; reuse them. Change `hud.sprite` only when
  the text changes, and don't create entities every frame without removing them.
- **Physics mixed with iio movement.** An entity with `physics.body()` is moved by Box2D: push it
  with `physics.bodyOf(e)!.applyImpulse(...)` or `applyForce`, not `acceleration` or `platformer`;
  detect hits with `physics.onContact`, not `game.collide`; and call `physics.solids('solid')` again
  after changing tiles. Each entity needs its own `physics.body()`. Remember to install `box2d3-wasm` and
  `await box2d(game)`.
- **Leaking games.** In a single-page app call `game.destroy()` when the view goes away.
- **Accessibility.** The canvas gets `role="application"` and an `aria-label` (pass `label`). For
  screen readers, mirror important status (score, game over) into an `aria-live` element.

## Where to look things up

- **Types and doc comments**: `node_modules/iioengine/dist/index.d.ts` (everything in
  `import * as iio from 'iioengine'`) and `node_modules/iioengine/dist/box2d/index.d.ts`
  (`iioengine/box2d`), and `dist/templates/platformer/index.d.ts` for the template. Every export is documented; the options interfaces (`EntityOptions`,
  `GameOptions`, `ShapeStyle`, `BodyOptions`, ...) list every option with its units and default.
  Read these rather than guessing an option name.
- **The README**: `node_modules/iioengine/README.md`, an overview of every feature.
- **The demos** (not in the package; one `demo.ts` each):
  <https://github.com/sbiermanlytle/iioengine/tree/main/demos>. `explore` (top-down and isometric),
  `garden` (three-quarter), `platformer`, `racer`, `minesweeper`, `tictactoe`, `snake`, `life`,
  `scrollshooter`, `box2d` and `billiards` (physics), `shapes`, `drawing`, `motion`.
- **The design document** (why things are as they are):
  <https://github.com/sbiermanlytle/iioengine/blob/main/docs/iio2-design.md>.
- **Issues**: <https://github.com/sbiermanlytle/iioengine/issues>.

When this guide and the `.d.ts` files disagree, the `.d.ts` files are right for the installed
version; say so rather than guessing.
