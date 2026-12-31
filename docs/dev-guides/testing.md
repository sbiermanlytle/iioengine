# Testing

Part of [Dev guides](../dev-guides.md). If a rule here and the code disagree, say so
instead of picking one. The commands are in the README's "Running the tests".

## Every change comes with tests

- A new feature has tests of what it does, in every view it touches (see
  [world-and-projections.md](world-and-projections.md#a-feature-works-in-every-view)).
- A bug fix has a test that reproduces the reported case and fails without the fix. Run it against
  the old code and see it fail (#69: "all three new tests fail without the fix").
- A review finding is a bug fix: it gets its test in the same PR (#64 added one per finding).
- Test the edges the code has branches for, and the callback cases from
  [update-order-and-hooks.md](update-order-and-hooks.md): a handler that removes, moves, untags or
  throws.

## Tests run in Node

Vitest, `tests/**/*.test.ts`. Engine logic (`Scene`, entities, behaviours, collisions,
projections) is tested by stepping a `Scene` or a paused `Game` directly, with no browser and no
`requestAnimationFrame`:

```ts
// Don't: wait on real time.
await new Promise((r) => setTimeout(r, 1000))
// Do: step it.
const scene = new Scene()
const e = scene.add({ behaviors: [iio.velocity([2, 0])] })
for (let i = 0; i < 60; i++) scene.step(1 / 60)
expect(e.pos.x).toBeCloseTo(2)
```

Tests that need the DOM (canvas, input, clicks, `Game`) start with
`// @vitest-environment happy-dom` and give the canvas a stand-in 2D context, since happy-dom does
not draw (`tests/browser.test.ts`). Drawing is tested by recording the calls made on a stand-in 2D context, not by
comparing pixels.

## The Box2D tests use the real Box2D

`tests/box2d*.test.ts` load `box2d3-wasm` (a dev dependency) and run real physics; shared setup is
in `tests/box2dSim.ts`. Don't mock Box2D: its quiet failures are what the tests are for (see
[collisions-and-physics.md](collisions-and-physics.md#check-what-box2d-v3-actually-does)). Tests
One test creates and removes thousands of bodies and checks the wasm heap stays flat.

## Coverage only goes up

`npm run coverage` fails under the floor in `vite.config.ts` (`thresholds`). Raise the floor when
coverage rises; never lower it to make a PR pass.

## The package is tested as installed

`npm run test:package` packs the tarball, installs it in an empty project without `box2d3-wasm`,
and checks every entry loads, that `iioengine/kernel` type-checks with no browser types and Box2D
stays optional; then installs Box2D and checks `box2d()`.
`npm run lint:package` runs publint and Are the Types Wrong. Run both when you touch
`package.json`, an entry point or the build.

## Before a PR

`npm run typecheck`, `npm run check`, `npm run coverage`, `npm run build` (and the package checks,
when they apply)
all pass, and the PR says which you ran. CI runs all of them on Node 22 and 24.
