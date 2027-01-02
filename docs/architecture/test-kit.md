# The test kit

Part of [Architecture](index.md).

The test kit is how you show a change works without a person looking: it steps a game with no browser, hashes its state, replays a session and times it. A claim that a game still plays, still gives the same result, or is no slower comes with a test kit result. [The linter](linter.md) is the other tool: it reads the code without running it.

## The tools

All from `iioengine/testkit`. It is for tests and development builds; a shipped game does not
import it.

| Tool | Function | What it answers |
|---|---|---|
| Headless run | `runHeadless` | Step the game without a browser for a number of ticks, from a state and a command script |
| State hash | `hashState` | Did this change alter the game's rules? Two runs with the same hash ended in the same state |
| Replay | `replay` | Does a recorded session still end the same way? |
| Determinism | `checkDeterminism` | Does the same seed and script reach the same state every run, and if not, at which tick do two runs part? |
| Perf spans | `Perf`, `createPerfOverlay` | Where does a frame's time go, by coarse span |
| Perf run | `perfRun` | What does a frame of the reference scene cost: mean, median, 95th percentile, worst |
| Perf ablate | `perfAblate` | Which part of the frame costs what: the same run with each part switched off in turn |
| Perf live | `perfLive` | How many frames does the browser really show in a second |
| Perf gate | `perfGate` | Fail when a scene is over its budget by more than the measured noise |
| Frame fingerprint | `frameFingerprint` | Do two builds draw the same picture of a scene |
| Input script (to come) | | Feed device events to the input adapters and read the actions that come out |
| Render to image (to come) | | Draw one frame of a scene to a PNG, to look at or to compare with a kept one |

## A headless run

The game gives the test kit its own state, step and way of issuing a command; the test kit owns
nothing of the game.

```ts
import { checkDeterminism, runHeadless } from 'iioengine/testkit'
import { createGameState, issue, step } from '../src/sim'

const script = [{ tick: 0, command: { kind: 'build', tile: 12 } }]

// In a test: the rules reach the same state every run.
const result = checkDeterminism({ create: () => createGameState(1), step, issue, script, ticks: 600 })
expect(result.ok).toBe(true)

// In a pull request: the hash before and after a change to the rules.
console.log(runHeadless({ state: createGameState(1), step, issue, script, ticks: 600 }).hash)
```

`hashState` reads plain data only and throws on anything else, naming where it is. Pass `select`
to hash the part of the state that is the rules' and leave out what is not.

## Timing a frame

```ts
import { Perf, perfAblate, perfRun } from 'iioengine/testkit'

const perf = new Perf({ spans: ['setup', 'tiles', 'overlay'] })
// The renderer calls perf.begin(), perf.lap(0), perf.lap(1), perf.lap(2), perf.end() each frame.

const run = () => perfRun({ perf, frames: 120, draw: () => renderer.draw(scene) }).mean
console.table(perfAblate({ parts: ['shadows', 'roads'], skip: (part, off) => (renderer.skip[part] = off), run }))
```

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

True today: everything in the table above not marked "to come". The iio game state model's `Scene` steps
without a browser (`scene.step(dt)`), so a game that uses it can run headless in a test too.

To come: the input script, which waits on the input actions module; render to image, which needs
a canvas outside a browser and will be an optional development dependency, never a runtime one;
and running the determinism check from `npx iioengine lint`. Until then a game calls
`checkDeterminism` from a test, which its one check command already runs.
