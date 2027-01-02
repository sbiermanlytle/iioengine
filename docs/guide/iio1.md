# Coming from iio Engine 1

iio Engine 2 is a rewrite, not an upgrade: iio 1 code doesn't run on it. What changed:

- **TypeScript and ES modules**, from npm, instead of a global `iio` script.
- **World units and projections** instead of canvas pixels, so one game can be drawn top-down,
  isometric, side-on or as a racer. See [concepts](./concepts).
- **Entities with behaviours** (`game.add({ sprite, collider, behaviors })`) instead of shape objects
  (`new iio.Quad(...)`) with their own velocities. Sprites and colliders are separate.
- **Input with action names**, assets loaded with `await`, a fixed-step loop, and games that can be
  paused and destroyed.
- **Box2D v3 through `iioengine/box2d`**, in place of iio Engine 1's Box2D demo built on Box2DWeb.
- Collisions are still declared once per pair, now between tags rather than objects or arrays:
  `game.collide('laser', 'meteor', fn)` for iio Engine 1's `app.collision(lasers, meteors, fn)`.

## iio Engine 1 names in iio Engine 2

| iio Engine 1 | iio 2 |
|---|---|
| `pos` in canvas pixels | `pos` in world units |
| `vel`, `acc` | `vel`, or the `iio.velocity()` and `iio.acceleration()` behaviours |
| `rVel`, `rAcc` | `spin`, or `iio.spin()` and `iio.spinAcceleration()` |
| `vels`, `accs` | `iio.drift(vel, acc)` |
| `fade`, `shrink`, `bounds` | `iio.fade()`, `iio.shrink()`, `iio.bounds()` |
| `origin` | `pivot` |
| `hidden` | `visible: false` |
| `playAnim`, `stopAnim`, `nextFrame`, `prevFrame` | `iio.animator()`: `play`, `stop`, `next`, `prev` |
| negative `fps` | `speed: -1` |
| `app.collision(a, b, fn)` | `game.collide('a', 'b', fn)` |

## Where iio Engine 1 is

iio Engine 1 stays on npm, and installs with:

```bash
npm install iioengine@1
```

Its docs, tutorials and demos are on the archived iio Engine 1.4 site,
[v14.iioengine.com](https://v14.iioengine.com). Its code is in the repository's
[`archived-v1/`](https://github.com/sbiermanlytle/iioengine/tree/main/archived-v1) folder.
