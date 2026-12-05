import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Box2DModule } from 'box2d3-wasm'
import { box2d, type Box2DFactory, type Box2DWorld, type PhysicsGame } from '../src/box2d'
import { outline } from '../src/box2d/solids'
import { Entity, resolveCollider, type EntityOptions, Scene, sideScroller, tilemap, topDown, type Collider, type Projection, type XY } from '../src'

const dt = 1 / 60

/** One Box2D module for the whole file, so each test only creates a world. */
let shared: Promise<Box2DModule> | null = null
const factory: Box2DFactory = () => {
  shared ??= import('box2d3-wasm/compat').then(({ default: load }) => load())
  return shared
}

/** A game without a canvas: a scene, a projection, and the hooks physics uses. */
interface Sim extends PhysicsGame {
  add(e: EntityOptions | Entity): Entity
  run(seconds: number): void
  destroy(): void
}

function sim(projection: Projection): Sim {
  const scene = new Scene()
  const destroyers = new Set<() => void>()
  return {
    projection,
    scene,
    onAfterUpdate: (fn) => scene.onAfterUpdate(fn),
    onRemove: (fn) => scene.onRemove(fn),
    onDestroy: (fn) => {
      destroyers.add(fn)
      return () => destroyers.delete(fn)
    },
    add: (e) => scene.add(e),
    run(seconds) {
      for (let t = 0; t < seconds - 1e-9; t += dt) scene.step(dt)
    },
    destroy() {
      for (const fn of [...destroyers]) fn()
    },
  }
}

const worlds: Box2DWorld[] = []
async function physicsFor(game: PhysicsGame, gravity?: readonly [number, number]): Promise<Box2DWorld> {
  const physics = await box2d(game, gravity ? { factory, gravity } : { factory })
  worlds.push(physics)
  return physics
}

afterEach(() => {
  for (const w of worlds.splice(0)) w.destroy()
  vi.restoreAllMocks()
})

/** Whether a world point is inside any of the entity's Box2D shapes. */
function box2dContains(physics: Box2DWorld, entity: Entity, p: XY): boolean {
  const m = physics.module
  const id = physics.bodyOf(entity)!.id!
  const shapes = m.b2Body_GetShapes(id, m.b2Body_GetShapeCount(id)) as Parameters<Box2DModule['b2Shape_TestPoint']>[0][]
  const v = new m.b2Vec2(p.x, p.y)
  const hit = shapes.some((s) => m.b2Shape_TestPoint(s, v))
  v.delete()
  return hit
}

function shapeCount(physics: Box2DWorld, entity: Entity): number {
  return physics.module.b2Body_GetShapeCount(physics.bodyOf(entity)!.id!)
}

function heapInUse(physics: Box2DWorld): number {
  return (physics.module as unknown as { GetMemoryStats(): { uordblks: number } }).GetMemoryStats().uordblks
}

describe('physics.body(): shapes from colliders', () => {
  const cases: { name: string; collider: Collider; inside: XY[]; outside: XY[] }[] = [
    { name: 'box', collider: { box: [2, 1] }, inside: [{ x: 0.9, y: 0.4 }], outside: [{ x: 1.1, y: 0 }, { x: 0, y: 0.6 }] },
    { name: 'offset box', collider: { box: [1, 1], offset: [2, 0] }, inside: [{ x: 2.4, y: 0.4 }], outside: [{ x: 0, y: 0 }] },
    { name: 'circle', collider: { circle: 1 }, inside: [{ x: 0.7, y: 0.7 }], outside: [{ x: 0.8, y: 0.8 }] },
    { name: 'offset circle', collider: { circle: 0.5, offset: [0, 3] }, inside: [{ x: 0, y: 3.4 }], outside: [{ x: 0, y: 0 }] },
    { name: 'poly', collider: { poly: [[0, 0], [2, 0], [0, 2]] }, inside: [{ x: 0.5, y: 0.5 }], outside: [{ x: 1.2, y: 1.2 }] },
    { name: 'offset poly', collider: { poly: [[0, 0], [1, 0], [0, 1]], offset: [-3, 0] }, inside: [{ x: -2.8, y: 0.2 }], outside: [{ x: 0.2, y: 0.2 }] },
    { name: 'ellipse', collider: { ellipse: [2, 0.5] }, inside: [{ x: 1.8, y: 0 }, { x: 0, y: 0.4 }], outside: [{ x: 0, y: 0.8 }, { x: 2.3, y: 0 }] },
  ]
  for (const c of cases) {
    it(`builds a ${c.name}`, async () => {
      const game = sim(topDown())
      const physics = await physicsFor(game)
      const e = game.add({ pos: [0, 0], collider: c.collider, behaviors: [physics.body({ type: 'static' })] })
      expect(shapeCount(physics, e)).toBe(1)
      for (const p of c.inside) expect(box2dContains(physics, e, p), `inside ${p.x}, ${p.y}`).toBe(true)
      for (const p of c.outside) expect(box2dContains(physics, e, p), `outside ${p.x}, ${p.y}`).toBe(false)
    })
  }

  it('builds a line as a segment that stops a falling body', async () => {
    const game = sim(sideScroller({ gravity: 10 }))
    const physics = await physicsFor(game)
    game.add({ pos: [0, 0], collider: { line: [[-5, 0], [5, 0]] }, behaviors: [physics.body({ type: 'static' })] })
    const ball = game.add({ pos: [0, 3], collider: { circle: 0.5 }, behaviors: [physics.body()] })
    game.run(3)
    expect(ball.pos.y).toBeCloseTo(0.5, 1)
  })

  it('takes polygons up to 8 points and names the limit past that', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const ring = (n: number) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 2 * Math.PI), Math.sin((i / n) * 2 * Math.PI)] as const)
    expect(() => game.add({ collider: { poly: ring(8) }, behaviors: [physics.body()] })).not.toThrow()
    expect(() => game.add({ collider: { poly: ring(9) }, behaviors: [physics.body()] })).toThrow(/at most 8 points.*got 9/)
  })

  it('rejects a concave poly with iio\'s own error', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const concave: Collider = { poly: [[0, 0], [2, 0], [1, 0.5], [2, 2], [0, 2]] }
    expect(() => game.add({ collider: concave, behaviors: [physics.body()] })).toThrow(/convex/)
  })

  it('makes a shapeless body for an entity with no collider', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const e = game.add({ behaviors: [physics.body()] })
    expect(physics.bodyOf(e)).not.toBeNull()
    expect(shapeCount(physics, e)).toBe(0)
  })

  it('sets the body options', async () => {
    const game = sim(sideScroller({ gravity: 10 }))
    const physics = await physicsFor(game)
    const floaty = game.add({ pos: [0, 0], collider: { box: [1, 1] }, behaviors: [physics.body({ gravityScale: 0 })] })
    const off = game.add({ pos: [5, 0], collider: { box: [1, 1] }, behaviors: [physics.body({ enabled: false })] })
    const damped = game.add({ pos: [10, 0], collider: { box: [1, 1] }, behaviors: [physics.body({ gravityScale: 0, linearDamping: 5 })] })
    physics.bodyOf(damped)!.velocity = [10, 0]
    const fixed = game.add({ pos: [20, 0], rotation: 0.3, collider: { box: [1, 1] }, behaviors: [physics.body({ gravityScale: 0, fixedRotation: true })] })
    physics.bodyOf(fixed)!.applyTorque(100)
    game.run(1)
    expect(floaty.pos.y).toBe(0)
    expect(off.pos.y).toBe(0)
    expect(physics.bodyOf(off)!.enabled).toBe(false)
    expect(damped.vel.x).toBeLessThan(0.1)
    expect(fixed.rotation).toBe(0.3)
    const m = physics.module
    const id = physics.bodyOf(floaty)!.id!
    expect(m.b2Body_IsBullet(physics.bodyOf(game.add({ collider: { circle: 0.1 }, behaviors: [physics.body({ bullet: true })] }))!.id!)).toBe(true)
    expect(m.b2Body_GetType(id)).toBe(m.b2BodyType.b2_dynamicBody)
  })

  it('makes sensors that do not collide', async () => {
    const game = sim(sideScroller({ gravity: 10 }))
    const physics = await physicsFor(game)
    game.add({ pos: [0, 0], collider: { box: [10, 1] }, behaviors: [physics.body({ type: 'static', sensor: true })] })
    const crate = game.add({ pos: [0, 2], collider: { box: [1, 1] }, behaviors: [physics.body()] })
    game.run(1)
    expect(crate.pos.y).toBeLessThan(-1)
  })

  it('throws for a body type it does not know, and for one behaviour on two entities', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    expect(() => physics.body({ type: 'floating' as 'static' })).toThrow(/dynamic, kinematic or static/)
    const shared = physics.body()
    game.add({ behaviors: [shared] })
    expect(() => game.add({ behaviors: [shared] })).toThrow(/its own physics.body/)
  })
})

describe('stepping and syncing', () => {
  it('drops a crate onto the ground under gravity, where it comes to rest', async () => {
    const game = sim(sideScroller({ gravity: 20 }))
    const physics = await physicsFor(game)
    expect(physics.gravity).toEqual({ x: 0, y: -20 })
    game.add({ pos: [0, -0.5], collider: { box: [20, 1] }, behaviors: [physics.body({ type: 'static' })] })
    const crate = game.add({ pos: [0, 5], collider: { box: [1, 1] }, behaviors: [physics.body()] })
    expect(crate.integrate).toBe(false)
    game.scene.step(dt)
    expect(crate.pos.y).toBeLessThan(5)
    expect(crate.vel.y).toBeLessThan(0)
    game.run(4)
    expect(crate.pos.y).toBeCloseTo(0.5, 2)
    expect(Math.abs(crate.vel.y)).toBeLessThan(0.01)
    expect(physics.bodyOf(crate)!.awake).toBe(false)
  })

  it('moves positions after savePrev, so drawing interpolates', async () => {
    const game = sim(sideScroller({ gravity: 10 }))
    const physics = await physicsFor(game)
    const crate = game.add({ pos: [0, 5], collider: { box: [1, 1] }, behaviors: [physics.body()] })
    game.run(0.5)
    expect(crate.drawPos(0).y).toBeGreaterThan(crate.drawPos(1).y)
  })

  for (const [name, projection] of [
    ['a y-up side-scroller', sideScroller({ gravity: 0 })],
    ['a y-down top-down view', topDown()],
  ] as const) {
    it(`turns rotation the same way as Box2D in ${name}`, async () => {
      const game = sim(projection)
      const physics = await physicsFor(game, [0, 0])
      const bar = game.add({ pos: [0, 0], collider: { box: [2, 0.2] }, behaviors: [physics.body()] })
      physics.bodyOf(bar)!.angularVelocity = 1
      game.run(0.5)
      // Positive angular velocity turns +x towards +y, in iio's rotation and in Box2D's angle.
      expect(bar.rotation).toBeCloseTo(0.5, 3)
      const m = physics.module
      const q = m.b2Body_GetRotation(physics.bodyOf(bar)!.id!)
      expect(Math.atan2(q.s, q.c)).toBeCloseTo(bar.rotation, 6)
      q.delete()
      // The collider's +x end moved towards +y, matching the Box2D body's own point.
      const shape = resolveCollider(bar.collider!, bar.worldPos(), bar.rotation)
      const tip = shape.kind === 'poly' ? shape.points[1]! : { x: 0, y: 0 }
      expect(tip.y).toBeGreaterThan(0)
      const local = new m.b2Vec2(1, -0.1)
      const world = m.b2Body_GetWorldPoint(physics.bodyOf(bar)!.id!, local)
      expect(tip.x).toBeCloseTo(world.x, 5)
      expect(tip.y).toBeCloseTo(world.y, 5)
      local.delete()
      world.delete()
    })
  }

  it('keeps rotation continuous as the angle passes ±π', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const wheel = game.add({ collider: { circle: 1 }, behaviors: [physics.body()] })
    physics.bodyOf(wheel)!.angularVelocity = 2
    let prev = wheel.rotation
    for (let i = 0; i < 300; i++) {
      game.scene.step(dt)
      expect(wheel.rotation - prev).toBeCloseTo(2 * dt, 4)
      prev = wheel.rotation
    }
    expect(wheel.rotation).toBeCloseTo(10, 2)
  })

  it('passes on what game code changes: pos teleports, vel and spin set the body moving', async () => {
    const game = sim(sideScroller({ gravity: 0 }))
    const physics = await physicsFor(game)
    const e = game.add({ pos: [0, 0], collider: { box: [1, 1] }, behaviors: [physics.body()] })
    game.scene.step(dt)
    e.pos.x = 10
    e.rotation = 1
    game.scene.step(dt)
    expect(e.pos.x).toBeCloseTo(10, 5)
    expect(e.rotation).toBeCloseTo(1, 5)
    e.vel.x = 3
    e.spin = 2
    game.run(1)
    expect(e.pos.x).toBeCloseTo(13, 2)
    expect(e.rotation).toBeCloseTo(3, 2)
    expect(physics.bodyOf(e)!.velocity.x).toBeCloseTo(3, 5)
  })

  it('applies forces, impulses and torque, and moves bodies with setTransform', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const e = game.add({ collider: { box: [1, 1] }, behaviors: [physics.body({ density: 1 })] })
    const body = physics.bodyOf(e)!
    body.applyImpulse([2, 0])
    expect(e.vel.x).toBeCloseTo(2, 5)
    body.applyForce({ x: 0, y: 60 })
    body.applyTorque(5)
    game.scene.step(dt)
    expect(e.vel.y).toBeCloseTo(1, 5)
    expect(e.spin).toBeGreaterThan(0)
    body.setTransform([5, 5], Math.PI / 2)
    expect([e.pos.x, e.pos.y, e.rotation]).toEqual([5, 5, Math.PI / 2])
    body.velocity = [0, 0]
    body.angularVelocity = 0
    game.scene.step(dt)
    expect(e.pos.x).toBeCloseTo(5, 5)
    expect(e.rotation).toBeCloseTo(Math.PI / 2, 5)
    body.type = 'static'
    expect(physics.module.b2Body_GetType(body.id!)).toBe(physics.module.b2BodyType.b2_staticBody)
  })
})

describe('handle edge cases', () => {
  it('keeps rotation when a static body turned by game code becomes dynamic', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const e = game.add({ collider: { box: [2, 1] }, behaviors: [physics.body({ type: 'static' })] })
    game.scene.step(dt)
    e.rotation = 1
    game.scene.step(dt)
    physics.bodyOf(e)!.type = 'dynamic'
    game.run(0.5)
    expect(e.rotation).toBeCloseTo(1, 5)
  })

  it('leaves the entity alone when a freed handle is changed', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const e = game.add({ pos: [1, 2], collider: { box: [1, 1] }, behaviors: [physics.body()] })
    const body = physics.bodyOf(e)!
    e.remove()
    game.scene.step(dt)
    const before = [e.pos.x, e.pos.y, e.rotation, e.vel.x, e.vel.y, e.spin]
    body.velocity = [4, 5]
    body.angularVelocity = 6
    body.setTransform([7, 8], 9)
    expect([e.pos.x, e.pos.y, e.rotation, e.vel.x, e.vel.y, e.spin]).toEqual(before)
  })
})

describe('kinematic and static bodies', () => {
  it('moves a kinematic body by vel and spin, pushing dynamic bodies, unmoved by gravity', async () => {
    const game = sim(sideScroller({ gravity: 10 }))
    const physics = await physicsFor(game)
    const pusher = game.add({ pos: [0, 0], collider: { box: [1, 4] }, behaviors: [physics.body({ type: 'kinematic' })] })
    pusher.vel.x = 2
    pusher.spin = 0
    const crate = game.add({ pos: [2, 0], collider: { box: [1, 1] }, behaviors: [physics.body({ gravityScale: 0 })] })
    game.run(1)
    expect(pusher.pos.x).toBeCloseTo(2, 3)
    expect(pusher.pos.y).toBe(0)
    expect(crate.pos.x).toBeGreaterThan(2.5)
    pusher.vel.x = 0
    pusher.spin = 1
    game.run(1)
    expect(pusher.rotation).toBeCloseTo(1, 3)
  })

  it('moves a static body when game code moves its entity or its parent', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const parent = game.add({ pos: [0, 0] })
    const wall = parent.add({ pos: [1, 0], collider: { box: [1, 1] }, behaviors: [physics.body({ type: 'static' })] })
    expect(box2dContains(physics, wall, { x: 1, y: 0 })).toBe(true)
    wall.pos.x = 4
    game.scene.step(dt)
    expect(box2dContains(physics, wall, { x: 4, y: 0 })).toBe(true)
    expect(box2dContains(physics, wall, { x: 1, y: 0 })).toBe(false)
    parent.pos.y = 10
    game.scene.step(dt)
    expect(box2dContains(physics, wall, { x: 4, y: 10 })).toBe(true)
    expect(wall.pos.x).toBe(4)
  })
})

describe('nested bodies and world positions', () => {
  it('places bodies in a tilemap at a non-zero origin at their world positions', async () => {
    const game = sim(sideScroller({ gravity: 10 }))
    const physics = await physicsFor(game)
    const map = game.add(tilemap({ rows: ['..', 'c.'], tiles: { c: {} }, origin: [10, 20], yUp: true }))
    const tile = map.children[0]!
    tile.collider = { box: [1, 1] }
    tile.addBehavior(physics.body({ gravityScale: 0 }))
    expect(box2dContains(physics, tile, tile.worldPos())).toBe(true)
    expect(tile.worldPos().x).toBe(10.5)
    physics.bodyOf(tile)!.velocity = [1, 0]
    game.run(1)
    expect(tile.pos.x).toBeCloseTo(1.5, 3)
    expect(tile.worldPos().x).toBeCloseTo(11.5, 3)
  })

  it('keeps a body where Box2D puts it when its plain parent moves', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const parent = game.add({ pos: [0, 0] })
    const child = parent.add({ pos: [1, 0], collider: { box: [1, 1] }, behaviors: [physics.body()] })
    game.scene.step(dt)
    parent.pos.x = 5
    game.scene.step(dt)
    expect(child.worldPos().x).toBeCloseTo(1, 5)
    expect(child.pos.x).toBeCloseTo(-4, 5)
  })

  it('writes parents before children, whatever order they were attached in', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const grandparent = new Entity({ pos: [0, 0], collider: { box: [1, 1] } })
    const parent = grandparent.add({ pos: [3, 0], collider: { box: [1, 1] } })
    const child = parent.add({ pos: [3, 0], collider: { box: [1, 1] } })
    child.addBehavior(physics.body())
    parent.addBehavior(physics.body())
    grandparent.addBehavior(physics.body())
    game.add(grandparent)
    physics.bodyOf(grandparent)!.velocity = [1, 0]
    physics.bodyOf(parent)!.velocity = [0, 2]
    physics.bodyOf(child)!.velocity = [-1, 1]
    game.run(1)
    const m = physics.module
    for (const e of [grandparent, parent, child]) {
      const p = m.b2Body_GetPosition(physics.bodyOf(e)!.id!)
      expect(e.worldPos().x).toBeCloseTo(p.x, 5)
      expect(e.worldPos().y).toBeCloseTo(p.y, 5)
      p.delete()
    }
    expect(child.worldPos().x).toBeCloseTo(5, 3)
    expect(child.worldPos().y).toBeCloseTo(1, 3)
  })

  it('moves a static child body with its moving parent body in the same step', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const parent = game.add({ pos: [0, 0], collider: { box: [1, 1] }, behaviors: [physics.body()] })
    const child = parent.add({ pos: [3, 0], collider: { box: [1, 1] }, behaviors: [physics.body({ type: 'static' })] })
    physics.bodyOf(parent)!.velocity = [6, 0]
    const m = physics.module
    for (let i = 0; i < 10; i++) {
      game.scene.step(dt)
      const p = m.b2Body_GetPosition(physics.bodyOf(child)!.id!)
      expect(p.x).toBeCloseTo(child.worldPos().x, 5)
      p.delete()
    }
    expect(child.worldPos().x).toBeCloseTo(4, 3)
  })

  it('waits for an entity to join the scene before creating its body', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const e = new Entity({ pos: [2, 3], collider: { box: [1, 1] }, behaviors: [physics.body()] })
    expect(physics.bodyOf(e)).toBeNull()
    game.add(e)
    expect(box2dContains(physics, e, { x: 2, y: 3 })).toBe(true)
  })
})

describe('physics.solids()', () => {
  it('merges a row of tiles into one loop, and splits shapes that only touch at a corner', () => {
    const row = Array.from({ length: 5 }, (_, i) => ({ minX: i, minY: 0, maxX: i + 1, maxY: 1 }))
    expect(outline(row)).toEqual([[[0, 0], [5, 0], [5, 1], [0, 1]]])
    const diagonal = outline([
      { minX: 0, minY: 0, maxX: 1, maxY: 1 },
      { minX: 1, minY: 1, maxX: 2, maxY: 2 },
    ])
    expect(diagonal).toHaveLength(2)
    for (const loop of diagonal) expect(loop).toHaveLength(4)
  })

  it('outlines holes, going the other way round', () => {
    const ring = []
    for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) if (x !== 1 || y !== 1) ring.push({ minX: x, minY: y, maxX: x + 1, maxY: y + 1 })
    const loops = outline(ring)
    expect(loops).toHaveLength(2)
    const area = (l: readonly (readonly [number, number])[]) =>
      l.reduce((a, [x, y], i) => a + x * l[(i + 1) % l.length]![1] - l[(i + 1) % l.length]![0] * y, 0) / 2
    expect(loops.map(area).sort()).toEqual([-1, 9])
  })

  it('lets a body slide along a row of tiles without snagging on the seams', async () => {
    const game = sim(sideScroller({ gravity: 20 }))
    const physics = await physicsFor(game)
    const rows = ['#'.repeat(40)]
    game.add(tilemap({ rows, tiles: { '#': { solid: true } }, origin: [0.25, -1], yUp: true }))
    physics.solids('solid', { friction: 0 })
    const crate = game.add({ pos: [1, 0.5], collider: { box: [1, 1] }, behaviors: [physics.body({ friction: 0, fixedRotation: true })] })
    game.run(0.5)
    crate.vel.x = 8
    let minVx = Infinity
    let maxDy = 0
    const y0 = crate.pos.y
    for (let i = 0; i < 240; i++) {
      game.scene.step(dt)
      minVx = Math.min(minVx, crate.vel.x)
      maxDy = Math.max(maxDy, Math.abs(crate.pos.y - y0))
    }
    expect(minVx).toBeGreaterThan(7.99)
    expect(maxDy).toBeLessThan(0.01)
    expect(crate.pos.x).toBeGreaterThan(30)
  })

  it('stops a falling body on tiles, makes other colliders shapes of their own, and can be removed', async () => {
    const game = sim(sideScroller({ gravity: 20 }))
    const physics = await physicsFor(game)
    game.add(tilemap({ rows: ['####'], tiles: { '#': { solid: true } }, yUp: true }))
    game.add({ pos: [10, 0], collider: { circle: 1 }, tags: ['solid'] })
    const remove = physics.solids('solid')
    const crate = game.add({ pos: [1.5, 3], collider: { box: [1, 1] }, behaviors: [physics.body()] })
    const ball = game.add({ pos: [10, 4], collider: { circle: 0.5 }, behaviors: [physics.body()] })
    game.run(2)
    expect(crate.pos.y).toBeCloseTo(1.5, 1)
    expect(ball.pos.y).toBeGreaterThan(1.4)
    remove()
    remove()
    game.run(1)
    expect(crate.pos.y).toBeLessThan(0)
  })
})

describe('iio collision rules and bodies', () => {
  it('leaves bodies out of collision rules, even block ones, and warns once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const hits: Entity[] = []
    game.scene.collide('crate', 'wall', (a) => hits.push(a), { response: 'block' })
    game.add({ pos: [0.5, 0], collider: { box: [1, 1] }, tags: ['wall'] })
    const crate = game.add({ pos: [0, 0], collider: { box: [1, 1] }, tags: ['crate'], behaviors: [physics.body({ sensor: true })] })
    game.run(0.2)
    expect(hits).toEqual([])
    expect(crate.pos.x).toBe(0)
    expect(crate.contacts).toEqual([])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]![0])).toMatch(/collision rule/)
  })

  it('gives the entity back to collision rules, with its own collider, when the body goes', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const collider: Collider = { box: [2, 2] }
    const behavior = physics.body()
    const e = game.add({ pos: [0, 0], rotation: Math.PI / 4, collider, behaviors: [behavior] })
    expect(game.scene.collisions.isIgnored(e)).toBe(true)
    expect(e.collider).not.toBe(collider)
    e.removeBehavior(behavior)
    game.scene.step(dt)
    expect(physics.bodyOf(e)).toBeNull()
    expect(e.collider).toBe(collider)
    expect(e.integrate).toBe(true)
    expect(game.scene.collisions.isIgnored(e)).toBe(false)
    // The upright box again: its corner is inside, though the turned body's was not.
    expect(e.contains({ x: 0.95, y: 0.95 })).toBe(true)
  })
})

describe('keeping iio hit tests in step with the body', () => {
  for (const fixedRotation of [false, true]) {
    for (const angle of [Math.PI / 4, Math.PI / 2]) {
      it(`agrees on a rotated box and an offset circle at ${Math.round((angle * 180) / Math.PI)}°${fixedRotation ? ' with fixedRotation' : ''}`, async () => {
        const game = sim(topDown())
        const physics = await physicsFor(game)
        const box = game.add({ pos: [0, 0], rotation: angle, collider: { box: [2, 1] }, behaviors: [physics.body({ fixedRotation })] })
        const ring = game.add({ pos: [10, 0], rotation: angle, collider: { circle: 0.5, offset: [2, 0] }, behaviors: [physics.body({ fixedRotation })] })
        game.scene.step(dt)
        const probes: XY[] = []
        for (const [x, y] of [[0.95, 0.45], [0.95, -0.45], [-0.95, 0.45], [1.05, 0], [0, 0.55], [0.6, 0.6]] as const) {
          const c = Math.cos(angle)
          const s = Math.sin(angle)
          probes.push({ x: x * c - y * s, y: x * s + y * c })
          probes.push({ x, y })
        }
        for (const p of probes) expect(box.contains(p), `box at ${p.x}, ${p.y}`).toBe(box2dContains(physics, box, p))
        const c = Math.cos(angle)
        const s = Math.sin(angle)
        for (const r of [0.4, 0.6]) {
          for (const side of [1, -1]) {
            const p = { x: 10 + 2 * c + side * r * c, y: 2 * s + side * r * s }
            expect(ring.contains(p), `ring at ${p.x}, ${p.y}`).toBe(box2dContains(physics, ring, p))
            expect(ring.contains(p)).toBe(r < 0.5)
          }
        }
        // Where an unturned offset would put the circle is outside both.
        expect(ring.contains({ x: 12, y: 0 })).toBe(false)
      })
    }
  }

  it('follows a new collider from the next step, and a null one', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const e = game.add({ pos: [0, 0], collider: { circle: 1 }, behaviors: [physics.body()] })
    const p = { x: 0.5, y: 0 }
    expect(box2dContains(physics, e, p)).toBe(true)
    const small: Collider = { circle: 0.1 }
    e.collider = small
    game.scene.step(dt)
    expect(e.contains(p)).toBe(false)
    expect(box2dContains(physics, e, p)).toBe(false)
    expect(box2dContains(physics, e, { x: 0.05, y: 0 })).toBe(true)
    e.collider = { box: [4, 4] }
    game.scene.step(dt)
    expect(e.collider).toEqual({ poly: [[-2, -2], [2, -2], [2, 2], [-2, 2]] })
    expect(box2dContains(physics, e, { x: 1.9, y: 1.9 })).toBe(true)
    e.collider = null
    game.scene.step(dt)
    expect(shapeCount(physics, e)).toBe(0)
    physics.destroy()
    expect(e.collider).toBeNull()
  })
})

describe('freeing bodies', () => {
  it('destroys a body when its entity is removed, children included', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const parent = game.add({ collider: { box: [1, 1] }, behaviors: [physics.body()] })
    const child = parent.add({ pos: [3, 0], collider: { box: [1, 1] }, behaviors: [physics.body()] })
    const ids = [physics.bodyOf(parent)!.id!, physics.bodyOf(child)!.id!]
    const handle = physics.bodyOf(child)!
    parent.remove()
    game.scene.step(dt)
    for (const id of ids) expect(physics.module.b2Body_IsValid(id)).toBe(false)
    expect(physics.bodyOf(parent)).toBeNull()
    expect(physics.bodyOf(child)).toBeNull()
    expect(handle.valid).toBe(false)
    expect(handle.velocity).toEqual({ x: 0, y: 0 })
    handle.applyImpulse([1, 1])
    expect(physics.entities()).toEqual([])
  })

  it('frees the world when the game is destroyed, giving colliders back', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const collider: Collider = { box: [1, 1] }
    const e = game.add({ collider, behaviors: [physics.body()] })
    const { module, worldId } = physics
    game.destroy()
    expect(physics.destroyed).toBe(true)
    expect(module.b2World_IsValid(worldId)).toBe(false)
    expect(e.collider).toBe(collider)
    expect(game.scene.collisions.isIgnored(e)).toBe(false)
    expect(() => physics.body()).not.toThrow()
    expect(() => game.add({ behaviors: [physics.body()] })).toThrow(/destroyed/)
    game.scene.step(dt)
  })

  it('maps body ids back to entities', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const e = game.add({ collider: { box: [1, 1] }, behaviors: [physics.body()] })
    expect(physics.entityOf(physics.bodyOf(e)!.id!)).toBe(e)
    expect(physics.entities()).toEqual([e])
  })

  it('keeps the wasm heap flat while thousands of bodies come and go', async () => {
    const game = sim(sideScroller({ gravity: 10 }))
    const physics = await physicsFor(game)
    physics.solids('none')
    game.add({ pos: [0, -1], collider: { box: [100, 1] }, behaviors: [physics.body({ type: 'static' })] })
    const colliders: Collider[] = [{ box: [1, 1] }, { circle: 0.5 }, { ellipse: [0.5, 0.3] }, { poly: [[0, 0], [1, 0], [0, 1]] }, { line: [[0, 0], [1, 0]] }]
    const round = () => {
      const made: Entity[] = []
      for (let i = 0; i < 1000; i++) {
        const e = game.add({ pos: [(i % 50) * 2 - 50, 1 + Math.floor(i / 50)], collider: colliders[i % colliders.length]!, behaviors: [physics.body()] })
        const body = physics.bodyOf(e)!
        body.applyImpulse([0.1, 0])
        void body.velocity
        made.push(e)
      }
      game.run(0.25)
      for (const e of made) e.remove()
      game.scene.step(dt)
    }
    round()
    const before = heapInUse(physics)
    for (let i = 0; i < 3; i++) round()
    expect(heapInUse(physics) - before).toBeLessThanOrEqual(0)
  })
})
