# World and projections

Part of [Architecture rules](../architecture.md). If a rule here and the code disagree, say so
instead of picking one. The views as first designed are described in
[the 2026-11-29 design record](../dev-logs/2026-11-29-iio2-design.md#projection), which is not kept current.

`src/projection/projection.ts` (`topDown`, `threeQuarter`, `sideScroller`, `isometric`) and
`src/projection/road.ts` (`road`, `roadSurface`); the camera is `src/core/camera.ts`.

## World units, never pixels

Every `pos`, size, collider and speed is in world units; `[x, y]` on the ground, `z` the height
above it. Only the projection knows what a unit is on screen, which is what lets a game swap
`iio.topDown()` for `iio.isometric()` without changing anything else. The one exception is a
`fixed` entity (scores, UI), whose `pos` and `pivot` are screen pixels.

```ts
// Don't: pixel numbers that only look right at one unit size and one view.
game.add({ pos: [320, 240], sprite: iio.rect([32, 32], 'red') })
// Do: world units; the projection's `unit` or `tile` makes them pixels.
const game = iio.start(canvas, { projection: iio.topDown({ unit: 32 }) })
game.add({ pos: [10, 7.5], sprite: iio.rect([1, 1], 'red') })
```

Inside the engine the same holds: only `Game`, the renderer and `Projection` deal in pixels.
A new option that takes a length takes world units and says so in its JSDoc.

## What a projection provides

`Projection` (`projection.ts`) is `name`, `anchor`, `toScreen`, `toWorld`, `depth`,
`pixelsPerUnit`, and optionally `yUp` and `visible`. `toScreen` and `toWorld` take an optional `out`
so hot paths can reuse a vector. `toWorld` gives the ground point (z = 0); picking at a height is
`Game.groundUnder`'s job, which searches through `toScreen` rather than assuming the view is affine
(#62: one fixed correction was exact only where height shifts things by a constant amount, which
is wrong under `road`'s perspective). `visible` is how `road` culls what is behind the eye or past
`drawDistance`; leave it out and everything is drawn.

Adding a view means a constructor in `src/projection/`, an export in `src/index.ts`, tests in
`tests/projection.test.ts` (round trips `toWorld(toScreen(p))`, depth order, `pixelsPerUnit`), and a
row in the table of views in `GUIDE.md`.

## A feature works in every view

Code that places, turns, sorts or picks must be right in all five views: top-down, three-quarter,
y-up `sideScroller`, `isometric` (where depth is `x + y` alone, #50) and perspective `road`. Review
caught view-specific mistakes in #50, #53, #61 and #62.

```ts
// Don't: unproject a point once and offset it, which is exact only for affine views.
const ground = projection.toWorld(screen, view); ground.y += z
// Do: project each point through the projection (Game.flatPoints, Game.groundUnder), and test the
// feature in a y-up view and in `road` as well as top-down.
```

## Respect `yUp`

`sideScroller` sets `yUp: true`: world y goes up the screen. Screen pixels go down, so anything
that turns world y into screen y must look at `projection.yUp`: `Game.place` negates an upright
sprite's rotation and its pivot's y, and `flipY` mirrors `poly` and `line` points and gradients
(#53). Fixed entities are in screen pixels and never flip.

```ts
// Don't: pass world rotation straight to the screen.
const p = { x, y, scale, rotation: entity.rotation, alpha, anchor }
// Do: as Game.place does.
const yUp = !entity.fixed && this.projection.yUp === true
const screenRotation = yUp ? -rotation : rotation
```

## Validate every scale with `checkScale`

A projection's `unit` or tile size, the camera's and a view's `zoom`, and any length the code
divides by go through `checkScale(what, value)` (`src/math/scaleRange.ts`). It keeps each within
`MIN_SCALE`–`MAX_SCALE` (1e-6–1e6), so a product of two stays finite either way, and throws a
`RangeError` for 0, negatives, NaN and Infinity. Before it, a zero zoom made NaN positions that
silently matched no collision cells (#49, #50).

```ts
// Don't: trust the option.
const unit = options.unit ?? 32
// Do:
const unit = checkScale('unit', options.unit ?? 32)
```

A view can be built by hand, so projections check `view.zoom` on every call (`zoomOf`), not only
when `Camera.zoom` is set. Other numeric options with their own range throw a `RangeError` the same
way (`threeQuarter`'s `tilt`).

## Draw and click order are one order

Fixed entities, then `layer`, then `projection.depth`, then height (`z`), then creation order
(`drawOrder` in `game.ts`, #52). `entitiesAt` and `onClick` use the same order, so what is clicked
is what is drawn in front (#62). A change to one changes the other; test both.
