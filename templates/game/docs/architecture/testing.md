# Testing

## One command

`npm run check` runs, in order, stopping at the first failure:

1. `tsc --noEmit`: the type check.
2. `iioengine lint`: the layers, that pure layers need no browser, clock or chance, file sizes,
   and `!`.
3. `vitest run`: the tests in `tests/`.
4. `vite build`: the game builds.

Run it before every commit.

## What must be tested

- **Every rule of the game**, with no browser: build a state, issue commands, call `step`, read
  the state and the events it returns.
- **Every command**: the case it applies and each case it refuses.
- **Determinism**: `checkDeterminism` over a fixed seed and script, comparing hashes along the
  way; `replay` of a recorded session with its hash written in the test; the same script at
  several frame rates and through a stalled frame, reaching the same hash at every tick; and a
  save made part-way (with a command waiting), loaded, and played on to the same hashes as the
  run that was never saved.
- **Saves**: a save comes back as the same game, a kept save of every version still loads, and
  text that is not a sound save gives errors.
- **Drawing and picking**, against a recorder in place of a canvas: what is drawn for a known
  state, and that a point on a tile picks that tile.
- **The page layer**, under happy-dom: that input becomes commands, and that `destroy()` leaves
  the canvas as it found it.

A bug fix comes with a test that fails without it.

## When the recorded hash changes

A change to the rules changes the hash in the replay test. That is the test doing its job: say in
the pull request that the rules changed and whether that was meant, then record the new hash.

## What the checks do not cover

Tests under happy-dom do not draw, so nothing here looks at the picture. Look at the game in a
browser after a change to drawing, and say in the pull request what you looked at.

## Status

True today: all of the above.
