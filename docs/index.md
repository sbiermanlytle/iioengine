# Getting started

iio Engine is a 2D game engine for browser games, written in TypeScript. One game is drawn through
a view of your choice: top-down, three-quarter, isometric, side-scrolling or a pseudo-3D racer. It
has collisions, input, assets and sound, a camera, and optional Box2D physics. It is free and open
source under the MIT license.

## Install

```bash
npm install iioengine
```

iio Engine ships as an ES module with TypeScript types, and has no runtime dependencies. There is also a
UMD build, `dist/iio.umd.cjs`, for `<script>` tags and older tools. `require` works too: in Node and
in bundlers such as Vite it loads the ES module.

## A first game

A page needs only an element to draw in:

```html
<div id="game" style="position: fixed; inset: 0"></div>
<script type="module" src="./main.ts"></script>
```

```ts
// main.ts
import * as iio from 'iioengine'

const game = iio.start('#game', { projection: iio.isometric({ tile: [64, 32] }) })

const car = game.add({
  sprite: iio.rect([1, 2], 'tomato'), // what you see
  collider: { box: [1, 2] }, // what collides, in world units
  pos: [4, 7], // world coordinates; the projection maps them to the screen
  tags: ['car'],
  behaviors: [iio.velocity([0, 2])],
})

game.collide('car', 'wall', undefined, { response: 'block' })
game.camera.follow(car)
```

`iio.start` takes a CSS selector, a container (iio Engine adds a canvas that fills it) or a `<canvas>`. The
camera starts at world `[0, 0]`, the middle of the screen.

Swap `iio.isometric(...)` for `iio.topDown({ unit: 32 })` and the same game is drawn from above.
[Concepts](./guide/concepts) explains world units, projections and the update loop.

## With Vite

Any bundler works. [Vite](https://vite.dev) needs no configuration, including for Box2D's wasm:

```bash
npm create vite@latest my-game -- --template vanilla-ts
cd my-game
npm install iioengine
npm run dev
```

Then put the game in `src/main.ts`, with an element for it in `index.html`.

## Without a build step

The core runs straight from [jsDelivr](https://www.jsdelivr.com/package/npm/iioengine) in any page,
with no install:

```html
<div id="game" style="position: fixed; inset: 0"></div>
<script type="module">
  import * as iio from 'https://cdn.jsdelivr.net/npm/iioengine@2/+esm'

  const game = iio.start('#game', { projection: iio.topDown({ unit: 32 }), background: '#14161c' })
  game.add({ pos: [0, 0], sprite: iio.rect(1, 'tomato'), behaviors: [iio.spin(1)] })
</script>
```

`iioengine@2` is the latest 2.x release; pin an exact version, such as `iioengine@2.0.0`, for a page
that must never change. For physics (`iioengine/box2d`), use a bundler.

## Mounting in React or another framework

One `Game` per mount, destroyed on unmount. `destroy()` stops the loop and removes the listeners
and the canvas iio Engine added, so games can be mounted and unmounted freely.

```ts
import * as iio from 'iioengine'

/** Starts the game in `el` and returns a function that tears it down (a React effect's cleanup). */
export function mountGame(el: HTMLElement): () => void {
  const game = iio.start(el, { projection: iio.topDown(), label: 'My game' })
  game.add({ sprite: iio.circle(1, 'tomato') })
  return () => game.destroy()
}
```

In React, call it from an effect: `useEffect(() => mountGame(ref.current!), [])`.

## Where next

- [Concepts](./guide/concepts): world units, the game, the loop and the order of an update.
- The views: [top-down](./guide/top-down), [three-quarter](./guide/three-quarter),
  [isometric](./guide/isometric), [side-scroller](./guide/side-scroller) and
  [racer](./guide/racer), each with a complete game.
- [Entities and drawing](./guide/entities), [behaviours](./guide/behaviours),
  [collisions](./guide/collisions), [input](./guide/input), [assets and sound](./guide/assets), the
  [camera](./guide/camera) and [physics with Box2D](./guide/physics).
- The [API reference](/api/), generated from the code.
- Building with a coding agent? See [coding agents](./guide/coding-agents).
