# The linter

Part of [Architecture](index.md).

The iio Engine linter reads a game's source without running it and holds it to the rules of its layout: which folder may import which, which layers run with no browser, how long a file may get. It cannot say whether the game works; [the test kit](test-kit.md) is for that, by running the game. It is not ESLint: a game that has ESLint runs it beside this. The rules are written down for each session in [the agent docs](agent-docs.md).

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

## Status

To come: `npx iioengine lint` and `iio.config.json`. A game that wants these rules now writes them as scripts in its own repository.
