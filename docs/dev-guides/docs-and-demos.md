# Docs and demos

Part of [Dev guides](../dev-guides.md). If a rule here and the code disagree, say so
instead of picking one.

## The docs say what the code does now

| File | What it is | Change it when |
|---|---|---|
| `README.md` | What iio Engine is, install, quick start, concepts, physics, developing, tests | a feature, option, command or install step changes |
| `docs/` (the site) | docs.iioengine.com: the guide pages (`docs/index.md`, `docs/guide/`), the changelog page and the API reference TypeDoc generates from the doc comments | the code a page describes changes: change it in the same PR |
| `docs/architecture/` | The spec for agents building games on iio Engine: the layers, the game state models, the kernel, the linter, the test kit, formats. On the site | the design changes, or something it marks "to come" is built: move it out of the page's Status section in the same PR |
| `docs/dev-guides/` | These rules, and the current word on how the engine's own code is built | an interface, the update order or the layout changes; a review catches the same thing twice; a rule turns out wrong |
| `docs/dev-logs/` | Dated records: the design as first written, plans | never, once written |
| `CHANGELOG.md` | What changed per version | anything a game would notice |

Update them in the same PR as the code. Review of #46 found a doc whose interfaces no longer
matched the code, whose layout was stale, and which listed a `renderer` option and the `slide`
response as if they existed. A feature that is planned but not built is written as "to come", never in the
present tense.

```md
<!-- Don't -->
`response` is `'none'`, `'block'` or `'slide'`.
<!-- Do -->
`response` is `'none'` (default) or `'block'`. `'slide'` (block, keeping the movement along the surface) is to come.
```

Write the docs in plain words, present tense, about the code as it is; development history goes in
commits and PR descriptions, not in docs or comments.

## The name is iio Engine

The engine is "iio Engine". Every paragraph, list item, table row and heading that mentions it says
"iio Engine" the first time; after that, "iio" is fine as shorthand within the same one. Nothing
opens with "iio" alone: on its own it can be read as something other than the engine. The one set
phrase is "the iio game state model", which the overview defines. Code stays as it is: the package
is `iioengine`, and a game's import is `iio`.

## The docs site

`docs/` is a VitePress site and an npm workspace of its own (`docs/package.json`), so TypeDoc can
run on TypeScript 6 while the engine builds with TypeScript 7. `npm run docs:dev` serves it and
`npm run docs:build` builds it; CI runs the build, so a dead link, a broken `{@link}` in a doc
comment, or an exported type that uses one the API doesn't export fails the PR.

- The API reference (`docs/api/`) is generated from the entry files (`src/index.ts`, and
  `index.ts` in `src/box2d/`, `src/kernel/`, `src/browser/` and `src/testkit/`) and is
  not committed. Document an export by its doc comment, not on a guide page.
- The guide pages adapt the README and `GUIDE.md` for people. When one of those
  changes, change the page that says the same thing. Code on a page that starts with
  `import * as iio from 'iioengine'` is a whole program: keep it one that typechecks.
- The changelog page includes `CHANGELOG.md`, and the build copies `GUIDE.md` to `/GUIDE.md`: don't
  copy either into `docs/`.
- Every page is also published as Markdown, for agents (`/llms.txt` lists them). The plugin
  writes a folder's index page beside the folder (`architecture/index.md` at `/architecture.md`),
  so the build also writes it at `<folder>/index.md` and points the first copy's relative links
  into the folder (`docs/.vitepress/markdownPages.ts`). Link between pages with relative `.md`
  paths, as the source is laid out. `/llms-full.txt` joins every page into one file, so the
  build makes its links whole addresses on the site. The build fails on a link in the published
  Markdown, `llms.txt` or `llms-full.txt` that leads nowhere.
- `docs/architecture/` is the spec, and it is timeless: it says how a game is built on iio Engine, with
  no dates, no history and no plans. What it describes that is not built yet is marked "to come"
  and listed in the page's Status section. It is on the site, so its pages follow the site's
  rules.
- `docs/dev-logs/` holds records named for the day they were written, `YYYY-MM-DD-name.md`: the
  design as first written, and plans for upcoming work. A date in the name means the file is
  history: don't update it to follow the code, and don't cite it as what the code does now. Once
  planned work lands, what lasts goes into the spec, these rules, the README or the changelog,
  and the plan stays as it was.
- Nothing links into `docs/dev-logs/`: not the README, `GUIDE.md`, the site, the spec or these
  rules. The site leaves the folder out, so a link there would be dead, and what a reader needs
  is in the current files.
- `docs/dev-guides/` and `docs/dev-logs/` are for engine contributors. The site leaves them out
  (`srcExclude` in `docs/.vitepress/config.ts`).
- The pages carry no inline scripts, since docs.iioengine.com's CSP allows only the site's own
  files and no hashes. The build moves VitePress's inline scripts into content-named files
  (`docs/.vitepress/externalScripts.ts`) and fails if a page still has inline code, such as an
  inline `<script>` in `head` or an `onclick`: load scripts from `docs/public/` instead. Inline
  module scripts, import maps and scripts that mention `import` can't be moved without changing
  what they do, so the build refuses them.
- A new page goes in the sidebar in `docs/.vitepress/config.ts`; the build fails if a sidebar link
  has no page.
- `<LiveDemo src="...">` (`docs/.vitepress/theme/LiveDemo.vue`) runs a module that exports
  `start(el, options)` in the page when the reader presses Run: a tutorial step or a demo. It loads
  the module as a file of the build, so it needs no inline script. Starting and stopping live in
  `liveDemo.ts`, tested by `tests/liveDemo.test.ts`: one game at a time, a load overtaken by a
  Restart or Stop starts nothing, and the canvas is described by the controls text whether or not
  the module applies `describedBy`.
- The theme takes iioengine.com's colours from Leviathan's `kamino/src/iio-sites/brand.css` and
  `engine-theme.css`; change it when those change.

## Tutorials

`docs/tutorials/<name>.md` builds a game a step at a time. Each step is a whole program in
`docs/tutorials/<name>/step-<n>.ts`, exporting `start(el, options)` as a demo does; the page shows
it with VitePress's code import (`<<< ./snake/step-2.ts`) and runs it below with `<LiveDemo>`. The
steps are type checked (`npm run typecheck` includes `docs/tutorials/`), so an API change that
breaks one fails the PR.

- A tutorial that ends as a demo shows and runs that demo's `demo.ts` as its last step, imported by
  path, never copied: change the demo and the tutorial's last step changes with it. When a demo
  changes, check that the steps before it and the page's words still lead up to it.
- Each tutorial links its view's guide page and its demo on iioengine.com, and the guide page links
  back. `tests/tutorials.test.ts` checks this, runs every step, and checks that the page shows and
  runs every step in order.
- Keep steps short: each adds one thing, and the page says why.

## One folder per demo

Each demo is a folder in `demos/`:

- `demo.ts` exports `start(el, options)`, which mounts the demo in any element and returns a handle
  at once: the `game`, a `ready` promise, and `destroy()`, safe at any point in startup. The
  options are `preview`, `onStatus` and `describedBy`. iioengine.com copies these files from each
  release tag, so `demo.ts` stands alone: it imports only `'iioengine'` and `'iioengine/box2d'`
  (which `vite.config.ts` and `tsconfig.json` point at `src/`, so `npm run dev` serves the working
  tree) and declares its own option types.
- `index.html` and `main.ts` are the page, and `main.ts` only calls `mount(start)` from
  `demos/page.ts`.

A new demo gets an entry in `demos/catalog.json` (folder, the site's slug, name, the canvas's
`label`, a one-sentence summary, its controls, and whether it needs Box2D), which
`demos/index.html` and iioengine.com both read, and, if it shows a feature, a mention in the
README. `tests/demos.test.ts` keeps the catalog and the folders in step. Demos are type checked
(`npm run typecheck` includes `demos/`), so a demo broken by an API change fails the build.

## The reference game

`templates/game/` is not a demo of the iio game state model: it is a whole small game with a custom game state model,
laid out as `docs/architecture/custom-game-state-model.md` describes, and it is what that page points a reader
at. Keep it small enough to read whole.

- It ships in the package, and `npx iioengine init` copies every file of it as a new game, so
  nothing in it may name iio Engine's repository or depend on a file outside it. Its `AGENTS.md` and
  `docs/architecture/` are the new game's rules, not iio's. `gitignore` has no dot because npm
  leaves a `.gitignore` out of a package; `init` writes it as `.gitignore`.
- It imports iio Engine by package name only (`iioengine/kernel`, `iioengine/browser`,
  `iioengine/testkit`), never by a path into `src/`, so a copy runs unchanged against the package.
- Its own tests (`templates/game/tests/`) run with iio Engine's, and `tests/templateGame.test.ts` runs
  the iio Engine linter on it: it passes as written, and fails when a layer rule is broken.
- A change to its rules changes the hash recorded in its replay test. Record it again, and say so
  in the PR.
- When the spec in `docs/architecture/` changes how a game is laid out, this game changes in the
  same PR.

## Demos start, preview and stop cleanly

A demo is mounted and unmounted by pages it does not control, so:

- `start()` does its asynchronous work (`box2d()`, `assets.load`) after returning the handle, and
  checks `game.destroyed` after each `await`, building nothing more once the game is gone. A
  rejection because the game was destroyed (`box2d()`'s `GAME_DESTROYED_MESSAGE`) resolves `ready`
  quietly; only a real failure rejects it. `ready` races the load against the game's `onDestroy`,
  so it settles on `destroy()` even if a fetch never answers.
- With `preview: true` the canvas takes no focus and is out of the tab order, no help text is
  drawn, and the demo plays itself (a pilot, random moves) or idles in a way that reads at 200
  pixels across, zooming out if it has to. `?preview` on a demo page's URL shows it.
- `tests/demos.test.ts` starts and destroys every demo under happy-dom, with `preview` on and off
  and before it has finished starting; `tests/demosStalled.test.ts` destroys each while its loading
  never finishes.

## Demos are accessible

Every demo follows `demos/snake/` (from the #46 review):

- `iio.start(..., { label: '<Name> demo' })` gives the canvas its accessible name (`Game` adds
  `role="application"` and `tabindex` when the page has not);
- a visually hidden `<p id="controls">` in `index.html` describes the controls, and `demo.ts` sets
  the canvas's `aria-describedby` to the `describedBy` id `main.ts` passes;
- a visually hidden `<p id="status" aria-live="polite">` that `main.ts` writes the demo's
  `onStatus` events to (score, game over), since the canvas is only pixels;
- help text drawn on the canvas fits a phone-width screen (#70).
