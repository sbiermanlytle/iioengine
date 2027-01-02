# A custom game state model

Part of [Architecture](index.md).

The shape iio Engine recommends for a game with a custom [game state model](game-state-model.md). Such a game has no `Scene`: it keeps its world as its own state, with its own rules and drawing, and takes the clock, input, assets, canvas set-up, linter and test kit from iio. It is a recipe, not a
library: the game writes this code, and [the linter](linter.md) holds it in place.

Rule strength ([the three kinds](index.md#rule-categories)): the layer table, the per-cell
storage and the tests' exact form are defaults. **State, Commands, The tick and Determinism are
invariants** for any game that promises a replay or a save that keeps playing; a game that
promises neither may relax them, and says so.

## The layers

| Layer | What it holds | May import |
|---|---|---|
| `core` | pure maths and data helpers: the grid, noise, seeded random numbers | nothing of the game's |
| `world` | what the game's world is and how one is made: terrain, catalogues, placement rules | `core` |
| `sim` | the running game: state, the tick, commands, events, saves | `core`, `world` |
| `assets` | loads images and sounds | `core`, `world` |
| `platform` | browser services: storage, device facts, error reports | `core` |
| `input` | turns devices into actions | `core`, `platform` |
| `render` | draws state to the canvas | `core`, `world`, `sim`, `assets`, `platform` |
| `game` | the player's session: tools and modes, the camera, turning actions into commands | `core`, `world`, `sim`, `input`, `platform` |
| `ui` | panels outside the canvas | `core`, `world`, `sim`, `game`, `platform` |
| the entry file | starts the game and wires the layers together | every layer |

A folder imports from itself and from the layers its row names, and from nothing else. The table
is the rule; there is no "above" or "below" to read it from. Any layer may import iio Engine's kernel,
and only the layers that are not pure may import `iioengine/browser`.

**The entry file is where dependencies are wired.** It is the one file that may import every
layer, and no layer imports it. `render` draws with a view (the camera, what is hovered) that
`game` owns, and neither imports the other: the entry file hands the view from one to the other.
Where that is too narrow, the table names the single file a layer may reach into, never the whole
layer.

The game states this table in one file, which the layer check reads.

What this buys:

- **`core`, `world` and `sim` never touch the page, the canvas, the clock or an input device.**
  They run without a browser, so they can be tested with no mocks and could run in a worker.
- **`render` and `ui` never change game state.** They read it.
- **`render` and `ui` do not import each other**, and `render` and `game` do not either. They meet
  in the entry file.

This table is a default, and a game may name and divide its layers differently. What does not
change: the pure layers are marked pure and import only pure layers, drawing never changes game
state, and the table written down is the one the check reads.

## State

- **One state object**, passed in. No module-level mutable state.
- **No key built from a string** for anything looked up every tick or frame.
- For a game on a grid: per-cell data in typed arrays, indexed by a cell number, and sparse
  per-cell data in a `Map<number, T>`.
- **State is a tree of values.** One thing is stored in one place. Anything that refers to it
  holds its id, never the object: no two places in the state point at the same object, and no
  rule asks whether two objects are the same object. A `Map` has keys that are numbers or
  strings, and a `Set` holds numbers or strings. A state built this way survives being saved,
  hashed, migrated or sent to a worker; one that shares objects comes back from a save with the
  sharing gone and no error.
- **Things with an identity** (buildings, units, projectiles) get a numeric id that is never
  reused within a game.
- **View state is separate.** What the player is looking at, hovering or has selected is not game
  state, is not saved with it, and does not affect a tick.
- **Where a thing was one tick ago** is kept for drawing between ticks and read by no rule, so it
  is view state too: the renderer or the session copies positions before each tick. After a load
  there is no tick before, and each thing's earlier position is its current one.

## Commands

Everything that changes the world is a command: plain data naming what to do. A player's click, an
opponent's decision and a loaded replay all become the same commands.

- A command is **checked, then applied**, both at the tick that applies it. Refused means the
  state is untouched.
- Its **preview check** (can this be placed here?) is the same code as its real check, run
  earlier on the state as it was then. A preview that passed is a hint: the world may change
  before the command's tick, and the command may still be refused.
- Code that plays against the player issues only commands a player could, apart from the few the
  game names as its own.

## The tick

- **Fixed length.** Frames come when the display is ready; ticks are all the same length. The loop
  runs the ticks owed, up to a cap, and tells the renderer how far the frame is into the next one.
- **No clock and no unseeded chance in a tick.** Rules take the tick number and a seeded
  generator.
- **Events say what happened.** A tick emits events (built, destroyed, hit). They drive what is
  passing: a sound, a flash, a puff of dust. **Everything that stays on screen is drawn from the
  state**, so a game loaded from a save, which has no events behind it, draws in full. Drawing
  never compares two states to work out what happened; that is what events are for.

## Determinism

The promise: **the same build of the game, the same seed and the same recorded commands reach the
same state at every tick**, on any machine, in any browser, at any frame rate. Saves, replays,
tests and bug reports all rest on it, so it is written as a contract and not left as a hope.

**When a command takes effect.**

- A command issued between two ticks is queued. It is applied at the start of the next tick,
  before any rule runs. Between ticks the queue is the only part of the state that changes; the
  world does not.
- **A hash is taken at the end of a tick**, before anything is queued for the next. That is the
  one point at which two runs are compared. The queue is in the state all the same, so a save
  made between ticks keeps the commands that are waiting.
- Commands queued for the same tick are applied in the order they were issued. Where there are
  several sources, the order between sources is fixed and written down (players by their number,
  lowest first), never the order in which they happened to arrive.
- A recording is everything needed to build tick zero, a list of `(tick, command)`, giving the
  tick at which each was checked, and **the tick it ends at**. A session goes on after its last
  command, and a replay runs to the end tick, whether that is one tick after the last command,
  five hundred, or a recording with no commands at all. Tick zero is the seed **and** whatever else the first state is made
  from: the map or scenario, the difficulty, the rules' settings, each named with its version, or
  else the first state itself. The same seed on a different map is a different game.
- A recording holds every command issued, refused or not. Whether one is refused follows from
  the state, so a replay refuses the same ones.
- **The expected hash is written down**, in the repository beside the recording, and changed on
  purpose. "Two runs in one test agree" only shows the rules do not wobble; a kept hash also
  catches a rule changed by accident, and a browser that disagrees with Node.

**What is recorded.** Only commands that come from outside the simulation: the players'. Code in
the simulation that plays against the player decides inside the tick, from the state and the
seeded generator, so a replay makes the same decisions again and they are not recorded. If such
code ever runs outside the tick (in a worker, over several frames), its commands come from outside
and are recorded like a player's.

**What counts as state.** Everything a later tick reads: the tick number, the generator's state,
the commands still queued, the next id to hand out, every collection of the game's things. All of
it is in the one state object, all of it is hashed, and all of it is saved. View state, caches
and anything that can be rebuilt from the state are outside it, and no rule reads them.

**A canonical form.** The hash and the save must not depend on how the state came to be.

- State is plain data: numbers, strings, booleans, arrays, typed arrays, plain objects, and `Map`s
  and `Set`s of those. No class instances, functions or references to the page.
- **An object's keys are read in sorted order** by the hash and the save, so two objects built in
  different orders are the same state. No rule depends on the order of an object's keys.
- **The order of an array, a `Map` or a `Set` is part of the state**, because a rule that walks
  one walks it in that order. The hash reads them in their own order, and a save writes a `Map`
  or `Set` as a list in that order and rebuilds it in that order. Two maps with the same entries
  added in different orders are different states, and the hash says so.
- So the order in which things are added to a collection must itself follow from the seed and the
  commands, never from the frame, a timer or the order a network or a worker answered in.
- `NaN` and infinities are never stored.
- `-0` is an ordinary result of a multiply, and replays the same everywhere. What loses it is a
  save written as JSON, which writes `-0` as `0`, and a rule can tell the two apart (`1 / x`,
  `Object.is`, `Math.sign`). So **the save's writer and reader keep `-0`**, or the game turns it
  into `0` at the point a number is stored in the state. Making the hash count the two as one is
  not enough: two states would hash alike and then play differently.

**How far it holds.**

| Across | Guaranteed | On what condition |
|---|---|---|
| Runs on one machine | yes | |
| Frame rates and slow frames | yes | rules never read the frame's length or how far into a tick the frame is |
| Browsers and machines | yes | rules use only arithmetic every engine computes exactly alike: `+`, `-`, `*`, `/`, `%`, the bit operators, and `Math.sqrt`, `floor`, `ceil`, `round`, `trunc`, `abs`, `sign`, `min`, `max`, `imul`, `fround`, `clz32`. That list is all of it. Everything else on `Math` (`sin`, `cos`, `tan`, `atan`, `atan2`, `asin`, `pow`, `exp`, `expm1`, `log`, `log2`, `log10`, `sinh`, `hypot`, `cbrt` and the rest) and the `**` operator may differ in the last digit between engines, so a rule that needs one reads a table or a function the game owns |
| Versions of the game or of iio Engine | no | a recording and a save name the versions they were made with; a change to the rules says so, and says that hashes change |

A save made by an older version is still loaded, through its migration. What is not promised is
that a recording made on an older version replays to the same state.

**What holds each rule.** A rule with no check is kept by review, and says so here. Which of
these checks iio Engine ships, and which a game still writes for itself, is in the Status of
[The linter](linter.md#status) and [The test kit](test-kit.md#status).

| Rule | Held by |
|---|---|
| No browser in the pure layers | [the linter's purity rule](linter.md), which type-checks them with no browser types |
| No clock, no unseeded chance, no formatting by the machine's language in the pure layers | [the linter's name rules](linter.md), by name: the type-check cannot see them, since they are part of the language |
| The same seed and commands reach the same state, at every tick | the determinism tests below |
| Frame timing cannot reach the rules | the frame-rate test |
| A save holds everything a later tick reads | the save-halfway test |
| `-0` survives a save | the save-halfway test, only if the state holds a `-0` at the point it is saved: put one in the fixture |
| No class instances or functions in the state | the state hash, which refuses them |
| A rule changed by accident | the kept hash |
| Only exact arithmetic in the rules | not checked; a test on one machine cannot see it. A lint rule that refuses the other `Math` functions and `**` in pure layers is to come |
| No shared objects; primitive keys in maps and sets | not checked; the save-halfway test catches most cases |
| No `NaN` or infinity stored; no rule depending on key order; no module-level state | not checked |

**What a game's simulation exposes.** Its tests, a headless run and a replay all drive the game
through the same few functions, exported by the pure layers and needing no page. The names are
the game's; the shape is this:

```ts
/** Everything tick zero is built from: the seed, and the map, difficulty and settings. */
declare function createState(setup: Setup): State
/** Queues a command for the next tick. Changes nothing else. */
declare function issue(state: State, command: Command): void
/** Applies the queued commands, then runs the rules, once. Takes no time. */
declare function step(state: State): void
declare function save(state: State): string
/** A state, or why the text is not one. Never a cast. */
declare function load(text: string): State | { errors: string[] }
```

They are imported directly by the tests and by [the test kit](test-kit.md); the entry file in the
layer table is the page's, and a headless run does not go through it.

## Saves

- **A save holds everything a later tick reads**, not only what is on screen: the generator's
  state, the queued commands and the next id with the rest. A save that leaves one out loads
  without error and then plays differently.

- A save is the state plus a format version. Each old version has a migration and a fixture in the
  tests.
- Data from outside the program (a save, stored options, a manifest, a URL) is read by a parser
  that returns a typed value or a list of errors. It is never cast.

## Input

Devices become **actions** (`build`, `pan`, `select`), and the game handles actions. Keyboard,
pointer, touch and gamepad are adapters that produce the same actions, so a control is added once
and bound per device.

`Input` from `iioengine/browser` does the keyboard, pointer and gamepad part, with named actions
(`input.map({ build: ['b', 'pad:a'] })`). A game with its own loop steps it: `input.update()` at
the start of each tick, which runs the press and release handlers in the order things happened,
and `input.endStep()` at the end, after which `wasPressed()` is false again. Input is read inside
a tick only to issue commands; the rules never read a device.

## Tests

Each of these has a test that fails when the rule is broken:

| Area | What the tests show |
|---|---|
| Grid maths | conversions round-trip; neighbours and distance agree |
| World generation | the same seed gives the same world |
| Every command | accepted when valid and the state changes as stated; refused when invalid and the state is untouched; its preview agrees with it |
| The tick | a fixed command script from a fixed seed reaches the same state hash every run, compared at ticks along the way and not only at the end, so a run that strays and returns is caught |
| Frame rate | the same recording stepped as if at 30, 60 and 144 frames a second, and through a long stalled frame, reaches the same hash at every tick: drawing and frame timing cannot reach the rules |
| Saves | save then load gives an equal state; **save halfway through a recording, load, and play the rest: every later hash matches the run that was never saved**; every migration loads its fixture; bad input returns errors |
| Input | each adapter turns a scripted series of device events into the expected actions |
| Drawing decisions | against a stand-in for the canvas that records calls: what is visible and what is culled, the order things are drawn in, world to screen and back, picking, cache keys and eviction, whether a frame is drawn at all, where a thing is drawn part-way between two ticks |

What a frame looks like is not unit tested: it is looked at, compared as an image and measured
([Drawing](drawing.md), [The test kit](test-kit.md)). Everything drawing calculates or decides is.

## Status

This page is a recipe a game follows; none of it needs anything from iio Engine that does not exist.
A small game built this way is in iio's repository, in
[`templates/game/`](https://github.com/sbiermanlytle/iioengine/tree/main/templates/game): three
layers (`sim`, `render`, `game`), commands and events, a seeded tide, its own draw loop, and tests
that run it headless and replay a recording. `npx iioengine init my-game` lays a copy of it out as
a new game, with its `AGENTS.md`, its topic files in `docs/architecture/` and one `npm run check`;
replace the islands with your game and keep the layout.

`iioengine/kernel` supplies the clock, the seeded generator, noise, hex grid maths, the state
hash, projections, camera and collision tests today, and `npx iioengine lint` holds the layers.
To come: modules for a command
queue, saves and input actions ([The kernel](kernel.md)); until then a game writes those itself.
