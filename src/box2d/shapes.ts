/**
 * iio colliders as Box2D shapes. `shapeOf` turns a collider into a plain description (validating it
 * without touching Box2D); `createShape` builds it on a body and deletes every Box2D value it made.
 */
import type { b2BodyId, b2ShapeDef, b2ShapeId, Box2DModule } from 'box2d3-wasm'
import { resolveCollider, type Collider } from '../kernel/collision/collider.js'

type Point = readonly [number, number]

/** The most points a Box2D polygon has. */
export const MAX_POLYGON_POINTS = 8

/** A collider as Box2D sees it, in the body's local coordinates. */
export type ShapeSpec =
  | { readonly kind: 'polygon'; readonly points: readonly Point[] }
  | { readonly kind: 'circle'; readonly center: Point; readonly radius: number }
  | { readonly kind: 'segment'; readonly a: Point; readonly b: Point }

/**
 * How much larger than an inscribed octagon the fitted one is, so its area equals the ellipse's:
 * an octagon inscribed in a unit circle has area 2√2, the circle π.
 */
const OCTAGON_SCALE = Math.sqrt(Math.PI / (2 * Math.SQRT2))

/**
 * The Box2D shape for a collider. Throws for a collider Box2D cannot take: a `poly` that is not
 * convex (iio's own check) or has more than 8 points, or sizes that are not positive and finite.
 *
 * - `box` is an offset rectangle polygon.
 * - `circle` is a circle centred on the offset.
 * - `poly` is the same polygon, offset.
 * - `line` is a segment, offset.
 * - `ellipse` is an 8-point polygon with the ellipse's area, flat at its top and bottom: Box2D has
 *   no ellipses, so this is approximate.
 */
export function shapeOf(collider: Collider): ShapeSpec {
  const [ox, oy] = collider.offset ?? [0, 0]
  finite('offset', ox, oy)
  if ('box' in collider) {
    const [w, h] = collider.box
    positive('box size', w, h)
    const hw = w / 2
    const hh = h / 2
    return {
      kind: 'polygon',
      points: [
        [ox - hw, oy - hh],
        [ox + hw, oy - hh],
        [ox + hw, oy + hh],
        [ox - hw, oy + hh],
      ],
    }
  }
  if ('circle' in collider) {
    positive('circle radius', collider.circle)
    return { kind: 'circle', center: [ox, oy], radius: collider.circle }
  }
  if ('ellipse' in collider) {
    const [rx, ry] = collider.ellipse
    positive('ellipse radii', rx, ry)
    const points: Point[] = []
    for (let i = 0; i < MAX_POLYGON_POINTS; i++) {
      const t = ((i + 0.5) / MAX_POLYGON_POINTS) * Math.PI * 2
      points.push([ox + rx * OCTAGON_SCALE * Math.cos(t), oy + ry * OCTAGON_SCALE * Math.sin(t)])
    }
    return { kind: 'polygon', points }
  }
  if ('poly' in collider) {
    // iio's own check: at least three points, finite, convex, with area.
    resolveCollider(collider, { x: 0, y: 0 })
    const n = collider.poly.length
    if (n > MAX_POLYGON_POINTS) {
      throw new RangeError(
        `iio box2d: a poly collider on a body can have at most ${MAX_POLYGON_POINTS} points (Box2D's limit), got ${n}. ` +
          'Simplify it, or split it across child entities with bodies of their own.',
      )
    }
    return { kind: 'polygon', points: collider.poly.map(([x, y]) => [x + ox, y + oy] as const) }
  }
  const [a, b] = collider.line
  finite('line points', a[0], a[1], b[0], b[1])
  if (a[0] === b[0] && a[1] === b[1]) throw new RangeError('iio box2d: a line collider needs two different points')
  return { kind: 'segment', a: [a[0] + ox, a[1] + oy], b: [b[0] + ox, b[1] + oy] }
}

/**
 * The collider iio should use while the entity has a body: one that turns with `rotation` exactly
 * as the Box2D shape turns with the body. A `box` (always upright in iio) becomes the same
 * rectangle as a four-point `poly`, and a `circle` with an `offset` (whose offset iio does not
 * turn) becomes an `ellipse` with equal radii. Every other collider is returned as it is.
 */
export function turningCollider(collider: Collider): Collider {
  if ('box' in collider) {
    const [w, h] = collider.box
    const poly: Point[] = [
      [-w / 2, -h / 2],
      [w / 2, -h / 2],
      [w / 2, h / 2],
      [-w / 2, h / 2],
    ]
    return collider.offset ? { poly, offset: collider.offset } : { poly }
  }
  if ('circle' in collider && collider.offset) {
    return { ellipse: [collider.circle, collider.circle], offset: collider.offset }
  }
  return collider
}

/** The shape moved to `at` and turned by `rotation` about it, for shapes on a body at the origin. */
export function placeShape(spec: ShapeSpec, x: number, y: number, rotation: number): ShapeSpec {
  const c = Math.cos(rotation)
  const s = Math.sin(rotation)
  const place = ([px, py]: Point): Point => [x + px * c - py * s, y + px * s + py * c]
  switch (spec.kind) {
    case 'polygon':
      return { kind: 'polygon', points: spec.points.map(place) }
    case 'circle':
      return { kind: 'circle', center: place(spec.center), radius: spec.radius }
    case 'segment':
      return { kind: 'segment', a: place(spec.a), b: place(spec.b) }
  }
}

/** Builds the shape on the body. Throws if Box2D rejects the polygon as degenerate. */
export function createShape(m: Box2DModule, bodyId: b2BodyId, def: b2ShapeDef, spec: ShapeSpec): b2ShapeId {
  switch (spec.kind) {
    case 'circle': {
      const circle = new m.b2Circle()
      const center = new m.b2Vec2(spec.center[0], spec.center[1])
      circle.center = center
      circle.radius = spec.radius
      const id = m.b2CreateCircleShape(bodyId, def, circle)
      center.delete()
      circle.delete()
      return id
    }
    case 'segment': {
      const segment = new m.b2Segment()
      const a = new m.b2Vec2(spec.a[0], spec.a[1])
      const b = new m.b2Vec2(spec.b[0], spec.b[1])
      segment.point1 = a
      segment.point2 = b
      const id = m.b2CreateSegmentShape(bodyId, def, segment)
      a.delete()
      b.delete()
      segment.delete()
      return id
    }
    case 'polygon': {
      const points = spec.points.map(([x, y]) => new m.b2Vec2(x, y))
      const hull = m.b2ComputeHull(points)
      for (const p of points) p.delete()
      if (hull.count < 3) {
        hull.delete()
        throw new RangeError('iio box2d: Box2D cannot make a polygon from this collider; it is too small or too thin')
      }
      const polygon = m.b2MakePolygon(hull, 0)
      hull.delete()
      const id = m.b2CreatePolygonShape(bodyId, def, polygon)
      polygon.delete()
      return id
    }
  }
}

function finite(what: string, ...values: number[]): void {
  if (!values.every(Number.isFinite)) throw new RangeError(`iio box2d: ${what} must be finite numbers`)
}

function positive(what: string, ...values: number[]): void {
  if (!values.every((v) => v > 0 && Number.isFinite(v))) {
    throw new RangeError(`iio box2d: ${what} must be more than 0 and finite`)
  }
}
