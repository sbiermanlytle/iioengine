# Entities and drawing

Everything in a game is an entity: the player, a coin, a wall, a line of text in the HUD.
`game.add(options)` adds one and returns it, an `Entity`.

```ts
const player = game.add({
  pos: [2, 3], // world units; [x, y, z] adds height
  sprite: iio.rect([0.6, 0.9], '#88c0d0'), // what you see
  collider: { box: [0.6, 0.9] }, // what collides, separate from the sprite
  tags: ['player'],
  behaviors: [iio.spin(1)],
  layer: 1,
})
```

## Options

| Option | What it is |
|---|---|
| `pos` | the position in world units: `[x, y]` on the ground, `[x, y, z]` with height |
| `sprite` | what is drawn: a shape, an image or an animation |
| `collider` | what collides, in world units (see [collisions](./collisions)) |
| `tags` | names for collision rules and lookups |
| `behaviors` | what moves or changes it each update (see [behaviours](./behaviours)) |
| `layer` | draw order: higher layers draw in front |
| `rotation`, `scale`, `alpha` | turn (radians), size and opacity |
| `anchor` | which point of the sprite sits on `pos`; the projection sets the default |
| `pivot` | the point the drawing turns about, as an offset from `pos` |
| `visible` | `false` skips drawing it and its children, which still update |
| `fixed` | drawn in screen pixels over the world, ignoring the camera: the HUD |
| `clip` | draw its children only inside its sprite |
| `children` | entities that move with it, each with a `pos` relative to it |
| `onUpdate` | a function called each update with the entity and `dt` |
| `integrate` | `false` stops `vel` and `spin` from moving it |
| `animSpeed` | how fast its animation runs: 0 holds, −1 plays backwards |
| `data` | anything of the game's own |

An entity also has `vel` (world units per second) and `spin` (radians per second), which move it
after its behaviours run, and `contacts`, the surfaces it was pushed out of in the last update.

## Finding and removing

- `game.find('coin')` lists the entities with a tag, children included.
- `entity.tag('hit')`, `entity.untag('hit')` and `entity.has('hit')` change and test tags.
- `entity.remove()`, or a behaviour returning `'remove'`, removes it and its children at the end of
  the update. `game.onRemove(fn)` hears about each removal.
- `entity.addBehavior(b)` and `entity.removeBehavior(b)` change its behaviours.

## Children

Children's positions are relative to their parent, so a turret on a tank, a shadow under a
character or a canopy above a trunk moves with it. `entity.worldPos()` is a child's position in the
world.

```ts
game.add({
  pos: [4, 4],
  sprite: iio.rect([1.2, 0.8], '#4c566a'),
  children: [{ pos: [0.3, 0], sprite: iio.rect([0.8, 0.15], '#d8dee9') }],
})
```

## Shapes

Sprites are plain data. Assign `entity.sprite = ...` to change how an entity looks, and reuse a
sprite rather than building a new one every update.

| Shape | Made with |
|---|---|
| rectangle | `iio.rect(size, color, style?)`, where `size` is a number or `[w, h]` |
| circle | `iio.circle(radius, color, style?)` |
| ellipse | `iio.ellipse([rx, ry], color, style?)` |
| polygon | `iio.poly(points, color, style?)` |
| line | `iio.line(from, to, color, style?)` |
| text | `iio.text(value, { size, color, font, align, shadow })` |

The style takes `outline`, `lineWidth`, `dash`, `dashOffset`, `lineCap`, `lineJoin`, `shadow` and
`flat`. Line widths, dashes and shadows are in screen pixels, so they look the same at any zoom.

**Upright or flat.** A shape stands upright, facing the screen. `{ flat: true }` lays it on the
ground, so in isometric a square becomes a diamond, and in three-quarter it is squashed by the
tilt. Floors, shadows and markers should be flat.

**Gradients.** Any colour can be a gradient, with its points in the shape's own units:

```ts
iio.rect([3, 2], iio.linearGradient([-1.5, 0], [1.5, 0], ['#5e81ac', '#88c0d0', '#a3be8c']))
iio.circle(1.2, iio.radialGradient([0, 0], 1.2, ['#fff7c2', '#ebcb8b', [1, 'rgba(208,135,112,0)']]))
```

**Shadows and dashes:**

```ts
iio.poly([[0, -1.2], [1.1, 0.8], [-1.1, 0.8]], '#b48ead', { shadow: { color: 'rgba(0,0,0,0.7)', blur: 8, offset: [6, 6] } })
iio.rect(2, undefined, { outline: '#ebcb8b', lineWidth: 3, dash: [10, 6], lineJoin: 'round' })
```

**Clipping.** An entity with `clip: true` draws its children only inside its own sprite, as a
window shows what is behind it.

## Images and animations

Load images with the [asset loader](./assets) and give them a `size` in world units, so they scale
with the view:

```ts
const art = await game.assets.load({ hero: 'hero.png', run: { sheet: 'run.png', grid: { w: 32, h: 32, fps: 12 } } })
game.add({ pos: [0, 0], sprite: { ...art.hero, size: [1, 1] } })
```

Without a `size`, an image draws at its own pixel size times the camera's zoom, which suits pixel
art at a fixed scale. Images also take `flipX`, `flipY`, `cornerRadius`, `shadow` and `smooth`, and
`pixelArt: true` on the game keeps them sharp.

Sprite-sheet animations come from a grid of frames, or from Aseprite or TexturePacker JSON. A
looping animation plays by itself; `iio.animator()` plays, stops, reverses and steps named ones
(see [behaviours](./behaviours#animation)).

## Tile maps

`iio.tilemap` builds a level from rows of characters, one entity per tile. Tile `(col, row)` covers
x from `col` to `col + 1` and y from `row` to `row + 1`. Tiles with `solid: true` get a 1 × 1 box
collider and the tag `solid`.

```ts
game.add(
  iio.tilemap({
    rows: ['#####', '#...#', '#####'],
    tiles: {
      '#': { sprite: iio.rect(1, '#4c566a', { flat: true }), solid: true },
      '.': { sprite: iio.rect(1, '#232733', { flat: true }) },
    },
  }),
)
```

A tile map draws on layer −1 by default. In a side-scroller, pass `yUp: true` so the first row is
still the top. `iio.cellAt(point)` gives the `[col, row]` of the tile a world point is in.

## Draw order

Entities are sorted:

1. `fixed` entities on top of everything;
2. then by `layer`, higher in front;
3. then by the projection's depth (lower on screen in top-down, higher `x + y` in isometric);
4. then the higher `z`;
5. then the one added later.

Use layers for "always under" (floors, shadows) and "always over" (effects), and let the projection's
depth handle walking in front of and behind things. The side-scroller has no depth order within a
layer.

## The HUD

An entity with `fixed: true` is drawn in screen pixels over the world, ignoring the camera: `pos` is
pixels from the top-left of the canvas, and text `size` is pixels.

```ts
const hud = game.add({ fixed: true, pos: [16, 24], sprite: iio.text('Coins 0', { size: 16, align: 'left' }) })
hud.sprite = iio.text('Coins 1', { size: 16, align: 'left' }) // change it when the score changes
```

## Clicking entities

`game.onClick('unit', (e) => ...)`, with a tag or an entity, runs for the topmost entity under the
pointer that has a click handler. `game.entitiesAt()` lists everything under the pointer, topmost
first, and `entity.contains(point)` tests one.

Clicks are tested on the ground, in world units, so they work the same in every view. In
isometric and three-quarter views a tall sprite is found on the ground it stands on, not by its art,
so give tall things a collider the size of their base. Text, and images without a `size`, need a
collider to be clickable. Pass `{ button: 'pointer:right' }` for other buttons.

```ts
game.onClick('unit', (unit) => {
  unit.alpha = 0.5
})
```
