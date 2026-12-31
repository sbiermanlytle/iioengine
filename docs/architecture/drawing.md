# Drawing

Part of [Architecture](index.md). For a game with [a top of its own](bespoke-top.md). The entity
top draws for you; its rules are on the pages for each view.

## The renderer reads, never writes

A frame is drawn from the game state, the view state and how far the frame falls between two
ticks. The renderer changes none of them. A pass decides nothing about the game, so there is
little in it to get wrong.

## Budgets

A game states its budgets and the scene they are measured on. A starting point:

| | Target |
|---|---|
| Frame rate | 60, never under 30 |
| Whole frame | 12 ms |
| Simulation, per tick | 2 ms on a desktop, 4 ms on a phone |
| Idle, nothing moving | no redraw |

A change that adds work to every frame states its measured cost on the reference scene.

## The frame

One orchestrator fills a view object each frame and calls the passes in order. A pass is a
function, or a small class when it owns a cache, in its own file.

1. **Backdrop.**
2. **World pass**, back to front, visible rows only. Draw order comes from walking the grid in
   order, not from sorting a list.
3. **Air pass**: whatever is above everything on the ground.
4. **Overlay pass**: hover, selection, previews, bars.
5. **Atmosphere.**

Before the world pass, things that move are put into per-cell buckets in arrays that are kept and
reset between frames, so the loop does a lookup and not a search.

## When to redraw

Draw a frame only if something visible could have changed since the last frame drawn. Otherwise
return without touching the canvas. Draw when any of these is true:

- **A tick changed something that is drawn**, moving or not: a thing built, removed, damaged or
  recoloured, a number on screen. The state keeps a counter that every such change raises; the
  renderer draws when the counter differs from the one it last drew. A rule written as "is
  anything moving?" misses a building placed while the world stands still.
- **Something is moving.**
- **The view changed**: the camera, the canvas size, what is hovered or selected.
- **An animation is running** that plays outside the simulation.

When in doubt, draw: a frame too many costs a little, and a frame too few shows the player a world
that is not the one being simulated.

While anything is moving, draw every frame, not only the frames in which a tick ran. A frame shows
each moving thing part-way between its last two ticks, and how far that is changes on every
frame; skip the frames between ticks and movement is shown at the tick rate, in steps. When a tick
ends with nothing moving, draw one more frame, so everything is shown where it stopped, and then
stop.

## Caches

Most of a frame's speed comes from not redoing work. Every cache follows the same rules.

- **One owner.** One file reads and writes its store.
- **The key holds everything the content depends on**: a zoom bucket, a style, a version counter
  of the state. A stale entry is then never asked for again. No cache has an "invalidate" method
  that other code must remember to call.
- **Never keyed on the camera position.** Cache in world space and place with a transform.
- **Bounded.** Each states its maximum size and evicts the least recently used.
- **Lazy, within a budget.** Built when first needed, and only a fixed amount of building per
  frame, so a new scene fills in over a few frames and does not stall one.
- **Nothing cached while it is still changing.**

## Hot-path rules

For code that runs per cell per frame, or per unit per frame:

- **No allocation.** No array or object literals, no closures, no spread, no `.map` or `.filter`,
  no keys built from strings. Reuse scratch arrays the pass owns.
- **No `save`/`restore` where `setTransform` will do**, and no `clip()` per cell unless measured.
- **No `shadowBlur`, `filter` or `getImageData`** in a frame.
- **Set `fillStyle`, `globalAlpha` and the composite operation only when the value changes**, and
  restore them at the end of the pass.
- **Skip draws with no effect**: zero alpha, zero size, off screen.
- **Read per-cell data from the typed arrays.**

## Resolution

The canvas backing store is its CSS size times the device's pixel ratio, up to a cap. Drawing code
works in CSS pixels; the scale is applied once in the frame's base transform. A game may step the
scale down when frames stay over budget and back up when they recover.

## Measuring

Measure before optimizing, and after. Estimates made by reading code are often wrong.

- Time a few coarse spans of the frame, never per cell: reading the clock thousands of times a
  frame costs more than what it measures.
- Each part of the world pass has a switch to skip it, so its cost can be measured by turning it
  off.
- Keep a perf log in the repository: the date, the commit, the machine and browser, the window
  size, the figures. Compare only entries taken on the same machine, browser and window.

[The harness](harness.md) supplies the spans, the switches' runner and the fixed scene.

## Adding something drawn

1. Decide the pass.
2. Put it in its own file with its constants.
3. If it is the same every frame, cache it under the rules above.
4. If it reacts to something that happened in the game, drive it from an event.
5. Give it a skip switch, and measure it.

## Status

This page is a recipe a game follows today on the Canvas 2D API. To come: the perf spans, runner
and overlay from `iioengine/harness`; a cache helper in `iioengine/browser` that enforces the
cache rules; and a batched drawing backend behind iio's `Renderer` interface for scenes Canvas
cannot draw within budget.
