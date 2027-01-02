# Conventions

Applies to every file under `src/`.

## Size

- **A source file stays under 800 lines; 1,000 is the hard limit.** `npx iioengine lint` warns
  over 800 and fails over 1,000.
- **Split by job, not by line count.** When a file nears the limit, find the second
  responsibility it has taken on and move that out. Do not create `thing2.ts` or `thingUtils.ts`.
- **A function stays under about 80 lines.** A longer one is doing several stages; name them.

## Files and names

- One concept per file, named for it in lower camel case.
- Named exports only. Import from the file that defines a thing; no `index.ts` that re-exports a
  folder.
- Imports go at the top of the file. Type-only imports use `import type`.
- Put the unit in a name when it is not obvious: `durationTicks`, `widthPx`. Angles are radians.

## Coordinate spaces

Say which space a value is in, in its name or its type. Conversions live in one place
(`render/layout.ts` and iio Engine's hex functions) and nowhere else.

| Space | What it is | Typical names |
|---|---|---|
| Tile | `row * cols + col`; the key for every per-tile array | `tile`, `index` |
| Offset | `(col, row)` on the hex grid | `col`, `row` |
| World | pixels on the flat ground before the vertical squash, plus a level | `x`, `y`, `level` |
| Screen | CSS pixels on the canvas | `screenX`, `screenY` |

## State

- **No module-level mutable state** outside `main.ts`. Pass state in.
- **Game state changes only through commands** ([simulation.md](simulation.md)).
- Game state is plain data: numbers, strings, arrays and plain objects. No class instances, no
  functions, no references to the page. That is what lets it be saved, copied and hashed.

## Types

- `strict` stays on. No `any`, no `as` cast to quiet the checker.
- `!` is allowed in one place only: on a read by number from a list, `list[i]!`, whose index is in
  range by construction. `npx iioengine lint` refuses the rest.
- Data from outside the program (saves, storage, URL parameters) is checked by a parser that
  returns a typed value or an error. It is never cast.
- `0`, `""` and `-1` are valid values here (tile 0, "no tile"). Test with `=== undefined` or an
  explicit comparison, not truthiness.

## Comments

- Say what the code does now and why, never how it got that way.
- Every exported function, type and constant has a doc comment.

## Status

True today: all of the above. The size limits, the `!` rule and the layer rule are checked by
`npx iioengine lint`; the rest is held by review.
