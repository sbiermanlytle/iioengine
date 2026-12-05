# Box2D physics for iio 2: plan (2026-12-04)

Planned 2026-12-04. iio 2 gets optional rigid-body physics from Box2D v3, through the
`box2d3-wasm` package, as a separate entry point, `iioengine/box2d`. `npm install iioengine` does
not install Box2D, and games that never import `iioengine/box2d` never bundle it. This is the last
feature before the first iio 2 release, `2.0.0` (see `docs/release-v2-plan.md`).

## Which Box2D package

Checked on npm and GitHub on 2026-12-04.

| Package | Box2D version | How | Latest release | Licence | Notes |
|---|---|---|---|---|---|
| **[`box2d3-wasm`](https://github.com/Birch-san/box2d3-wasm)** | **v3.2** | Erin Catto's C code compiled to WebAssembly | 6.0.0, 2026-10-26 | MIT | Real Box2D v3. `compat` build (no special server headers) and `deluxe` build (SIMD and threads; needs a cross-origin-isolated page). TypeScript types, ES modules, runs in Node. About 600 KB of wasm plus 100 KB of JavaScript (`compat`). |
| [`planck`](https://github.com/piqnt/planck.js) | v2.x | Rewritten in TypeScript | 1.5.1, 2026-10-12 | MIT | Actively maintained, plain JavaScript (no wasm, no async start, garbage-collected), friendly API. Box2D v2's older solver and algorithms. About 290 KB minified. |
| [`phaser-box2d`](https://github.com/phaserjs/phaser-box2d) | v3.0 | Hand-ported to JavaScript | 1.1.0, 2025-01-01 | MIT (code only) | Untouched for nearly two years, no types, behind v3.2. Its guide and examples are not licensed for commercial use. |
| [`@box2d/core`](https://github.com/lusito/box2d.ts) | v2.4.1 | TypeScript port | 0.11.0, 2024-08 | MIT | Stale. |
| [`box2d-wasm`](https://github.com/Birch-san/box2d-wasm) | v2.4 | WebAssembly | 7.0.0, 2022-04 | Zlib | Abandoned in favour of `box2d3-wasm`. |
| `box2dweb` (iio 1's) | v2.1 | Old JavaScript port | — | GPL-3.0+ per libraries.io | Ancient, and GPL would be wrong for an MIT engine. |

Several newer Box2D v3 wasm builds exist on GitHub (`vworlds/box2d3-wasm`,
`nilo-technologies/box2d.js`, `aaronpostels/box2d-wasm`), but none is published to npm as a
maintained package yet.

**Choice: `box2d3-wasm`.** It is the actual Box2D v3.2, which is a large step up from v2: the soft
step solver stacks and settles far more stably, continuous collision is better, and it is much
faster. It is maintained, typed, MIT, and works in browsers and Node (so the integration can be
tested in Vitest). Its costs, and how the plan deals with them:

- **It loads asynchronously** (wasm). Setting up physics is `await iio.box2d(game)`; nothing else
  in iio becomes async.
- **Manual memory.** Values the C API returns must be `.delete()`d. The integration owns all of
  that; game code never touches Box2D objects directly.
- **One maintainer.** The integration's API is iio's own (behaviours, entities, world units), not
  Box2D's, so a `planck` backend could replace or sit beside it later without changing games.
- **Threads need special headers.** The default is the `compat` build; `threads: true` opts into
  `deluxe` on pages that are cross-origin isolated.

Not Box2D, but worth naming: [Rapier](https://rapier.rs) (`@dimforge/rapier2d-compat`, Apache-2.0)
is the other strong wasm physics engine. The request was Box2D, and v3 matches it for 2D games.

## Packaging: optional, not bundled

- **A second entry point in the same package**, `iioengine/box2d`, in `package.json` `exports`
  (ES module only, with its own `.d.ts`). The core entry `iioengine` never imports it.
- **`box2d3-wasm` is an optional peer dependency**:

  ```json
  "peerDependencies": { "box2d3-wasm": "^6.0.0" },
  "peerDependenciesMeta": { "box2d3-wasm": { "optional": true } }
  ```

  npm (7 and later) and pnpm install required peers automatically but never optional ones, and Yarn
  installs no peers automatically, so `npm install iioengine` installs no Box2D. A game that wants physics runs
  `npm install box2d3-wasm` as well. (`optionalDependencies` would be the wrong tool: npm installs
  those by default and only tolerates their failure.) It is also a dev dependency, for tests and
  demos.
- **Loaded only when asked for.** `iioengine/box2d` loads Box2D with `import('box2d3-wasm/compat')`
  (or `/deluxe`) inside `box2d()`, so even importing the entry point costs nothing until physics
  starts. If the package is not installed, `box2d()` rejects with an error that says to run
  `npm install box2d3-wasm`.
- **Build.** Vite builds the ES output from two entries (`src/index.ts`, `src/box2d/index.ts`);
  Rollup puts shared code in a common chunk, so the physics entry does not carry a second copy of
  the engine. `box2d3-wasm` and its subpaths are marked external. The UMD build (`iio.umd.cjs`, the
  `iio` global) stays core only.
- **CDN and custom loading.** `box2d(game, { factory })` takes an already-imported Box2D factory,
  for pages loading from a CDN or serving the wasm from somewhere unusual.
- **Checked by a test.** CI-style script: build, `npm pack`, install the tarball in an empty
  project, and assert that `box2d3-wasm` was not installed, that `dist/iio.js` contains no reference
  to it, that importing `iioengine/box2d` without it still succeeds (Box2D is loaded lazily), and
  that calling `box2d()` then rejects with the install message.

## The API

In iio's style: physics is a behaviour on an entity, shapes come from the entity's `collider`, and
everything is in world units.

```ts
import * as iio from 'iioengine'
import { box2d } from 'iioengine/box2d'

const game = iio.start('#game', { projection: iio.sideScroller({ unit: 32 }) })
const physics = await box2d(game)  // gravity from the side-scroller projection; none in top-down views

// A falling crate: the shape comes from its collider.
const crate = game.add({
  pos: [4, 10],
  sprite: iio.rect(1, '#d08770'),
  collider: { box: [1, 1] },
  behaviors: [physics.body({ type: 'dynamic', density: 1, friction: 0.5, restitution: 0.2 })],
})

// Every solid tile becomes static ground, merged into chains so things slide smoothly along it.
game.add(iio.tilemap({ rows, tiles: { '#': { sprite, solid: true } }, yUp: true }))
physics.solids('solid')

physics.onContact('crate', 'spikes', (crate, spikes, contact) => crate.remove())
physics.bodyOf(crate)!.applyImpulse([0, 5])
physics.joint.revolute(wheel, car, { at: [0, 0] })
game.input.on('press', 'pointer', () => physics.drag(game.input.pointer.world))  // throw things around
```

| Part | What it does |
|---|---|
| `box2d(game, options)` | Starts Box2D and returns the physics world. Options: `gravity` (defaults to `[0, -projection.gravity]` in a side-scroller, `[0, 0]` otherwise), `subSteps` (default 4), `threads`, `factory`. |
| `physics.body(options)` | Behaviour making the entity a body: `type` (`dynamic`, `kinematic`, `static`), `density`, `friction`, `restitution`, `linearDamping`, `angularDamping`, `gravityScale`, `fixedRotation`, `bullet` (continuous collision for fast things), `sensor`, `enabled`. |
| `physics.bodyOf(entity)` | The body handle: `velocity`, `angularVelocity`, `applyForce`, `applyImpulse`, `applyTorque`, `setTransform`, `awake`, `type`. |
| `physics.solids(tag)` | Static ground from tagged entities (tilemaps), at their world positions, merged into chain shapes. |
| `physics.onContact(a, b, fn)` / `onContactEnd` / `onSensor` | Contact and sensor events by tag, with the contact point and normal. |
| `physics.joint.*` | `revolute`, `prismatic`, `distance`, `weld`, `wheel`, `motor`. |
| `physics.drag(point)` | Grabs the dynamic body under a point and pulls it with a motor joint's spring target. Box2D v3.2 removed the mouse joint; the motor joint now does this job. |
| `physics.raycast(from, to)`, `physics.at(point)`, `physics.inBox(min, max)` | Queries, returning entities. |
| `physics.debugDraw` | Draws Box2D's shapes, contacts and joints over the game. |
| `physics.destroy()` | Frees everything. `box2d()` registers it with `game.onDestroy`, so destroying the game frees the world too. |

### Collider to Box2D shape

| iio collider | Box2D shape |
|---|---|
| `box` | offset box polygon (the entity's collider becomes a four-point `poly`; see below) |
| `circle` | circle (an offset one makes the entity's collider an equal-radii `ellipse`; see below) |
| convex `poly` | polygon (Box2D allows 8 points; more is an error saying so) |
| `line` | segment |
| `ellipse` | 8-point polygon fitted to it (Box2D has no ellipses; documented as approximate) |
| `offset` | the shape's local offset |
| solid tiles via `solids()` | chain shapes along their outer edges |

**Keeping iio's hit tests in step with the body.** Clicking uses iio's collider:
`entity.contains`, `game.onClick` and `game.entitiesAt` test against it. Box2D turns every shape
with its body, offsets included, but two iio colliders ignore the entity's rotation: a `box` stays
upright, and a `circle`'s `offset` stays put. A body's angle is not always zero even when it cannot
turn, since `fixedRotation` keeps whatever angle the body started at. So whenever `physics.body()`
attaches, it rewrites those two into the iio forms that do turn with `rotation` (offsets included):

- a `box` becomes the same rectangle as a four-point `poly`, with the same `offset`;
- a `circle` with an `offset` becomes an `ellipse` with both radii equal to the circle's, with the
  same `offset`. A circle with no offset is unchanged, since turning cannot move it.

The Box2D shape is built from the collider as written, before this rewrite, so an offset circle
stays a true Box2D circle.

`poly`, `line` and `ellipse` already turn with `rotation`. Since iio's `rotation` equals the body's
angle (see below), the iio collider and the Box2D shape then cover the same area for every body,
whatever its angle and whether or not it can turn. The one inexact case is an `ellipse`, which
Box2D only has as an 8-point polygon. Entities without bodies keep their colliders as written.
Tested at 45° and 90°, with and without `fixedRotation`: points near a rotated box's corners and
on either side of an offset circle give the same answer from `entity.contains` and from a Box2D
point query.

### Sync with the entity

- After entity updates and before iio's own collision rules, the world steps once per fixed update
  with iio's `dt`. Dynamic bodies write back their position, `rotation` and `vel`; kinematic bodies
  read `vel` and `spin` from the entity; static bodies read the entity's position when it moves.
  Interpolated drawing keeps working because positions change after the step's `savePrev`.
- **World positions, parents included.** Box2D works in world coordinates, but an entity's `pos` is
  relative to its parent (tilemap tiles are children of the map, offset by its `origin`). Bodies and
  `solids()` read `entity.worldPos()`, and a body's position is written back as its world position
  minus its parent's, so `pos` stays parent-relative. iio parents move their children but do not
  turn them, so only the parents' positions are involved.
  When a body's parent (or any ancestor) is itself a body, the order matters: writing a child first
  and then moving its parent would shift the child by the parent's move. So writeback runs in two
  passes after each step. First it reads every body's new world position and angle from Box2D. Then
  it writes them parents first (ordered by how many ancestors each entity has), each child taking
  its local `pos` from its own world position minus its parent's world position as just written.
  The order does not depend on the order bodies were attached or behaviours ran. Tested with a
  tilemap at a non-zero `origin`, a body under a moved plain parent, and a body whose parent and
  grandparent are bodies, attached child first, all landing at the world positions Box2D reports.
- `z` is untouched, so physics works on the ground plane in every view: falling and stacking in the
  side-scroller, billiards or pinball top-down, pushing crates in isometric or three-quarter. The
  road view is not a target.
- **Rotation direction.** iio's `rotation` and Box2D's angle use the same convention in world axes
  (x towards y, the standard rotation matrix), and iio's colliders turn that way in every view.
  iio itself converts to screen direction when drawing (in the y-up side-scroller it draws
  `-rotation`, so positive rotation is anticlockwise on screen, as in Box2D). So the sync is simply
  `rotation = angle` in every view, with no sign change. Tested in a y-up and a y-down view: a body
  given positive angular velocity, its collider points (`resolveCollider`) and its drawn rotation all
  turn the same way.
- **Two separate collision systems, by design, and enforced.** An entity with a physics body is
  Box2D's alone: its contacts come from `onContact`, `onContactEnd` and `onSensor`, never from
  `game.collide`. A warning would not be enough, since a matching rule would still call its handler
  and its `block` response would still move the body. So the collision system gets an ignore list
  (a fifth core change, made in PR 2b): `scene.collisions.ignore(entity)` returns a function that
  takes it off again, and every rule skips ignored entities on either side. It counts, so two systems
  ignoring the same entity do not undo each other. `physics.body()` puts
  its entity on the list for as long as the body exists. The list belongs to physics and nothing
  else, so no game setting can turn rules back on for a body, and no game setting needs restoring
  afterwards. The collider stays in use for clicking. `box2d()` still warns once if a rule's tags
  match a body, since that rule will never fire for it. Tested: a body tagged to match a `block`
  rule against a wall is neither moved nor reported.
- Removing an entity destroys its body and joints.
- **The collider is the shape, live.** iio's hit tests read `entity.collider` as it is now, so the
  Box2D shape must follow it. On attach, `physics.body()` remembers the collider as written (the
  original) and installs the turning version (the rewrite above). Before each step it checks whether
  `entity.collider` is still the object it installed; if game code has assigned a new one, it
  destroys the body's Box2D shape, builds a new one from the new collider with the same density,
  friction, restitution and sensor settings, installs the turning version of that, and remembers the
  game's object as the new original. Assigning `null` removes the shape and leaves a shapeless body
  (which Box2D allows) until a collider comes back. Mutating a collider object in place is not
  noticed; colliders are written as new objects, as everywhere in iio. Tested: replacing a circle of
  radius 1 with one of 0.1 makes a point at 0.5 miss both `entity.contains` and a Box2D point
  query, from the next step.
- **Taking a body off restores the collider.** When the body goes but the entity stays (the
  behaviour is removed, or `physics.destroy()` runs), the entity leaves the ignore list and gets
  back the current original collider: the game's own object as written, so hit tests use the
  upright `box` or unturned circle offset again. Tested: attach and detach on an entity with a
  rotated `box` leaves its collider, and `entity.contains` at a corner point, exactly as before.

### Small core changes it needs

Physics-agnostic, so a future backend or other systems can use them too:

1. `scene.onAfterUpdate(fn)`: runs after entity updates and before collision rules (today
   `onUpdate` only runs before updates).
2. `entity.integrate` (default `true`): when `false`, `Entity.update` leaves `pos` and `rotation` to
   someone else instead of applying `vel` and `spin`.
3. `scene.onRemove(fn)`: called for each entity as it leaves the scene, children included.
4. `game.onDestroy(fn)`: called once as the game is destroyed. Destroying a game does not remove its
   entities one by one, so `onRemove` alone would never free the Box2D world; physics frees the whole
   world here instead.

All four are in #64. A fifth, `scene.collisions.ignore(entity)` (collision rules skip the entity
until the returned function is called), comes with PR 2b, since only physics needs it so far. A
sixth, `game.onDraw(fn)` (draws world-space paths over the entities each frame, through the
projection), comes with PR 3 for `debugDraw`.

## Work, as PRs

1. **Core hooks**: the four changes above, with tests. Small (#64).
2a. **`iioengine/box2d` package**: the entry point, optional peer dependency, build changes, the
   packaging test, and `box2d()` loading Box2D and creating the world (#65).
2b. **Bodies**: `body()`, shapes from colliders and the collider rewrite, following collider
   changes, the collision ignore list,
   stepping and sync with world positions, `bodyOf()`, removal, freeing on `game.onDestroy`,
   `solids()`, and tests in Node against the real `box2d3-wasm`.
3. **Contacts, joints and queries**: `onContact`, `onContactEnd`, `onSensor`, the joints, `drag()`,
   raycasts and point and box queries, `debugDraw`, with tests.
4. **Demos and docs**: rebuild iio 1's Box2D demo (shapes raining onto the ground, grab and throw
   them) and add a top-down one (billiards or pinball); README and design doc sections. The release
   that follows is `2.0.0` as npm's `latest`, not an alpha under `next` (`docs/release-v2-plan.md`).

1 and 2a went side by side; 2b needs both; 3 and 4 can go side by side after 2b.

## Risks and open questions

- **Download size.** About 700 KB of uncompressed wasm and glue for `compat`; measure the gzipped
  size in PR 2 and record it in the README.
- **Memory leaks** through forgotten `.delete()` calls: a test creates and removes thousands of
  bodies and checks the wasm heap stays flat.
- **Name of the entry point**: `iioengine/box2d` (planned) or a separate package such as
  `@iioengine/box2d`. The subpath keeps one version number and one install; a separate package
  would only matter if physics needed its own release cadence.
- **Default gravity** outside the side-scroller is zero; confirm that is what top-down and
  isometric games want.
