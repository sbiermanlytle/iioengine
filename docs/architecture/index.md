# Architecture

How a game is built on iio Engine. These pages are written for a coding agent building a game; "you"
below is that agent. They say what iio is for, which part of a game it should own and which part
the game should own, and how the pieces fit.

> Parts of these pages describe iio as it is designed and are not built yet. Each is marked "to
> come", and [Status](#status) below lists what exists today. Do not import an entry or run a
> command that Status says is to come.

## What iio Engine is for

iio Engine is a complete 2D game engine. With its own game state model it is the whole engine of
a game: the loop, the objects, collisions, input, assets, the camera, five views and the drawing.
The game supplies what is its own: its levels, its art and its rules.

It is also the base for a game that outgrows that model. Such a game keeps its own state and
writes its own rules and drawing, on the same kernel, with the same checks and test tools, and
never writes a clock, input handling or asset loading again.

An agent does not need an engine for shorthand: typing costs it nothing, and a shorter way to
write something easy is one more name to know. What it cannot produce for free is knowledge that
has been checked: how a chorded mouse press behaves, when a browser lets audio start, how to time
frames, what a pixel ratio does to a canvas, a noise function that gives the same numbers
everywhere. Checking is the scarce thing, not writing. So iio holds what is hard to get right,
checked once and shared, and leaves the rest to the game.

That is also why a whole algorithm behind one call is worth having. Every line a game does not
own is a line no session has to read, get right again or test again, and a fault found in it is
fixed for every game at once.

That gives a game three parts:

- **A game state model.** What holds the game's world, changes it each tick and draws it. iio
  Engine ships one that carries most games; a game that needs its own writes it.
- **A shared kernel that is verified.** Small modules that are tested and measured, under both.
- **Shared constraints.** Rules a machine checks, and tools you use to verify your own work.

## Principles

New parts of iio are judged by these. The iio game state model keeps its short, declarative feel; the kernel
does not aim for it.

1. **Verified over convenient.** A module is in iio because it holds something hard to get right,
   tested and measured once so that no game has to check it again. Packaging a whole algorithm
   behind one call is the point. Shorthand that only saves typing is not a reason.
2. **Explicit over implicit.** No argument guessing, no default that changes behaviour without
   being named, no work done as a side effect of a call that does not say so.
3. **Rules a machine checks.** A rule that matters has a check. The check says which rule broke,
   why the rule exists and what to do. What the check cannot see is written beside it.
4. **Read whole.** Small files, one concept each, no module-level state. Docs are an index and
   topic files, each ending in a Status section.
5. **Deterministic by default.** Game rules take a seed and a tick number, run without a browser,
   and can be replayed.
6. **Measured.** A budget, a harness that times a fixed scene, and a log. No claim of speed from
   reading code.
7. **You can check your own work.** A game is built so its rules run with no browser: no rule
   lives in drawing code, in the page or on a browser timer. Then you can step it headless, hash
   its state, replay inputs and time it. What a frame looks like is checked separately, by
   rendering one to an image. A person reads the report, not the code.
8. **Promoted on second use.** Code moves into iio when a second user needs it (iio's own game state model and a game, or two games), never before.

## Three kinds of rule

These pages hold rules of three strengths. Each page says which is which; where it does not, read
a rule as a default.

- **Invariants** hold for every game, whatever it is: drawing never changes game state, every
  piece of state and every cache has one owner, nothing grows without a bound, pure layers stay
  pure, a claim comes with a check.
- **Defaults** are what to do unless the game has a stated reason not to: a fixed tick, drawing
  between ticks, caching what does not change, budgets. Departing from one is fine; say why where
  the next reader will see it.
- **Recipes** are one good way, worked out on one kind of game: walking a grid in order, per-cell
  buckets, typed arrays per cell, a particular set of draw passes. Use one when the game is of
  that kind. A different game finds its own, and keeps the invariants.

## The layers

```
the game                    state, commands, tick rules, render loop and passes, panels
                            written per game, in the game's repository
  ↑ may use
private layers              features built on iio that their owner keeps private
(optional)
  ↑
iio Engine game state model iioengine              Game, Scene, Entity
(optional)                  iioengine/templates/*  whole games driven by a manifest   (to come)
  ↑
iio Engine kernel           iioengine/kernel       runs anywhere
                            iioengine/browser      needs a page

  beside all of it
iio Engine checks           npx iioengine check    layer imports, purity, sizes
iio Engine harness          iioengine/harness      headless runs, replay, timing
iio Engine formats          iioengine/formats      manifest and scene schemas         (to come)
```

A layer uses only what is below it. Nothing in iio imports a game or a private layer, and the kernel imports nothing from `Game`, `Scene` or `Entity`.

## The pages

| Page | What it covers | Read it when you |
|---|---|---|
| [Choosing a game state model](game-state-model.md) | iio's game state model, templates, a custom one, and how to pick | start a game |
| [A custom game state model](custom-game-state-model.md) | Layers and the import rule, state, commands, the fixed tick, events, saves | build or change a game that has one |
| [Drawing](drawing.md) | The frame, passes, caches, hot-path rules, budgets | draw anything every frame in such a game |
| [The kernel](kernel.md) | What the shared modules are, their rules, what stays in a game | need something a game should not write again |
| [Checks and specs](checks.md) | The checks, their config and limits, and the docs a game keeps for its agents | set up a game, or a check fails |
| [The harness](harness.md) | Headless runs, state hashes, replay, timing, rendering to an image | need to show a change works |
| [Formats and MCP](formats-and-mcp.md) | The asset manifest, the scene description, and Varia MCP, which serves iio's guide, docs and formats to an agent with no shell | read or write a manifest, or build with no installed package |
| [Private layers](private-layers.md) | Building on iio without publishing the result | keep part of a game private |

The iio game state model itself is documented in the rest of this site: [Concepts](../guide/concepts.md),
the pages for each view, and the [API reference](/api/). The guide that ships in the package is at
<https://docs.iioengine.com/GUIDE.md>.

## Status

True today:

- The iio game state model, `iioengine`, with its five views, collisions, input, assets and camera.
- Optional Box2D physics, `iioengine/box2d`.
- `GUIDE.md` in the package, and `npx iioengine agents` to point a game's agents at it.
- `iioengine/kernel` and `iioengine/browser`, with the modules [The kernel](kernel.md) lists under
  Status.
- `iioengine/harness`: headless runs, replay, the determinism check and the perf tools
  ([The harness](harness.md)).
- `npx iioengine check`, which holds a game's layers to their rules ([Checks and specs](checks.md)).
  iio's own source is held by it: the kernel is a layer that type-checks with no browser.
- `npx iioengine init`, which lays out a new game with a custom game state model
  ([A custom game state model](custom-game-state-model.md)).

To come:

- `iioengine/formats` and `iioengine/templates/*`.
- Varia MCP, described in [Formats and MCP](formats-and-mcp.md).
