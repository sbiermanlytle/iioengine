# Public API and versioning

Part of [Dev guides](../dev-guides.md). If a rule here and the code disagree, say so
instead of picking one.

`src/index.ts` (the `iioengine` entry), `src/kernel/index.ts` (`iioengine/kernel`),
`src/browser/index.ts` (`iioengine/browser`), `src/testkit/index.ts` (`iioengine/testkit`),
`src/box2d/index.ts` (`iioengine/box2d`), `package.json`, `CHANGELOG.md`.

## `src/index.ts` is the API

Games use `import * as iio from 'iioengine'`. Everything a game may use is exported from
`src/index.ts`, values and types both; anything not exported there is internal and can change in
any release. Engine-internal members that must be public for TypeScript are marked `/** @internal */`
(`Scene.attach`, `Entity.unlink`, `Input.endStep`). Every export has JSDoc saying what it does and
the unit of each number, since agents and editors read it from the `.d.ts` files.

## Options are typed, readonly objects

A function with more than one or two settings takes an options object with a named, exported,
`readonly` interface (`GameOptions`, `TopDownOptions`, `BodyOptions`), each field documented with
its unit and default. No argument guessing (iio Engine 1's `create(...)` sniffed types; iio 2 does not).

```ts
// Don't
export function topDown(unit?: number, flip?: boolean): Projection
// Do
export interface TopDownOptions {
  /** Screen pixels per world unit at zoom 1, from 1e-6 to 1e6. */
  readonly unit?: number
}
export function topDown(options: TopDownOptions = {}): Projection
```

## Errors

- A value out of range is a `RangeError`; misuse (a destroyed game's assets, an entity added under
  itself) is an `Error`.
- Messages start `iio: ` in the core and `iio box2d: ` in `src/box2d/`, say what was wrong in plain
  words, and include the value given: `` `iio: tilt must be from 0.05 to 1, got ${tilt}` ``. Two
  Box2D messages (`subSteps`, `gravity` in `src/box2d/index.ts`) start `box2d ` instead, and
  `INSTALL_MESSAGE` and `CREATE_FAILED_MESSAGE` are full sentences; new ones follow the prefix.
- Throw when the bad value comes in (the constructor, the setter), not later when it is used,
  unless it cannot be checked until then (a concave `poly` throws when first used).

## A game leaves the page as it found it

Several games can share a page and React can mount and unmount them, so a `Game` owns everything it
adds: listeners on its own canvas, a `ResizeObserver`, an audio context. `destroy()` removes all of
it, removes a canvas iio Engine created, and restores a passed-in canvas's `width`, `height`, `style`,
`tabindex`, `role` and `aria-label` (#52). Don't override what the page set: `tabindex`, `role` and
the label are added only when missing (#46 review). No module-level state that outlives a game.

## No runtime dependencies

`package.json` has no `dependencies`. Box2D is an optional `peerDependencies` entry
(`box2d3-wasm`), also in `devDependencies` for tests; anything else a feature needs is written
here or left to the game. Adding a dev dependency is fine when a check needs it.

## Code from private projects

This repository is public and MIT-licensed, and what is merged here stays published. Games built
on iio Engine can be private, and their owners may keep features private until after
a release.

- Don't copy, port or closely rewrite code from a private project here on your own judgement. Ask
  its owner first, name the files, and wait for a yes. A yes covers that code only.
- Say in the PR where the code came from and that it was approved.
- Without asking, you may fix iio Engine so a private project can use it, add an export or option it
  needs, and write new code here from iio's own code and public knowledge.
- iio Engine never imports a private package. A private layer builds on what `package.json` exports; when
  that is not enough, the public API changes here, in the open.

## Packaging

The ES build has five entries (`iioengine`, `iioengine/box2d`, `iioengine/kernel`,
`iioengine/browser`, `iioengine/testkit`) sharing chunks, so a class is the same object whichever entry it came from. In
`package.json`, `module-sync` gives Node's `require` that same ES build for `iioengine`, `module` gives
it to a `require` that a bundler such as Vite follows, and the other entries use `default`, not `import`, so `require` loads them too; no entry may use top-level `await`,
which `require` refuses. The UMD build is the core only, with its own copies of the classes, for
`<script>` tags and tools that know neither condition. Declarations come
from `tsconfig.build.json` (NodeNext, one tree for ES module and CommonJS users, #68). Changes to
`exports`, `files`, the build config or an entry point run `npm run test:package` and
`npm run lint:package` (publint, Are the Types Wrong).

## Versions and the changelog

Semantic versioning. A breaking change to anything exported is a major version; a new export or
option is minor; a fix is a patch. The version is in `package.json`, `package-lock.json` and
`version` in `src/index.ts`; `tests/version.test.ts` checks `src/index.ts` matches `package.json`. Changes people
will notice go in `CHANGELOG.md` (Keep a Changelog) under `## [Unreleased]` in the same PR. The
release itself is described in [AGENTS.md](../../AGENTS.md#pull-requests-and-releases).
