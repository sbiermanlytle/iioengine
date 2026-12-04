import { describe, expect, it } from 'vitest'
import {
  acceleration,
  bounds,
  Camera,
  cellAt,
  Entity,
  fade,
  frameAt,
  linear,
  Loop,
  Scene,
  shrink,
  spin,
  tilemap,
  tween,
  velocity,
  type Frame,
} from '../src'

const dt = 1 / 60

function run(scene: Scene, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / dt); i++) scene.step(dt)
}

describe('behaviours', () => {
  it('moves by velocity in world units per second', () => {
    const scene = new Scene()
    const e = scene.add({ behaviors: [velocity([0, 2])] })
    run(scene, 1)
    expect(e.pos.y).toBeCloseTo(2)
  })

  it('accelerates velocity over time', () => {
    const scene = new Scene()
    const e = scene.add({ behaviors: [acceleration([1, 0])] })
    run(scene, 2)
    expect(e.vel.x).toBeCloseTo(2)
  })

  it('spins at a steady rate', () => {
    const scene = new Scene()
    const e = scene.add({ behaviors: [spin(Math.PI)] })
    run(scene, 0.5)
    expect(e.rotation).toBeCloseTo(Math.PI / 2)
  })

  it('fades out and then removes the entity', () => {
    const scene = new Scene()
    const e = scene.add({ behaviors: [fade(0.5)] })
    run(scene, 0.25)
    expect(e.alpha).toBeCloseTo(0.5)
    run(scene, 0.3)
    expect(e.removed).toBe(true)
    expect(scene.entities).toEqual([])
  })

  it('tweens to a target, calls onDone and detaches itself', () => {
    const scene = new Scene()
    let done = 0
    const e = scene.add({ pos: [0, 0], behaviors: [tween({ x: 10, scale: 2 }, 1, linear, () => done++)] })
    run(scene, 0.5)
    expect(e.pos.x).toBeCloseTo(5)
    run(scene, 1)
    expect(e.pos.x).toBe(10)
    expect(e.scale).toBe(2)
    expect(done).toBe(1)
    expect(e.behaviors).toEqual([])
  })

  it('removes entities that leave bounds, or calls onExit instead', () => {
    const scene = new Scene()
    const gone = scene.add({ pos: [0, 0], behaviors: [velocity([10, 0]), bounds({ min: [-1, -1], max: [1, 1] })] })
    const wrapped = scene.add({
      pos: [0, 0],
      behaviors: [velocity([10, 0]), bounds({ min: [-1, -1], max: [1, 1] }, (e) => (e.pos.x = -1))],
    })
    run(scene, 0.5)
    expect(gone.removed).toBe(true)
    expect(wrapped.removed).toBe(false)
    expect(wrapped.pos.x).toBeLessThanOrEqual(1)
  })
})

describe('Entity', () => {
  it('adds up parent positions', () => {
    const scene = new Scene()
    const tank = scene.add({ pos: [5, 5], children: [{ pos: [0, -1], tags: ['turret'] }] })
    const [turret] = scene.find('turret')
    expect(turret!.worldPos()).toMatchObject({ x: 5, y: 4 })
    tank.pos.x = 7
    expect(turret!.worldPos().x).toBe(7)
  })

  it('removes children with their parent', () => {
    const scene = new Scene()
    const parent = scene.add({ children: [{ tags: ['child'] }] })
    parent.remove()
    scene.step(dt)
    expect(scene.find('child')).toEqual([])
    expect(scene.all()).toEqual([])
  })

  it('marks every descendant removed, so a camera stops following a removed child', () => {
    const scene = new Scene()
    const parent = scene.add({ children: [{ children: [{}] }] })
    const child = parent.children[0]!
    const grandchild = child.children[0]!
    const camera = new Camera()
    camera.follow(grandchild)
    parent.remove()
    scene.step(dt)
    expect([child.removed, grandchild.removed]).toEqual([true, true])
    expect([child.scene, grandchild.scene]).toEqual([null, null])
    grandchild.pos.set(50, 50)
    camera.update()
    expect([camera.pos.x, camera.pos.y]).toEqual([0, 0])
  })

  it('marks every descendant removed when the tree is not in a scene', () => {
    const parent = new Entity({ children: [{ children: [{}] }] })
    const child = parent.children[0]!
    const grandchild = child.children[0]!
    parent.remove()
    expect([parent.removed, child.removed, grandchild.removed]).toEqual([true, true, true])
    const scene = new Scene()
    scene.add(parent)
    scene.step(dt)
    expect(scene.all()).toEqual([])
  })

  it('takes a child out of its old scene when it moves under a parent outside any scene', () => {
    const scene = new Scene()
    const old = scene.add({ children: [{ children: [{}] }] })
    const child = old.children[0]!
    const grandchild = child.children[0]!
    const parent = new Entity()
    parent.add(child)
    expect([child.scene, grandchild.scene]).toEqual([null, null])
    child.remove()
    expect([child.removed, grandchild.removed]).toEqual([true, true])
    scene.step(dt)
    expect(scene.all()).toEqual([old])
  })

  it('refuses to add an entity under itself or its own descendant', () => {
    const scene = new Scene()
    const parent = scene.add({ children: [{ children: [{}] }] })
    const child = parent.children[0]!
    const grandchild = child.children[0]!
    expect(() => parent.add(parent)).toThrow(/descendants/)
    expect(() => grandchild.add(parent)).toThrow(/descendants/)
    expect(grandchild.parent).toBe(child)
    expect(scene.all()).toEqual([parent, child, grandchild])
    scene.step(dt)
  })

  it('interpolates its drawing position between updates', () => {
    const scene = new Scene()
    const e = scene.add({ behaviors: [velocity([60, 0])] })
    scene.step(dt)
    expect(e.drawPos(0).x).toBeCloseTo(0)
    expect(e.drawPos(0.5).x).toBeCloseTo(0.5)
    expect(e.drawPos(1).x).toBeCloseTo(1)
  })
})

describe('Loop', () => {
  it('runs fixed updates for the elapsed time and renders with the leftover fraction', () => {
    const updates: number[] = []
    const renders: number[] = []
    const loop = new Loop((d) => updates.push(d), (a) => renders.push(a), {
      step: 0.01,
      request: () => 0,
      cancel: () => {},
    })
    loop.tick(1000)
    loop.tick(1035)
    expect(updates).toHaveLength(3)
    expect(renders.at(-1)).toBeCloseTo(0.5)
  })

  it('caps the updates after a long pause', () => {
    let updates = 0
    const loop = new Loop(() => updates++, () => {}, { step: 0.01, maxSteps: 5, request: () => 0, cancel: () => {} })
    loop.tick(0)
    loop.tick(10_000)
    expect(updates).toBe(5)
  })
})

describe('Camera', () => {
  it('follows a target, easing and respecting the dead zone', () => {
    const scene = new Scene()
    const target = scene.add({ pos: [10, 0] })
    const cam = new Camera().follow(target, { lerp: 0.5, deadzone: [2, 0] })
    cam.update()
    expect(cam.pos.x).toBeCloseTo(4)
    for (let i = 0; i < 50; i++) cam.update()
    expect(cam.pos.x).toBeCloseTo(8)
  })

  it('stays inside its bounds', () => {
    const cam = new Camera()
    cam.bounds = { min: [0, 0], max: [5, 5] }
    cam.moveTo([20, -3])
    expect(cam.pos).toMatchObject({ x: 5, y: 0 })
  })
})

describe('fade and shrink with onDone', () => {
  it('hand the entity to onDone instead of removing it, and end only the behaviour', () => {
    const scene = new Scene()
    const done: string[] = []
    const e = scene.add({
      behaviors: [
        fade(0.5, (x) => {
          done.push('fade')
          x.alpha = 1
        }),
        shrink(0.25, () => done.push('shrink')),
      ],
    })
    run(scene, 1)
    expect(done).toEqual(['shrink', 'fade'])
    expect(e.removed).toBe(false)
    expect(e.alpha).toBe(1)
    expect(e.scale).toBe(0)
    expect(e.behaviors).toEqual([])
  })

  it('can start again from onDone', () => {
    const scene = new Scene()
    let rounds = 0
    const again = (x: Entity) => {
      rounds++
      x.scale = 1
      x.addBehavior(shrink(0.25, again))
    }
    scene.add({ behaviors: [shrink(0.25, again)] })
    run(scene, 1.1)
    expect(rounds).toBe(4)
  })
})

describe('timers', () => {
  it('runs every so many seconds of game time, and stops when cancelled', () => {
    const scene = new Scene()
    let ticks = 0
    const timer = scene.every(0.1, () => ticks++)
    run(scene, 1)
    expect(ticks).toBe(10)
    timer.cancel()
    run(scene, 1)
    expect(ticks).toBe(10)
    expect(timer.cancelled).toBe(true)
  })

  it('takes a new interval from the next run', () => {
    const scene = new Scene()
    const at: number[] = []
    const timer = scene.every(0.5, () => {
      at.push(Math.round((scene.time + dt) * 100) / 100)
      timer.seconds = 0.25
    })
    run(scene, 1.05)
    expect(at).toEqual([0.5, 0.75, 1])
  })

  it('runs as many times as fell due in one long update, in order', () => {
    const scene = new Scene()
    const log: string[] = []
    scene.every(0.1, () => log.push('a'))
    scene.after(0.25, () => log.push('b'))
    scene.step(0.35)
    expect(log).toEqual(['a', 'a', 'b', 'a'])
    scene.step(1)
    expect(log.filter((x) => x === 'b')).toHaveLength(1)
  })

  it('times a timer made inside another from when that one ran', () => {
    const scene = new Scene()
    const log: string[] = []
    scene.after(0.5, () => {
      log.push('first')
      scene.after(0.75, () => log.push('second'))
    })
    scene.step(1)
    expect(log).toEqual(['first'])
    scene.step(0.25)
    expect(log).toEqual(['first', 'second'])
  })

  it('rejects an interval that is not more than 0', () => {
    const scene = new Scene()
    for (const s of [0, -1, Number.NaN, Infinity]) expect(() => scene.every(s, () => {})).toThrow(/seconds/)
    expect(() => {
      scene.every(1, () => {}).seconds = 0
    }).toThrow(/seconds/)
  })
})

describe('tilemap', () => {
  it('builds a child per tile, centred in its cell, with solid tiles collidable', () => {
    const map = tilemap({ rows: ['#.', '.#'], tiles: { '#': { solid: true }, '.': {} } })
    const scene = new Scene()
    scene.add(map)
    const solid = scene.find('solid')
    expect(solid.map((e) => [e.pos.x, e.pos.y])).toEqual([
      [0.5, 0.5],
      [1.5, 1.5],
    ])
    expect(solid[0]!.collider).toEqual({ box: [1, 1] })
    expect(scene.all()).toHaveLength(5)
  })

  it('finds the cell holding a world point', () => {
    expect(cellAt({ x: 1.5, y: 0.2 })).toEqual([1, 0])
    expect(cellAt({ x: -0.1, y: 2 })).toEqual([-1, 2])
    expect(cellAt({ x: 25, y: 15 }, { x: 10, y: 10 }, 5)).toEqual([3, 1])
  })
})

describe('frameAt', () => {
  const frame = (x: number, duration: number) => ({ x, duration }) as unknown as Frame

  it('loops through frames by duration, or holds the last one', () => {
    const frames = [frame(0, 0.1), frame(1, 0.2)]
    expect(frameAt({ kind: 'animation', frames, loop: true }, 0.05).x).toBe(0)
    expect(frameAt({ kind: 'animation', frames, loop: true }, 0.15).x).toBe(1)
    expect(frameAt({ kind: 'animation', frames, loop: true }, 0.35).x).toBe(0)
    expect(frameAt({ kind: 'animation', frames, loop: false }, 5).x).toBe(1)
  })

  it('shows the next frame exactly on a frame boundary', () => {
    const frames = [frame(0, 0.1), frame(1, 0.1), frame(2, 0.1), frame(3, 0.1)]
    const at = (time: number) => frameAt({ kind: 'animation', frames, loop: true }, time).x
    expect([at(0.1), at(0.2), at(0.3), at(0.4)]).toEqual([1, 2, 3, 0])
    expect(frameAt({ kind: 'animation', frames: [frame(0, 0.1), frame(1, 0.2)], loop: true }, 0.1).x).toBe(1)
  })

  it('shows a very short frame next to a much longer one', () => {
    const anim = { kind: 'animation', frames: [frame(0, 1e-10), frame(1, 1)], loop: true } as const
    expect([0, 5e-11, 1e-10, 0.5].map((time) => frameAt(anim, time).x)).toEqual([0, 0, 1, 1])
  })
})
