# For agents

Instructions for any agent writing or reviewing code in this repository (Claude Code reads this
file through `CLAUDE.md`). This file is an index: it is the only architecture text loaded in every
session. Do not paste rules into it; put them in a topic file and add a row.

## Before you change code

1. Read [`docs/architecture/overview.md`](docs/architecture/overview.md): the layers and which
   folder may import which.
2. Read the topic files the table names for what you are touching, and follow them.
3. When a rule and the code disagree, say so instead of picking one. Each topic file ends in a
   **Status** section saying what is not yet true.
4. Before a commit, run `npm run check`. It stops at the first failure; never chain it with a
   commit so that a failed check still commits.

## Topic files

All in [`docs/architecture/`](docs/architecture/).

| File | What it covers | Read it when you |
|---|---|---|
| [overview.md](docs/architecture/overview.md) | Layers, the import rule, the folder layout | change anything (always) |
| [conventions.md](docs/architecture/conventions.md) | File sizes, naming, coordinate spaces, types, comments | write or review any code |
| [simulation.md](docs/architecture/simulation.md) | Game state, the fixed tick, commands, events, determinism | change game rules or anything that alters the world |
| [rendering.md](docs/architecture/rendering.md) | The frame, draw order, picking, caches, measuring | touch anything under `render/` or add something drawn each frame |
| [testing.md](docs/architecture/testing.md) | What must be tested, how, and what `npm run check` runs | write any code |

Add a topic file when the game grows a subject of its own (input, assets, saves, panels), and a
row here for it.

## More context

- This game is built on [iio Engine](https://docs.iioengine.com/architecture/) with a custom game state model: iio supplies the kernel (`iioengine/kernel`), the page parts (`iioengine/browser`) and the
  tools for checking work (`iioengine/harness`, `npx iioengine check`); the state, rules and
  drawing here are this game's.
- A folder under `src/` may hold a `CLAUDE.md` of at most 30 lines: the invariants that break
  silently in that folder. It loads only when you work there.
- A pattern not written in a topic file is not decided; follow the surrounding code and say so.
