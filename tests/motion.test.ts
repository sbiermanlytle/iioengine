import { describe, expect, it } from 'vitest'
import {
  acceleration,
  animation,
  animationDuration,
  animator,
  bezier,
  drift,
  easeIn,
  Entity,
  frameAt,
  frameIndexAt,
  frameStart,
  Scene,
  spinAcceleration,
  type Frame,
} from '../src'

const dt = 1 / 60

function run(scene: Scene, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / dt); i++) scene.step(dt)
}

const image = {} as HTMLCanvasElement
const frame = (x: number, duration = 0.1): Frame => ({ image, x, y: 0, w: 1, h: 1, duration })
/** Four frames of 0.1 s, numbered by x. */
const walk = animation([frame(0), frame(1), frame(2), frame(3)])
const jump = animation([frame(10), frame(11), frame(12)], { loop: false })
const shownFrame = (e: Entity) => frameAt(e.sprite as typeof walk, e.animTime).x

describe('frame helpers', () => {
  it('finds a frame index, its start time and an animation’s length', () => {
    const anim = animation([frame(0, 0.1), frame(1, 0.2), frame(2, 0.3)])
    expect(animationDuration(anim)).toBeCloseTo(0.6)
    expect([0, 0.1, 0.25, 0.3, 0.65].map((t) => frameIndexAt(anim, t))).toEqual([0, 1, 1, 2, 0])
    expect([0, 1, 2].map((i) => frameStart(anim, i))).toEqual([0, 0.1, 0.30000000000000004])
  })

  it('holds the first frame of a non-looping animation played back past its start', () => {
    expect([-0.05, -0.1, -0.35, -10].map((t) => frameIndexAt(jump, t))).toEqual([0, 0, 0, 0])
    expect(frameIndexAt(walk, -0.05)).toBe(3)
  })
})

describe('Entity.animSpeed', () => {
  it('scales, holds or reverses how fast animTime runs', () => {
    const scene = new Scene()
    const fast = scene.add({ sprite: walk, animSpeed: 2 })
    const held = scene.add({ sprite: walk, animSpeed: 0 })
    const back = scene.add({ sprite: walk, animSpeed: -1 })
    run(scene, 0.5)
    expect(fast.animTime).toBeCloseTo(1)
    expect(held.animTime).toBe(0)
    expect(back.animTime).toBeCloseTo(-0.5)
    // A plain looping animation still loops: 0.5 s backwards from frame 0 is frame 3.
    expect(shownFrame(back)).toBe(3)
    // One that does not loop holds its first frame instead of cycling backwards.
    const once = scene.add({ sprite: jump, animSpeed: -1 })
    for (let i = 0; i < 5; i++) {
      scene.step(0.1)
      expect(frameAt(jump, once.animTime).x).toBe(10)
    }
  })
})

describe('animator', () => {
  it('plays the named animation and loops it', () => {
    const scene = new Scene()
    const anim = animator({ walk, jump }, 'walk')
    const e = scene.add({ behaviors: [anim] })
    expect(e.sprite).toBe(walk)
    expect(anim.current).toBe('walk')
    run(scene, 0.25)
    expect(anim.frame).toBe(2)
    expect(shownFrame(e)).toBe(2)
    run(scene, 0.2)
    expect(anim.frame).toBe(0)
    expect(anim.playing).toBe(true)
  })

  it('switches animations, and keeps going when asked for the one already playing', () => {
    const scene = new Scene()
    const anim = animator({ walk, jump }, 'walk')
    const e = scene.add({ behaviors: [anim] })
    run(scene, 0.15)
    anim.play('walk')
    expect(anim.frame).toBe(1)
    anim.play('walk', { restart: true })
    expect(anim.frame).toBe(0)
    anim.play('jump')
    expect(e.sprite).toBe(jump)
    expect(shownFrame(e)).toBe(10)
    expect(() => anim.play('fly' as 'walk')).toThrow(/no animation named "fly"/)
  })

  it('stops on the last frame of a repeat count and calls onComplete once', () => {
    const scene = new Scene()
    const done: Entity[] = []
    const anim = animator({ walk })
    const e = scene.add({ behaviors: [anim] })
    anim.play('walk', { repeat: 2, onComplete: (en) => done.push(en) })
    run(scene, 0.75)
    expect(done).toEqual([])
    expect(anim.frame).toBe(3)
    run(scene, 0.1)
    expect(done).toEqual([e])
    expect(anim.playing).toBe(false)
    expect(shownFrame(e)).toBe(3)
    run(scene, 1)
    expect(done).toHaveLength(1)
    expect(shownFrame(e)).toBe(3)
  })

  it('plays a non-looping animation once by default', () => {
    const scene = new Scene()
    let completed = 0
    const anim = animator({ jump }, 'jump', { onComplete: () => completed++ })
    const e = scene.add({ behaviors: [anim] })
    run(scene, 1)
    expect(completed).toBe(1)
    expect(shownFrame(e)).toBe(12)
  })

  it('plays backwards from the last frame and stops on the first', () => {
    const scene = new Scene()
    let completed = 0
    const anim = animator({ walk })
    const e = scene.add({ behaviors: [anim] })
    anim.play('walk', { speed: -1, repeat: 1, onComplete: () => completed++ })
    expect(anim.frame).toBe(3)
    run(scene, 0.05)
    expect(anim.frame).toBe(3)
    run(scene, 0.1)
    expect(anim.frame).toBe(2)
    run(scene, 0.3)
    expect(completed).toBe(1)
    expect(shownFrame(e)).toBe(0)
  })

  it('lets onComplete start another animation without running it on in the same update', () => {
    const scene = new Scene()
    const long = animation(Array.from({ length: 8 }, (_, i) => frame(20 + i)))
    let done = 0
    const anim = animator({ jump, long })
    const e = scene.add({ behaviors: [anim] })
    anim.play('jump', { onComplete: () => anim.play('long', { speed: -1, repeat: 1, onComplete: () => done++ }) })
    // The jump finishes partway through the third step.
    for (let i = 0; i < 3; i++) scene.step(0.1)
    expect(anim.current).toBe('long')
    expect(anim.frame).toBe(7)
    expect(anim.playing).toBe(true)
    expect(done).toBe(0)
    expect(shownFrame(e)).toBe(27)
    // A non-looping successor is not completed by the time left over from the first.
    anim.play('jump', { restart: true, onComplete: () => anim.play('jump', { restart: true, onComplete: () => done++ }) })
    scene.step(0.35)
    expect(anim.playing).toBe(true)
    expect(anim.frame).toBe(0)
    expect(done).toBe(0)
  })

  it('plays faster with speed', () => {
    const scene = new Scene()
    const anim = animator({ walk })
    scene.add({ behaviors: [anim] })
    anim.play('walk', { speed: 2 })
    // 8 steps: 0.27 s of animation.
    run(scene, 0.125)
    expect(anim.frame).toBe(2)
  })

  it('stops, steps frame by frame and resumes', () => {
    const scene = new Scene()
    const anim = animator({ walk }, 'walk')
    const e = scene.add({ behaviors: [anim] })
    run(scene, 0.15)
    anim.stop()
    run(scene, 1)
    expect(anim.frame).toBe(1)
    anim.next()
    expect(shownFrame(e)).toBe(2)
    anim.next().next()
    expect(anim.frame).toBe(0)
    anim.prev()
    expect(shownFrame(e)).toBe(3)
    anim.frame = 1
    expect(shownFrame(e)).toBe(1)
    anim.resume()
    run(scene, 0.1)
    expect(anim.frame).toBe(2)
  })

  it('leaves animTime to itself, so the entity does not advance it as well', () => {
    const scene = new Scene()
    const e = scene.add({ behaviors: [animator({ walk }, 'walk')] })
    expect(e.animSpeed).toBe(0)
    run(scene, 0.35)
    expect(shownFrame(e)).toBe(3)
  })
})

describe('spinAcceleration', () => {
  it('speeds up spin, and so rotation, over time', () => {
    const scene = new Scene()
    const e = scene.add({ behaviors: [spinAcceleration(2)] })
    run(scene, 1)
    expect(e.spin).toBeCloseTo(2)
    // About ½ a t²: semi-implicit Euler lands a step's worth over.
    expect(e.rotation).toBeCloseTo(1, 1)
  })
})

describe('drift', () => {
  it('adds its own velocity on top of vel and other drifts', () => {
    const scene = new Scene()
    const belt = drift([1, 0])
    const e = scene.add({ behaviors: [belt, drift([0, 2])] })
    e.vel.set(3, 0)
    run(scene, 1)
    expect(e.pos.x).toBeCloseTo(4)
    expect(e.pos.y).toBeCloseTo(2)
    e.removeBehavior(belt)
    run(scene, 1)
    expect(e.pos.x).toBeCloseTo(7)
  })

  it('accelerates its own velocity, and changes take effect at once', () => {
    const scene = new Scene()
    const wind = drift([0, 0], [1, 0])
    scene.add({ behaviors: [wind] })
    run(scene, 2)
    expect(wind.vel.x).toBeCloseTo(2)
    wind.acc.set(0, 0)
    wind.vel.set(0, -1)
    run(scene, 1)
    expect(wind.vel.y).toBe(-1)
  })

  it('stacks accelerations through several acceleration behaviours', () => {
    const scene = new Scene()
    const e = scene.add({ behaviors: [acceleration([1, 0]), acceleration([2, 1])] })
    run(scene, 1)
    expect([e.vel.x, e.vel.y].map((v) => +v.toFixed(6))).toEqual([3, 1])
  })
})

describe('bezier', () => {
  it('moves along a cubic curve from the entity’s position and ends on the last point', () => {
    const scene = new Scene()
    let done: Entity | null = null
    const e = scene.add({
      pos: [0, 0],
      behaviors: [bezier([[0, 10], [10, 10], [10, 0]], { seconds: 1, onDone: (en) => (done = en) })],
    })
    run(scene, 0.5)
    // A symmetric curve is halfway along its length at its middle point, (5, 7.5).
    expect(e.pos.x).toBeCloseTo(5, 1)
    expect(e.pos.y).toBeCloseTo(7.5, 1)
    run(scene, 0.5)
    expect([e.pos.x, e.pos.y]).toEqual([10, 0])
    expect(done).toBe(e)
    expect(e.behaviors).toEqual([])
    expect(e.removed).toBe(false)
  })

  it('moves along a quadratic curve at a steady speed', () => {
    const scene = new Scene()
    const e = scene.add({ pos: [0, 0], behaviors: [bezier([[5, 5], [10, 0]], { speed: 4 })] })
    let last = { x: 0, y: 0 }
    const steps: number[] = []
    for (let i = 0; i < 60; i++) {
      scene.step(dt)
      steps.push(Math.hypot(e.pos.x - last.x, e.pos.y - last.y))
      last = { x: e.pos.x, y: e.pos.y }
    }
    for (const s of steps) expect(s).toBeCloseTo(4 * dt, 3)
  })

  it('moves in a straight line with one point, and eases the distance', () => {
    const scene = new Scene()
    const e = scene.add({ pos: [2, 0], behaviors: [bezier([[12, 0]], { seconds: 1, ease: easeIn })] })
    run(scene, 0.5)
    expect(e.pos.x).toBeCloseTo(2 + 10 * 0.25)
  })

  it('reads relative points as offsets from the start, and faces along the curve', () => {
    const scene = new Scene()
    const e = scene.add({ pos: [5, 5], behaviors: [bezier([[0, 4]], { speed: 1, relative: true, face: true })] })
    scene.step(dt)
    expect(e.pos.x).toBeCloseTo(5)
    expect(e.pos.y).toBeCloseTo(5 + dt)
    expect(e.rotation).toBeCloseTo(Math.PI / 2)
    run(scene, 4)
    expect([e.pos.x, e.pos.y]).toEqual([5, 9])
    expect(e.rotation).toBeCloseTo(Math.PI / 2)
  })

  it('needs one to three points and exactly one of speed or seconds', () => {
    expect(() => bezier([], { speed: 1 })).toThrow(RangeError)
    expect(() => bezier([[0, 0], [1, 1], [2, 2], [3, 3]], { speed: 1 })).toThrow(RangeError)
    expect(() => bezier([[1, 0]], {})).toThrow(/speed or seconds/)
    expect(() => bezier([[1, 0]], { speed: 1, seconds: 1 })).toThrow(/speed or seconds/)
    expect(() => bezier([[1, 0]], { speed: 0 })).toThrow(RangeError)
  })

  it('finishes at once on a curve of no length', () => {
    const scene = new Scene()
    let done = false
    const e = scene.add({ pos: [1, 1], behaviors: [bezier([[1, 1]], { speed: 3, onDone: () => (done = true) })] })
    scene.step(dt)
    expect(done).toBe(true)
    expect([e.pos.x, e.pos.y]).toEqual([1, 1])
  })
})

describe('Entity.visible', () => {
  it('defaults to true and keeps updating while hidden', () => {
    const scene = new Scene()
    const e = scene.add({ visible: false })
    e.vel.set(1, 0)
    expect(new Entity().visible).toBe(true)
    run(scene, 1)
    expect(e.pos.x).toBeCloseTo(1)
    expect(e.animTime).toBeCloseTo(1)
  })
})
