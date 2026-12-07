# Concepts

## World units, not pixels

Every position, size, speed and collider is in **world units**. `pos: [x, y]` is a point on the
ground, and `pos: [x, y, z]` lifts it `z` units up. A good unit is "one tile" or "one metre". The
projection decides how many pixels a unit is, so the same game can be drawn in any view, and at any
zoom.

A 32-pixel tile at `unit: 32` is `iio.rect(1, ...)`, not `iio.rect(32, ...)`, and a speed of 5 is
five tiles a second. Only `fixed` entities, the HUD, are placed in pixels.

## Projections are the view

A projection turns world positions into screen pixels, says what draws in front of what, and turns
the pointer back into a point on the ground (`game.input.pointer.world`).

| Projection | World axes | Default anchor | Draw order inside a layer |
|---|---|---|---|
| `iio.topDown({ unit })` | x right, y **down** | centre | lower on screen in front |
| `iio.threeQuarter({ unit, tilt })` | x right, y down, z up | bottom centre | lower on screen in front |
| `iio.isometric({ tile: [w, h] })` | x down-right, y down-left, z up | bottom centre | higher `x + y` in front |
| `iio.sideScroller({ unit, gravity })` | x right, y **up** | centre | layers only |
| `iio.road({ track })` | x across the road, y along it, z up | bottom centre | nearer in front |

`unit` is pixels per world unit (default 32). Isometric's `tile` is the pixel size of one ground
diamond (default `[64, 32]`).

`game.projection = other` swaps the view while the game runs: the same entities, positions and
rules, drawn another way. Top-down, three-quarter and isometric share their axes (x and y on the
ground), so one game can switch between them. The side-scroller is y-up and the road is a world of
its own, so games are written for those. Each view has its own page: [top-down](./top-down),
[three-quarter](./three-quarter), [isometric](./isometric), [side-scroller](./side-scroller) and
[racer](./racer).

## The game

`iio.start(target, options)` creates a `Game` and starts it. A game owns its loop, renderer, camera,
input and assets. There is no global list of games and nothing on `window` that outlives
`destroy()`, so several games can share a page.

```ts
import * as iio from 'iioengine'

const game = iio.start('#game', {
  projection: iio.topDown({ unit: 32 }), // required: which view
  background: '#14161c',
  fixedStep: 1 / 60, // seconds per update (the default)
  pixelArt: false, // true keeps pixel art sharp when scaled
  paused: false, // true creates the game without starting its loop
  label: 'My game', // the canvas's accessible name (default "Game")
})
```

The other options are `pixelRatio` (defaults to the screen's) and `cellSize`, the collision grid's
cell size in world units. `game.width` and `game.height` are the canvas size in CSS pixels.
`game.pause()`, `game.resume()` and `game.destroy()` stop, restart and tear down the game.

The canvas gets `role="application"` and an `aria-label` from `label`. Since a canvas is only
pixels to a screen reader, mirror important status (the score, game over) into an `aria-live`
element of your own.

## Entities

`game.add({...})` adds an entity and returns it. It takes a position, a sprite (what you see), a
collider (what collides, separate from the sprite), tags, behaviours, a layer and children, among
others. [Entities and drawing](./entities) covers them.

```ts
const coin = game.add({
  pos: [3, 2],
  sprite: iio.circle(0.25, '#ebcb8b'),
  collider: { circle: 0.25 },
  tags: ['coin'],
  behaviors: [iio.spin(2)],
})
coin.remove()
```

## One fixed-step update, drawn with interpolation

The game updates 60 times a second (change it with `fixedStep`) whatever the frame rate, and draws
between the last two updates, so motion is smooth on any screen. Speeds are per second and `dt` is
in seconds, so nothing depends on the frame rate. Adding an entity doesn't draw anything by itself;
the loop draws once per frame.

One update runs, in order:

1. input: `game.input.on('press' | 'release', ...)` handlers and `game.onClick` handlers;
2. `game.onUpdate(dt)` listeners;
3. timers that are due (`game.every`, `game.after`);
4. each entity: its behaviours in order, then its `onUpdate`, then `pos += vel * dt` and
   `rotation += spin * dt` (unless it has `integrate: false`);
5. `game.onAfterUpdate(dt)` listeners (Box2D steps here);
6. collision rules (`game.collide`), which push entities apart and call their handlers;
7. removals, which `game.onRemove` listeners hear about; then the camera follows.

So move things during the update, in behaviours, `onUpdate`, timers or collision handlers, and the
drawing stays smooth. After a jump in position (a respawn, a wrap-around) call `entity.savePrev()`,
or the jump is drawn as a slide.

## Hooks

| Hook | Runs |
|---|---|
| `game.onUpdate(fn)` | each update, before the entities |
| `game.onAfterUpdate(fn)` | each update, after the entities and before collisions |
| `game.onRemove(fn)` | for each entity removed |
| `game.onResize(fn)` | when the canvas changes size, with its width and height in CSS pixels |
| `game.onDraw(fn)` | each frame after the entities are drawn, with an overlay that draws in world units |
| `game.onDestroy(fn)` | once, as the game is destroyed |

Each returns a function that removes the listener.

## Timers

Timers run on game time, so they pause with the game, and run in tests without a browser. Use them
instead of `setInterval` and `setTimeout`.

```ts
const tick = game.every(0.2, step) // every 0.2 seconds of game time
tick.seconds = 0.1 // faster: the next run comes 0.1 s after the last
game.after(3, () => game.add(boss)) // once, in 3 seconds
tick.cancel()
```

A long update runs a timer as many times as it fell due, in order.

## Scene: the game without a browser

`iio.Scene` is the simulation on its own: entities, behaviours, timers and collisions, with no
canvas, DOM or loop. Use it to test game rules, or to run a game on a server.

```ts
import * as iio from 'iioengine'

const scene = new iio.Scene()
const ball = scene.add({ pos: [0, 0], behaviors: [iio.velocity([2, 0])] })
scene.step(1) // one second
console.log(ball.pos.x) // 2
```
