# The kernel

Part of [Architecture](index.md).

The kernel is the part of iio Engine everything else stands on: small modules that are tested, measured and
usable one at a time. The iio game state model is built on it, and a game with
[a custom game state model](custom-game-state-model.md) imports it directly.

## Two entries

| Entry | Runs | Holds |
|---|---|---|
| `iioengine/kernel` (to come) | anywhere: Node, a worker, a page | the clock, seeded random numbers, grids, projections, camera maths, collision tests, commands and events, state hashes, saves |
| `iioengine/browser` (to come) | in a page | input, assets and audio, the `Renderer` and its backends, caches, perf spans, platform services |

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
| Perf | Spans of a frame, an overlay, a runner for a fixed scene | browser |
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

To come: both entries, and the modules for seeded random numbers, hex grids, commands and events,
caches, perf and platform.

Today the modules that exist are exported from `iioengine`. Some work on their own; some only work
inside the iio game state model, because `Game` drives them each step.

**Work on their own today**, with no `Game`:

| Module | Import today from `iioengine` |
|---|---|
| Clock | `Loop` |
| Projections | `topDown`, `threeQuarter`, `isometric`, `sideScroller`, `road`, with a `CameraView` the game fills in itself |
| Collision tests | `overlap`; `SpatialHash`, which builds a string key per cell and returns a new `Set` per query, so it is for setup and occasional queries, not for code that runs per thing per frame |
| Assets | `Assets`. The game calls `assets.unlockAudio()` itself on the player's first key or pointer press; `Game` does that for the iio game state model |
| Drawing | `CanvasRenderer`, the `Renderer` type |

**Need the iio game state model today.** Do not build a custom game state model on these yet:

| Export | Why | What a game with a custom game state model does until the kernel has it |
|---|---|---|
| `Input` | `Game` calls two internal methods on it every step. Without them a press handler never fires and `wasPressed()` stays true from one tick to the next | Writes its own adapters: listeners on its canvas that turn device events into the game's actions, queued and handed to the tick ([A game with its own engine](custom-game-state-model.md#input)). They are short, and they are the game's to test |
| `Camera` | Setting `pos` and `zoom` and reading `view(1)` works. Drawing between ticks (`view(alpha)`) and `follow()` rely on two internal methods `Game` calls every step, and `follow()` on an `Entity` | Keeps its own view position and fills a `CameraView` for the projection |
| `CollisionSystem` | It works on `Entity` objects and their tags | Uses `overlap` and `SpatialHash` on its own shapes |

`iioengine` is one entry, so importing from it in a pure layer brings browser types with it. Until
`iioengine/kernel` exists, a game that runs the purity check keeps these imports out of its pure
layers.
