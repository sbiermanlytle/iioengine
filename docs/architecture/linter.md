# The linter and agent docs

Part of [Architecture](index.md).

A game changed by many agent sessions stays sound through two things, both on this page: the iio Engine linter, which holds the rules a machine can read, and [the docs a game keeps](#the-docs-a-game-keeps), which tell each session every rule before it starts.

The iio Engine linter reads a game's source without running it and holds it to the rules of its layout: which folder may import which, which layers run with no browser, how long a file may get. It cannot say whether the game works; [the test kit](test-kit.md) is for that, by running the game. It is not ESLint: a game that has ESLint runs it beside this.

## The rules

Run by `npx iioengine lint` (to come), which exits 1 on a failure.

| Rule | What it holds |
|---|---|
| Layers | Which folder may import which. It reads the plain forms of import and refuses the forms it cannot read |
| Purity | The layers marked pure type-check with only the language's own library, so no browser name exists there however it is reached |
| Sizes | A file's warning line count and its hard limit |
| Assertions | `!` only on a read by number from a list |
| Names | No clock, unseeded chance or formatting by the machine's language in pure layers |
| Determinism | A fixed seed and command script reach the same state hash every run |

`--json` gives each failure a rule id, the file and line, the reason for the rule and the plain
way to fix it.

## One config

`iio.config.json` in the game's root holds the layer table, which layers are pure, and the size
limits. The table in the game's docs is written from this file, and the linter fails when the two
differ, so the rule an agent reads is the rule the machine enforces.

## What the linter is not

It catches an honest mistake: an import across layers, a clock read in the simulation. It is
not a sandbox and does not try to stop code written to get past it. Where reading a form exactly
would take a copy of the bundler or of the language, the linter refuses the whole form and is
stricter than the build on purpose.

Each rule ships with two lists: what it does not see, and what it refuses although harmless. A
review does not report those, nor a new way of reaching one. It reports a rule that misses, or
wrongly refuses, code written the plain way.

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

A game has one script that runs the type check, the game's ESLint if it has one, the linter, the tests and the
build, in that order, and stops at the first failure. Never chain a check and a commit so that a
failed check still commits.

## Status

**The linter.** To come: `npx iioengine lint` and `iio.config.json`. A game that wants these rules now writes them as scripts in its own repository.

**The agent docs.** True today: `npx iioengine agents`, which points a game's agents at the guide for the iio game state model.

To come: `npx iioengine init`. Until then a game lays these files out by hand.
