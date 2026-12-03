import type { CameraView } from '../core/camera.js'
import { Vec2, Vec3, type XY, type XYZ } from '../math/vec.js'

/**
 * Decides how the world looks on screen: where a world position is drawn, which way a click
 * points back into the world, and what is drawn in front of what.
 */
export interface Projection {
  readonly name: string
  /** Default sprite anchor for this view: centre for top-down, bottom-centre for isometric. */
  readonly anchor: readonly [number, number]
  /** World position to screen position in CSS pixels. */
  toScreen(p: XYZ, view: CameraView, out?: Vec2): Vec2
  /** Screen position to the world position on the ground (z = 0). */
  toWorld(s: XY, view: CameraView, out?: Vec3): Vec3
  /** Sort key within a layer: higher draws in front. Ties are left to the caller (Game draws lower z first). */
  depth(p: XYZ): number
  /**
   * Screen pixels per world unit for things drawn upright: sprites and shapes that are not `flat`.
   * In top-down and side-scroller views every world unit has this length on screen. Isometric
   * foreshortens the ground, so there it is the length of one unit of height (z); ground lengths
   * come out longer, and `flat` shapes are projected point by point instead.
   */
  pixelsPerUnit(view: CameraView): number
}

/**
 * Every scale here divides when picking, so one that is zero, negative, non-finite, or so small
 * that dividing by it overflows would turn ground positions into NaN or Infinity. Options are
 * checked once; on each `toWorld` the scale actually divided by (option × view zoom) is checked,
 * since two small but valid numbers can multiply to zero.
 */
function positive(what: string, value: number): number {
  if (!(value > 0) || !Number.isFinite(value) || !Number.isFinite(1 / value)) {
    throw new RangeError(`iio: ${what} must be a positive number that can be divided by, got ${value}`)
  }
  return value
}

export interface TopDownOptions {
  /** Screen pixels per world unit at zoom 1. */
  readonly unit?: number
}

/** Looking straight down. x goes right, y goes down. Things lower on screen draw in front. */
export function topDown(options: TopDownOptions = {}): Projection {
  const unit = positive('unit', options.unit ?? 32)
  return {
    name: 'topDown',
    anchor: [0.5, 0.5],
    toScreen(p, v, out = new Vec2()) {
      const s = unit * v.zoom
      return out.set((p.x - v.x) * s + v.width / 2, (p.y - v.y) * s + v.height / 2)
    },
    toWorld(p, v, out = new Vec3()) {
      const s = positive('unit × view zoom', unit * positive('view zoom', v.zoom))
      return out.set((p.x - v.width / 2) / s + v.x, (p.y - v.height / 2) / s + v.y, 0)
    },
    depth: (p) => p.y,
    pixelsPerUnit: (v) => unit * v.zoom,
  }
}

export interface SideScrollerOptions {
  readonly unit?: number
  /** Downward acceleration in world units per second², for platformer behaviours. */
  readonly gravity?: number
}

export interface SideScrollerProjection extends Projection {
  readonly gravity: number
}

/** Seen from the side. x goes right, y goes up. Draw order comes from layers only. */
export function sideScroller(options: SideScrollerOptions = {}): SideScrollerProjection {
  const unit = positive('unit', options.unit ?? 32)
  return {
    name: 'sideScroller',
    anchor: [0.5, 0.5],
    gravity: options.gravity ?? 30,
    toScreen(p, v, out = new Vec2()) {
      const s = unit * v.zoom
      return out.set((p.x - v.x) * s + v.width / 2, -(p.y - v.y) * s + v.height / 2)
    },
    toWorld(p, v, out = new Vec3()) {
      const s = positive('unit × view zoom', unit * positive('view zoom', v.zoom))
      return out.set((p.x - v.width / 2) / s + v.x, -(p.y - v.height / 2) / s + v.y, 0)
    },
    depth: () => 0,
    pixelsPerUnit: (v) => unit * v.zoom,
  }
}

export interface IsometricOptions {
  /** Width and height in pixels of one ground tile's diamond at zoom 1. */
  readonly tile?: readonly [number, number]
}

/**
 * Isometric (2:1 dimetric by default). World x runs down-right, y runs down-left, and z lifts
 * things up by one tile height per unit. Things nearer the viewer (higher x + y) draw in front,
 * however high they are.
 */
export function isometric(options: IsometricOptions = {}): Projection {
  const [tw, th] = options.tile ?? [64, 32]
  positive('tile width', tw)
  positive('tile height', th)
  const hw = tw / 2
  const hh = th / 2
  return {
    name: 'isometric',
    anchor: [0.5, 1],
    toScreen(p, v, out = new Vec2()) {
      const sx = (p.x - p.y - (v.x - v.y)) * hw
      const sy = (p.x + p.y - (v.x + v.y)) * hh - p.z * th
      return out.set(sx * v.zoom + v.width / 2, sy * v.zoom + v.height / 2)
    },
    toWorld(p, v, out = new Vec3()) {
      const zoom = positive('view zoom', v.zoom)
      const sx = positive('tile width × view zoom', hw * zoom)
      const sy = positive('tile height × view zoom', hh * zoom)
      const a = (p.x - v.width / 2) / sx + (v.x - v.y)
      const b = (p.y - v.height / 2) / sy + (v.x + v.y)
      return out.set((a + b) / 2, (b - a) / 2, 0)
    },
    depth: (p) => p.x + p.y,
    pixelsPerUnit: (v) => th * v.zoom,
  }
}
