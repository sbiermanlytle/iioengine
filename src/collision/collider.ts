import type { XY } from '../math/vec.js'
import { frameAt, type Sprite } from '../sprite.js'

type Point = readonly [number, number]

/**
 * What an entity collides with, in world units on the ground plane, centred on the entity's
 * position plus `offset`.
 *
 * - `box: [w, h]` and `circle: r` stay upright whatever the entity's rotation: a box is always
 *   axis-aligned, which suits tiles and platformer hitboxes.
 * - `ellipse: [rx, ry]`, `poly: [[x, y], ...]` and `line: [[x1, y1], [x2, y2]]` turn with the
 *   entity's own `rotation`, about its position (so `offset` turns too). Write a box that should
 *   turn as a four-point `poly`.
 *
 * A `poly` must be convex, with at least three points in either winding order; anything else
 * throws when it is first used. A `line` is a segment with no thickness.
 */
export type Collider =
  | { readonly box: readonly [number, number]; readonly offset?: Point }
  | { readonly circle: number; readonly offset?: Point }
  | { readonly ellipse: readonly [number, number]; readonly offset?: Point }
  | { readonly poly: readonly Point[]; readonly offset?: Point }
  | { readonly line: readonly [Point, Point]; readonly offset?: Point }

/**
 * A collider placed in the world. `x` and `y` are the centre of a box, circle or ellipse, and the
 * point a polygon or line turns about. Polygon and line points are in world units, already turned.
 */
export type Shape2D =
  | { kind: 'box'; x: number; y: number; hw: number; hh: number }
  | { kind: 'circle'; x: number; y: number; r: number }
  | { kind: 'ellipse'; x: number; y: number; rx: number; ry: number; angle: number }
  | { kind: 'poly'; x: number; y: number; points: readonly XY[] }
  | { kind: 'line'; x: number; y: number; points: readonly [XY, XY] }

/** An axis-aligned box in world units, from its smallest to its largest x and y. */
export interface Bounds {
  /** Left edge (smallest x). */
  minX: number
  /** Smallest y. */
  minY: number
  /** Right edge (largest x). */
  maxX: number
  /** Largest y. */
  maxY: number
}

/** Overlaps this small or smaller count as touching, so rounding in turned shapes does not collide. */
const EPSILON = 1e-9

/** Polygons already checked for convexity. */
const convexChecked = new WeakSet<readonly Point[]>()

function checkConvex(points: readonly Point[]): void {
  if (convexChecked.has(points)) return
  const n = points.length
  if (n < 3) throw new RangeError(`iio: a poly collider needs at least 3 points, got ${n}`)
  let area = 0
  let turning = 0
  let sign = 0
  for (let i = 0; i < n; i++) {
    const [ax, ay] = points[i]!
    const [bx, by] = points[(i + 1) % n]!
    const [cx, cy] = points[(i + 2) % n]!
    if (![ax, ay].every(Number.isFinite)) throw new RangeError('iio: poly collider points must be finite numbers')
    area += ax * by - bx * ay
    const e1x = bx - ax
    const e1y = by - ay
    const e2x = cx - bx
    const e2y = cy - by
    const cross = e1x * e2y - e1y * e2x
    if (Math.abs(cross) > EPSILON) {
      const s = Math.sign(cross)
      if (sign !== 0 && s !== sign) throw new RangeError('iio: a poly collider must be convex')
      sign = s
    }
    turning += Math.atan2(cross, e1x * e2x + e1y * e2y)
  }
  // A star drawn in one stroke turns the same way at every corner but goes round twice.
  if (Math.abs(area) <= EPSILON || Math.abs(Math.abs(turning) - Math.PI * 2) > 1e-6) {
    throw new RangeError('iio: a poly collider must be convex, with non-zero area')
  }
  convexChecked.add(points)
}

/** Places a collider at `at`, turned by `rotation` radians if it is an ellipse, polygon or line. */
export function resolveCollider(collider: Collider, at: XY, rotation = 0): Shape2D {
  const ox = collider.offset?.[0] ?? 0
  const oy = collider.offset?.[1] ?? 0
  if ('box' in collider) return { kind: 'box', x: at.x + ox, y: at.y + oy, hw: collider.box[0] / 2, hh: collider.box[1] / 2 }
  if ('circle' in collider) return { kind: 'circle', x: at.x + ox, y: at.y + oy, r: collider.circle }
  const c = Math.cos(rotation)
  const s = Math.sin(rotation)
  const place = (x: number, y: number): XY => ({ x: at.x + (x + ox) * c - (y + oy) * s, y: at.y + (x + ox) * s + (y + oy) * c })
  if ('ellipse' in collider) {
    const centre = place(0, 0)
    return { kind: 'ellipse', x: centre.x, y: centre.y, rx: collider.ellipse[0], ry: collider.ellipse[1], angle: rotation }
  }
  if ('poly' in collider) {
    checkConvex(collider.poly)
    return { kind: 'poly', x: at.x, y: at.y, points: collider.poly.map(([x, y]) => place(x, y)) }
  }
  const [from, to] = collider.line
  return { kind: 'line', x: at.x, y: at.y, points: [place(from[0], from[1]), place(to[0], to[1])] }
}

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

/**
 * The ellipse as a matrix [a, b, c, d] whose columns (a, c) and (b, d) are its turned radii, so
 * its points are the centre plus M · (cos t, sin t).
 */
function ellipseMatrix(rx: number, ry: number, angle: number): [number, number, number, number] {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [rx * c, -ry * s, rx * s, ry * c]
}

/** The smallest axis-aligned box holding a placed shape. */
export function boundsOf(s: Shape2D): Bounds {
  switch (s.kind) {
    case 'box':
      return { minX: s.x - s.hw, minY: s.y - s.hh, maxX: s.x + s.hw, maxY: s.y + s.hh }
    case 'circle':
      return { minX: s.x - s.r, minY: s.y - s.r, maxX: s.x + s.r, maxY: s.y + s.r }
    case 'ellipse': {
      const [a, b, c, d] = ellipseMatrix(s.rx, s.ry, s.angle)
      const hw = Math.hypot(a, b)
      const hh = Math.hypot(c, d)
      return { minX: s.x - hw, minY: s.y - hh, maxX: s.x + hw, maxY: s.y + hh }
    }
    case 'poly':
    case 'line': {
      const out = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
      for (const p of s.points) {
        out.minX = Math.min(out.minX, p.x)
        out.minY = Math.min(out.minY, p.y)
        out.maxX = Math.max(out.maxX, p.x)
        out.maxY = Math.max(out.maxY, p.y)
      }
      return out
    }
  }
}

/** Whether two placed shapes are the same shape, size, place and turn. */
export function samePlace(a: Shape2D, b: Shape2D): boolean {
  if (a.kind !== b.kind || a.x !== b.x || a.y !== b.y) return false
  if (a.kind === 'box' && b.kind === 'box') return a.hw === b.hw && a.hh === b.hh
  if (a.kind === 'circle' && b.kind === 'circle') return a.r === b.r
  if (a.kind === 'ellipse' && b.kind === 'ellipse') return a.angle === b.angle && a.rx === b.rx && a.ry === b.ry
  if ((a.kind === 'poly' || a.kind === 'line') && (b.kind === 'poly' || b.kind === 'line')) {
    return a.points.length === b.points.length && a.points.every((p, i) => p.x === b.points[i]!.x && p.y === b.points[i]!.y)
  }
  return true
}

/** Whether `p` is inside the shape or on its edge. A line contains only the points on it. */
export function containsPoint(s: Shape2D, p: XY): boolean {
  switch (s.kind) {
    case 'box':
      return Math.abs(p.x - s.x) <= s.hw && Math.abs(p.y - s.y) <= s.hh
    case 'circle':
      return (p.x - s.x) ** 2 + (p.y - s.y) ** 2 <= s.r * s.r
    case 'ellipse': {
      const w = toUnit(ellipseMatrix(s.rx, s.ry, s.angle), p.x - s.x, p.y - s.y)
      return w.x * w.x + w.y * w.y <= 1
    }
    case 'poly': {
      // Even-odd crossings, so a concave sprite outline works too; points on an edge count as inside.
      const pts = s.points
      let inside = false
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const a = pts[i]!
        const b = pts[j]!
        if (onSegment(p, a, b)) return true
        if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
      }
      return inside
    }
    case 'line':
      return onSegment(p, s.points[0], s.points[1])
  }
}

function onSegment(p: XY, a: XY, b: XY): boolean {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)) <= EPSILON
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

/*
 * Every other pair goes through the separating axis test. Boxes, polygons and lines are hulls:
 * corner points, plus the axes their edges face. Circles and ellipses are rounds: a centre and a
 * matrix taking the unit circle onto them. Two convex shapes are apart exactly when their shadows
 * on some axis are apart, and these axes are enough to find one:
 *
 * - hull and hull: every edge normal of both (and a line's own direction).
 * - hull and round: the hull's edge normals, plus the axis from the round to the hull corner
 *   nearest it. Measured in the round's own space, where it is a unit circle, this is the circle
 *   and polygon test; the axis is mapped back to the world, which keeps any gap it shows.
 * - round and round: in each one's space, the axis to the nearest point of the other, plus the
 *   centre line and both rounds' own axes.
 *
 * The push returned is the smallest along these axes. When an ellipse or circle is involved the
 * shortest push can point between them, so more axes are tried and the best is refined; any axis
 * tried gives a push that separates the shapes, so the result always does.
 */

type Matrix = readonly [number, number, number, number]

interface Hull {
  readonly kind: 'hull'
  readonly points: readonly XY[]
  readonly axes: readonly XY[]
}

interface Round {
  readonly kind: 'round'
  readonly x: number
  readonly y: number
  readonly m: Matrix
}

type Convex = Hull | Round

function convexOf(s: Shape2D): Convex {
  switch (s.kind) {
    case 'box':
      return {
        kind: 'hull',
        points: [
          { x: s.x - s.hw, y: s.y - s.hh },
          { x: s.x + s.hw, y: s.y - s.hh },
          { x: s.x + s.hw, y: s.y + s.hh },
          { x: s.x - s.hw, y: s.y + s.hh },
        ],
        axes: [
          { x: 1, y: 0 },
          { x: 0, y: 1 },
        ],
      }
    case 'circle':
      return { kind: 'round', x: s.x, y: s.y, m: [s.r, 0, 0, s.r] }
    case 'ellipse':
      return { kind: 'round', x: s.x, y: s.y, m: ellipseMatrix(s.rx, s.ry, s.angle) }
    case 'poly':
      return { kind: 'hull', points: s.points, axes: s.points.map((a, i) => edgeNormal(a, s.points[(i + 1) % s.points.length]!)) }
    case 'line': {
      const [a, b] = s.points
      return { kind: 'hull', points: s.points, axes: [edgeNormal(a, b), { x: b.x - a.x, y: b.y - a.y }] }
    }
  }
}

function edgeNormal(a: XY, b: XY): XY {
  return { x: b.y - a.y, y: a.x - b.x }
}

/** M⁻¹ · (x, y): a world offset from a round's centre, in the space where the round is a unit circle. */
function toUnit([a, b, c, d]: Matrix, x: number, y: number): XY {
  const det = a * d - b * c
  return { x: (d * x - b * y) / det, y: (a * y - c * x) / det }
}

/** M⁻ᵀ · w: an axis in a round's unit space, as the world axis that orders points the same way. */
function axisToWorld([a, b, c, d]: Matrix, w: XY): XY {
  const det = a * d - b * c
  return { x: (d * w.x - c * w.y) / det, y: (a * w.y - b * w.x) / det }
}

/** The axis from `r` towards the hull corner nearest it, measured in `r`'s unit space. */
function cornerAxis(h: Hull, r: Round): XY {
  let best: XY = { x: 0, y: 0 }
  let bestD = Infinity
  for (const p of h.points) {
    const w = toUnit(r.m, p.x - r.x, p.y - r.y)
    const d = w.x * w.x + w.y * w.y
    if (d < bestD) {
      bestD = d
      best = w
    }
  }
  return axisToWorld(r.m, best)
}

const ROUND_SAMPLES = 32
const GOLDEN = (Math.sqrt(5) - 1) / 2

/** The axis from `a` towards the nearest point of `b`'s edge, measured in `a`'s unit space. */
function nearestAxis(a: Round, b: Round): XY {
  const k = toUnit(a.m, b.x - a.x, b.y - a.y)
  // L = A⁻¹ · B, taking `b`'s unit circle into `a`'s unit space.
  const col0 = toUnit(a.m, b.m[0], b.m[2])
  const col1 = toUnit(a.m, b.m[1], b.m[3])
  const at = (t: number): XY => {
    const c = Math.cos(t)
    const s = Math.sin(t)
    return { x: k.x + col0.x * c + col1.x * s, y: k.y + col0.y * c + col1.y * s }
  }
  const dist = (t: number): number => {
    const p = at(t)
    return p.x * p.x + p.y * p.y
  }
  let bestT = 0
  let bestD = Infinity
  for (let i = 0; i < ROUND_SAMPLES; i++) {
    const t = (i / ROUND_SAMPLES) * Math.PI * 2
    const d = dist(t)
    if (d < bestD) {
      bestD = d
      bestT = t
    }
  }
  // Golden-section search between the neighbouring samples.
  const step = (Math.PI * 2) / ROUND_SAMPLES
  let lo = bestT - step
  let hi = bestT + step
  let x1 = hi - GOLDEN * (hi - lo)
  let x2 = lo + GOLDEN * (hi - lo)
  let f1 = dist(x1)
  let f2 = dist(x2)
  for (let i = 0; i < 60; i++) {
    if (f1 < f2) {
      hi = x2
      x2 = x1
      f2 = f1
      x1 = hi - GOLDEN * (hi - lo)
      f1 = dist(x1)
    } else {
      lo = x1
      x1 = x2
      f1 = f2
      x2 = lo + GOLDEN * (hi - lo)
      f2 = dist(x2)
    }
  }
  return axisToWorld(a.m, at((lo + hi) / 2))
}

function roundAxes(r: Round): XY[] {
  return [
    { x: r.m[0], y: r.m[2] },
    { x: r.m[1], y: r.m[3] },
  ]
}

function project(s: Convex, nx: number, ny: number): [number, number] {
  if (s.kind === 'round') {
    const centre = s.x * nx + s.y * ny
    const reach = Math.hypot(s.m[0] * nx + s.m[2] * ny, s.m[1] * nx + s.m[3] * ny)
    return [centre - reach, centre + reach]
  }
  let min = Infinity
  let max = -Infinity
  for (const p of s.points) {
    const d = p.x * nx + p.y * ny
    if (d < min) min = d
    if (d > max) max = d
  }
  return [min, max]
}

function separatingAxes(a: Convex, b: Convex): XY[] {
  if (a.kind === 'hull' && b.kind === 'hull') return [...a.axes, ...b.axes]
  if (a.kind === 'hull' && b.kind === 'round') return [...a.axes, cornerAxis(a, b)]
  if (a.kind === 'round' && b.kind === 'hull') return [...b.axes, cornerAxis(b, a)]
  const ra = a as Round
  const rb = b as Round
  return [nearestAxis(ra, rb), nearestAxis(rb, ra), { x: rb.x - ra.x, y: rb.y - ra.y }, ...roundAxes(ra), ...roundAxes(rb)]
}

/** How far `a` must move along the unit axis to clear `b`, signed by direction, or null if they are apart on it. */
function pushAlong(a: Convex, b: Convex, nx: number, ny: number): number | null {
  const [a0, a1] = project(a, nx, ny)
  const [b0, b1] = project(b, nx, ny)
  // Moving `a` back by `back`, or on by `on`, along the axis clears `b`.
  const back = a1 - b0
  const on = b1 - a0
  if (back <= EPSILON || on <= EPSILON) return null
  return back < on ? -back : on
}

/** Extra evenly spread axes tried when a round is involved, so the search below starts near the shortest push. */
const SPREAD_AXES = 16

function sat(a: Convex, b: Convex): XY | null {
  const axes = separatingAxes(a, b)
  const curved = a.kind === 'round' || b.kind === 'round'
  if (curved) {
    for (let i = 0; i < SPREAD_AXES; i++) {
      const t = (i / SPREAD_AXES) * Math.PI
      axes.push({ x: Math.cos(t), y: Math.sin(t) })
    }
  }
  let best = Infinity
  let nx = 0
  let ny = 0
  let push = 0
  for (const axis of axes) {
    const len = Math.hypot(axis.x, axis.y)
    if (!(len > EPSILON) || !Number.isFinite(len)) continue
    const along = pushAlong(a, b, axis.x / len, axis.y / len)
    if (along === null) return null
    if (Math.abs(along) < best) {
      best = Math.abs(along)
      nx = axis.x / len
      ny = axis.y / len
      push = along
    }
  }
  if (best === Infinity) return null
  // With a curved side the shortest push can lie between the axes tried. The push needed along an
  // axis changes smoothly with its angle there, so search the neighbourhood of the best one.
  if (curved) {
    const depth = (t: number): number => Math.abs(pushAlong(a, b, Math.cos(t), Math.sin(t)) ?? 0)
    const angle = Math.atan2(ny, nx)
    let lo = angle - Math.PI / SPREAD_AXES
    let hi = angle + Math.PI / SPREAD_AXES
    for (let i = 0; i < 60; i++) {
      const m1 = hi - GOLDEN * (hi - lo)
      const m2 = lo + GOLDEN * (hi - lo)
      if (depth(m1) < depth(m2)) hi = m2
      else lo = m1
    }
    const t = (lo + hi) / 2
    const along = pushAlong(a, b, Math.cos(t), Math.sin(t))
    if (along !== null && Math.abs(along) < best) {
      nx = Math.cos(t)
      ny = Math.sin(t)
      push = along
    }
  }
  // `+ 0` turns -0 into 0.
  return { x: nx * push + 0, y: ny * push + 0 }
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
  return sat(convexOf(a), convexOf(b))
}
