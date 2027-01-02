# Overview

## The layers

`src/` has one folder per layer. A folder imports from itself and from the layers its row names,
and from nothing else. `iio.config.json` holds this table for the machine, and
`npx iioengine lint` fails on an import that breaks it; when you change one, change the other.

| Layer | What it holds | May import | Pure |
|---|---|---|---|
| `sim/` | The game's state, commands, events and the tick | nothing | yes |
| `render/` | The layout of the screen, drawing, picking | `sim` | no |
| `game/` | One game being played on a page: the loop, the pointer | `sim` | no |

`src/main.ts` is the page's entry. It may import any layer, and no layer imports it. It connects
the layers: it makes the picture in `render/` and hands it to the session in `game/`, so neither
imports the other.

**Pure** means the layer runs with no browser: it type-checks with only the language's own
library, and names no clock (`Date`, `performance`), no unseeded chance (`Math.random`) and no
formatting by the machine's language. That is what lets the rules run in a test, replay a
recording and give the same result everywhere.

## Which way things flow

```
pointer, keys ──► game/ ──issue(command)──► sim/ state ──► render/ ──► canvas
                    ▲                            │
                    └────────── events ◄─────────┘
```

- The page never changes state directly. It issues a command; the next tick applies it.
- Drawing reads state and never writes it.
- What happened in a tick is returned by `step` as events, which the page reads.

## Adding a layer

A new subject with rules of its own (the world's data, assets, input actions, panels) gets a
folder, a row here, a row in `iio.config.json`, and a topic file. Keep the pure layers pure: a
pure layer may import only pure layers.

## Status

True today: the three layers above, checked on every `npm run check`.
