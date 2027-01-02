# The test kit

Part of [Architecture](index.md).

The test kit is how you show a change works without a person looking: it steps a game with no browser, hashes its state, replays a session and times it. A claim that a game still plays, still gives the same result, or is no slower comes with a test kit result. [The linter](linter.md) is the other tool: it reads the code without running it.

## The tools

All from `iioengine/testkit` (to come).

| Tool | What it answers |
|---|---|
| Headless run | Step the game without a browser for a number of ticks, from a first state and a command script |
| State hash | Did this change alter the game's rules? Two runs with the same hash ended in the same state |
| Replay | Does a recorded session still end the same way? |
| Input script | Feed device events to the input adapters and read the actions that come out |
| Perf `run` | What does a frame of the reference scene cost: mean, median, 95th percentile, worst |
| Perf `ablate` | Which part of the frame costs what: the same run with each part switched off in turn |
| Perf `live` | How many frames does the browser really show in a second |
| Perf gate | Fail when a scene is over its budget by more than the measured noise |
| Render to image | Draw one frame of a scene to a PNG, to look at or to compare with a kept one |

## Reference scenes

A game names a few fixed, seeded scenes: its largest map at its widest zoom, a busy fight, an
empty start. Every measurement is taken on one of them, so two figures can be compared.

## Reading the figures

- **`run` and `ablate` time the drawing calls.** A browser that rasterises on the GPU does part of
  the work after they return. They compare code with code; `live` says what a player sees.
- **Know the noise.** Run the same build twice. A difference smaller than the gap between those
  two runs means nothing without more frames.
- **Parts do not add up.** Switching off one part takes with it whatever is drawn only as part of
  it.
- **Compare only like with like**: the same machine, browser, window size and pixel ratio.
- **`live` needs the page visible and in front**, or the browser throttles it.

## What goes in a pull request

- A change to game rules: the state hash before and after on the determinism script, and whether
  the change was meant to alter it.
- A change that claims a speed-up or adds something drawn every frame: before and after figures on
  a reference scene, added to the game's perf log.
- A change to drawing: an image of the frame, and what was and was not checked by eye.

## Status

To come: all of `iioengine/testkit`. Render to image needs a canvas outside a browser, which will
be an optional development dependency, never a runtime one.

True today: the iio game state model's `Scene` steps without a browser (`scene.step(dt)`), so a game on the iio game state model can already run headless in a test. A game with a custom game state model writes its timing spans and
its runner itself, following [Drawing](drawing.md).
