# Simulation

Everything in `src/sim/`.

## State

`GameState` (`sim/state.ts`) is everything two players loading the same save would have to agree
on: the tick number, the generator, the tiles, the commands waiting and the events not yet read.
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

What happened in a tick goes on `state.events`, with numbers, never references into state.
Nothing in `sim/` draws, plays a sound or touches the page; the page reads events for that.

## Determinism

- **All chance comes from `state.random`** (`nextRandom`, `randomInt` from `iioengine/kernel`), or
  from a seed inside a command. Never `Math.random`.
- **No clock.** Never `Date` or `performance`.
- **No order that is not written down.** Walk arrays and `Map`s, whose order is fixed; do not
  depend on the order of an object's keys that were added at different times.
- The same seed and the same commands always give the same state. `tests/sim.test.ts` holds this
  with `checkDeterminism`, and a recorded session with `replay`.

## Status

True today: all of the above. Not here yet: saves, and more than one player (commands carry no
owner).
