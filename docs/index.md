# Getting started

iio Engine is a 2D game engine for browser games, written in TypeScript. One game is drawn through
a view of your choice: top-down, three-quarter, isometric, side-scrolling or a pseudo-3D racer.

```bash
npm install iioengine
```

```ts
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

The [API reference](/api/) lists every export, generated from the code.
