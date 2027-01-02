# The linter

Part of [Architecture](index.md).

The iio Engine linter reads a game's source without running it and holds it to the rules of its layout: which folder may import which, which layers run with no browser, how long a file may get. It cannot say whether the game works; [the test kit](test-kit.md) is for that, by running the game. It is not ESLint: a game that has ESLint runs it beside this. The rules are written down for each session in [the agent docs](agent-docs.md).

## The rules

Run by `npx iioengine lint` in the game's root, which exits 1 on a failure. It needs nothing
installed but iio Engine.

| Rule | What it holds |
|---|---|
| Layers | Which folder may import which. It reads the plain forms of import and refuses the forms it cannot read |
| Kinds | The source holds only the kinds of file the linter reads |
| Purity | The layers marked pure type-check with only the language's own library, so no browser name exists there however it is reached |
| Sizes | A file's warning line count and its hard limit |
| Assertions | `!` only on a read by number from a list |
| Names | No clock, unseeded chance or formatting by the machine's language in pure layers |
| Determinism | A fixed seed and command script reach the same state hash every run |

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
  a layer it otherwise may not. A folder with no row fails. A file directly in `root`
  (`main.ts`) wires the layers together: it may import any of them, and no layer may import it.
- **`pure`** marks a layer that runs with no browser. A pure layer may import only pure layers.
- **`sizes`**: a file over `warn` lines draws a warning and one over `max` fails, unless `allow`
  lists it. `root`, `sizes` and `kinds` may be left out; the values above are the defaults.

The table in the game's docs is written from this file, and the linter fails when the two differ
(to come), so the rule an agent reads is the rule the machine enforces.

## What the layer rule reads

It reads `import` and `export … from` statements, `import()` calls, `import("…")` types,
`import x = require("…")`, and `@import` in stylesheets. A path that starts with `/` is read from
the project's root, as a bundler reads it. Package names are not in a layer and pass.

It does not see: a module reached through a package or a path alias (`@/sim/state`), a
`require()` call on its own, or what a `.md` file says.

It refuses although harmless: any `import()` whose path is not one plain string, every
`import.meta.glob`, CSS Modules, and an `@import` written inside a CSS string.

## What the linter is not

It catches an honest mistake: an import across layers, a clock read in the simulation. It is
not a sandbox and does not try to stop code written to get past it. Where reading a form exactly
would take a copy of the bundler or of the language, the linter refuses the whole form and is
stricter than the build on purpose.

Each rule ships with two lists: what it does not see, and what it refuses although harmless. A
review does not report those, nor a new way of reaching one. It reports a rule that misses, or
wrongly refuses, code written the plain way.

## Status

True today: `npx iioengine lint` with the layers, kinds and sizes rules, `--json`, and
`iio.config.json`.

To come: the purity, assertions, name and determinism rules (`pure` is read from the config
and held to the rule that a pure layer imports only pure layers, but nothing type-checks it yet), and the rule that the docs' layer table matches the config. A game that wants
those now writes them as scripts in its own repository.
