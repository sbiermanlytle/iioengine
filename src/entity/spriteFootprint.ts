import { frameAt, type Sprite } from '../browser/sprite.js'
import type { Shape2D } from '../kernel/collision/collider.js'
import type { XY } from '../kernel/math/vec.js'

type Point = readonly [number, number]

/**
 * The ground area a sprite covers when an entity has no collider, for `Entity.contains`. `flat`
 * shapes lie as drawn, around `at`. Upright sprites (other shapes, and images or animations with a
 * `size`) count as standing on their bounding box centred on `at`, whatever their anchor, since in
 * isometric and three-quarter views the art rises above that footprint. Pass `anchor` for a `fixed`
 * entity, whose sprite is measured in screen pixels and placed by its anchor exactly as drawn.
 * Text, images without a `size` outside `fixed` entities, and sprite kinds not listed here have no
 * footprint.
 */
export function spriteFootprint(
  sprite: Sprite,
  at: XY,
  rotation: number,
  scale: number,
  animTime: number,
  anchor?: Point,
): Shape2D | null {
  let local: Point[]
  switch (sprite.kind) {
    case 'text':
      return null
    case 'image':
    case 'animation': {
      const frame = sprite.kind === 'image' ? sprite.frame : frameAt(sprite, animTime)
      const size: Point | null = sprite.size ?? (anchor ? [frame.w, frame.h] : null)
      if (!size) return null
      local = rectPoints(size[0], size[1])
      break
    }
    case 'rect':
      local = rectPoints(sprite.size[0], sprite.size[1])
      break
    case 'circle': {
      const r = sprite.radius * scale
      const [cx, cy] = anchor ? [(0.5 - anchor[0]) * 2 * r, (0.5 - anchor[1]) * 2 * r] : [0, 0]
      const c = Math.cos(rotation)
      const s = Math.sin(rotation)
      return { kind: 'circle', x: at.x + cx * c - cy * s, y: at.y + cx * s + cy * c, r }
    }
    case 'ellipse': {
      const rx = Math.abs(sprite.radius[0] * scale)
      const ry = Math.abs(sprite.radius[1] * scale)
      const [cx, cy] = anchor ? [(0.5 - anchor[0]) * 2 * rx, (0.5 - anchor[1]) * 2 * ry] : [0, 0]
      const c = Math.cos(rotation)
      const s = Math.sin(rotation)
      return { kind: 'ellipse', x: at.x + cx * c - cy * s, y: at.y + cx * s + cy * c, rx, ry, angle: rotation }
    }
    case 'poly':
      local = [...sprite.points]
      break
    case 'line':
      local = [sprite.from, sprite.to]
      break
    default:
      return null
  }
  const flatShape = 'flat' in sprite && sprite.flat === true
  const pick = anchor ?? (flatShape ? null : ([0.5, 0.5] as const))
  const [px, py] = pick ? anchorPoint(local, pick) : [0, 0]
  const c = Math.cos(rotation)
  const s = Math.sin(rotation)
  const points = local.map(([x, y]): XY => {
    const lx = (x - px) * scale
    const ly = (y - py) * scale
    return { x: at.x + lx * c - ly * s, y: at.y + lx * s + ly * c }
  })
  if (sprite.kind === 'line') return { kind: 'line', x: at.x, y: at.y, points: [points[0]!, points[1]!] }
  return { kind: 'poly', x: at.x, y: at.y, points }
}

function rectPoints(w: number, h: number): Point[] {
  return [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ]
}

/** The point of the points' bounding box that `anchor` picks, as the renderer places it on the entity's position. */
function anchorPoint(points: readonly Point[], anchor: Point): Point {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of points) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  if (minX > maxX) return [0, 0]
  return [minX + anchor[0] * (maxX - minX), minY + anchor[1] * (maxY - minY)]
}
