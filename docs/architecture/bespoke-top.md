# A game with its own engine

Part of [Architecture](index.md).

The shape iio recommends for a game that has [a top of its own](tops.md). It is a recipe, not a
library: the game writes this code, and [the checks](checks.md) hold it in place.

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
is the rule; there is no "above" or "below" to read it from. Any layer may import iio's kernel,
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
- **Things with an identity** (buildings, units, projectiles) get a numeric id that is never
  reused within a game.
- **View state is separate.** What the player is looking at, hovering or has selected is not game
  state, is not saved with it, and does not affect a tick.

## Commands

Everything that changes the world is a command: plain data naming what to do. A player's click, an
opponent's decision and a loaded replay all become the same commands.

- A command is **checked, then applied**. Refused means the state is untouched.
- Its **preview check** (can this be placed here?) is the same code as its real check.
- Code that plays against the player issues only commands a player could, apart from the few the
  game names as its own.

## The tick

- **Fixed length.** Frames come when the display is ready; ticks are all the same length. The loop
  runs the ticks owed, up to a cap, and tells the renderer how far the frame is into the next one.
- **No clock and no unseeded chance in a tick.** Rules take the tick number and a seeded
  generator.
- **Events say what happened.** A tick emits events (built, destroyed, hit); drawing and sound
  react to events and do not inspect state for differences.

## Determinism

The promise: **the same build of the game, the same seed and the same recorded commands reach the
same state at every tick**, on any machine, in any browser, at any frame rate. Saves, replays,
tests and bug reports all rest on it, so it is written as a contract and not left as a hope.

**When a command takes effect.**

- A command issued between two ticks is queued. It is applied at the start of the next tick,
  before any rule runs. Nothing changes state between ticks.
- Commands queued for the same tick are applied in the order they were issued. Where there are
  several sources, the order between sources is fixed and written down (players by their number,
  lowest first), never the order in which they happened to arrive.
- A recording is the seed and a list of `(tick, command)`: the tick at which each was applied.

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
- `NaN` and infinities are never stored. `-0` and `0` are different numbers to the hash; a rule
  that can produce `-0` adds `0` to it.

**How far it holds.**

| Across | Guaranteed | On what condition |
|---|---|---|
| Runs on one machine | yes | |
| Frame rates and slow frames | yes | rules never read the frame's length or how far into a tick the frame is |
| Browsers and machines | yes | rules use integers, and on fractions only `+`, `-`, `*`, `/` and `Math.sqrt`; `Math.sin`, `cos`, `pow`, `exp`, `log` and their like differ between JavaScript engines, so a rule that needs one reads a table or a function the game owns |
| Versions of the game or of iio | no | a recording and a save name the versions they were made with; a change to the rules says so, and says that hashes change |

A save made by an older version is still loaded, through its migration. What is not promised is
that a recording made on an older version replays to the same state.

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
([Drawing](drawing.md), [The harness](harness.md)). Everything drawing calculates or decides is.

## Status

This page is a recipe a game follows; none of it needs anything from iio that does not exist.
A small game built this way is in iio's repository, in
[`templates/game/`](https://github.com/sbiermanlytle/iioengine/tree/main/templates/game): three
layers (`sim`, `render`, `game`), commands and events, a seeded tide, its own draw loop, and tests
that run it headless and replay a recording. `npx iioengine init my-game` lays a copy of it out as
a new game, with its `AGENTS.md`, its topic files in `docs/architecture/` and one `npm run check`;
replace the islands with your game and keep the layout.

`iioengine/kernel` supplies the clock, the seeded generator, noise, hex grid maths, the state
hash, projections, camera and collision tests today, and `npx iioengine check` holds the layers.
To come: modules for a command
queue, saves and input actions ([The kernel](kernel.md)); until then a game writes those itself.
