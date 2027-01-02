# Agent docs

Part of [Architecture](index.md).

The rules of a game are kept in two places: [the linter](linter.md) holds the ones a machine can read, and these docs tell each session all of them before it starts.

## The docs a game keeps

A game with [a custom game state model](custom-game-state-model.md) keeps its rules where every session reads them.

- **`AGENTS.md` is an index only.** It is the one file loaded in every session, so it holds a table
  of topic files and when to read each, not the rules themselves. `CLAUDE.md` imports it.
- **Topic files** in `docs/architecture/`: an overview with the layer table, conventions,
  simulation, rendering, input, assets, persistence, testing. One subject each.
- **Every topic file ends in a Status section**: what is true today and what is not yet. Much of a
  game's code predates its rules; the Status section is how a session tells a rule from a goal.
- **When a rule and the code disagree, say so** instead of picking one.
- **A pattern not written down is not decided.** Follow the surrounding code, and write the rule
  once a review has caught the same thing twice.
- **A short note per source folder** for the invariants that break silently there, loaded only
  when working in that folder.

`npx iioengine init` (to come) lays this out for a new game, with the config, the linter wired into
one `npm run check`, and a minimal game that runs.

## One command before a commit

A game has one script that runs the type check, the game's ESLint if it has one, [the linter](linter.md), the tests and the
build, in that order, and stops at the first failure. Never chain a check and a commit so that a
failed check still commits.

## Status

True today: `npx iioengine agents`, which points a game's agents at the guide for the iio game state model.

To come: `npx iioengine init`. Until then a game lays these files out by hand.
