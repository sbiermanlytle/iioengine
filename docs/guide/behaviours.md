# Behaviours

A behaviour is a small object attached to one entity that moves or changes it each update. It
updates with `dt`, in seconds, so speed doesn't depend on the frame rate.

```ts
game.add({
  pos: [0, 0],
  sprite: iio.text('+10', { size: 0.5 }),
  behaviors: [iio.velocity([0, -2]), iio.fade(1)], // floats up while it fades out, then is removed
})
```

**One behaviour object per entity.** Behaviours keep state, so call the factory once for each
entity. A `const fade = iio.fade(1)` shared by ten entities fades one and breaks the rest.

## Built in

| Behaviour | What it does |
|---|---|
| `iio.velocity([x, y])` | moves the entity, in units per second |
| `iio.acceleration([x, y])` | changes its velocity, in units per second² |
| `iio.drift(vel, acc?)` | a velocity of its own, on top of `vel` |
| `iio.spin(radiansPerSecond)` | turns it |
| `iio.spinAcceleration(a)` | changes its `spin` by `a` radians per second² |
| `iio.fade(seconds, onDone?)` | fades it out, then removes it (or calls `onDone` instead) |
| `iio.shrink(seconds, onDone?)` | shrinks it to nothing, then removes it (or calls `onDone`) |
| `iio.bounds({ min, max }, onExit?)` | acts when it leaves an area |
| `iio.tween(props, seconds, ease?, onDone?)` | eases `x`, `y`, `z`, `rotation`, `scale` or `alpha` to new values |
| `iio.bezier(points, { speed \| seconds, ease, relative, face, onDone })` | moves along a line or a quadratic or cubic curve, at a steady speed along its length |
| `iio.animator(animations, initial?)` | plays named animations (below) |
| `iio.platformer({ controls, speed, jump, gravity })` | runs and jumps; see the [side-scroller](./side-scroller) |
| `iio.carHandling({ controls, road })` | drives on a road; see the [racer](./racer) |

The eases are `iio.linear`, `iio.easeIn`, `iio.easeOut` and `iio.easeInOut`.

```ts
iio.tween({ x: 5, alpha: 0 }, 0.5, iio.easeOut, onDone)
iio.bezier([[2, -3], [4, 0]], { seconds: 1, face: true })
iio.bounds({ min: [0, 0], max: [20, 15] }, (e) => e.remove())
```

## vel, spin and onUpdate

Entities also have `vel` (units per second) and `spin` (radians per second), which move them after
their behaviours run, and an `onUpdate(entity, dt)` callback. Setting `vel` from input is often all
a player needs:

```ts
game.add({
  sprite: iio.rect(0.6, '#88c0d0'),
  onUpdate(e) {
    const dx = Number(game.input.isDown('right')) - Number(game.input.isDown('left'))
    e.vel.set(dx, 0).scale(5)
  },
})
```

If something else sets the position (physics, a network update, a tween you drive by hand), set
`integrate: false` so `vel` and `spin` don't move it too. Box2D bodies do this for you.

## Your own behaviour

A behaviour is a plain object, `{ init?(entity), update?(entity, dt) }`. Write a factory that
returns a new one each call and keeps its state in the closure. `update` can return `'remove'` to
remove the entity, or `'done'` to drop just the behaviour.

```ts
import * as iio from 'iioengine'

/** Walks back and forth between minX and maxX at speed world units per second. */
function patrol(minX: number, maxX: number, speed: number): iio.Behavior {
  let dir = 1
  return {
    init(e) {
      e.vel.x = speed
    },
    update(e) {
      if (e.pos.x > maxX) dir = -1
      if (e.pos.x < minX) dir = 1
      e.vel.x = dir * speed // iio moves pos by vel after behaviours run
    },
  }
}

/** Removes its entity after seconds of game time. */
function lifetime(seconds: number): iio.Behavior {
  let left = seconds
  return {
    update(_e, dt) {
      left -= dt
      return left <= 0 ? 'remove' : undefined
    },
  }
}

const game = iio.start('#game', { projection: iio.topDown() })
for (let i = 0; i < 3; i++) {
  // A new behaviour object for each entity.
  game.add({ pos: [0, i * 2], sprite: iio.rect(1, '#bf616a'), behaviors: [patrol(-4, 4, 3), lifetime(10)] })
}
```

Behaviours run in the order they are listed, each update. `entity.addBehavior(b)` adds one later
(its `init` runs then), and `entity.removeBehavior(b)` takes one off.

## Animation

A looping animation sprite plays by itself: the entity's `animTime` advances by `dt × animSpeed`.
`iio.animator` takes a named set of animations and controls them: `play(name, { repeat, speed,
frame, onComplete })`, `stop`, `resume`, `next`, `prev` and `frame`. A `speed` of −1 plays
backwards. Calling `play` with the animation already playing changes nothing, so it can be called
every update.

```ts
const anim = iio.animator({ idle, walk, walkLeft }, 'idle')
const hero = game.add({ pos: [0, 0], collider: { box: [0.6, 1] }, behaviors: [anim] })

game.onUpdate(() => {
  const move = Number(game.input.isDown('right')) - Number(game.input.isDown('left'))
  hero.vel.x = move * 4
  anim.play(move > 0 ? 'walk' : move < 0 ? 'walkLeft' : 'idle')
})
```

[Assets and sound](./assets) shows where `idle` and `walk` come from.

## Grid movement

`iio.gridMove({ speed })`, tile-to-tile movement for top-down and isometric games, is to come.
