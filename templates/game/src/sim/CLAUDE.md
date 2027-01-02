# sim: invariants

Reference: [`docs/architecture/simulation.md`](../../docs/architecture/simulation.md).

- **Commands are the only way in.** Outside this folder a command is queued with `issue`; `step`
  applies it on the next tick. Nothing else writes to a `GameState`.
- **`step` takes no time argument**; durations in state are ticks.
- **What happened is what `step` returns**, as events with numbers, never references into state.
  Events are not part of the state.
- **A refused command changes nothing.** Check everything first, then change.
- **`applyCommand` never throws for a command a player could issue.** It returns
  `{ ok: false, reason }`.
- **All chance comes from `state.random`.** No `Math.random`, no clock, no browser objects;
  `npx iioengine lint` refuses them here.
- **A new command gets a test** for the case it applies and each case it refuses.
