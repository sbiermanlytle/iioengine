# The linter and agent docs

Part of [Architecture](index.md).

A game changed by many agent sessions stays sound through two things, both on this page: the iio Engine linter, which holds the rules a machine can read, and [the docs a game keeps](#the-docs-a-game-keeps), which tell each session every rule before it starts.

The iio Engine linter reads a game's source without running it and holds it to the rules of its layout: which folder may import which, which layers run with no browser, how long a file may get. It cannot say whether the game works; [the test kit](test-kit.md) is for that, by running the game. It is not ESLint: a game that has ESLint runs it beside this.

## The rules

Run by `npx iioengine lint` in the game's root, which exits 1 on a failure. It needs iio Engine
installed and, for a game with pure layers, TypeScript.

| Rule | What it holds |
|---|---|
| Layers | Which folder may import which. It reads the plain forms of import and refuses the forms it cannot read |
| Kinds | The source holds only the kinds of file the linter reads |
| Purity | The layers marked pure type-check with only the language's own library, so no browser name exists there however it is reached; and they do not name the clock, unseeded chance or formatting by the machine's language, which are part of the language |
| Sizes | A file's warning line count and its hard limit |
| Assertions | `!` only on a read by number from a list, `list[i]!`. Not read in `.tsx` files, where `!` is also text |
| Determinism | A fixed seed and command script reach the same state hash every run. Today this is `checkDeterminism` from [the test kit](test-kit.md), called from a test |

`--json` prints `{ ok, findings, files }`. Each finding has a `rule` id, a `severity` (`error` or
`warning`; only errors fail the run), the `file` and `line`, a `message`, `why` the rule exists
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
  a layer it otherwise may not, or from outside `root`, where it gives the path as the import does
  (`lib/tool` for `../../lib/tool`). A folder with no row fails, whatever it holds. A file directly in `root`
  (`main.ts`) wires the layers together: it may import any of them, and no layer may import it.
- **`pure`** marks a layer that runs with no browser. A pure layer may import only pure layers, and its
  `files` may name only files and folders of pure layers.
- **`kinds`** lists the endings a file in `root` may have. Imports are read in TypeScript and
  JavaScript files (`.ts`, `.tsx`, `.js`, `.jsx` and their `.m` and `.c` forms) and in `.css`; of any
  other kind only the length is read.
- **`sizes`**: a file of any listed kind over `warn` lines draws a warning and one over `max` fails, unless `allow`
  lists it. `root`, `sizes` and `kinds` may be left out; the values above are the defaults.
- **`pureLib`** (`"es2022"` when left out) is the version of the language the pure layers are
  type-checked against.
- **`allow`** lists exceptions: for a rule id, the files whose findings of that rule are let
  through, as in `"allow": { "assertions/non-null": ["src/assets/legacy.ts"] }`. An exception is
  written here, where a review sees it, never as a comment in the code; take a file off the list
  when it is fixed.

The table in the game's docs is written from this file, and the linter fails when the two differ
(to come), so the rule an agent reads is the rule the machine enforces.

## What the layer rule reads

It reads `import` and `export … from` statements, `import()` calls, `import("…")` types,
`import x = require("…")`, `require()` calls, and `@import` in stylesheets. A path that starts with `/` is read from
the project's root, as a bundler reads it; one that starts with `//` in a stylesheet is another site's address, and passes. A path to a layer's folder (`../sim`) is that layer's index
file. What follows a `?` in a path, as in `./map.ts?raw`, is left out. A layer that imports code outside
`root` by its path fails, since that code is not read and could import any layer; a picture or a data
file may be outside, and a test may use helpers there. Package names are not in a layer and pass.

It does not see: a module reached through a package or a path alias (`@/sim/state`), a
`require` under another name (`const load = createRequire(…)`) or taken from elsewhere
(`const require = window.require`), `module?.require(…)`, a path outside `root` whose ending is not one of code
(`../../vite.config`), JSX in a `.js` file, an import on the same line as a
function, a class or a generic type written out and then divided (`function () {} / 2`,
`n as Score<number> / 2`), a data file with the name of the layer's folder beside it (`src/sim.json`,
which a path to `src/sim` may load), or what a `.md` file says.

It refuses although harmless: any `import()` or `require()` whose path is not one plain string, every
`import.meta.glob`, a call of a `var require` of the file's own from outside the block that declares it, CSS Modules, an `@import` written inside a CSS string, and a regular expression
with import text in it that starts a line after a type or a `declare` with no semicolon, a labelled
block or a `break` to a label. The line of a finding does not count the Unicode line separators.

A parameter named `require` with no type is read as the real one, which is how a module's wrapper is handed it
(`define((require) => …)`), so a call of it is refused even where it is something else. Give the parameter
another name or, in TypeScript, a type.

A method named `import` may be refused too, wherever it stands: without parsing the whole
file it can read as a call, as one does after a field with no semicolon or with its `{` on the next
line. Give it another name, such as `load`.

## What the purity rule reads

It runs the game's own `tsc` over the pure layers' TypeScript and JavaScript files and whatever they import, with the
game's `tsconfig.json` but only the language's library and no ambient types, so the game needs
TypeScript installed, there or in a folder above it. Test files (`*.test.ts`, and the like for the other endings) are left out: they may use the test runner.
When `tsconfig.json` only points at other projects with `references`, as Vite lays one out, each file
is checked with the one of those that holds it. Options of the game's that turn checking off or write
files (`noCheck`, `declaration` and the like) do not count here.

A package the pure layers import fails the rule when its types declare values for every file, as
`@types/node` does with `process`, whether the package does so itself or asks for another that does, and whether it ships
`.d.ts` files or its TypeScript source.

Of iio Engine, those files may import `iioengine/kernel` only: `iioengine`, `iioengine/browser` and the
other entries hold code that needs a page or reads the clock.

It refuses any import of a stylesheet there, `.css` or one of the languages that build to it (`.scss`, `.less`, `.pcss` and the like), and a `declare` of a value (`declare const document: …`, or one
in `declare global`), which makes the compiler take a name that does not exist when the code runs. A
`declare` of types alone passes, and so does `declare const brand: unique symbol`.

It refuses the comments that hide the compiler's errors there, `@ts-nocheck`, `@ts-ignore` and
`@ts-expect-error`, since a browser's name would pass behind one.

By name, it refuses in those files `Date`, `Math.random`, `Intl`, `toLocale…` and `localeCompare`;
and the ways of reaching them without naming them: `Math` written any way but `Math.name`,
`globalThis`, `Reflect`, `Function`, `eval`, `.constructor` and `getOwnPropertyDescriptor`.

It does not see: a member read by a name put together when the code runs, what a package the
pure layer imports does when it runs, a `declare const brand: unique symbol` read as a value,
`constructor` taken apart in the head of a loop that declares nothing (`for ({ constructor } of list)`), browser types named in a package's own types when the game sets
`skipLibCheck`, or, with TypeScript older than 5.6, an import of a file that is
neither code nor a stylesheet for its effect alone (`import './a.png'`).

It refuses although harmless: `Date` as a type or as a local variable's name, the refused member
names written as text, `new Date(value)` with a value, a `@ts-expect-error` over an error that has nothing to do with the browser, an `import type` from a stylesheet or from an
entry of iio Engine other than the kernel, and a `declare` of
a constant the build fills in, which does not exist where there is no build.

## What the assertion rule reads

It reads how the code is written, not its types. `x[y]!` passes unless `y` is one piece of text;
any other `!` after a value fails, one after an object written out too.

It does not see: `record[key]!` where `record` is an object and not a list, or `list[i]! = value`,
where the `!` is noise.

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

`npx iioengine init [folder]` lays this out for a new game: `AGENTS.md` as an index, topic files
in `docs/architecture/` (overview, conventions, simulation, rendering, testing), a note in
`src/sim/`, `iio.config.json`, the linter wired into one `npm run check`, and a small game that
runs, with its tests. It only creates files: if one it would write is already there it writes
nothing and lists what is in the way, except a `package.json`, which it leaves alone and says what
to add to. `--dry-run` prints what it would create.

## One command before a commit

A game has one script that runs the type check, the game's ESLint if it has one, the linter, the tests and the
build, in that order, and stops at the first failure. Never chain a check and a commit so that a
failed check still commits.

## Status

**The linter.** True today: `npx iioengine lint` with the layers, kinds, purity, sizes and assertions rules,
`--json`, and `iio.config.json`.

To come: the determinism check run by `npx iioengine lint` itself; the rule that the docs' layer table matches the config; and a rule that refuses, in pure layers, the `Math` functions and the `**` operator that JavaScript engines do not all compute alike ([the determinism contract](custom-game-state-model.md#determinism) lists the ones that are exact). A game that wants those now writes them as scripts in its own repository.

**The agent docs.** True today: `npx iioengine init`, which lays these files out for a new game, and `npx iioengine agents`, which points a game's agents at the guide for the iio game state model.
