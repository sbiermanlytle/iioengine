# Entities and behaviours

Part of [Architecture rules](../architecture.md). If a rule here and the code disagree, say so
instead of picking one. The design as first written is in
[the 2026-11-29 design record](../dev-logs/2026-11-29-iio2-design.md#entity), which is not kept current.

`src/core/entity.ts` (`Entity`, `EntityOptions`, `Behavior`) and `src/behaviors.ts`.

## An entity is typed data

`EntityOptions` is a typed, readonly options object; an unknown option is a type error. A new
entity property gets an option with a JSDoc saying its unit and default, a field on `Entity` set
from it in the constructor, and a mention on the docs site's entities page (`docs/guide/entities.md`).

## One behaviour object per entity, never shared

A behaviour is a plain object with `init?(entity)` and `update?(entity, dt)`. Most keep state in
their closure (`fade` keeps the starting alpha and elapsed time), so one object on two entities
fades both at double speed. Built-in behaviours are factories that return a new object per call;
keep it that way. Where sharing would corrupt something outside the behaviour, refuse it, as
`physics.body()` does ("each entity needs its own physics.body()").

```ts
// Don't: one object, two entities.
const fadeOut = iio.fade(1)
game.add({ sprite: a, behaviors: [fadeOut] }); game.add({ sprite: b, behaviors: [fadeOut] })
// Do: a factory call per entity.
game.add({ sprite: a, behaviors: [iio.fade(1)] }); game.add({ sprite: b, behaviors: [iio.fade(1)] })
```

A behaviour with state a game may need to reset says how: `carHandling` keeps its speed inside the
behaviour, so it has `stop()` for a restarted race (#55).

## `dt` is seconds; rates are per second

`update(entity, dt)` gets the fixed step in seconds. Speeds are world units per second, spins
radians per second, so motion is the same at any frame rate. Never count frames (iio 1 did; the
demos that port it convert, as `demos/scrollshooter/demo.ts` says).

```ts
// Don't
update(e) { e.pos.x += 2 }
// Do
update(e, dt) { e.pos.x += 2 * dt }   // or set e.vel and let the entity integrate it
```

## `vel`, `spin` and `integrate`

After behaviours and `onUpdate`, `Entity.update` adds `vel × dt` to `pos` and `spin × dt` to
`rotation`, unless `integrate` is false. A system that owns an entity's position (Box2D) sets
`integrate = false` and may still write `vel` for others to read. Don't move an entity both ways:
a behaviour that sets `pos` directly on an integrating entity fights its `vel`.

## Children and moving entities

A child's `pos` is relative to its parent; `worldPos()` adds up the chain. An entity lives in one
place: `Entity.add` and `Scene.add` call `unlink()` first, refuse to add an entity under itself or
a descendant, and moving an entity carries its descendants to the new scene (#46 review, #48). Any
new way to attach an entity goes through the same path.

## Removal happens at the end of the update

`entity.remove()` (or a behaviour returning `'remove'`) marks it `removed` at once, but in a scene
it leaves `scene.entities` only when the update's removals are flushed, after collisions. Code
that counts or iterates entities skips removed ones (#70: a burst right after a clear saw a full
box). A behaviour returning `'done'` detaches only itself.

```ts
// Don't
const count = game.scene.entities.filter((e) => e.has('shape')).length
// Do (demos/box2d/demo.ts)
const shapes = () => game.scene.entities.filter((e) => e.tags.has('shape') && !e.removed)
```

Behaviours run `init` when added, which for `game.add({ behaviors })` is before the entity is in
the scene: `init` cannot rely on `entity.scene` or its world position yet (#69, where Box2D creates
the body once the entity has joined).
