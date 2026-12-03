import type { XY } from '../math/vec.js'

/**
 * What an entity collides with, in world units on the ground plane, centred on the entity's
 * position plus `offset`. Colliders are not rotated with the entity.
 */
export type Collider =
  | { readonly box: readonly [number, number]; readonly offset?: readonly [number, number] }
  | { readonly circle: number; readonly offset?: readonly [number, number] }

export type Shape2D =
  | { kind: 'box'; x: number; y: number; hw: number; hh: number }
  | { kind: 'circle'; x: number; y: number; r: number }

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function resolveCollider(collider: Collider, at: XY): Shape2D {
  const x = at.x + (collider.offset?.[0] ?? 0)
  const y = at.y + (collider.offset?.[1] ?? 0)
  if ('box' in collider) return { kind: 'box', x, y, hw: collider.box[0] / 2, hh: collider.box[1] / 2 }
  return { kind: 'circle', x, y, r: collider.circle }
}

export function boundsOf(s: Shape2D): Bounds {
  const hw = s.kind === 'box' ? s.hw : s.r
  const hh = s.kind === 'box' ? s.hh : s.r
  return { minX: s.x - hw, minY: s.y - hh, maxX: s.x + hw, maxY: s.y + hh }
}

function sign(v: number): number {
  return v < 0 ? -1 : 1
}

function boxBox(a: Extract<Shape2D, { kind: 'box' }>, b: Extract<Shape2D, { kind: 'box' }>): XY | null {
  const dx = a.x - b.x
  const px = a.hw + b.hw - Math.abs(dx)
  if (px <= 0) return null
  const dy = a.y - b.y
  const py = a.hh + b.hh - Math.abs(dy)
  if (py <= 0) return null
  return px < py ? { x: sign(dx) * px, y: 0 } : { x: 0, y: sign(dy) * py }
}

function circleCircle(a: Extract<Shape2D, { kind: 'circle' }>, b: Extract<Shape2D, { kind: 'circle' }>): XY | null {
  const dx = a.x - b.x
  const dy = a.y - b.y
  const d = Math.hypot(dx, dy)
  const r = a.r + b.r
  if (d >= r) return null
  if (d === 0) return { x: r, y: 0 }
  return { x: (dx / d) * (r - d), y: (dy / d) * (r - d) }
}

function circleBox(c: Extract<Shape2D, { kind: 'circle' }>, b: Extract<Shape2D, { kind: 'box' }>): XY | null {
  const dx = c.x - b.x
  const dy = c.y - b.y
  const inside = Math.abs(dx) <= b.hw && Math.abs(dy) <= b.hh
  if (inside) {
    const px = b.hw + c.r - Math.abs(dx)
    const py = b.hh + c.r - Math.abs(dy)
    return px < py ? { x: sign(dx) * px, y: 0 } : { x: 0, y: sign(dy) * py }
  }
  const nx = Math.min(Math.max(c.x, b.x - b.hw), b.x + b.hw)
  const ny = Math.min(Math.max(c.y, b.y - b.hh), b.y + b.hh)
  const ox = c.x - nx
  const oy = c.y - ny
  const d = Math.hypot(ox, oy)
  if (d >= c.r) return null
  return { x: (ox / d) * (c.r - d), y: (oy / d) * (c.r - d) }
}

/**
 * Returns the smallest move that takes `a` out of `b`, or null if they do not overlap.
 * Shapes that only touch do not overlap.
 */
export function overlap(a: Shape2D, b: Shape2D): XY | null {
  if (a.kind === 'box' && b.kind === 'box') return boxBox(a, b)
  if (a.kind === 'circle' && b.kind === 'circle') return circleCircle(a, b)
  if (a.kind === 'circle' && b.kind === 'box') return circleBox(a, b)
  if (a.kind === 'box' && b.kind === 'circle') {
    const m = circleBox(b, a)
    return m && { x: -m.x, y: -m.y }
  }
  return null
}
