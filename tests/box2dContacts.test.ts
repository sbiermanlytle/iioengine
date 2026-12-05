import { describe, expect, it } from 'vitest'
import { box2d, type Contact } from '../src/box2d'
import { Entity, resolveCollider, Scene, sideScroller, tilemap, topDown } from '../src'
import { dt, factory, heapInUse, physicsFor, sim } from './box2dSim'

describe('contacts', () => {
  it('reports a body landing, in the rule\'s order, with the point and the normal between them', async () => {
    const game = sim(sideScroller({ gravity: 20 }))
    const physics = await physicsFor(game)
    game.add({ pos: [0, -0.5], collider: { box: [20, 1] }, tags: ['ground'], behaviors: [physics.body({ type: 'static' })] })
    const crate = game.add({ pos: [0, 3], collider: { box: [1, 1] }, tags: ['crate'], behaviors: [physics.body()] })
    const forward: [Entity, Entity, Contact][] = []
    const backward: Contact[] = []
    physics.onContact('crate', 'ground', (a, b, c) => forward.push([a, b, c]))
    physics.onContact('ground', 'crate', (_a, _b, c) => backward.push(c))
    game.run(2)
    expect(forward).toHaveLength(1)
    const [a, b, contact] = forward[0]!
    expect(a).toBe(crate)
    expect(b.has('ground')).toBe(true)
    expect(contact.normal.x).toBeCloseTo(0, 5)
    expect(contact.normal.y).toBeCloseTo(-1, 5)
    expect(contact.point.y).toBeCloseTo(0, 1)
    expect(Math.abs(contact.point.x)).toBeLessThan(0.6)
    expect(contact.points.length).toBeGreaterThanOrEqual(1)
    expect(backward[0]!.normal.y).toBeCloseTo(1, 5)
  })

  it('names the tile a body lands on in ground from solids()', async () => {
    const game = sim(sideScroller({ gravity: 20 }))
    const physics = await physicsFor(game)
    const map = game.add(tilemap({ rows: ['##^##'], tiles: { '#': { solid: true }, '^': { solid: true, tags: ['spikes'] } }, yUp: true }))
    physics.solids('solid')
    const crate = game.add({ pos: [2.5, 4], collider: { box: [0.8, 0.8] }, tags: ['crate'], behaviors: [physics.body()] })
    const hits: Entity[] = []
    physics.onContact('crate', 'spikes', (c, spikes) => {
      hits.push(spikes)
      c.remove()
    })
    game.run(2)
    expect(hits).toEqual([map.children[2]])
    expect(crate.removed).toBe(true)
    expect(physics.bodyOf(crate)).toBeNull()
  })

  it('reports contacts ending, and stops when the rule is removed', async () => {
    const game = sim(sideScroller({ gravity: 20 }))
    const physics = await physicsFor(game)
    game.add({ pos: [0, -0.5], collider: { box: [20, 1] }, tags: ['ground'], behaviors: [physics.body({ type: 'static' })] })
    const ball = game.add({ pos: [0, 0.5], collider: { circle: 0.5 }, tags: ['ball'], behaviors: [physics.body()] })
    const ends: Entity[][] = []
    physics.onContactEnd('ground', 'ball', (g, b) => ends.push([g, b]))
    let begins = 0
    const stop = physics.onContact('ball', 'ground', () => begins++)
    game.run(0.2)
    expect(begins).toBe(1)
    physics.bodyOf(ball)!.velocity = [0, 10]
    game.run(0.2)
    expect(ends).toHaveLength(1)
    expect(ends[0]![1]).toBe(ball)
    stop()
    game.run(2)
    expect(begins).toBe(1)
  })

  it('reports sensors being entered and left, sensor first', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const zone = game.add({ pos: [5, 0], collider: { box: [2, 2] }, tags: ['zone'], behaviors: [physics.body({ type: 'static', sensor: true })] })
    const ship = game.add({ pos: [0, 0], collider: { circle: 0.4 }, tags: ['ship'], behaviors: [physics.body()] })
    const log: string[] = []
    physics.onSensor('zone', 'ship', (s, v) => log.push(`in ${s === zone} ${v === ship}`))
    physics.onSensorEnd('zone', 'ship', (s, v) => log.push(`out ${s === zone} ${v === ship}`))
    physics.onSensor('ship', 'zone', () => log.push('wrong way round'))
    physics.bodyOf(ship)!.velocity = [5, 0]
    game.run(2.5)
    expect(log).toEqual(['in true true', 'out true true'])
    expect(ship.pos.x).toBeGreaterThan(9)
  })

  it('reports each tile a body slides onto in merged ground, and each it leaves', async () => {
    const game = sim(sideScroller({ gravity: 20 }))
    const physics = await physicsFor(game)
    const map = game.add(tilemap({ rows: ['##^##'], tiles: { '#': { solid: true }, '^': { solid: true, tags: ['spikes'] } }, yUp: true }))
    physics.solids('solid')
    const body = game.add({ pos: [0.5, 1.4], collider: { box: [0.8, 0.8] }, tags: ['body'], behaviors: [physics.body({ friction: 0, fixedRotation: true })] })
    const log: string[] = []
    physics.onContact('body', 'spikes', () => log.push('spikes'))
    physics.onContactEnd('body', 'spikes', () => log.push('off spikes'))
    const tiles: Entity[] = []
    physics.onContact('body', 'solid', (_b, tile) => tiles.push(tile))
    game.run(0.5)
    expect(log).toEqual([])
    expect(tiles).toEqual([map.children[0]])
    body.vel.x = 3
    game.run(1.2)
    expect(body.pos.x).toBeGreaterThan(3.5)
    expect(log).toEqual(['spikes', 'off spikes'])
    // Each tile is reported once, as the body first reaches it, though Box2D sees one merged run.
    expect(tiles).toEqual(map.children)
  })

  it('reports a tile under the middle of a wide body, between its contact points', async () => {
    const game = sim(sideScroller({ gravity: 20 }))
    const physics = await physicsFor(game)
    const map = game.add(tilemap({ rows: ['##^##'], tiles: { '#': { solid: true }, '^': { solid: true, tags: ['spikes'] } }, yUp: true }))
    physics.solids('solid')
    const tiles: Entity[] = []
    let spikes = 0
    physics.onContact('body', 'solid', (_b, tile) => tiles.push(tile))
    physics.onContact('body', 'spikes', () => spikes++)
    game.add({ pos: [2.5, 1.3], collider: { box: [2.8, 0.5] }, tags: ['body'], behaviors: [physics.body({ fixedRotation: true })] })
    game.run(0.5)
    expect(spikes).toBe(1)
    expect(new Set(tiles)).toEqual(new Set(map.children.slice(1, 4)))
  })

  it('follows a body already resting on merged ground when a rule is added later', async () => {
    const game = sim(sideScroller({ gravity: 20 }))
    const physics = await physicsFor(game)
    game.add(tilemap({ rows: ['##^##'], tiles: { '#': { solid: true }, '^': { solid: true, tags: ['spikes'] } }, yUp: true }))
    physics.solids('solid')
    const body = game.add({ pos: [0.5, 1.4], collider: { box: [0.8, 0.8] }, tags: ['body'], behaviors: [physics.body({ friction: 0, fixedRotation: true })] })
    game.run(0.5)
    const log: string[] = []
    physics.onContact('body', 'solid', () => log.push('solid'))
    physics.onContact('body', 'spikes', () => log.push('spikes'))
    game.run(0.1)
    // Already on the first tile when the rules came: that is not a new contact.
    expect(log).toEqual([])
    body.vel.x = 3
    game.run(0.8)
    expect(body.pos.x).toBeGreaterThan(2.5)
    expect(log).toContain('spikes')
  })

  it('names a separate ground shape only when it is touched, not tiles near it', async () => {
    const game = sim(sideScroller({ gravity: 20 }))
    const physics = await physicsFor(game)
    game.add(tilemap({ rows: ['#####'], tiles: { '#': { solid: true } }, yUp: true }))
    // A round spike above the floor. Its bounding box reaches down to the floor where a small ball
    // lands beside it, but the two never touch.
    const spike = game.add({ pos: [2.5, 2.2], collider: { circle: 1.2 }, tags: ['solid', 'spikes'] })
    physics.solids('solid')
    const hits: Entity[] = []
    physics.onContact('body', 'spikes', (_b, s) => hits.push(s))
    const ball = game.add({ pos: [1.4, 1.2], collider: { circle: 0.2 }, tags: ['body'], behaviors: [physics.body({ fixedRotation: true })] })
    game.run(1)
    expect(Math.hypot(ball.pos.x - 2.5, ball.pos.y - 2.2)).toBeGreaterThan(1.4)
    expect(hits).toEqual([])
    // Dropped onto it, it is reported.
    physics.bodyOf(ball)!.setTransform([2.5, 4])
    game.run(0.5)
    expect(hits).toEqual([spike])
  })

  it('runs every handler even when one throws, then rethrows', async () => {
    const game = sim(sideScroller({ gravity: 20 }))
    const physics = await physicsFor(game)
    game.add({ pos: [0, -0.5], collider: { box: [20, 1] }, tags: ['ground'], behaviors: [physics.body({ type: 'static' })] })
    game.add({ pos: [0, 0.6], collider: { box: [1, 1] }, tags: ['crate'], behaviors: [physics.body()] })
    let second = 0
    physics.onContact('crate', 'ground', () => {
      throw new Error('boom')
    })
    physics.onContact('crate', 'ground', () => second++)
    expect(() => game.run(0.5)).toThrow('boom')
    expect(second).toBe(1)
  })
})

describe('joints', () => {
  it('swings a pendulum on a revolute joint to the world, keeping its length', async () => {
    const game = sim(sideScroller({ gravity: 10 }))
    const physics = await physicsFor(game)
    const bob = game.add({ pos: [3, 0], collider: { circle: 0.2 }, behaviors: [physics.body()] })
    const joint = physics.joint.revolute(null, bob, { at: [0, 0] })
    expect(joint.kind).toBe('revolute')
    expect(joint.a).toBeNull()
    for (let i = 0; i < 60; i++) {
      game.scene.step(dt)
      expect(Math.hypot(bob.pos.x, bob.pos.y)).toBeCloseTo(3, 1)
    }
    expect(bob.pos.y).toBeLessThan(-1)
    expect(joint.angle).toBeLessThan(-0.3)
  })

  it('drives a revolute motor, and holds its limits', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const base = game.add({ pos: [0, 0], collider: { box: [1, 1] }, behaviors: [physics.body({ type: 'static' })] })
    const wheel = game.add({ pos: [0, 0], collider: { circle: 0.5 }, behaviors: [physics.body()] })
    const motor = physics.joint.revolute(base, wheel, { motor: { speed: 2, maxTorque: 1000 } })
    game.run(1)
    expect(wheel.rotation).toBeCloseTo(2, 1)
    motor.motorSpeed = -1
    expect(motor.motorSpeed).toBe(-1)
    game.run(1)
    expect(wheel.rotation).toBeCloseTo(1, 1)
    motor.remove()
    motor.remove()
    expect(motor.valid).toBe(false)

    const arm = game.add({ pos: [5, 0], collider: { box: [2, 0.2] }, behaviors: [physics.body()] })
    physics.joint.revolute(null, arm, { at: [5, 0], limits: [-0.5, 0.5] })
    physics.bodyOf(arm)!.angularVelocity = 5
    game.run(1)
    expect(arm.rotation).toBeLessThan(0.55)
  })

  it('slides only along a prismatic axis, within its limits', async () => {
    const game = sim(sideScroller({ gravity: 10 }))
    const physics = await physicsFor(game)
    const lift = game.add({ pos: [0, 5], collider: { box: [1, 1] }, behaviors: [physics.body()] })
    const joint = physics.joint.prismatic(null, lift, { axis: [0, 1], limits: [-2, 0] })
    physics.bodyOf(lift)!.velocity = [3, 0]
    game.run(2)
    expect(lift.pos.x).toBeCloseTo(0, 2)
    expect(lift.pos.y).toBeCloseTo(3, 1)
    expect(joint.translation).toBeCloseTo(-2, 1)
  })

  it('drives a car on wheel joints', async () => {
    const game = sim(sideScroller({ gravity: 10 }))
    const physics = await physicsFor(game)
    game.add({ pos: [0, -0.5], collider: { box: [200, 1] }, behaviors: [physics.body({ type: 'static' })] })
    const car = game.add({ pos: [0, 1.2], collider: { box: [3, 0.5] }, behaviors: [physics.body()] })
    const wheels = [-1, 1].map((x) => game.add({ pos: [x, 0.5], collider: { circle: 0.5 }, behaviors: [physics.body({ friction: 0.9 })] }))
    // Negative speed turns clockwise, which rolls a wheel towards +x.
    const joints = wheels.map((w) => physics.joint.wheel(w, car, { motor: { speed: -10, maxTorque: 200 } }))
    game.run(3)
    expect(car.pos.x).toBeGreaterThan(5)
    expect(joints.every((j) => j.valid)).toBe(true)
    car.remove()
    game.scene.step(dt)
    expect(joints.some((j) => j.valid)).toBe(false)
    expect(joints[0]!.id).toBeNull()
  })

  it('keeps a distance joint\'s length, as a rod or a rope', async () => {
    const game = sim(sideScroller({ gravity: 10 }))
    const physics = await physicsFor(game)
    const anchor = game.add({ pos: [0, 0], behaviors: [physics.body({ type: 'static' })] })
    const rod = game.add({ pos: [2, 0], collider: { circle: 0.2 }, behaviors: [physics.body()] })
    const rodJoint = physics.joint.distance(anchor, rod)
    expect(rodJoint.length).toBeCloseTo(2, 5)
    const rope = game.add({ pos: [10, -1], collider: { circle: 0.2 }, behaviors: [physics.body()] })
    physics.joint.distance(null, rope, { from: [10, 0], length: 3, limits: [0, 3] })
    game.run(2)
    expect(Math.hypot(rod.pos.x, rod.pos.y)).toBeCloseTo(2, 1)
    expect(Math.hypot(rope.pos.x - 10, rope.pos.y)).toBeCloseTo(3, 1)
    rodJoint.length = 1
    game.run(2)
    expect(Math.hypot(rod.pos.x, rod.pos.y)).toBeCloseTo(1, 1)
  })

  it('lets a rope with limits go slack', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const end = game.add({ pos: [1, 0], collider: { circle: 0.2 }, behaviors: [physics.body()] })
    const rope = physics.joint.distance(null, end, { from: [0, 0], length: 3, limits: [0, 3] })
    game.run(1)
    expect(end.pos.x).toBeCloseTo(1, 3)
    physics.bodyOf(end)!.velocity = [10, 0]
    game.run(1)
    expect(Math.hypot(end.pos.x, end.pos.y)).toBeLessThan(3.05)
    expect(rope.valid).toBe(true)
  })

  it('welds bodies together, and holds one in place with a motor joint', async () => {
    const game = sim(sideScroller({ gravity: 10 }))
    const physics = await physicsFor(game)
    const a = game.add({ pos: [0, 0], collider: { box: [1, 1] }, behaviors: [physics.body()] })
    const b = game.add({ pos: [1, 0], collider: { box: [1, 1] }, behaviors: [physics.body()] })
    physics.joint.weld(a, b, { at: [0.5, 0] })
    physics.joint.motor(null, a, { maxForce: 10000, maxTorque: 10000 })
    game.run(1)
    expect(a.pos.y).toBeGreaterThan(-0.2)
    expect(b.pos.x - a.pos.x).toBeCloseTo(1, 1)
    // Box2D v3's joints are slightly soft, so the weld sags a little under gravity.
    expect(Math.abs(b.pos.y - a.pos.y)).toBeLessThan(0.1)
  })

  it('needs bodies at its ends', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const plain = game.add({ pos: [0, 0] })
    expect(() => physics.joint.weld(plain, null)).toThrow(/bodies/)
    expect(() => physics.joint.weld(null, null)).toThrow(/at least one/)
  })
})

describe('drag', () => {
  it('pulls the grabbed body to the point it is moved to, and lets go', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const crate = game.add({ pos: [0, 0], collider: { box: [1, 1] }, behaviors: [physics.body()] })
    game.add({ pos: [5, 5], collider: { box: [1, 1] }, behaviors: [physics.body({ type: 'static' })] })
    expect(physics.drag([3, 3])).toBeNull()
    expect(physics.drag([5, 5])).toBeNull()
    const grab = physics.drag([0, 0])!
    expect(grab.entity).toBe(crate)
    grab.moveTo([4, 0])
    game.run(3)
    expect(crate.pos.x).toBeCloseTo(4, 1)
    grab.release()
    grab.release()
    expect(grab.valid).toBe(false)
    grab.moveTo([0, 0])
  })
})

describe('queries', () => {
  it('raycasts to the closest body or tile, and finds entities at a point and in a box', async () => {
    const game = sim(sideScroller({ gravity: 0 }))
    const physics = await physicsFor(game)
    const map = game.add(tilemap({ rows: ['####'], tiles: { '#': { solid: true } }, yUp: true }))
    physics.solids('solid')
    const near = game.add({ pos: [1.5, 3], collider: { circle: 0.5 }, behaviors: [physics.body()] })
    const far = game.add({ pos: [1.5, 6], collider: { box: [1, 1] }, behaviors: [physics.body()] })

    const hit = physics.raycast([1.5, 10], [1.5, -10])!
    expect(hit.entity).toBe(far)
    expect(hit.point.y).toBeCloseTo(6.5, 4)
    expect(hit.normal.y).toBeCloseTo(1, 4)
    expect(hit.fraction).toBeCloseTo(3.5 / 20, 4)
    const low = physics.raycast([3.5, 2], [3.5, -2])!
    expect(low.entity).toBe(map.children[3])
    expect(physics.raycast([10, 10], [20, 10])).toBeNull()

    expect(physics.at([1.5, 3.2])).toEqual([near])
    expect(physics.at([0.5, 0.5])).toEqual([map.children[0]])
    expect(physics.at([1.5, 4.5])).toEqual([])
    const inBox = physics.inBox([1, 0.8], [2.2, 3])
    expect(new Set(inBox)).toEqual(new Set([near, map.children[1], map.children[2]]))
  })
})

describe('debugDraw', () => {
  it('draws Box2D\'s shapes as world paths that match the colliders', async () => {
    const game = sim(topDown())
    const physics = await physicsFor(game)
    const box = game.add({ pos: [3, 2], rotation: 0.6, collider: { box: [2, 1] }, behaviors: [physics.body({ type: 'static' })] })
    game.add({ pos: [-3, 0], collider: { circle: 1 }, behaviors: [physics.body({ type: 'static' })] })
    expect(game.draw()).toEqual([])
    physics.debugDraw = true
    expect(physics.debugDraw).toBe(true)
    const paths = game.draw()
    const quad = paths.find((p) => p.closed && p.points.length === 4)!
    const shape = resolveCollider(box.collider!, box.worldPos(), box.rotation)
    if (shape.kind !== 'poly') throw new Error('expected the turning box')
    for (const corner of shape.points) {
      expect(quad.points.some((p) => Math.hypot(p.x - corner.x, p.y - corner.y) < 1e-4)).toBe(true)
    }
    const ring = paths.find((p) => p.points.length > 8)!
    for (const p of ring.points) expect(Math.hypot(p.x + 3, p.y)).toBeCloseTo(1, 4)
    physics.debugDraw = { shapes: true, joints: true, bounds: true }
    expect(game.draw().length).toBeGreaterThan(paths.length)
    physics.debugDraw = false
    expect(game.draw()).toEqual([])
  })

  it('needs a game that draws', async () => {
    const scene = new Scene()
    const physics = await box2d(
      {
        projection: topDown(),
        scene,
        onAfterUpdate: (fn) => scene.onAfterUpdate(fn),
        onRemove: (fn) => scene.onRemove(fn),
        onDestroy: () => () => {},
      },
      { factory },
    )
    expect(() => (physics.debugDraw = true)).toThrow(/onDraw/)
    physics.destroy()
  })
})

describe('memory', () => {
  it('keeps the wasm heap flat with contacts, sensors, joints, drags, queries and debug drawing', async () => {
    const game = sim(sideScroller({ gravity: 10 }))
    const physics = await physicsFor(game)
    game.add(tilemap({ rows: ['#'.repeat(60)], tiles: { '#': { solid: true } }, origin: [-30, -2], yUp: true }))
    physics.solids('solid')
    game.add({ pos: [0, 3], collider: { box: [60, 2] }, tags: ['zone'], behaviors: [physics.body({ type: 'static', sensor: true })] })
    let events = 0
    physics.onContact('thing', 'solid', () => events++)
    physics.onContactEnd('thing', 'solid', () => events++)
    physics.onSensor('zone', 'thing', () => events++)
    physics.onSensorEnd('zone', 'thing', () => events++)
    physics.debugDraw = { shapes: true, joints: true, contacts: true }
    const round = () => {
      const made: Entity[] = []
      for (let i = 0; i < 300; i++) {
        made.push(game.add({ pos: [(i % 50) - 25, 1 + Math.floor(i / 50)], collider: { box: [0.8, 0.8] }, tags: ['thing'], behaviors: [physics.body()] }))
      }
      for (let i = 0; i + 1 < made.length; i += 2) physics.joint.distance(made[i]!, made[i + 1]!)
      const grab = physics.drag(made[0]!.pos)
      for (let i = 0; i < 20; i++) {
        grab?.moveTo([i * 0.1, 5])
        game.scene.step(dt)
        game.draw()
        physics.raycast([-30, 10], [30, -10])
        physics.at([0, 0])
        physics.inBox([-5, -5], [5, 5])
      }
      grab?.release()
      for (const e of made) e.remove()
      game.scene.step(dt)
    }
    // Box2D's pools size up over the first rounds; after that the heap stays put. Any value iio
    // forgot to delete would add hundreds of bytes per round.
    round()
    round()
    const before = heapInUse(physics)
    for (let i = 0; i < 4; i++) round()
    expect(events).toBeGreaterThan(0)
    expect(heapInUse(physics) - before).toBeLessThan(1024)
  })
})
