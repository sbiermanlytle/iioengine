# Physics with Box2D

Rigid-body physics comes from [Box2D](https://box2d.org) v3, through a separate entry point,
`iioengine/box2d`. It is optional: Box2D isn't installed with iio Engine, and its wasm (about 700 KB,
240 KB gzipped) is added only to games that import `iioengine/box2d`. Install it alongside iio:

```bash
npm install iioengine box2d3-wasm
```

Vite serves and bundles the wasm with no configuration. Without `box2d3-wasm` installed, `box2d()`
rejects with a message saying to install it.

## A complete scene

```ts
import * as iio from 'iioengine'
import { box2d, type Drag } from 'iioengine/box2d'

const game = iio.start('#game', { projection: iio.sideScroller({ unit: 32, gravity: 20 }), background: '#0b0d12' })
const physics = await box2d(game) // gravity [0, -20] from the projection

// Static ground from solid tiles, merged so bodies slide along it smoothly.
game.add(
  iio.tilemap({
    rows: ['#..................#', '#..................#', '####################'],
    yUp: true,
    tiles: { '#': { sprite: iio.rect(1, '#4c566a'), solid: true, tags: ['ground'] } },
  }),
)
physics.solids('solid')

/** A crate: each one gets its own body behaviour. */
function crate(x: number, y: number): iio.Entity {
  return game.add({
    pos: [x, y],
    sprite: iio.rect(1, '#d08770'),
    collider: { box: [1, 1] },
    tags: ['crate'],
    behaviors: [physics.body({ density: 1, friction: 0.5, restitution: 0.2 })],
  })
}
for (let i = 0; i < 5; i++) crate(4 + i * 1.5, 6 + i)

const ball = game.add({
  pos: [10, 10],
  sprite: iio.circle(0.5, '#88c0d0'),
  collider: { circle: 0.5 },
  tags: ['ball'],
  behaviors: [physics.body({ restitution: 0.6 })],
})
physics.bodyOf(ball)?.applyImpulse([2, 0]) // body handle: velocity, applyForce, applyImpulse, setTransform...

physics.onContact('ball', 'crate', (_ball, crate, contact) => {
  crate.alpha = 0.6 // contact.point and contact.normal are in world units
})

// Grab and throw anything with the pointer.
let grab: Drag | null = null
game.input.on('press', 'pointer', () => (grab = physics.drag(game.input.pointer.world)))
game.onUpdate(() => grab?.moveTo(game.input.pointer.world))
game.input.on('release', 'pointer', () => {
  grab?.release()
  grab = null
})

game.camera.moveTo([10, 5])
```

## Bodies

`physics.body(options)` is a behaviour, and the body's shape is the entity's collider: `box`,
`circle`, convex `poly` of up to 8 points, `line`, and `ellipse` as an 8-point polygon. Give each
entity its own `physics.body()`.

| Option | What it is |
|---|---|
| `type` | `'dynamic'` (the default), `'kinematic'` or `'static'` |
| `density`, `friction`, `restitution` | mass per area, grip and bounciness |
| `linearDamping`, `angularDamping` | how quickly it slows down and stops turning |
| `gravityScale` | how much gravity pulls it |
| `fixedRotation` | `true` stops it turning |
| `bullet` | continuous collision for fast, small bodies |
| `sensor` | detects overlaps without colliding (pockets, goals, triggers) |

## How it fits with iio Engine

- The world steps once per update, after the entities' own updates and before collision rules, and
  writes `pos`, `rotation`, `vel` and `spin` back to each entity.
- Setting those from game code moves the body: a teleport, or a new velocity. Don't steer a body
  every update with iio Engine movement (`acceleration`, `platformer`, `block` rules); push it with
  `physics.bodyOf(entity)!.applyForce(...)` or `applyImpulse(...)`.
- `game.collide` rules skip bodies. Use `physics.onContact` instead.
- Gravity comes from a side-scroller's `gravity`. Other views have none, as for billiards or space;
  give bodies `linearDamping` there so they slow down.
- Physics works on the ground plane of any view.
- Removing an entity or destroying the game frees its Box2D values. Call `physics.solids('solid')`
  again after changing tiles.

## Contacts, joints and queries

- **Contacts:** `onContact`, `onContactEnd`, `onSensor` and `onSensorEnd`, by tag:
  `physics.onSensor('pocket', 'ball', (pocket, ball) => ball.remove())`.
- **Joints:** `physics.joint.revolute`, `prismatic`, `wheel`, `distance`, `weld` and `motor`, with
  limits, motors and springs:
  `physics.joint.revolute(wheel, car, { motor: { speed: -10, maxTorque: 50 } })`.
- **Dragging:** `physics.drag(point)` grabs the body there, to move and throw.
- **Queries:** `physics.raycast(from, to)`, `physics.at(point)` and `physics.inBox(min, max)`.
- **Debugging:** `physics.debugDraw = true` draws Box2D's shapes through the projection.

## Loading

`box2d(game)` loads Box2D's single-threaded `compat` build. `box2d(game, { threads: true })` uses the
faster `deluxe` build on cross-origin isolated pages, and `{ factory }` takes Box2D loaded some
other way.

## Demos

- [`box2d`](https://github.com/sbiermanlytle/iioengine/tree/main/demos/box2d): rain and throw, in
  the side-scroller.
- [`billiards`](https://github.com/sbiermanlytle/iioengine/tree/main/demos/billiards): a top-down
  table with no gravity, sensors for pockets.
