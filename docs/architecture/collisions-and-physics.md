# Collisions and physics

Part of [Architecture rules](../architecture.md). If a rule here and the code disagree, say so
instead of picking one. The design as first written is in
[the 2026-11-29 design record](../dev-logs/2026-11-29-iio2-design.md#collisions), which is not kept current.

Core collisions: `src/collision/collider.ts` (shapes and `overlap`), `spatialHash.ts`,
`collisionSystem.ts` (rules and responses). Box2D: `src/box2d/`.

## Colliders are world-space shapes, separate from sprites

`box`, `circle`, `ellipse`, convex `poly` and `line`, in world units with an optional `offset`.
Ellipses, polys and lines turn with `rotation`; boxes and circles stay upright. `overlap(a, b)`
returns the minimum translation vector or null; shapes that only touch do not overlap. A new
collider kind needs `overlap` against every other kind, `boundsOf`, `containsPoint`, tests for each
pair, and a Box2D mapping in `src/box2d/shapes.ts` (or a clear error there).

## Use the real shape where the answer matters

Bounding boxes are for the broad phase only. Hash a turned shape by its real bounds (#62), and
decide contacts, clicks and queries with the shape itself: #69/#70 reported a floor contact for a
circle whose box reached the floor but whose curve did not.

```ts
// Don't: an answer from the bounds.
if (boundsOverlap(boundsOf(a), boundsOf(b))) touching.push(b)
// Do: the bounds pick candidates; the shapes decide.
for (const other of this.hash.query(boundsOf(at))) if (overlap(at, this.shapeOf(other))) ...
```

## Rules between tags

`game.collide(a, b, fn, { response })` runs each pair once per rule per update, from current
positions, re-filing and re-queueing anything a handler moved (see
[update-order-and-hooks.md](update-order-and-hooks.md#callbacks-may-change-anything-re-read-state-after-each)).
`'block'` pushes the first entity out, records the normal in `entity.contacts`, and removes the
velocity into the surface; `ground` turns steep upward surfaces into walls, and keeps surfaces
near flat pushing straight out so a small normal component never throws an entity sideways (#53).

## Bound the work

The spatial hash refuses bounds that would cover more than `MAX_CELLS` (256) cells or whose indices
are not safe integers, and checks such entries against everything instead (#49). Anything that
loops over cells, tiles or Bézier pieces has a cap like this, and divisors are clamped away from 0.

## Box2D lives in `src/box2d/` only, and stays optional

- `box2d3-wasm` is an optional peer dependency and a dev dependency, never a dependency. Only files
  under `src/box2d/` import it, and only `import type` at the top; the module itself is loaded with
  a dynamic `import()` inside `box2d()`. Nothing outside `src/box2d/` imports from `src/box2d/`, so
  the core entry and the UMD build never reference Box2D. `npm run test:package` checks all of
  this (#65).
- Without Box2D installed, importing `iioengine/box2d` succeeds and `box2d()` rejects with
  `INSTALL_MESSAGE`.
- `box2d()` awaits the import and the factory, and the game can be destroyed meanwhile (a page
  unmounting it). After each await it checks, and creates no world for a destroyed game: one made
  then would never be freed, since the game's `onDestroy` listeners have already run. It rejects
  with `GAME_DESTROYED_MESSAGE` instead.
- Physics plugs into the core through public hooks (`onAfterUpdate`, `onRemove`, `onDestroy`,
  `integrate`, `scene.collisions.ignore`), never through changes to core code for Box2D's sake.

```ts
// Don't, anywhere outside src/box2d/:
import { box2d } from '../box2d/index.js'
import Box2D from 'box2d3-wasm'
// Do, inside src/box2d/:
import type { Box2DModule } from 'box2d3-wasm'
const factory = options.factory ?? (await import('box2d3-wasm/compat')).default
```

## Box2D's two worlds don't overlap

A body's entity is on the collision system's ignore list, so iio's rules skip it; physics warns once
if a rule names a body's tag. Use `physics.onContact` for bodies. The ignore list belongs to physics
(`ignore()` returns an undo function, counting callers), not to a flag games can set (#63).

## Check what Box2D v3 actually does

Box2D fails quietly, so read its source or test against the real `box2d3-wasm` before relying on
anything. Review caught: an invalid world id returned instead of thrown (#65, now
`b2World_IsValid`); a distance joint ignoring its length limits unless its spring is on, a moved
body not waking, and a contact manifold having at most two points (#69); a freed handle still
changing its entity (#66). Every Box2D value iio creates is deleted straight after use or reused
from the per-world scratch values; `tests/box2d*.test.ts` check the wasm heap does not grow.
