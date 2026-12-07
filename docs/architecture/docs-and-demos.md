# Docs and demos

Part of [Architecture rules](../architecture.md). If a rule here and the code disagree, say so
instead of picking one.

## The docs say what the code does now

| File | What it is | Change it when |
|---|---|---|
| `README.md` | What iio is, install, quick start, concepts, physics, developing, tests | a feature, option, command or install step changes |
| `docs/iio2-design.md` | The design record: interfaces, views, update order, physics | an interface, an option, the update order or the layout changes |
| `docs/*-plan.md` | Plans for work in progress | the plan changes; update its status as PRs land |
| `docs/architecture/` | These rules | a review catches the same thing twice, or a rule turns out wrong |
| `CHANGELOG.md` | What changed per version | anything a game would notice |

Update them in the same PR as the code. Review of #46 found the design doc's interfaces no longer
matched the code, its layout was stale, and it listed a `renderer` option and the `slide` response
as if they existed. A feature that is planned but not built is written as "to come", never in the
present tense.

```md
<!-- Don't -->
`response` is `'none'`, `'block'` or `'slide'`.
<!-- Do (iio2-design.md) -->
`response` is `'none'` (default) or `'block'`. `'slide'` (block, keeping the movement along the surface) is to come.
```

Write the docs in plain words, present tense, about the code as it is; development history goes in
commits and PR descriptions, not in docs or comments.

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
