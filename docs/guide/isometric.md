# Isometric

The ground is a grid of diamonds, as in city builders and tactics games. Isometric uses the same
ground axes as [top-down](./top-down), turned: x runs down-right on the screen, y down-left, and z
up.

```ts
iio.isometric({ tile: [64, 32] }) // one ground tile is a 64 × 32 pixel diamond (the default)
```

A point is drawn at `(x − y) · w/2` across and `(x + y) · h/2 − z · h` down, where `[w, h]` is
`tile`. Within a layer, a higher `x + y` draws in front, then a higher `z`.

- **Floors are flat.** Draw ground tiles, shadows and markers with `{ flat: true }`, so a square
  becomes a diamond. Without it a shape stands upright, facing the screen.
- **Upright sprites stand on their `pos`** (the anchor is their bottom centre), and `z` lifts them.
- **Clicks find the ground.** `game.input.pointer.world` is the ground point under the pointer, and
  `iio.cellAt(point)` the tile it is in. `game.onClick('pillar', fn)` hits the pillar's collider,
  or the footprint of its sprite, not the art rising above it, so give tall sprites a collider the
  size of their base.

## A complete scene

A board of tiles with a pillar on it. Clicking a tile puts a marker on it, and the P key switches
between isometric and top-down: the same entities, drawn two ways.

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

## Buildings wider than one tile

Each entity sorts by its position, so a building that covers several tiles can draw behind
something that stands in front of part of it. Sorting by each entity's whole footprint is to come.

## Tutorial

[Isometric explorer](../tutorials/isometric-explorer) builds the `explore` demo step by step: one
game drawn top-down and isometric, `flat` shapes, and swapping `game.projection` while it runs.

## Demo

[`explore`](https://github.com/sbiermanlytle/iioengine/tree/main/demos/explore): one game drawn
top-down and isometric, switching while it runs.
