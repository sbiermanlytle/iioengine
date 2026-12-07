# Collisions

Collisions are rules between tags, declared once:

```ts
game.collide('player', 'coin', (player, coin) => coin.remove())
game.collide('player', 'wall', undefined, { response: 'block' })
game.collide('bullet', 'enemy', (bullet, enemy) => {
  bullet.remove()
  enemy.alpha = 0.5
})
```

The handler runs each update while an entity with the first tag overlaps one with the second.
Collisions happen in world units, on the ground, so they work the same in every view. A spatial
hash means each entity is only tested against its neighbours.

## Colliders

An entity's collider is separate from its sprite, in world units, centred on its `pos`:

| Collider | Shape |
|---|---|
| `{ box: [w, h] }` | a rectangle; it never turns |
| `{ circle: r }` | a circle |
| `{ ellipse: [rx, ry] }` | an ellipse; it turns with `rotation` |
| `{ poly: [[x, y], ...] }` | a convex polygon; it turns with `rotation` |
| `{ line: [[x1, y1], [x2, y2]] }` | a line segment; it turns with `rotation` |

Each takes an optional `offset` from `pos`. A sprite is not a collider: both entities in a rule
need one. For a hitbox that turns with the entity, use a four-point `poly` instead of a `box`. A
`poly` must be convex; a concave or self-crossing one throws when first used.

In isometric and three-quarter views, give a tall thing a collider the size of its base (its feet,
or a tree's trunk), not of the whole drawing.

## Blocking

`response: 'block'` pushes the **first** entity out of the second; the second never moves. Put the
mover first.

```ts
game.collide('player', 'solid', undefined, { response: 'block' })
```

In a platformer, add `ground` to say which way is up. Surfaces steeper than `maxSlope` (in radians
from flat, default π/4) then push out sideways only, so the player slides down a steep curve instead
of being lifted up it. Surfaces within 30° of flat always push straight out.

```ts
game.collide('player', 'solid', undefined, { response: 'block', ground: { up: [0, 1], maxSlope: Math.PI / 3 } })
```

Each push's surface normal is in `entity.contacts` for the next update. A `'slide'` response
(blocking, but keeping the movement along the surface) is to come.

## Handlers that run once

A rule runs every update while the two overlap. For a pickup, take it out of the rule in the
handler: `remove()` it, `untag` it, or clear its `collider`.

```ts
game.collide('player', 'coin', (_player, coin) => {
  coin.untag('coin') // so the rule doesn't fire again while it fades
  coin.collider = null
  coin.addBehavior(iio.fade(0.3))
})
```

Handlers may move, remove, untag or reshape anything; the rules that follow see the change.

## Tile maps

Tiles with `solid: true` get a 1 × 1 box collider and the tag `solid`, so one rule blocks against a
whole level. A tile's own `tags` add more, such as `'spikes'`.

## Testing shapes yourself

`iio.resolveCollider(collider, at, rotation)` places a collider in the world;
`iio.overlap(a, b)` returns the smallest push that separates two placed colliders, or `null`, and
`iio.containsPoint(shape, point)` tests a point. `entity.contains(point)` tests an entity, as clicks
do.

## With Box2D

`game.collide` rules skip entities with a Box2D body. Use the physics world's `onContact` for those:
see [physics with Box2D](./physics).
