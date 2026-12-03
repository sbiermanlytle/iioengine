import { describe, expect, it } from 'vitest'
import { Camera, isometric, sideScroller, topDown, Vec3, type CameraView, type Projection } from '../src'

const view: CameraView = { x: 3, y: -2, zoom: 1.5, width: 800, height: 600 }

describe.each<[string, Projection]>([
  ['topDown', topDown({ unit: 40 })],
  ['sideScroller', sideScroller({ unit: 40 })],
  ['isometric', isometric({ tile: [64, 32] })],
])('%s', (_name, projection) => {
  it('puts the camera position at the centre of the screen', () => {
    const s = projection.toScreen(new Vec3(view.x, view.y, 0), view)
    expect(s.x).toBeCloseTo(400)
    expect(s.y).toBeCloseTo(300)
  })

  it('draws an upright world unit at pixelsPerUnit pixels', () => {
    // Height in isometric, any axis in the flat views.
    const axis = projection.name === 'isometric' ? new Vec3(0, 0, 1) : new Vec3(1, 0, 0)
    const a = projection.toScreen(new Vec3(1, 1, 0), view)
    const b = projection.toScreen(new Vec3(1 + axis.x, 1 + axis.y, axis.z), view)
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(projection.pixelsPerUnit(view))
  })

  it('maps screen back to the same ground position', () => {
    for (const p of [new Vec3(0, 0), new Vec3(7.5, -3.25), new Vec3(-12, 40)]) {
      const back = projection.toWorld(projection.toScreen(p, view), view)
      expect(back.equals(p, 1e-9)).toBe(true)
    }
  })
})

describe('topDown', () => {
  it('draws things lower on screen in front', () => {
    const p = topDown()
    expect(p.depth(new Vec3(0, 5))).toBeGreaterThan(p.depth(new Vec3(0, 1)))
  })
})

describe('sideScroller', () => {
  it('has y going up', () => {
    const p = sideScroller({ unit: 10 })
    const v: CameraView = { x: 0, y: 0, zoom: 1, width: 100, height: 100 }
    expect(p.toScreen(new Vec3(0, 1), v).y).toBe(40)
  })
})

describe('isometric', () => {
  const p = isometric({ tile: [64, 32] })
  const v: CameraView = { x: 0, y: 0, zoom: 1, width: 0, height: 0 }

  it('steps half a tile right and down per x, and left and down per y', () => {
    expect(p.toScreen(new Vec3(1, 0), v)).toMatchObject({ x: 32, y: 16 })
    expect(p.toScreen(new Vec3(0, 1), v)).toMatchObject({ x: -32, y: 16 })
  })

  it('lifts by one tile height per unit of z', () => {
    expect(p.toScreen(new Vec3(0, 0, 1), v).y).toBe(-32)
  })

  it('draws things nearer the viewer in front', () => {
    expect(p.depth(new Vec3(2, 2))).toBeGreaterThan(p.depth(new Vec3(1, 2)))
  })

  it('keeps a nearer thing in front of a farther one however high the far one is', () => {
    expect(p.depth(new Vec3(0.5, 0, 0))).toBeGreaterThan(p.depth(new Vec3(0, 0, 1000)))
  })

  it('measures pixelsPerUnit by tile height when the tile is not 2:1', () => {
    expect(isometric({ tile: [64, 40] }).pixelsPerUnit(v)).toBe(40)
  })
})

describe('Camera zoom', () => {
  it('refuses zero, negative and non-finite zoom, so picking never returns NaN', () => {
    const camera = new Camera()
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => (camera.zoom = bad)).toThrow(/positive/)
    }
    expect(camera.zoom).toBe(1)
    camera.zoom = 2
    expect(camera.zoom).toBe(2)
  })
})

describe('projection scales', () => {
  it('refuses a zero, negative or non-finite unit or tile size', () => {
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => topDown({ unit: bad })).toThrow(/unit must be a positive/)
      expect(() => sideScroller({ unit: bad })).toThrow(/unit must be a positive/)
      expect(() => isometric({ tile: [bad, 32] })).toThrow(/tile width must be a positive/)
      expect(() => isometric({ tile: [64, bad] })).toThrow(/tile height must be a positive/)
    }
  })

  it.each([topDown(), sideScroller(), isometric()])('$name refuses to pick through a view with zero zoom', (projection) => {
    for (const zoom of [0, Number.NaN]) {
      expect(() => projection.toWorld({ x: 10, y: 10 }, { ...view, zoom })).toThrow(/view zoom must be a positive/)
    }
  })

  it('refuses a scale so small that dividing by it overflows', () => {
    expect(() => topDown({ unit: Number.MIN_VALUE })).toThrow(/unit must be a positive/)
    expect(() => isometric({ tile: [64, Number.MIN_VALUE] })).toThrow(/tile height must be a positive/)
  })

  it.each([
    topDown({ unit: 1e-300 }),
    sideScroller({ unit: 1e-300 }),
    isometric({ tile: [1e-300, 1e-300] }),
  ])('$name refuses to pick when scale × zoom underflows, instead of returning NaN', (projection) => {
    expect(() => projection.toWorld({ x: 10, y: 10 }, { ...view, zoom: 1e-300 })).toThrow(/× view zoom must be a positive/)
  })
})
