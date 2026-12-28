# Side-scroller

The view from the side, for platformers and anything with gravity. The side-scroller is **y-up**:
positive y is up the screen, and gravity pulls towards −y.

```ts
iio.sideScroller({ unit: 32, gravity: 30 }) // the defaults
```

- `unit` is pixels per world unit (default 32).
- `gravity` is the downward acceleration in world units per second² (default 30). The projection
  only holds it; pass it on to the behaviours that use it, as `iio.platformer({ gravity:
  projection.gravity })` below, and Box2D reads it from the projection.

Sprites are centred on their `pos`. There is no depth order within a layer, so use `layer` to put
the background behind and effects in front.

Because y is up:

- write a level top row first and pass `yUp: true` to `iio.tilemap`, so the first row is the top;
- a jump is a positive `vel.y`, and floors face `[0, 1]`;
- a `block` rule against the ground needs `ground: { up: [0, 1] }`.

## The platformer behaviour

`iio.platformer({ controls, speed, jump, gravity })` runs and jumps on `solid` tiles. It has coyote
time (a jump just after running off an edge still counts), a jump buffer (a jump pressed just
before landing happens on landing) and short hops when jump is let go early. `controls` is a
function read each update, so the same behaviour works for the keyboard, a gamepad or a computer
player. `run.grounded` says whether the player is standing.

## A complete game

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

## Slopes

`ground: { up: [0, 1], maxSlope }` on the `block` rule makes surfaces steeper than `maxSlope` act
as walls: the player slides down a steep curve instead of being lifted up it. See
[collisions](./collisions#blocking).

## Parallax

Background layers that scroll at a fraction of the camera's speed are to come as an option. For
now, move background entities in `onUpdate` by a fraction of `game.camera.pos`, and give them low
layers.

## A ready-made platformer

`iioengine/templates/platformer` plays a whole platformer from a manifest of images and settings,
and draws shapes for whatever has no image:

```ts
import { start } from 'iioengine/templates/platformer'

const { ready, destroy } = start(document.querySelector<HTMLElement>('#game')!, { version: 1, images: [] })
```

Its images, level characters and settings are in the [API reference](/api/).

## Tutorial

[Platformer](../tutorials/platformer) builds the `platformer` demo step by step: the tile map, the
`platformer()` behaviour, ground, and the camera's `follow` and `bounds`.

## Demos

- [`platformer`](https://github.com/sbiermanlytle/iioengine/tree/main/demos/platformer): the
  side-scroller and the `platformer()` behaviour.
- [`box2d`](https://github.com/sbiermanlytle/iioengine/tree/main/demos/box2d): Box2D physics in the
  side-scroller.
