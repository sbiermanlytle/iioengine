# Rendering

Part of [Architecture rules](../architecture.md). If a rule here and the code disagree, say so
instead of picking one. The design as first written is in
[the 2026-11-29 design record](../dev-logs/2026-11-29-iio2-design.md#rendering), which is not kept current.

`Game.render` and its helpers in `src/core/game.ts`, the `Renderer` interface in
`src/render/renderer.ts`, `CanvasRenderer` in `src/render/canvasRenderer.ts`, sprites and shapes in
`src/sprite.ts`.

## `Game` projects and sorts; the renderer only sees screen pixels

`Game.render` collects visible entities, projects each through the projection, sorts them
(`drawOrder`), wraps clipped ones in `pushClip`/`popClip`, and calls the renderer with
`DrawParams` already in CSS pixels. The `Renderer` interface knows nothing of world units,
projections, cameras or entities. That boundary is what lets a WebGL renderer replace
`CanvasRenderer` without game code changing, so keep it: a new drawing feature adds data to the
sprite or `DrawParams`, and `Game` turns world quantities into pixels before the renderer sees them
(as it does for `cornerRadius`).

```ts
// Don't: hand the renderer world units and let it ask the projection.
this.renderer.drawFrame(frame, sprite.size[0], sprite.size[1], { ...p, projection: this.projection })
// Do: convert in Game.
const w = sprite.size ? sprite.size[0] * p.scale : frame.w * zoom
this.renderer.drawFrame(frame, w, h, p, style)
```

A method added to `Renderer` must be one a WebGL backend could implement too (no `CanvasRenderingContext2D`
in its signature), and `CanvasRenderer` implements it.

## Shapes and styles are data

`iio.rect`, `circle`, `ellipse`, `poly`, `line` and `text` return plain objects; style (`color`,
`outline`, gradients, `shadow`, `dash`, `lineWidth`) lives on them. Gradient points are in the
shape's own units; shadows, dashes and line widths are in screen pixels, so they look the same at
any zoom. Don't add drawing callbacks to sprites; add data the renderer reads.

## Flat shapes are projected point by point

A shape with `flat: true` lies on the ground. `Game.flatPoints` turns, scales and projects each of
its points through `toScreen`, and passes `toScreen` on for gradients, so it takes the view's
perspective in isometric and `road` (#61). An upright sprite is placed once and scaled by
`pixelsPerUnit`. A new shape kind needs both paths, and the `yUp` mirroring in `flipY`.

## Nothing avoidable allocated in hot paths

`Game.render` runs every frame, and collisions and Box2D syncing every step, over every entity.
Don't allocate per entity or per pair where a value can be reused or cached:

- reuse a scratch vector: `worldPos(this.scratch)` in `CollisionSystem`, `Camera`, `bounds` and
  physics; projections take an `out` argument;
- cache what derives from an immutable sprite in a `WeakMap` keyed by it, as `flipY` caches each
  mirrored shape (`flipped`);
- compute per-frame lists once per frame, not per entity (`regions` in `render` computes each clip
  region once).

```ts
// Don't: a new mirrored shape for every draw of every y-up poly.
this.renderer.drawShape({ ...shape, points: shape.points.map(([x, y]) => [x, -y]) }, p)
// Do: once per shape.
let out = flipped.get(shape)
if (!out) { out = mirror(shape); flipped.set(shape, out) }
```

`render` still allocates its draw list, each entity's interpolated position and `DrawParams` per
frame, and `ellipsePoints` per flat circle or ellipse; don't add to that, and prefer reducing it
when you are in there. `CollisionSystem.run` likewise builds a queue per rule and a string key
per pair each step. Measure before claiming a speed-up.

## Animation frames

`frameAt(anim, time)` compares against summed frame end times with a small tolerance rather than
subtracting durations one by one, so rounding never skips a short frame (#51). Keep timing code in
`sprite.ts` and reuse `frameIndexAt`/`frameStart`/`animationDuration` instead of recomputing.
