# Architecture rules

The rules this repository's code follows, for any agent (or person) changing it; "you" below is
that agent. [`AGENTS.md`](../AGENTS.md) lists them one line each; each file here gives every rule
its reason and a don't/do example from the code. These files are the current word on how the
engine is built; [`dev-logs/2026-11-29-iio2-design.md`](dev-logs/2026-11-29-iio2-design.md) is the design as first
written, a record of that date that is not kept current. If a rule and the code disagree, say so
instead of picking one.

Many rules came from what review caught more than once in PRs #46 to #70; the PR is cited where it
helps.

## The files

| File | What it covers | Read it when you |
|---|---|---|
| [world-and-projections.md](architecture/world-and-projections.md) | World units and `[x, y, z]`, what a `Projection` provides, `yUp`, `visible`, depth, picking, scales | change a projection or the camera, add a view, or turn world positions into screen ones or back |
| [entities-and-behaviours.md](architecture/entities-and-behaviours.md) | Entities, children, tags, behaviours as per-entity objects, `dt` in seconds, `vel`/`spin`/`integrate`, removal | add or change a behaviour, an entity option, or how entities are added, moved or removed |
| [update-order-and-hooks.md](architecture/update-order-and-hooks.md) | The fixed-step loop, interpolation, the order inside one update, timers, `onAfterUpdate`, `onRemove`, `onDestroy`, callbacks that throw | touch `Loop`, `Scene.step`, timers or any listener or hook |
| [rendering.md](architecture/rendering.md) | `Game` projects and sorts, the `Renderer` sees screen pixels, shapes as data, flat shapes, hot paths, the WebGL-ready boundary | change `Game.render`, the renderer, sprites, shapes or styles |
| [collisions-and-physics.md](architecture/collisions-and-physics.md) | Colliders, tag rules and responses, the spatial hash, Box2D's place and its optional dependency | change colliders, collision rules, or anything in `src/box2d/` |
| [input-and-assets.md](architecture/input-and-assets.md) | Input names and mapping, focus, pointer buttons, clicks, assets, audio unlock, where media lives | change input, clicking, the asset loader or sound, or add media |
| [public-api-and-versioning.md](architecture/public-api-and-versioning.md) | `src/index.ts`, typed options, errors, the host page, semver, the changelog, packaging, code from private projects | add or change anything a game can call, or `package.json` |
| [testing.md](architecture/testing.md) | What must be tested, Node and happy-dom, the Box2D tests, the coverage floor, package checks | write any code |
| [docs-and-demos.md](architecture/docs-and-demos.md) | README, the docs site, dated records, demos and their accessibility | change behaviour the docs describe, or add or change a demo |
| [code-style.md](architecture/code-style.md) | Strict TypeScript, `.js` imports, file names, comments, imports | write any code |

A new feature usually touches world-and-projections, testing and docs-and-demos together.

A pattern not written here is not decided here; follow the surrounding code, and add a rule (with a
row above) once a review has caught the same thing twice.
