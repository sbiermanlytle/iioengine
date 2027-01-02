# iio Engine Test Kit

Part of [Architecture](index.md).

The test kit provides a standardized way to verify game behavior and performance through automated tests. Coding agents can use it to run a game without a browser, hash its state, replay recorded sessions, and measure performance.

Claims that a game remains playable, produces consistent results, or maintains its performance must be supported by test kit results.

[The linter](linter.md) complements the test kit by analyzing the source code without executing it. The linter verifies rules that can be checked statically, while the test kit verifies behavior and performance at runtime.

## The tools

The following tools will be available through `iioengine/testkit` (to come).

| Tool | Purpose |
|---|---|
| Headless run | Runs the game without a browser for a specified number of ticks, using an initial state and a command script. |
| State hash | Helps detect changes in game behavior by comparing the final state hashes of two runs. Matching hashes indicate consistent results. |
| Replay | Replays a recorded session to verify that it produces the expected final state. |
| Input script | Sends simulated device events to the input adapters and captures the resulting actions. |
| Perf `run` | Measures drawing-call execution time in a reference scene and reports the mean, median, 95th percentile, and worst-case duration. |
| Perf `ablate` | Estimates the performance cost of individual rendering components by disabling each component in turn and repeating the measurement. |
| Perf `live` | Measures the actual frame rate achieved in the browser. |
| Perf gate | Fails a performance check when a scene exceeds its budget by more than the measured noise. |
| Render to image | Renders a single frame to a PNG for visual inspection or comparison with a saved reference image. |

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

Available today:

- The built-in game state model supports headless execution through `scene.step(dt)`. Games that use the built-in model can already run without a browser in automated tests.
- Games with a custom game state model must currently implement their own timing instrumentation and test runner, following the guidance in [Drawing](drawing.md).

To come:

- All tools in `iioengine/testkit`.
- Rendering to images outside the browser will require a canvas implementation. This will be an optional development dependency, not a runtime dependency.
