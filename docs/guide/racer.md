# Racer

`iio.road` is a pseudo-3D track seen from behind the car, as in classic arcade racers. World x is
across the road (0 is the middle), y is the distance along the track, and z is the height above the
road. Anything placed on the track follows its bends and hills.

```ts
const projection = iio.road({
  track: [
    { length: 200 },
    { length: 300, curve: 0.006, hill: 20 },
    { length: 250, curve: -0.01, hill: -20 },
  ],
})
```

The track is a list of sections, each with a `length`, a `curve` and a `hill` (a change in height).
The other options:

| Option | What it is | Default |
|---|---|---|
| `halfWidth` | half the road's width, in world units | 5 |
| `height` | the camera's height above the road | 3 |
| `behind` | how far the camera sits behind the point it follows | 6 |
| `drawDistance` | how far ahead things are drawn | 300 |
| `fov` | the horizontal field of view, in degrees | 100 |
| `horizon` | where a level road's horizon sits, from 0 (top) to 1 (bottom) | 0.5 |
| `loop` | whether the end of the track joins its start | `true` |

A looping track should come back to the height it started at, so its hills add up to 0.

Things are scaled by their distance from the camera and nearer things draw in front. Image sprites
need a `size` in world units here, so they shrink with distance.

- `iio.roadSurface(projection, { lanes })` lays the road, rumble strips, lane markings and grass as
  flat strips.
- `iio.carHandling({ road, controls, maxSpeed })` drives the player: throttle, brake and drag,
  steering that quickens with speed, bends pushing the car outwards, and a lower top speed off the
  road. A `block` collision that stops the car takes its speed. `drive.speed` and `drive.offRoad`
  report how it is going.

## A complete game

```ts
import * as iio from 'iioengine'

const projection = iio.road({
  track: [
    { length: 200 },
    { length: 300, curve: 0.006, hill: 20 },
    { length: 250, curve: -0.01, hill: -20 }, // hills add up to 0 so the loop joins
    { length: 250 },
  ],
  halfWidth: 6,
})
const game = iio.start('#game', { projection, background: '#2b3a55' })
game.canvas.focus()
game.input.map({ throttle: ['arrowup', 'w'], brake: ['arrowdown', 's'], left: ['arrowleft', 'a'], right: ['arrowright', 'd'] })

game.add(iio.roadSurface(projection, { lanes: 3 }))
for (let y = 0; y < projection.length; y += 30) {
  for (const side of [-1, 1]) game.add({ pos: [side * (projection.halfWidth + 1.5), y], sprite: iio.rect([0.3, 1.2], '#eceff4') })
}

/** A car seen from behind, in world units. */
const car = (color: string): iio.EntityOptions[] => [
  { pos: [0, 0, 0.2], sprite: iio.rect([2, 0.75], color) },
  { pos: [0, 0, 0.95], sprite: iio.rect([1.3, 0.5], '#00000055') },
]

const traffic = game.add({ pos: [3, 120], collider: { box: [2, 3.5] }, tags: ['traffic'], behaviors: [iio.velocity([0, 35])], children: car('#a3be8c') })

const drive = iio.carHandling({
  road: projection,
  maxSpeed: 70,
  controls: () => ({
    throttle: game.input.isDown('throttle') ? 1 : 0,
    brake: game.input.isDown('brake') ? 1 : 0,
    steer: Number(game.input.isDown('right')) - Number(game.input.isDown('left')),
  }),
})
const player = game.add({ pos: [0, 0], collider: { box: [2, 3.5] }, tags: ['player'], behaviors: [drive], children: car('#bf616a') })
game.collide('player', 'traffic', undefined, { response: 'block' })

const hud = game.add({ fixed: true, pos: [16, 24], sprite: iio.text('', { size: 16, align: 'left' }) })
game.onUpdate(() => {
  // Laps: bring cars back to the start of the track without drawing them flying back.
  for (const e of [player, traffic]) {
    if (e.pos.y < projection.length) continue
    e.pos.y -= projection.length
    e.savePrev()
    if (e === player) game.camera.moveTo([game.camera.pos.x, game.camera.pos.y - projection.length])
  }
  hud.sprite = iio.text(`${Math.round(drive.speed * 3.6)} km/h${drive.offRoad ? ' (off road)' : ''}`, { size: 16, align: 'left' })
})
game.camera.follow(player)
```

A top-down racer, steering by heading in the [top-down](./top-down) view, is to come.

## Demo

[`racer`](https://github.com/sbiermanlytle/iioengine/tree/main/demos/racer): the pseudo-3D `road`
projection and `carHandling()`.
