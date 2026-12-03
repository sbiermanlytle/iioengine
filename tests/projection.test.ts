import { describe, expect, it } from 'vitest'
import { isometric, sideScroller, topDown, Vec3, type CameraView, type Projection } from '../src'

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
})
