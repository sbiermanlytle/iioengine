import { describe, expect, it } from 'vitest'
import {
  Camera,
  isometric,
  MAX_SCALE,
  MIN_SCALE,
  sideScroller,
  threeQuarter,
  topDown,
  Vec3,
  type CameraView,
  type Projection,
} from '../src'

const view: CameraView = { x: 3, y: -2, zoom: 1.5, width: 800, height: 600 }

describe.each<[string, Projection]>([
  ['topDown', topDown({ unit: 40 })],
  ['sideScroller', sideScroller({ unit: 40 })],
  ['isometric', isometric({ tile: [64, 32] })],
  ['threeQuarter', threeQuarter({ unit: 40, tilt: 0.6 })],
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

describe('threeQuarter', () => {
  const p = threeQuarter({ unit: 10, tilt: 0.5 })
  const v: CameraView = { x: 0, y: 0, zoom: 1, width: 0, height: 0 }

  it('squashes ground depth by tilt and draws width and height at full size', () => {
    expect(p.toScreen(new Vec3(1, 0), v)).toMatchObject({ x: 10, y: 0 })
    expect(p.toScreen(new Vec3(0, 1), v)).toMatchObject({ x: 0, y: 5 })
    expect(p.toScreen(new Vec3(0, 0, 1), v)).toMatchObject({ x: 0, y: -10 })
  })

  it('stands sprites on their footprint and draws things nearer the bottom in front', () => {
    expect(p.anchor).toEqual([0.5, 1])
    expect(p.depth(new Vec3(0, 5))).toBeGreaterThan(p.depth(new Vec3(0, 4, 3)))
  })

  it('rejects a tilt outside 0.05 to 1', () => {
    for (const tilt of [0, 0.01, 1.5, Number.NaN]) expect(() => threeQuarter({ tilt })).toThrow(/tilt/)
    expect(threeQuarter().tilt).toBe(0.75)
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
  it('refuses a zoom outside 1e-6 to 1e6, so projections never return NaN or Infinity', () => {
    const camera = new Camera()
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, 1e-7, 1e7, Number.MAX_VALUE]) {
      expect(() => (camera.zoom = bad)).toThrow(/camera zoom must be a number from 0.000001 to 1000000/)
    }
    expect(camera.zoom).toBe(1)
    camera.zoom = 2
    expect(camera.zoom).toBe(2)
    camera.zoom = MAX_SCALE
    expect(camera.zoom).toBe(MAX_SCALE)
  })
})

describe('projection scales', () => {
  it('refuses a unit or tile size outside 1e-6 to 1e6', () => {
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, Number.MIN_VALUE, 1e-307, 1e-7, 1e7]) {
      expect(() => topDown({ unit: bad })).toThrow(/unit must be a number from/)
      expect(() => sideScroller({ unit: bad })).toThrow(/unit must be a number from/)
      expect(() => isometric({ tile: [bad, 32] })).toThrow(/tile width must be a number from/)
      expect(() => isometric({ tile: [64, bad] })).toThrow(/tile height must be a number from/)
    }
  })

  it.each([topDown(), sideScroller(), isometric()])('$name refuses a view zoom outside the range', (projection) => {
    for (const zoom of [0, Number.NaN, 1e-7, Number.MAX_VALUE]) {
      const v = { ...view, zoom }
      expect(() => projection.toWorld({ x: 10, y: 10 }, v)).toThrow(/view zoom must be a number from/)
      expect(() => projection.toScreen({ x: 1, y: 2, z: 3 }, v)).toThrow(/view zoom must be a number from/)
      expect(() => projection.pixelsPerUnit(v)).toThrow(/view zoom must be a number from/)
    }
  })

  // The extremes of both ranges together: product 1e-12 or 1e12.
  it.each([
    ['topDown', (s: number) => topDown({ unit: s })],
    ['sideScroller', (s: number) => sideScroller({ unit: s })],
    ['isometric', (s: number) => isometric({ tile: [s, s] })],
  ] as const)('%s stays finite at the smallest and largest scales and zoom', (_, make) => {
    for (const scale of [MIN_SCALE, MAX_SCALE]) {
      const projection = make(scale)
      for (const zoom of [MIN_SCALE, MAX_SCALE]) {
        const v = { ...view, zoom, x: 1e3, y: -1e3 }
        const w = projection.toWorld({ x: 0, y: 1e4 }, v)
        const s = projection.toScreen({ x: 1e6, y: -1e6, z: 1e3 }, v)
        const values = [w.x, w.y, w.z, s.x, s.y, projection.pixelsPerUnit(v)]
        expect(values.every(Number.isFinite), `scale ${scale}, zoom ${zoom}: ${values}`).toBe(true)
      }
    }
  })
})
