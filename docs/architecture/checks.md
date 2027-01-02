# Checks and specs

Part of [Architecture](index.md).

A game changed by many agent sessions stays sound through two things: rules a machine checks, and
docs that tell each session the rules before it starts. iio Engine ships the first and lays out the
second.

## The checks

Run by `npx iioengine check` in the game's root, which exits 1 on a failure. It needs nothing
installed but iio.

| Check | What it holds |
|---|---|
| Layers | Which folder may import which. It reads the plain forms of import and refuses the forms it cannot read |
| Kinds | The source holds only the kinds of file the checks read |
| Purity | The layers marked pure type-check with only the language's own library, so no browser name exists there however it is reached |
| Sizes | A file's warning line count and its hard limit |
| Assertions | `!` only on a read by number from a list |
| Lint rules | No clock, unseeded chance or formatting by the machine's language in pure layers |
| Determinism | A fixed seed and command script reach the same state hash every run |

`--json` prints `{ ok, findings, files }`. Each finding has a `rule` id, a `severity` (`error` or
`warning`; only errors fail the check), the `file` and `line`, a `message`, `why` the rule exists
and the plain `fix`. The text output shows the same, with each rule's reason and fix once.

## One config

`iio.config.json` in the game's root holds the layer table, which layers are pure, and the size
limits:

```json
{
  "root": "src",
  "layers": {
    "core": { "pure": true },
    "world": { "imports": ["core"], "pure": true },
    "sim": { "imports": ["core", "world"], "pure": true },
    "render": { "imports": ["core", "world", "sim"] },
    "game": { "imports": ["core", "world", "sim"], "files": ["src/render/pick"] }
  },
  "sizes": { "warn": 800, "max": 1000, "allow": [] },
  "kinds": ["ts", "css", "md"]
}
```

- **`layers`** has a row for each top-level folder of `root`. A folder imports from itself and from
  the layers in its `imports`; `files` names single modules (no extension) it may also import from
  a layer it otherwise may not. A folder with no row fails the check. A file directly in `root`
  (`main.ts`) wires the layers together: it may import any of them, and no layer may import it.
- **`pure`** marks a layer that runs with no browser. A pure layer may import only pure layers.
- **`sizes`**: a file over `warn` lines draws a warning and one over `max` fails, unless `allow`
  lists it. `root`, `sizes` and `kinds` may be left out; the values above are the defaults.

The table in the game's docs is written from this file, and the check fails when the two differ
(to come), so the rule an agent reads is the rule the machine enforces.

## What the layer check reads

It reads `import` and `export … from` statements, `import()` calls, `import("…")` types,
`import x = require("…")`, and `@import` in stylesheets. A path that starts with `/` is read from
the project's root, as a bundler reads it. Package names are not in a layer and pass.

It does not see: a module reached through a package or a path alias (`@/sim/state`), a
`require()` call on its own, or what a `.md` file says.

It refuses although harmless: any `import()` whose path is not one plain string, every
`import.meta.glob`, CSS Modules, and an `@import` written inside a CSS string.

## What the checks are not

They catch an honest mistake: an import across layers, a clock read in the simulation. They are
not a sandbox and do not try to stop code written to get past them. Where reading a form exactly
would take a copy of the bundler or of the language, the check refuses the whole form and is
stricter than the build on purpose.

Each check ships with two lists: what it does not see, and what it refuses although harmless. A
review does not report those, nor a new way of reaching one. It reports a check that misses, or
wrongly refuses, code written the plain way.

## The specs a game keeps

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

`npx iioengine init` (to come) lays this out for a new game, with the config, the checks wired into
one `npm run check`, and a minimal game that runs.

## One command before a commit

A game has one script that runs the type check, the lint, the checks above, the tests and the
build, in that order, and stops at the first failure. Never chain a check and a commit so that a
failed check still commits.

## Status

True today: `npx iioengine check` with the layers, kinds and sizes checks, `--json`, and
`iio.config.json`; `npx iioengine agents`, which points a game's agents at the guide for the iio game state model.

To come: the purity, assertions, lint-rule and determinism checks (`pure` is read from the config
and held to the rule that a pure layer imports only pure layers, but nothing type-checks it yet),
the check that the docs' layer table matches the config, and `npx iioengine init`. A game that wants
those now writes them as scripts in its own repository.
