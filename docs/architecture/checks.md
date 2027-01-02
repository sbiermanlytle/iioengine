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
| Purity | The layers marked pure type-check with only the language's own library, so no browser name exists there however it is reached; and they do not name the clock, unseeded chance or formatting by the machine's language, which are part of the language |
| Sizes | A file's warning line count and its hard limit |
| Assertions | `!` only on a read by number from a list, `list[i]!` |
| Determinism | A fixed seed and command script reach the same state hash every run. Today this is `checkDeterminism` from [the test kit](test-kit.md), called from a test |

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
- **`pureLib`** (`"es2022"` when left out) is the version of the language the pure layers are
  type-checked against.
- **`allow`** lists exceptions: for a rule id, the files whose findings of that rule are let
  through, as in `"allow": { "assertions/non-null": ["src/assets/legacy.ts"] }`. An exception is
  written here, where a review sees it, never as a comment in the code; take a file off the list
  when it is fixed.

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

## What the purity check reads

It runs the game's own `tsc` over the pure layers' `.ts` files and whatever they import, with the
game's `tsconfig.json` but only the language's library and no ambient types, so the game needs
TypeScript installed. Test files (`*.test.ts`) are left out: they may use the test runner.

By name, it refuses in those files `Date`, `Math.random`, `Intl`, `toLocale…` and `localeCompare`;
and the ways of reaching them without naming them: `Math` written any way but `Math.name`,
`globalThis`, `Reflect`, `Function`, `eval`, `.constructor` and `getOwnPropertyDescriptor`.

It does not see: a member read by a name put together when the code runs, or what a package the
pure layer imports does when it runs.

It refuses although harmless: `Date` as a type or as a local variable's name, the refused member
names written as text, and `new Date(value)` with a value.

## What the assertion check reads

It reads how the code is written, not its types. `x[y]!` passes unless `y` is one piece of text;
any other `!` after a value fails.

It does not see: `record[key]!` where `record` is an object and not a list, or `list[i]! = value`,
where the `!` is noise.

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

`npx iioengine init [folder]` lays this out for a new game: `AGENTS.md` as an index, topic files
in `docs/architecture/` (overview, conventions, simulation, rendering, testing), a note in
`src/sim/`, `iio.config.json`, the checks wired into one `npm run check`, and a small game that
runs, with its tests. It only creates files: if one it would write is already there it writes
nothing and lists what is in the way, except a `package.json`, which it leaves alone and says what
to add to. `--dry-run` prints what it would create.

## One command before a commit

A game has one script that runs the type check, the lint, the checks above, the tests and the
build, in that order, and stops at the first failure. Never chain a check and a commit so that a
failed check still commits.

## Status

True today: `npx iioengine check` with the layers, kinds, purity, sizes and assertions checks,
`--json`, and `iio.config.json`; `npx iioengine init`; `npx iioengine agents`, which points a game's agents at the guide
for the iio game state model.

To come: the determinism check run by `npx iioengine check` itself; the check that the docs' layer table matches the config; and a rule that refuses, in pure layers, the `Math` functions and the `**` operator that JavaScript engines do not all compute alike ([the determinism contract](custom-game-state-model.md#determinism) lists the ones that are exact). A game that wants those now writes them as scripts in its own repository.
