# A custom game state model

Part of [Architecture](index.md).

This guide describes the architecture iio Engine recommends for games that implement a custom [game state model](iio-game-state-model.md). These games do not use iio's `Scene` class. Instead, they manage their own world state, simulation rules, and rendering while using iio's shared timing, input, asset loading, canvas setup, linting, and testing tools as those tools become available.

This architecture is a recipe, not a library. Each game implements its own code and uses [the linter](linter.md) to enforce the architectural rules.

The layer structure, per-cell storage recommendations, and specific test implementations are **defaults**. The requirements in [State](#state), [Commands](#commands), [The tick](#the-tick), and [Determinism](#determinism) are **invariants** for any game that supports deterministic replay or saves that preserve subsequent gameplay. A game that supports neither may relax these requirements, but it must document which requirements it relaxes. See [Rule categories](index.md#rule-categories).

## The layers

| Layer | Responsibility | May import |
|---|---|---|
| `core` | Pure mathematical and data utilities, including grids, noise, and seeded random number generation | No other game layers |
| `world` | World definitions and generation, including terrain, catalogs, and placement rules | `core` |
| `sim` | Game simulation, including state, ticks, commands, events, and saves | `core`, `world` |
| `assets` | Image and audio loading | `core`, `world` |
| `platform` | Browser services, including storage, device information, and error reporting | `core` |
| `input` | Converts device input into actions | `core`, `platform` |
| `render` | Renders game state to the canvas | `core`, `world`, `sim`, `assets`, `platform` |
| `game` | Manages the player's session, tools, modes, camera, and conversion of actions into commands | `core`, `world`, `sim`, `input`, `platform` |
| `ui` | User interface panels outside the canvas | `core`, `world`, `sim`, `game`, `platform` |
| Entry file | Initializes the game and connects its layers | Every layer |

Each layer may import from its own directory and the layers explicitly listed in its row. The import table defines the allowed dependencies; the order of its rows does not. Every layer may import the iio Engine kernel. Only non-pure layers may import `iioengine/browser`.

**The entry file connects the layers.** It is the only file that may import every layer, and no layer may import it. For example, `game` owns view state, including the camera and hovered object, while `render` consumes that state. The entry file passes the view state to the renderer so that neither layer needs to import the other.

When a dependency cannot be provided through the entry file, the import table may allow access to a specific file rather than the entire layer.

The game defines its import table in a single configuration file, which the linter's layer check reads.

This separation provides the following guarantees:

- **Browser-independent simulation.** The `core`, `world`, and `sim` layers never access the browser page, canvas, clock, or input devices. They can run without a browser, be tested without browser mocks, and potentially run in a worker.
- **Read-only rendering and UI.** The `render` and `ui` layers may read game state but must never modify it.
- **Independent rendering and session management.** The `render` and `ui` layers do not import each other. Neither do the `render` and `game` layers. The entry file connects them.

Games may define different layer names and responsibilities. The import table is a default, but the following constraints remain invariant: pure layers must be explicitly identified and may depend only on pure layers; rendering must never modify game state; and the linter must enforce the game's declared import table.

## State

- **Use one state object.** Pass the state object explicitly to the functions that operate on it. Do not store mutable state at the module level.
- **Avoid dynamically constructed string keys in hot paths.** Do not construct string keys for lookups performed every tick or frame.
- **Use indexed storage for grid-based games.** Store dense per-cell data in typed arrays indexed by cell number. Use a `Map<number, T>` for sparse per-cell data.
- **Represent state as a tree of values.** Store each object in exactly one place. References to an object must use its ID rather than the object itself. Multiple locations in the state must never reference the same object, and simulation rules must never depend on object identity. Use only numeric or string keys in maps and numeric or string values in sets. This structure allows the game to serialize, hash, migrate, and transfer state to a worker without relying on shared object references, which a save format may silently discard.
- **Assign permanent numeric IDs.** Entities with an identity, such as buildings, units, and projectiles, receive numeric IDs that are never reused within a game.
- **Separate view state from game state.** The camera, hovered objects, and selections belong to view state. The game does not save them with simulation state, and they do not affect simulation ticks.
- **Store previous positions in view state.** The renderer or session copies positions before each tick so that rendering can interpolate between ticks. Simulation rules must never read these previous positions. After loading a save, initialize each object's previous position to its current position.

## Commands

Commands represent all external requests to modify the game world. A command is plain data that describes an operation. Player input, opponent decisions, and replay recordings all use the same command representation.

- **Validate commands before applying them.** Both validation and application occur during the tick in which the command is processed. Rejecting a command must leave game state unchanged.
- **Reuse validation logic for previews.** A preview, such as checking whether a building can be placed, uses the same validation function as the actual command but evaluates the state at an earlier time. A successful preview does not guarantee acceptance because the game state may change before the command is processed.
- **Apply the same command rules to opponents.** Code that plays against the player may issue only commands available to the player, except for commands the game explicitly defines as opponent-specific.

## The tick

- **Use a fixed simulation timestep.** Render frames when the display is ready, but advance the simulation in fixed-length ticks. The game loop processes the required ticks up to a configured cap and provides the renderer with the interpolation fraction between ticks.
- **Keep time and randomness deterministic.** Simulation rules receive the tick number and a seeded random number generator. They must not read the clock or use unseeded randomness.
- **Emit events for transient effects.** Each tick emits events describing what occurred, such as construction, destruction, or a hit. These events drive temporary effects, including sound, flashes, and dust. The renderer draws all persistent visual elements directly from game state, ensuring that a loaded save renders correctly without a history of previous events. The renderer must consume events rather than compare successive states to infer what happened.

## Determinism

The game provides the following determinism contract: **the same game build, seed, and recorded commands, starting from the same initial state, produce the same game state at every tick**, regardless of machine, browser, or frame rate, subject to the compatibility conditions below.

Saves, replays, automated tests, and reproducible bug reports depend on this guarantee.

### Command scheduling and replay

- **Queue commands for the next tick.** A command issued between ticks is applied at the beginning of the next tick, before simulation rules run. Between ticks, only the command queue may change; the simulation world remains unchanged.
- **Hash state at the end of each tick.** Take the hash before commands are queued for the next tick. All comparisons between simulation runs use this point in the tick lifecycle. The command queue remains part of state so that a save made between ticks preserves pending commands.
- **Process commands in a deterministic order.** Commands scheduled for the same tick execute in issuance order. When commands come from multiple sources, the game must define and document a stable ordering between sources, such as ascending player ID, rather than relying on arrival order.
- **Record the complete initial state and end tick.** A recording contains everything required to reconstruct tick zero, a list of `(tick, command)` pairs identifying the tick at which each command was validated, and the tick at which the session ends. A replay must run through the recorded end tick even when no further commands are issued or the recording contains no commands. Tick zero requires the seed and all other initial-state inputs, including the map or scenario, difficulty, and rule settings, each with its version, or the complete initial state itself. The seed alone is insufficient when these inputs differ.
- **Record rejected commands as well as accepted commands.** Whether a command is accepted depends on the simulation state when it is processed. A deterministic replay must reject the same commands as the original session.
- **Store expected state hashes in the repository.** Keep each expected hash beside its corresponding recording and update it only when an intentional change alters the expected state. Comparing two runs of the current build detects inconsistent execution; comparing against a stored hash additionally detects unintended rule changes and differences between browser and Node execution.

### What a recording contains

Record commands originating outside the simulation, such as player commands. Opponent logic that executes inside a tick uses the simulation state and seeded generator to make its decisions. The replay reproduces those decisions, so the recording does not need to store them.

If opponent logic executes outside the tick, such as in a worker or across multiple render frames, treat its resulting commands as external input and record them in the same way as player commands.

### What game state includes

Game state contains every value that any subsequent tick reads, including:

- The current tick number.
- The random number generator's state.
- Pending commands.
- The next available entity ID.
- Every collection of game objects and simulation data.

All of these values belong to the single state object and must be included in state hashes and saves. View state, caches, and other values that can be reconstructed from game state remain outside the state object and must not be read by simulation rules.

### Canonical representation

The state hash and save format must represent state consistently, regardless of how the game constructed it.

- **Store plain data.** State may contain numbers, strings, booleans, arrays, typed arrays, plain objects, maps, and sets of supported values. Do not store class instances, functions, or references to the browser page.
- **Sort object keys.** Hashing and serialization must process plain object keys in sorted order so that objects constructed in different insertion orders produce the same representation. Simulation rules must not depend on plain object key order.
- **Preserve collection order.** The order of arrays, maps, and sets is part of the state because simulation rules may iterate over these collections in that order. The hash processes entries in their existing order. Save serialization represents maps and sets as ordered lists and restores them in the same order. Two maps containing the same entries in different insertion orders represent different states and must produce different hashes.
- **Maintain deterministic insertion order.** The order in which objects enter a collection must follow from the seed and commands, not frame timing, timers, or the completion order of network or worker requests.
- **Reject non-finite numbers.** Never store `NaN` or positive or negative infinity in game state.
- **Preserve or normalize negative zero.** Arithmetic can produce `-0`, and simulation rules can distinguish it from `0` using operations such as `1 / x`, `Object.is`, and `Math.sign`. JSON serialization converts `-0` to `0`, so the save writer and reader must preserve negative zero, or the game must normalize it to zero whenever it stores a number in state. Treating both values as equivalent only when hashing is insufficient because states that hash identically could subsequently behave differently.

### Determinism guarantees

| Across | Guaranteed | Conditions |
|---|---|---|
| Runs on the same machine | Yes | The same build, initial state, and recorded commands |
| Frame rates and slow frames | Yes | Simulation rules never read frame durations or interpolation fractions |
| Browsers and machines | Yes | Simulation rules use only arithmetic that produces identical results across engines: `+`, `-`, `*`, `/`, `%`, bitwise operators, and `Math.sqrt`, `floor`, `ceil`, `round`, `trunc`, `abs`, `sign`, `min`, `max`, `imul`, `fround`, and `clz32`. These are the only permitted arithmetic operations and Math functions. Other Math functions, including `sin`, `cos`, `tan`, `atan`, `atan2`, `asin`, `pow`, `exp`, `expm1`, `log`, `log2`, `log10`, `sinh`, `hypot`, and `cbrt`, as well as the `**` operator, may produce slightly different results across engines. Use a lookup table or a game-owned deterministic implementation when a rule requires one of these operations. |
| Versions of the game or iio Engine | No | Recordings and saves identify the versions with which they were created. Intentional changes to simulation rules must document the resulting hash changes. |

The game must continue to load saves from older versions through migrations. It does not guarantee that replaying a recording from an older version will produce the same state under a newer version.

### Verification and enforcement

Automated checks enforce the determinism rules wherever possible. Rules without automated enforcement rely on review. See the Status sections of [The linter](linter.md#status) and [The test kit](test-kit.md#status) to determine which checks iio Engine provides and which checks the game must implement.

| Rule | Verification method |
|---|---|
| Pure layers never access the browser | [The linter's purity rule](linter.md) type-checks pure layers without browser types |
| Pure layers never access the clock, use unseeded randomness, or perform locale-dependent formatting | [The linter's name rules](linter.md) identify these APIs by name because language-level APIs remain available to the type checker |
| Identical seeds, initial states, and commands produce identical state at every tick | Determinism tests described below |
| Simulation rules never depend on frame timing | Frame-rate test |
| Saves preserve every value that a later tick reads | Save-and-resume test |
| Saves preserve `-0` when the game does not normalize it | Save-and-resume test with a fixture that contains `-0` at the point of serialization |
| State contains no class instances or functions | The state hash rejects unsupported values |
| Simulation rules do not change unintentionally | Stored expected state hash |
| Simulation rules use only permitted deterministic arithmetic | Manual review; tests on a single machine cannot detect cross-engine arithmetic differences. A lint rule restricting other Math functions and `**` in pure layers is planned. |
| State contains no shared object references, and map keys and set values are primitive | Manual review; the save-and-resume test catches most violations |
| State contains no `NaN` or infinity, rules do not depend on plain object key order, and mutable state is not stored at the module level | Manual review |

### Simulation interface

The game exposes a small set of functions through its pure layers. Tests, headless execution, and replay use these same functions to drive the simulation without a browser. Function names are game-specific, but the interface follows this structure:

```ts
/** Creates tick zero from the seed, map, difficulty, and rule settings. */
declare function createState(setup: Setup): State

/** Queues a command for the next tick without modifying the world. */
declare function issue(state: State, command: Command): void

/** Applies queued commands and advances the simulation by one tick. Does not read time. */
declare function step(state: State): void

declare function save(state: State): string

/** Parses and validates the saved state, returning the state or validation errors. */
declare function load(text: string): State | { errors: string[] }
```

Tests and [the test kit](test-kit.md) import these functions directly. The entry file in the layer table initializes the browser application and does not participate in headless execution.

## Saves

- **Save the complete simulation state.** A save must preserve every value that subsequent ticks read, including the random number generator's state, pending commands, and the next available entity ID. Omitting any of these values may allow a save to load successfully while changing subsequent gameplay.
- **Version the save format.** A save contains the game state and a format version. Each previous format version requires a migration and a corresponding test fixture.
- **Parse and validate external data.** A parser must validate data received from outside the program, including saves, stored settings, manifests, and URLs. It returns either a typed value or a list of errors. Never use a type assertion as a substitute for validation.

## Input

Input adapters convert device events into game actions, such as `build`, `pan`, and `select`. The game handles these actions independently of the originating device. Keyboard, pointer, touch, and gamepad adapters produce the same action types, allowing the game to implement each control once and define device-specific bindings separately.

`Input` from `iioengine/browser` does the keyboard, pointer and gamepad part, with named actions
(`input.map({ build: ['b', 'pad:a'] })`). A game with its own loop steps it: `input.update()` at
the start of each tick, which runs the press and release handlers in the order things happened,
and `input.endStep()` at the end, after which `wasPressed()` is false again. Input is read inside
a tick only to issue commands; the rules never read a device.

## Tests

Each of the following areas requires tests that fail when the corresponding behavior or architectural requirement is violated.

| Area | What to verify |
|---|---|
| Grid mathematics | Coordinate conversions round-trip correctly; neighbor and distance calculations agree. |
| World generation | The same seed produces the same world. |
| Every command | Valid commands are accepted and produce the expected state changes. Invalid commands are rejected without modifying state. Preview validation agrees with command validation. |
| The tick | A fixed command script and initial seed produce the same state hashes on every run. Compare hashes at multiple ticks, not only the final tick, to detect runs that diverge temporarily and later converge. |
| Frame rate | Execute the same recording under simulated frame rates of 30, 60, and 144 FPS, including a long stalled frame. State hashes must match at every tick. |
| Saves | Saving and loading produces an equivalent state. Save halfway through a recording, load the save, and continue the recording; every subsequent state hash must match an uninterrupted run. Each migration must successfully load its test fixture, and invalid input must return errors. |
| Input | Each device adapter converts a scripted sequence of device events into the expected actions. |
| Rendering decisions | Use a canvas substitute that records drawing calls. Verify visibility and culling, draw order, world-to-screen and screen-to-world conversions, picking, cache keys and eviction, whether to render a frame, and interpolated positions between ticks. |

Unit tests verify what the renderer calculates and decides, rather than the appearance of the rendered frame itself. Verify visual output through inspection, image comparison, and performance measurement. See [Drawing](drawing.md) and [The test kit](test-kit.md).

## Status

This page is a recipe a game follows; none of it needs anything from iio Engine that does not exist.
A small game built this way is in iio's repository, in
[`templates/game/`](https://github.com/sbiermanlytle/iioengine/tree/main/templates/game): three
layers (`sim`, `render`, `game`), commands and events, a seeded tide, its own draw loop, and tests
that run it headless and replay a recording. It has no saves yet. `npx iioengine init my-game` lays a copy of it out as
a new game, with its `AGENTS.md`, its topic files in `docs/architecture/` and one `npm run check`;
replace the islands with your game and keep the layout.

`iioengine/kernel` supplies the clock, the seeded generator, noise, hex grid maths, the state
hash, projections, camera and collision tests today, and `npx iioengine lint` holds the layers.
To come: modules for a command
queue and saves ([The kernel](kernel.md)); until then a game writes those itself.
