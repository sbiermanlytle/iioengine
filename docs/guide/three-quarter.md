# Three-quarter

The view of many top-down RPGs: the ground seen at an angle, so things with height show their
fronts, and a character can walk behind a tree. It has the [top-down](./top-down) axes (x right, y
down the screen) plus `z`, the height above the ground.

```ts
iio.threeQuarter({ unit: 32, tilt: 0.75 })
```

- `unit` is pixels per world unit across the screen and upwards (default 32).
- `tilt` is how much of a unit of ground depth shows on screen, from 0.05 to 1 (default 0.75).
  Lower looks more side-on; 1 is top-down with heights drawn on top.

A point is drawn at `x · unit` across and `(y · tilt − z) · unit` down. Within a layer, things
lower on the screen draw in front. Upright sprites stand on their `pos` (the anchor is their bottom
centre), so give tall things a small collider at their base: their feet, not the whole drawing.

Ground tiles, shadows and markers need `{ flat: true }`, so they lie on the ground and are squashed
by the tilt. Without it a shape stands upright, facing the screen.

## A complete scene

A garden with trees whose canopies hide the player walking behind them, and a wall built from a
flat top face and an upright front face.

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

A bobbing pickup floats with a child whose `pos.z` changes:
`onUpdate(e) { e.pos.z = 0.3 + Math.sin(e.animTime * 3) * 0.08 }`.

## Changing the tilt

`tilt` is fixed when the projection is made, so to tilt the camera while the game runs, make a new
projection and assign it: `game.projection = iio.threeQuarter({ unit: 48, tilt: 0.6 })`.

## Demo

[`garden`](https://github.com/sbiermanlytle/iioengine/tree/main/demos/garden): the three-quarter
view, walking behind trees, and tilting the camera.
