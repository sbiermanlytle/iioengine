# Architecture

This guide explains how to build a game with iio Engine. It is written for coding agents and defines the responsibilities of the engine, the game's own code, and the layers that connect them.

> Parts of this guide describe planned features that have not yet been implemented. These features are marked "to come". The [Status](#status) section lists what is available today. Do not import a module or run a command that is marked as planned.

## iio Engine overview

iio Engine is a complete 2D game engine. Its built-in game state model (referred to as "the iio game state model" in these docs) provides the game loop, objects, collision detection, input handling, asset loading, camera, five views, and rendering. The game defines its own levels, art, and gameplay rules.

Games that outgrow the built-in model can use iio Engine as a foundation for a custom architecture. A game can manage its own state, simulation, and rendering while using the same shared kernel, linter, and test kit. It does not need to reimplement timing, input handling, or asset loading.

iio Engine is designed for coding agents as well as human developers. Agents can generate code quickly, but verifying its correctness is expensive. A utility that only saves a few lines of code adds another API to learn without providing much value.

The engine instead focuses on problems that are difficult to implement correctly: handling simultaneous mouse button presses, respecting browser audio playback restrictions, managing frame timing, accounting for canvas pixel ratios, and generating deterministic noise across environments. iio Engine provides shared, verified implementations of these capabilities so that individual games do not have to solve the same problems independently.

Encapsulating a complete algorithm behind a single API serves the same purpose. The less implementation code a game owns, the less code an agent needs to read, maintain, and test. Fixing a defect in the engine also benefits every game that uses the affected module.

The architecture consists of three main parts:

- **A game state model.** Defines how the game represents its world, updates its state, and renders it. Games can use iio Engine's built-in model or implement a custom one.
- **A verified shared kernel.** Provides small, independently tested and measured modules that both game state models can use.
- **Shared constraints and verification tools.** Define the architectural rules and provide tools for checking that a game follows them.

## Principles

The following principles guide the design and development of iio Engine. The built-in game state model retains its concise, declarative API. The kernel prioritizes correctness and explicit behavior over syntactic convenience.

1. **Verified over convenient.** A module belongs in iio Engine when it solves a problem that is difficult to implement correctly and can be tested and measured once for reuse across games. Encapsulating a complete algorithm is valuable; shorthand that merely saves typing is not.
2. **Explicit over implicit.** APIs must not guess the meaning of arguments, silently apply defaults that change behavior, or perform side effects that their names and contracts do not make clear.
3. **Enforceable rules.** Every important architectural rule must have a corresponding automated check. Each check explains which rule was violated, why the rule exists, and how to resolve the violation. The documentation must also describe what the check cannot detect.
4. **Readable in full.** Each source file should be small and focused on one concept, with no module-level state. Documentation should consist of an index and focused topic pages, each ending with a Status section.
5. **Deterministic by default.** Game rules take a seed and a tick number, run independently of the browser, and produce behavior that can be replayed.
6. **Measured performance.** Performance-sensitive code must have a performance budget, a repeatable measurement of a fixed scene, and a record of the results. Code inspection alone is not evidence of performance.
7. **Verifiable gameplay.** Games must keep simulation rules independent of rendering, the browser page, and browser timers. This separation allows agents to run the game headlessly, step through ticks, hash game state, replay inputs, and measure performance. Agents verify visual output separately by rendering frames to images. A human reviewer can evaluate the results from a report rather than having to inspect the implementation.
8. **Reuse before abstraction.** Code moves into iio Engine only when it has a second use case: the built-in game state model and a game, or two separate games. Do not introduce shared abstractions for hypothetical future use.

## Rule categories

The architecture documentation defines three categories of rules. Each page identifies which category a rule belongs to. Unless otherwise specified, treat a rule as a default.

- **Invariants** apply to every game, regardless of its architecture. Rendering must never modify game state. Every piece of state and every cache must have a single owner. Data structures must not grow without a bound. Pure layers must remain pure. Claims must be supported by checks.
- **Defaults** describe the recommended approach unless a game has a reason to use a different one. Examples include fixed simulation ticks, rendering between ticks, caching unchanged data, and establishing performance budgets. A game may depart from a default, but it must document the reason where future maintainers can find it.
- **Recipes** describe practical approaches for specific types of games. Examples include traversing grids in a defined order, organizing data into per-cell buckets, using typed arrays for cell data, and organizing rendering into particular passes. Use a recipe when it fits the game. Otherwise, choose a different approach that still preserves the invariants.

## Architecture layers

```
the game                    state, commands, tick rules, render loop and passes, panels
                            written in the game's own repository
 ↑ may use
private layers              features built on iio that their owner keeps private
(optional)
 ↑
iio Engine game state model iioengine              Game, Scene, Entity
(optional)                  iioengine/templates/*  manifest-driven games          (to come)
 ↑
iio Engine kernel           iioengine/kernel       environment-independent modules
                            iioengine/browser      browser-dependent modules

 shared across all layers
iio Engine linter           npx iioengine lint     layer imports, purity, sizes
iio Engine test kit         iioengine/testkit      headless runs, replay, timing
iio Engine formats          iioengine/formats      manifest and scene schemas      (to come)
```

Dependencies flow downward: a layer may use layers below it, but it must never depend on a layer above it. iio Engine must not import code from a game or a private layer. The kernel must not depend on `Game`, `Scene`, or `Entity`.

Both the private layers and the built-in game state model are optional.

## Documentation index

| Page | What it covers | When to read it |
|---|---|---|
| [Choosing a game state model](game-state-model.md) | The built-in model, game templates, custom models, and how to choose between them | When starting a game |
| [A custom game state model](custom-game-state-model.md) | Layers, import rules, state, commands, fixed ticks, events, and saves | When building or modifying a game with a custom state model |
| [Drawing](drawing.md) | Frames, render passes, caches, performance-critical code, and budgets | When implementing per-frame rendering in a game with a custom state model |
| [The kernel](kernel.md) | Shared modules, their design rules, and which responsibilities belong in game code | When deciding whether to implement a feature in the game or use a shared module |
| [The linter](linter.md) | The rules `npx iioengine lint` holds, its configuration, and its limitations | When setting up a game or resolving a linter failure |
| [Agent docs](agent-docs.md) | The documentation a game keeps for its coding agents | When setting up a game or writing a rule down |
| [The test kit](test-kit.md) | Headless execution, state hashing, input replay, performance measurement, and rendering to images | When verifying that a change works |
| [Formats and MCP](formats-and-mcp.md) | Asset manifests, scene descriptions, and Varia MCP, which provides agents without shell access with iio Engine's guide, documentation, and formats | When reading or writing a manifest, or building without an installed package |
| [Private layers](private-layers.md) | Extending iio Engine without publishing the resulting code | When keeping shared or game-specific features private |

The rest of the site documents iio Engine's built-in game state model, including [Concepts](../guide/concepts.md), the documentation for each view, and the [API reference](/api/). The guide included with the package is available at <https://docs.iioengine.com/GUIDE.md>.

## Status

Available today:

- The built-in game state model, `iioengine`, including its five views, collision detection, input handling, asset loading, and camera.
- Optional Box2D physics, `iioengine/box2d`.
- `GUIDE.md` in the package, and `npx iioengine agents` to point a game's agents at it.
- `iioengine/kernel` and `iioengine/browser`, with the modules [The kernel](kernel.md) lists under
  Status.
- `iioengine/testkit`: headless runs, replay, the determinism check and the perf tools
  ([The test kit](test-kit.md)).
- `npx iioengine lint`, which holds a game's layers to their rules ([The linter](linter.md)).
  iio Engine's own source is held by it: the kernel is a layer that type-checks with no browser.
- `npx iioengine init`, which lays out a new game with a custom game state model
  ([A custom game state model](custom-game-state-model.md)).

To come:

- `iioengine/formats` and `iioengine/templates/*`.
- Varia MCP, described in [Formats and MCP](formats-and-mcp.md).
