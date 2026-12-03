import { describe, expect, it } from 'vitest'
import { CanvasRenderer, line, poly, rect, type DrawParams, type Shape } from '../src'

/** A 2D context that records the path points it is given, after translate(). */
function recorder() {
  let origin = [0, 0]
  const points: number[][] = []
  const ctx = new Proxy(
    {
      translate: (x: number, y: number) => (origin = [x, y]),
      moveTo: (x: number, y: number) => points.push([origin[0]! + x, origin[1]! + y]),
      lineTo: (x: number, y: number) => points.push([origin[0]! + x, origin[1]! + y]),
      rect: (x: number, y: number, w: number, h: number) =>
        points.push([origin[0]! + x, origin[1]! + y], [origin[0]! + x + w, origin[1]! + y + h]),
    } as Record<string, unknown>,
    { get: (target, key: string) => target[key] ?? (() => {}) },
  )
  const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement
  return { renderer: new CanvasRenderer(canvas), points }
}

function bounds(shape: Shape, anchor: readonly [number, number]): number[] {
  const { renderer, points } = recorder()
  const p: DrawParams = { x: 50, y: 50, rotation: 0, scale: 1, alpha: 1, anchor }
  renderer.drawShape(shape, p)
  const xs = points.map((pt) => pt[0]!)
  const ys = points.map((pt) => pt[1]!)
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

describe('CanvasRenderer', () => {
  it('places a polygon by its anchor, like a rectangle of the same size', () => {
    const square = poly([[0, 0], [10, 0], [10, 10], [0, 10]], 'red')
    for (const anchor of [[0, 0], [0.5, 0.5], [1, 1], [0.5, 1]] as const) {
      expect(bounds(square, anchor)).toEqual(bounds(rect(10, 'red'), anchor))
    }
  })

  it('anchors a polygon by its bounding box wherever its points start', () => {
    const offset = poly([[-20, 5], [-10, 5], [-10, 15], [-20, 15]], 'red')
    expect(bounds(offset, [0.5, 0.5])).toEqual([45, 45, 55, 55])
  })

  it('anchors a line by its bounding box', () => {
    expect(bounds(line([0, 0], [10, 0]), [0.5, 0.5])).toEqual([45, 50, 55, 50])
  })
})
