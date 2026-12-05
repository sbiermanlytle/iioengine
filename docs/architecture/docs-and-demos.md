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

Each demo is `demos/<name>/index.html` plus `demos/<name>/main.ts`, importing the engine from
`../../src` so `npm run dev` serves the working tree. A new demo gets a line in `demos/index.html`
(what it shows, in one sentence) and, if it shows a feature, a mention in the README. Demos are type
checked (`npm run typecheck` includes `demos/`), so a demo broken by an API change fails the
build.

## Demos are accessible

Every demo follows `demos/snake/` (from the #46 review):

- `iio.start(..., { label: '<Name> demo' })` gives the canvas its accessible name (`Game` adds
  `role="application"` and `tabindex` when the page has not);
- a visually hidden `<p id="controls">` in `index.html` describes the controls, and `main.ts` sets
  `game.canvas.setAttribute('aria-describedby', 'controls')`;
- a visually hidden `<p id="status" aria-live="polite">` that `main.ts` writes game events to
  (score, game over), since the canvas is only pixels;
- help text drawn on the canvas fits a phone-width screen (#70).

Known gap: `colorgrid`, `drawing`, `motion`, `shapes` and `snow` have the `controls` paragraph but
do not set `aria-describedby`.
