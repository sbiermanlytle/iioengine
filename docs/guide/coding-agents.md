# Using iio Engine with coding agents

iio Engine is written to be easy for coding agents (Claude Code, Codex, Copilot, Cursor and others) to
build games with: one typed options object per call, world units everywhere, and a guide written
for agents that ships in the package.

## The guide in the package

The package includes `GUIDE.md`, a guide for agents building games with iio Engine. Once iio is installed
it is at `node_modules/iioengine/GUIDE.md`, so it always matches the installed version. It covers
the mental model, a complete recipe for each kind of game, and the mistakes to avoid. The latest
release's copy is also at [docs.iioengine.com/GUIDE.md](https://docs.iioengine.com/GUIDE.md).

To point your project's agents at it, run this in your game's folder:

```bash
npx iioengine agents
```

It adds a short marked section to your `AGENTS.md`, creating it (and a `CLAUDE.md` containing
`@AGENTS.md`) if they are missing, and adds a Claude Code skill in
`.claude/skills/iioengine/SKILL.md`. It never changes your own text, running it again only updates
its own section, and `--dry-run` shows what it would do.

Or add this line to your `AGENTS.md` (or `CLAUDE.md`) by hand:

```md
This game uses iio Engine: read `node_modules/iioengine/GUIDE.md` before writing game code.
```

## The types

Every export has doc comments, and the options interfaces (`EntityOptions`, `GameOptions`,
`ShapeStyle`, `BodyOptions` and the rest) list every option with its units and default. They are in
`node_modules/iioengine/dist/index.d.ts` and `dist/box2d/index.d.ts`, and in the
[API reference](/api/). When the guide and the types disagree, the types are right for the
installed version.

## How a game should be built

[Architecture](../architecture/index.md) is the spec for a game built on iio Engine: when the iio game state model
is the right base and when a game should have a custom game state model, and the layers, the linter and the test kit for the second kind. Parts of it describe iio as designed; each page says what exists today.

To start a game with a custom game state model, lay out a small working one:

```bash
npx iioengine init my-game
```

It creates the game in `my-game/`, with its tests, an `AGENTS.md`, topic files saying how its code
is laid out, and one `npm run check` that runs everything. It writes nothing if a file is in the way.

A game with layers of its own holds them to their rules with one command:

```bash
npx iioengine lint
```

It reads the layer table and size limits from `iio.config.json` in the game's root, and exits 1
when a folder imports one it may not, a layer marked pure uses the browser, the clock or unseeded
chance, a file is over the size limit, or `!` is used on anything but `list[i]`. `--json` gives each finding its rule, file, line, reason and fix.
[The linter](../architecture/linter.md) describes the file.

## These docs, for agents

- [`/llms.txt`](https://docs.iioengine.com/llms.txt) lists every page of these docs, with links.
- [`/llms-full.txt`](https://docs.iioengine.com/llms-full.txt) is every page joined into one file.
- Every page is also served as Markdown at its address plus `.md`, such as
  [`/guide/concepts.md`](https://docs.iioengine.com/guide/concepts.md).
