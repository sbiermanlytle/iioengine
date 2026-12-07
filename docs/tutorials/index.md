# Tutorials

Each tutorial builds a whole game, one short step at a time. Every step is a complete program: its
code is on the page, and **Run** plays it right there. After the quick start, each tutorial's last step is
one of the demos on [iioengine.com](https://iioengine.com), line for line.

| Tutorial | You build | You learn |
|---|---|---|
| [Quick start](./quick-start) | a player walking among spinning coins | `iio.start`, a projection, entities, a behaviour, input actions, the camera |
| [Tic-tac-toe](./tic-tac-toe) | two players, one screen | a grid in world units, `onClick`, turns, a win check, restarting |
| [Snake](./snake) | the classic, faster with every bite | the top-down view, a game stepped by a timer (`every`), input actions, the score |
| [Platformer](./platformer) | run and jump to the flag | the side-scroller, a `tilemap` with `yUp`, `platformer()`, ground, the camera's `follow` and `bounds` |
| [Isometric explorer](./isometric-explorer) | one map, drawn top-down and isometric | `flat` shapes, swapping `game.projection` while the game runs |

Start with the quick start; the others stand alone and can be read in any order.

## How the steps are written

Each step exports a `start(el)` function that starts the game in the element `el` and returns it,
so this page can run it and stop it again:

```ts
export function start(el: HTMLElement) {
  const game = iio.start(el, { projection: iio.topDown(), label: 'My game' })
  // ...the game...
  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
```

In your own game you don't need the function: call `iio.start('#game', ...)` at the top of
`main.ts`, as in [Getting started](../), and build the game straight after it.

A game takes the keys only while its canvas has focus. The steps focus it when they start; if keys
do nothing, click the game first.
