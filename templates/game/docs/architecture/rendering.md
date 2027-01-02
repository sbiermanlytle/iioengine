# Rendering

Everything in `src/render/`.

## The frame

- **One function owns the frame**: `draw` (`render/draw.ts`). Nothing else draws to the canvas.
- Drawing reads state and never writes it. The same state and view always give the same picture.
- **A frame in which nothing changed is not drawn.** `game/session.ts` marks the picture stale when
  an event changes a tile, the pointer moves to another tile or the canvas is resized. Anything new
  that changes the picture must mark it too.
- Tiles are drawn back to front: rows from the far side, and within a row the even columns before
  the odd ones, which sit half a tile nearer.

## Layout and picking

`render/picture.ts` is what the rest of the game sees: `main.ts` makes one and hands it to the
session. `render/layout.ts` is the one place that knows where a tile is on screen. Drawing and picking both
read it, so a click lands on the tile that was drawn there. Do not re-derive the squash or the
lift anywhere else.

Which tile is under the pointer changes when the pointer moves, and also when the picture moves under
it: a tile rising or sinking, or the canvas changing size. `updateHover` in `game/session.ts` finds
it again. Anything new that moves the picture, such as a camera, must call it too.

## Rules for code that runs every frame

- **Allocate nothing per tile.** No arrays, objects or closures made inside the tile loop.
- **Set a style only when it changes.** Setting `fillStyle` costs; group draws that share one.
- **Draw only what is on screen** once the map is larger than the screen.
- **Cache what does not change between frames** in an offscreen canvas, keyed by what it depends
  on, with a limit on how much is kept.

## Measuring

- No claim that drawing got faster without a measurement. Use `Perf` and `perfRun` from
  `iioengine/testkit` on a fixed, seeded scene, and `perfAblate` to see what each part costs.
- Compare only like with like: the same machine, browser, window size and pixel ratio. Run the
  same build twice first, to learn how much two runs differ by themselves.

## Status

True today: one draw function, a shared layout, back-to-front order, no drawing when nothing
changed. Not here yet: culling,
caches, perf spans in the frame, and a frame budget. Add each when a measurement asks for it.
