# The kernel

Part of [Architecture](index.md).

The kernel is the part of iio Engine everything else stands on: small modules that are tested, measured and
usable one at a time. The iio game state model is built on it, and a game with
[a custom game state model](custom-game-state-model.md) imports it directly.

## Two entries

| Entry | Runs | Holds |
|---|---|---|
| `iioengine/kernel` | anywhere: Node, a worker, a page | the clock, seeded random numbers, grids, projections, camera maths, collision tests, commands and events, state hashes, saves |
| `iioengine/browser` | in a page | input, assets and audio, the `Renderer` and its backends, caches, platform services |

What each has so far, and what is to come, is under [Status](#status).

They are separate so that a game's pure layers can import `iioengine/kernel` and still type-check
with no browser types.

## Rules a kernel module follows

- **It holds something hard to get right.** An algorithm, a fact about browsers, a piece of maths
  with edge cases: something a game would otherwise write, and get subtly wrong, and test. A
  shorter spelling of something easy does not belong here; a game, or iio Engine's game state model, may add one for itself.
- **It imports nothing from what is built on it.** `Game`, `Scene` and `Entity` are built on the kernel, never
  the other way round.
- **It can be used alone**, through its documented methods and nothing else. Taking the clock does
  not bring a scene with it, and no module needs a caller to reach for something marked internal.
- **It takes the strict form.** Explicit options, `out` arguments in place of new objects, no
  module-level state. Where a game or iio Engine's game state model wants a default or a shorter call, it wraps the kernel.
- **It states its cost**: what it allocates, and when.
- **It is exported and documented.** Every export has a doc comment with the unit of each number.
- **No runtime dependencies.**

## The modules

| Module | What it does | Entry |
|---|---|---|
| Clock | Turns frames into fixed ticks: ticks owed, a cap on catching up, how far into the next tick | kernel |
| Random numbers and noise | A seeded generator; the same seed gives the same sequence | kernel |
| Grids | Square, isometric and hex coordinates: conversions, neighbours, distance, lines | kernel |
| Projections and camera | World to screen and back, draw order, zoom, limits | kernel |
| Collision tests | Shape tests and a spatial hash | kernel |
| Commands and events | A queue of commands, a list of events, a hash of the state, versioned saves | kernel |
| Input | Actions and bindings, with keyboard, pointer, gamepad and touch adapters | browser |
| Assets | A manifest, a loader, sprite sheets, audio that starts when the browser allows | browser |
| Drawing | The `Renderer` interface and its backends | browser |
| Caches | Keyed, bounded, lazy, built within a time budget per frame | browser |
| Perf | Spans of a frame, an overlay, a runner for a fixed scene | test kit |
| Platform | Storage, device facts, page visibility, error reports | browser |

## What stays in a game

Its state layout, its rules, its draw passes, its pathfinding, its panels. These fit one game, and
writing them for that game is the point of a custom game state model.

Code moves from a game into the kernel only when all of these hold:

- Two users need it: iio Engine's game state model and a game, or two games.
- The game that gives it up ends with fewer lines, and its own checks still pass.
- A measurement on the same machine shows no slowdown beyond the noise.
- It arrives with its tests, its doc comments and its cost stated.
- If the game is private, its owner approved moving that code
  ([Private layers](private-layers.md)).

## Status

True today: both entries. `iioengine` exports everything in them too, as the same objects, so a
game that uses the iio game state model never needs them.

| Module | `iioengine/kernel` |
|---|---|
| Clock | `Clock` |
| Projections and camera | `topDown`, `threeQuarter`, `isometric`, `sideScroller`, `road`; `Camera`, which its owner steps: `savePrev()` at the start of each tick and `update()` at the end, so `view(alpha)` draws between the two and `follow()` tracks its target (anything with `removed` and `worldPos(out)`) |
| Collision tests | `overlap`, `boundsOf`, `containsPoint`, `resolveCollider`; `SpatialHash`, which builds a string key per cell and returns a new `Set` per query, so it is for setup and occasional queries, not for code that runs per thing per frame |
| Random numbers and noise | `seededRandom`, `nextRandom`, `makeRng`, `randomInt`; `makeNoise`, `fbm` |
| Grids | hex: `hexCenterX`, `hexCenterY`, `hexHalfHeight`, `hexCorners`, `hexNeighbor`, `HEX_DIRECTIONS`, `hexDistance`, `hexAt`, `offsetToAxial`, `axialToOffset` (flat-top, odd columns half a tile lower) |
| State hashes | `hashState` |
| Maths | `Vec2`, `Vec3`, `lerp`, `clamp`, `smoothstep`, `Color`, the easing functions |

| Module | `iioengine/browser` |
|---|---|
| Input | `Input`. Its owner steps it: `update()` at the start of each tick, `endStep()` at the end, `destroy()` when done. `Game` does this for the iio game state model; a game with a loop of its own does it itself |
| Assets | `Assets`, `Sound`. A game with no `Game` calls `assets.unlockAudio()` itself on the player's first key or pointer press (`input.onFirstGesture`) |
| Drawing | `CanvasRenderer`, the `Renderer` type, and the sprites and shapes it draws (`rect`, `image`, `sheet`, …) |
| Frame loop | `Loop`, which schedules frames in a page and runs a `Clock` |

`Input` and `Camera` are stepped through methods still marked internal (`Game` calls them), so a
game that uses either on its own relies on something that may change.

To come: square and isometric grid helpers, lines on a hex grid, a command queue and event list,
and versioned saves in the kernel; caches and platform in the browser entry. `Input` has named
actions bound to keys and buttons (`input.map`). Perf spans are in [the test kit](test-kit.md).

One exception to the kernel's rules stands: `Color.random()` uses unseeded chance. A pure layer
that must give the same result every run does not call it; it keeps a `RandomState` in its state
and draws from that.
