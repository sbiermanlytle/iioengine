# Code style

Part of [Architecture rules](../architecture.md). If a rule here and the code disagree, say so
instead of picking one.

## Strict TypeScript, no escape hatches

`tsconfig.json` is `strict` with `noUncheckedIndexedAccess`, `noImplicitOverride`,
`isolatedModules` and `verbatimModuleSyntax`, and `npm run typecheck` covers `src`, `tests` and
`demos`. There is no `any` in `src/`; use `unknown` and narrow. Don't silence an index access with
`!` unless the line above makes it safe; say why if it is not obvious.

```ts
// Don't
function first(list: any[]) { return list[0] }
// Do
function first<T>(list: readonly T[]): T | undefined { return list[0] }
```

## Imports

- Relative imports in `src/` end in `.js` (`from '../math/vec.js'`). The declarations are built
  with NodeNext (`tsconfig.build.json`), which rejects a relative import without its extension, so
  `dist/index.d.ts` resolves for every consumer (#47). Tests import `'../src'`, and demos import
  `'iioengine'` and `'iioengine/box2d'` (which `vite.config.ts` and `tsconfig.json` point at `src/`);
  neither is built, so they don't need it.
- Types are imported with `import type` (or `type` on the name), as `verbatimModuleSyntax`
  requires.
- Imports go at the top of the file. The only dynamic `import()` in `src/` is Box2D's, so the core
  never loads it; don't add others.

```ts
// Don't
import { Entity } from './entity'
const { Vec2 } = await import('../math/vec.js')
// Do
import type { Entity } from './entity.js'
import { Vec2 } from '../math/vec.js'
```

## Files and names

Files are camelCase and named for what they hold, specifically enough not to collide across
folders: `canvasRenderer.ts`, `collisionSystem.ts`, `colorMath.ts`, not `canvas.ts`, `system.ts`,
`color.ts` (#46 review). One topic per file; a folder per area of `src/`. Constants are
`UPPER_SNAKE_CASE` with a comment on what they bound (`MAX_CELLS`, `TIME_EPSILON`).

## Comments say what the code does and why, as it is now

Every export has JSDoc with units and defaults. Comments explain why the code is the way it is
(what would break otherwise), in plain sentences. They never narrate history ("fixed", "now",
"used to", "added for PR #69"); that goes in the commit message.

```ts
// Don't
// Fixed: we now clamp alpha because it was going above 1 sometimes.
// Do (loop.ts)
// Capped at 1 for when an update stopped the loop with steps left over.
this.render(Math.min(this.accumulator / step, 1))
```

## Formatting

Follow the surrounding code: two-space indent, single quotes, no semicolons, trailing commas in
multi-line lists, lines usually under 120 characters. There is no formatter or linter configured;
don't add one in an unrelated PR.

## Commits

One topic per commit, a subject in the imperative that says what changed ("Draw the billiards
pockets above the cushions"), and a body saying why when it is not obvious.
