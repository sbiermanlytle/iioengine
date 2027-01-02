# iio Engine Test Kit

Part of [Architecture](index.md).

The test kit provides a standardized way to verify game behavior and performance through automated tests. Coding agents can use it to run a game without a browser, hash its state, replay recorded sessions, and measure performance.

Claims that a game remains playable, produces consistent results, or maintains its performance must be supported by test kit results.

[The linter](linter.md) complements the test kit by analyzing the source code without executing it. The linter verifies rules that can be checked statically, while the test kit verifies behavior and performance at runtime.

## The tools

All from `iioengine/testkit`. It is for tests and development builds; a shipped game does not
import it.

| Tool | Function | What it answers |
|---|---|---|
| Headless run | `runHeadless` | Step the game without a browser for a number of ticks, from a state and a command script |
| State hash | `hashState` | Did this change alter the game's rules? Two runs with the same hash ended in the same state |
| Replay | `replay` | Does a recorded session still end the same way? |
| Determinism | `checkDeterminism` | Does the same seed and script reach the same state every run, and if not, at which tick do two runs part (with `hashEvery`)? |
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

// In a test: the rules reach the same state at every tick, every run.
const result = checkDeterminism({ create: () => createGameState(1), step, issue, script, ticks: 600, hashEvery: 1 })
expect(result.ok).toBe(true)

// In a pull request: the hash before and after a change to the rules.
console.log(runHeadless({ state: createGameState(1), step, issue, script, ticks: 600 }).hash)
```

`hashEvery: 1` compares the runs at every tick. Without it only their ends are compared, so runs that
part and come together again pass.

A scripted command is plain data too, and the game is handed a copy of it. The copy leaves
out fields added to a typed array and makes a resizable buffer a fixed one. `step`, `issue`, and the
`draw` and `skip` of the perf tools below are not async.

`hashState` reads plain data only and throws on anything else, naming where it is. Pass `select`
to hash the part of the state that is the rules' and leave out what is not.

## Timing a frame

```ts
import { Perf, perfAblate, perfRun } from 'iioengine/testkit'

const perf = new Perf({ spans: ['setup', 'tiles', 'overlay'] })
// The renderer calls perf.begin(), perf.lap(0), perf.lap(1), perf.lap(2), perf.end() each frame.

// What draw does outside begin and end is not timed.
const run = () => perfRun({ perf, frames: 120, draw: () => renderer.draw(scene) }).mean
console.table(perfAblate({ parts: ['shadows', 'roads'], skip: (part, off) => (renderer.skip[part] = off), run }))
```

## Reference scenes

Each game defines a small set of fixed, seeded reference scenes that represent different workloads. Examples include the largest map at its widest zoom level, a busy combat scenario, and an empty starting scene.

All performance measurements use these reference scenes so that results remain comparable across changes.

## Interpreting performance results

- **Distinguish drawing time from frame rate.** The `run` and `ablate` tools measure the time spent executing drawing calls. When the browser uses GPU-accelerated rendering, some work may continue after these calls return. Use these tools to compare implementations and use `live` to measure the frame rate experienced by players.
- **Account for measurement noise.** Run the same build twice to estimate normal variation. If the difference between two builds falls within that variation, collect more frames before drawing a conclusion.
- **Account for dependencies between rendering components.** Disabling a component may also disable work that depends on it. The individual costs reported by `ablate` therefore may not add up to the total frame cost.
- **Keep test conditions consistent.** Compare results from the same machine, browser, window size, and device pixel ratio.
- **Keep the browser page visible and in the foreground.** Browsers may throttle rendering for background or hidden pages, which can invalidate `live` measurements.

## Pull request requirements

Include the following evidence in a pull request, depending on the type of change:

- **Game rules:** Include the state hashes before and after the change, using the same determinism script. State whether the change was expected to alter the resulting game state.
- **Performance and per-frame rendering:** Include before-and-after performance measurements from a reference scene when claiming a performance improvement or introducing work that runs every frame. Record the results in the game's performance log.
- **Visual output:** Include a rendered image of the affected frame. Document which aspects of the visual output were inspected and which were not.

## Status

Available today: everything in the table above not marked "to come". The iio game state model's `Scene` steps
without a browser (`scene.step(dt)`), so a game that uses it can run headless in a test too.

To come: the input script; render to image, which needs
a canvas outside a browser and will be an optional development dependency, never a runtime one;
and running the determinism check from `npx iioengine lint`. Until then a game calls
`checkDeterminism` from a test, which its one check command already runs.
