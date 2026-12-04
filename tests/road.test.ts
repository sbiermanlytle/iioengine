import { describe, expect, it } from 'vitest'
import { carHandling, road, roadSurface, Scene, Vec3, type CameraView, type CarControls, type RoadSection } from '../src'

const view: CameraView = { x: 0, y: 100, zoom: 1, width: 800, height: 600 }
const straight = road({ track: [{ length: 1000 }], behind: 6, height: 3, fov: 90 })

describe('road', () => {
  it('draws the middle of a straight road at the middle of the screen, lower when nearer', () => {
    const far = straight.toScreen(new Vec3(0, 400), view)
    const near = straight.toScreen(new Vec3(0, 110), view)
    expect(far.x).toBeCloseTo(400)
    expect(near.x).toBeCloseTo(400)
    expect(near.y).toBeGreaterThan(far.y)
    expect(far.y).toBeGreaterThan(300)
    // fov 90: one unit to the side, as far ahead as the eye is from the point, is half the screen's half-width.
    expect(straight.toScreen(new Vec3(1, 104), view).x - 400).toBeCloseTo(400 / 10)
  })

  it('shrinks things with distance', () => {
    const at = (y: number) => straight.pixelsPerUnit(view, new Vec3(0, y))
    expect(at(94 + 20) / at(94 + 40)).toBeCloseTo(2)
    // Without a position: the size at the point the camera follows.
    expect(straight.pixelsPerUnit(view)).toBeCloseTo(at(100))
  })

  it('maps a screen point back to the ground point drawn there', () => {
    for (const p of [new Vec3(0, 120), new Vec3(-4, 150), new Vec3(3.5, 300)]) {
      const back = straight.toWorld(straight.toScreen(p, view), view)
      expect(back.x).toBeCloseTo(p.x, 6)
      expect(back.y).toBeCloseTo(p.y, 6)
    }
  })

  it('draws nearer things in front, and only what is between the camera and the draw distance', () => {
    expect(straight.depth(new Vec3(0, 120), view)).toBeGreaterThan(straight.depth(new Vec3(0, 200), view))
    expect(straight.visible?.(new Vec3(0, 150), view)).toBe(true)
    expect(straight.visible?.(new Vec3(0, 90), view)).toBe(false)
    expect(straight.visible?.(new Vec3(0, 100 + straight.drawDistance), view)).toBe(false)
  })

  it('sweeps the road ahead to the side it bends', () => {
    const bend = road({ track: [{ length: 1000, curve: 0.01 }] })
    expect(bend.toScreen(new Vec3(0, 200), view).x).toBeGreaterThan(400)
    const left = road({ track: [{ length: 1000, curve: -0.01 }] })
    expect(left.toScreen(new Vec3(0, 200), view).x).toBeLessThan(400)
    expect(bend.headingAt(300)).toBeCloseTo(3)
    // The camera faces along the road, so the road just ahead of it is barely off the middle.
    const p = new Vec3(0, 95)
    expect((bend.toScreen(p, view).x - 400) / bend.pixelsPerUnit(view, p)).toBeCloseTo(0.005)
  })

  it('eases hills in and out, and raises the road beyond a rise on screen', () => {
    const hill = road({ track: [{ length: 100 }, { length: 100, hill: 20 }, { length: 800 }], loop: false })
    expect(hill.heightAt(100)).toBeCloseTo(0)
    expect(hill.heightAt(150)).toBeCloseTo(10)
    expect(hill.heightAt(200)).toBeCloseTo(20)
    expect(hill.heightAt(5000)).toBeCloseTo(20)
    const v = { ...view, y: 50 }
    expect(hill.toScreen(new Vec3(0, 250), v).y).toBeLessThan(straight.toScreen(new Vec3(0, 250), v).y)
  })

  it('joins the end of a looping track to its start', () => {
    const lap = road({ track: [{ length: 300, curve: 0.004 }, { length: 200, curve: -0.002 }] })
    expect(lap.length).toBe(500)
    expect(lap.wrap(1230)).toBeCloseTo(230)
    const nearEnd: CameraView = { ...view, y: 490 }
    // A point just past the start is just ahead of a camera near the end.
    expect(lap.visible?.(new Vec3(0, 20), nearEnd)).toBe(true)
    expect(lap.depth(new Vec3(0, 20), nearEnd)).toBeCloseTo(-(520 - 484))
    // The same place a lap later draws in the same spot.
    const a = lap.toScreen(new Vec3(1, 60), { ...view, y: 30 })
    const b = lap.toScreen(new Vec3(1, 560), { ...view, y: 530 })
    expect(b.x).toBeCloseTo(a.x, 6)
    expect(b.y).toBeCloseTo(a.y, 6)
  })

  it('rejects an empty track and options out of range', () => {
    expect(() => road({ track: [] })).toThrow(/section/)
    expect(() => road({ track: [{ length: 10 }], fov: 180 })).toThrow(/fov/)
    expect(() => road({ track: [{ length: 0 }] })).toThrow(/length/)
  })

  it('builds strips along the whole track', () => {
    const surface = roadSurface(road({ track: [{ length: 30 }] }), { segment: 3, lanes: 3, stripe: 1 })
    const ys = new Set(surface.children!.map((c) => (c.pos as readonly [number, number])[1]))
    expect(ys.size).toBe(10)
    expect(Math.max(...ys)).toBe(30)
  })
})

describe('carHandling', () => {
  function drive(controls: CarControls, track: RoadSection[] = [{ length: 10000 }], seconds = 1) {
    const r = road({ track, halfWidth: 5 })
    const scene = new Scene()
    const car = carHandling({ controls: () => controls, road: r, maxSpeed: 60, accel: 20 })
    const e = scene.add({ behaviors: [car] })
    for (let i = 0; i < Math.round(seconds * 60); i++) scene.step(1 / 60)
    return { e, car, scene }
  }

  it('speeds up with throttle to its top speed', () => {
    expect(drive({ throttle: 1, brake: 0, steer: 0 }).car.speed).toBeCloseTo(20, 0)
    const { car, e } = drive({ throttle: 1, brake: 0, steer: 0 }, undefined, 5)
    expect(car.speed).toBe(60)
    expect(e.pos.y).toBeGreaterThan(100)
  })

  it('starts again from a standstill after stop()', () => {
    const controls = { throttle: 1, brake: 0, steer: 0 }
    const { car, e, scene } = drive(controls, undefined, 2)
    expect(car.speed).toBeGreaterThan(30)
    car.stop()
    controls.throttle = 0
    const y = e.pos.y
    scene.step(1 / 60)
    expect(car.speed).toBe(0)
    expect(e.pos.y).toBe(y)
  })

  it('slows on the grass', () => {
    const controls = { throttle: 1, brake: 0, steer: 0 }
    const { car, e, scene } = drive(controls, undefined, 4)
    e.pos.x = 8
    for (let i = 0; i < 120; i++) scene.step(1 / 60)
    expect(car.offRoad).toBe(true)
    expect(car.speed).toBeCloseTo(24)
  })

  it('steers faster the faster it goes', () => {
    const slow = drive({ throttle: 0.1, brake: 0, steer: 1 }, undefined, 0.5)
    const fast = drive({ throttle: 1, brake: 0, steer: 1 }, undefined, 0.5)
    expect(fast.e.pos.x).toBeGreaterThan(slow.e.pos.x)
    expect(slow.e.pos.x).toBeGreaterThan(0)
  })

  it('is pushed to the outside of a bend', () => {
    const right = drive({ throttle: 1, brake: 0, steer: 0 }, [{ length: 10000, curve: 0.01 }], 2)
    expect(right.e.pos.x).toBeLessThan(0)
  })

  it('loses its speed when a block collision stops it', () => {
    const scene = new Scene()
    const car = carHandling({ controls: () => ({ throttle: 1, brake: 0, steer: 0 }) })
    scene.add({ pos: [0, 0], collider: { box: [2, 4] }, tags: ['car'], behaviors: [car] })
    scene.add({ pos: [0, 30], collider: { box: [2, 4] }, tags: ['wall'] })
    scene.collide('car', 'wall', undefined, { response: 'block' })
    for (let i = 0; i < 180; i++) scene.step(1 / 60)
    expect(car.speed).toBeLessThan(1)
  })
})
