# Simulation

Everything in `src/sim/`.

## State

`GameState` (`sim/state.ts`) is everything two players loading the same save would have to agree
on: the tick number, the generator, the tiles and the commands waiting.
What only one player's screen needs (the camera, the tile under the pointer) is not in it.

## The tick

- `step(state)` advances the game by exactly one tick. It takes no time argument: durations in
  state are counted in ticks.
- The page turns frames into ticks with iio Engine's `Loop`, at `TICKS_PER_SECOND`.
- The comment on `step` lists the systems in the order they run. Add a system there, in order.

## Commands

- **Commands are the only way in.** `issue(state, command)` queues one; `step` applies the queue
  at the start of the next tick, in the order issued.
- A command is plain data with a `kind`. It names things by number, never by reference.
- `applyCommand` never throws for a command a player could issue. It returns `{ ok: true }` or
  `{ ok: false, reason }`, and a refused command changes nothing.
- A new command gets a test for the case it applies and each case it refuses.

## Events

`step` returns what happened in its tick, as events with numbers, never references into state.
They are not part of the state, so they are never saved or hashed. Nothing in `sim/` draws, plays a
sound or touches the page; the page reads events for that.

## Saves

`save(state)` writes the whole state as text with a format version; `load(text)` reads it back
(`sim/save.ts`).

- `load` checks every field and returns `{ ok: true, state }` or `{ ok: false, errors }`. It never
  throws for bad text and never casts what it read.
- A change to the shape of `GameState` raises `SAVE_VERSION`, and `load` migrates the version before
  it. Keep a save of each old version in `tests/save.test.ts`, as text, and test that it still loads.
- JSON turns `-0` into `0`, so no rule stores a `-0`.

## Determinism

- **All chance comes from `state.random`** (`nextRandom`, `randomInt` from `iioengine/kernel`), or
  from a seed inside a command. Never `Math.random`.
- **No clock.** Never `Date` or `performance`.
- **Only arithmetic that is the same in every browser**: `+ - * / %`, the bitwise operators, and
  `Math.sqrt`, `floor`, `ceil`, `round`, `trunc`, `abs`, `sign`, `min`, `max`, `imul`, `fround` and
  `clz32`. Never `**` or the rest of `Math` (`sin`, `pow`, `exp`, `hypot` and so on), whose last
  digits differ between browsers. The linter does not catch this yet; review does.
- **No `NaN` or infinity in the state.**
- **No order that is not written down.** Walk arrays and `Map`s, whose order is fixed; do not
  depend on the order of an object's keys that were added at different times.
- The same seed and the same commands always give the same state. `tests/sim.test.ts` holds this
  with `checkDeterminism`, comparing every tick, and a recorded session with `replay`.
- **A recording holds the whole session**: what the first state was made from (here the seed; add
  the map, difficulty or settings when the game has them), every command with its tick, refused
  ones too, and the tick it ended at.

## Status

True today: all of the above. Not here yet: anywhere the page keeps a save, and more than one
player (commands carry no owner).
