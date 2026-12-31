# A game with its own engine

Part of [Architecture](index.md).

The shape iio recommends for a game that has [a top of its own](tops.md). It is a recipe, not a
library: the game writes this code, and [the checks](checks.md) hold it in place.

## The layers

```
core      pure maths and data helpers: the grid, noise, seeded random numbers
  ↑
world     what the game's world is and how one is made: terrain, catalogues, placement rules
  ↑
sim       the running game: state, the tick, commands, events, saves
  ↑
game      the player's session: tools and modes, the camera, turning actions into commands
  ↑
render    draws state to the canvas        input   turns devices into actions
ui        panels outside the canvas        assets  loads images and sounds
platform  browser services: storage, device facts, error reports
```

A folder imports only from folders below it. The game states the exact table in one file, which
the layer check reads.

What this buys:

- **`core`, `world` and `sim` never touch the page, the canvas, the clock or an input device.**
  They run without a browser, so they can be tested with no mocks and could run in a worker.
- **`render` and `ui` never change game state.** They read it.
- **`render` and `ui` do not import each other.** They meet in `game` and in the one file that
  wires everything together.

A game may name its layers differently. What matters is that the pure layers are marked pure, and
that the table is the one the check reads.

## State

- **One state object**, passed in. No module-level mutable state.
- **Per-cell data in typed arrays**, indexed by a cell number. Sparse per-cell data in a
  `Map<number, T>`. Never a key built from a string.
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
  generator. The same seed and the same commands reach the same state.
- **Events say what happened.** A tick emits events (built, destroyed, hit); drawing and sound
  react to events and do not inspect state for differences.

## Saves

- A save is the state plus a format version. Each old version has a migration and a fixture in the
  tests.
- Data from outside the program (a save, stored options, a manifest, a URL) is read by a parser
  that returns a typed value or a list of errors. It is never cast.

## Input

Devices become **actions** (`build`, `pan`, `select`), and the game handles actions. Keyboard,
pointer, touch and gamepad are adapters that produce the same actions, so a control is added once
and bound per device.

## Tests

Each of these has a test that fails when the rule is broken:

| Area | What the tests show |
|---|---|
| Grid maths | conversions round-trip; neighbours and distance agree |
| World generation | the same seed gives the same world |
| Every command | accepted when valid and the state changes as stated; refused when invalid and the state is untouched; its preview agrees with it |
| The tick | a fixed command script from a fixed seed reaches the same state hash every run |
| Saves | save then load gives an equal state; every migration loads its fixture; bad input returns errors |
| Input | each adapter turns a scripted series of device events into the expected actions |

Drawing is not unit tested; it is measured and looked at ([Drawing](drawing.md),
[The harness](harness.md)).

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
