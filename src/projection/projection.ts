import type { CameraView } from '../core/camera.js'
import { Vec2, Vec3, type XY, type XYZ } from '../math/vec.js'
import { checkScale } from '../math/scaleRange.js'

/**
 * Decides how the world looks on screen: where a world position is drawn, which way a click
 * points back into the world, and what is drawn in front of what.
 */
export interface Projection {
  /** The view's name: `topDown`, `sideScroller`, `threeQuarter`, `isometric` or `road`. */
  readonly name: string
  /** Default sprite anchor for this view: centre for top-down, bottom-centre for isometric. */
  readonly anchor: readonly [number, number]
  /**
   * Whether world y goes up the screen. Then `poly` and `line` points are read y-up too, and a
   * positive rotation turns counter-clockwise on screen, so shapes follow the world drawn around them.
   */
  readonly yUp?: boolean
  /** World position to screen position in CSS pixels. */
  toScreen(p: XYZ, view: CameraView, out?: Vec2): Vec2
  /** Screen position to the world position on the ground (z = 0). */
  toWorld(s: XY, view: CameraView, out?: Vec3): Vec3
  /**
   * Sort key within a layer: higher draws in front. Ties are left to the caller (Game draws lower z
   * first). `view` is for projections whose order depends on the camera, such as `road`.
   */
  depth(p: XYZ, view?: CameraView): number
  /** Whether something at `p` can be seen at all. Left out, everything is drawn. */
  visible?(p: XYZ, view: CameraView): boolean
  /**
   * Screen pixels per world unit for things drawn upright: sprites and shapes that are not `flat`.
   * In top-down and side-scroller views every world unit has this length on screen. Isometric
   * foreshortens the ground, so there it is the length of one unit of height (z); ground lengths
   * come out longer, and `flat` shapes are projected point by point instead. With perspective
   * (`road`) it depends on how far away `p` is.
   */
  pixelsPerUnit(view: CameraView, p?: XYZ): number
}

/** The view's zoom, checked on every call since a view can be built by hand, not only by `Camera`. */
function zoomOf(v: CameraView): number {
  return checkScale('view zoom', v.zoom)
}

/** Options for `topDown()`. */
export interface TopDownOptions {
  /** Screen pixels per world unit at zoom 1, from 1e-6 to 1e6. Defaults to 32. */
  readonly unit?: number
}

/** Looking straight down. x goes right, y goes down. Things lower on screen draw in front. */
export function topDown(options: TopDownOptions = {}): Projection {
  const unit = checkScale('unit', options.unit ?? 32)
  return {
    name: 'topDown',
    anchor: [0.5, 0.5],
    toScreen(p, v, out = new Vec2()) {
      const s = unit * zoomOf(v)
      return out.set((p.x - v.x) * s + v.width / 2, (p.y - v.y) * s + v.height / 2)
    },
    toWorld(p, v, out = new Vec3()) {
      const s = unit * zoomOf(v)
      return out.set((p.x - v.width / 2) / s + v.x, (p.y - v.height / 2) / s + v.y, 0)
    },
    depth: (p) => p.y,
    pixelsPerUnit: (v) => unit * zoomOf(v),
  }
}

/** Options for `sideScroller()`. */
export interface SideScrollerOptions {
  /** Screen pixels per world unit at zoom 1, from 1e-6 to 1e6. Defaults to 32. */
  readonly unit?: number
  /** Downward acceleration in world units per second², for platformer behaviours. Defaults to 30. */
  readonly gravity?: number
}

/** The projection `sideScroller()` returns, carrying the gravity it was given. */
export interface SideScrollerProjection extends Projection {
  /** Downward acceleration in world units per second². `box2d()` uses it as its default gravity. */
  readonly gravity: number
}

/** Seen from the side. x goes right, y goes up. Draw order comes from layers only. */
export function sideScroller(options: SideScrollerOptions = {}): SideScrollerProjection {
  const unit = checkScale('unit', options.unit ?? 32)
  return {
    name: 'sideScroller',
    anchor: [0.5, 0.5],
    yUp: true,
    gravity: options.gravity ?? 30,
    toScreen(p, v, out = new Vec2()) {
      const s = unit * zoomOf(v)
      return out.set((p.x - v.x) * s + v.width / 2, -(p.y - v.y) * s + v.height / 2)
    },
    toWorld(p, v, out = new Vec3()) {
      const s = unit * zoomOf(v)
      return out.set((p.x - v.width / 2) / s + v.x, -(p.y - v.height / 2) / s + v.y, 0)
    },
    depth: () => 0,
    pixelsPerUnit: (v) => unit * zoomOf(v),
  }
}

/** Options for `threeQuarter()`. */
export interface ThreeQuarterOptions {
  /** Screen pixels per world unit at zoom 1, across and upwards, from 1e-6 to 1e6. Defaults to 32. */
  readonly unit?: number
  /**
   * How much of a unit of ground depth (y) shows on screen, from 0.05 to 1. Lower looks more side-on;
   * 1 is top-down with heights drawn on top. Defaults to 0.75.
   */
  readonly tilt?: number
}

/** The projection `threeQuarter()` returns. */
export interface ThreeQuarterProjection extends Projection {
  /** How much of a unit of ground depth (y) shows on screen. See `ThreeQuarterOptions.tilt`. */
  readonly tilt: number
}

/**
 * Three-quarter top-down, as in many top-down RPGs: looking down at an angle, so the ground is
 * squashed by `tilt` and things with height show their fronts. x goes right, y goes down the
 * screen, and z lifts things up by one unit per unit. Sprites stand on their footprint, and things
 * lower on screen draw in front, so a character can walk behind a tree or a wall.
 */
export function threeQuarter(options: ThreeQuarterOptions = {}): ThreeQuarterProjection {
  const unit = checkScale('unit', options.unit ?? 32)
  const tilt = options.tilt ?? 0.75
  if (!(tilt >= 0.05 && tilt <= 1)) throw new RangeError(`iio: tilt must be from 0.05 to 1, got ${tilt}`)
  return {
    name: 'threeQuarter',
    anchor: [0.5, 1],
    tilt,
    toScreen(p, v, out = new Vec2()) {
      const s = unit * zoomOf(v)
      return out.set((p.x - v.x) * s + v.width / 2, ((p.y - v.y) * tilt - p.z) * s + v.height / 2)
    },
    toWorld(p, v, out = new Vec3()) {
      const s = unit * zoomOf(v)
      return out.set((p.x - v.width / 2) / s + v.x, (p.y - v.height / 2) / (s * tilt) + v.y, 0)
    },
    depth: (p) => p.y,
    pixelsPerUnit: (v) => unit * zoomOf(v),
  }
}

/** Options for `isometric()`. */
export interface IsometricOptions {
  /** Width and height in pixels of one ground tile's diamond at zoom 1, each from 1e-6 to 1e6. Defaults to [64, 32]. */
  readonly tile?: readonly [number, number]
}

/**
 * Isometric (2:1 dimetric by default). World x runs down-right, y runs down-left, and z lifts
 * things up by one tile height per unit. Things nearer the viewer (higher x + y) draw in front,
 * however high they are.
 */
export function isometric(options: IsometricOptions = {}): Projection {
  const [tw, th] = options.tile ?? [64, 32]
  checkScale('tile width', tw)
  checkScale('tile height', th)
  const hw = tw / 2
  const hh = th / 2
  return {
    name: 'isometric',
    anchor: [0.5, 1],
    toScreen(p, v, out = new Vec2()) {
      const sx = (p.x - p.y - (v.x - v.y)) * hw
      const sy = (p.x + p.y - (v.x + v.y)) * hh - p.z * th
      const zoom = zoomOf(v)
      return out.set(sx * zoom + v.width / 2, sy * zoom + v.height / 2)
    },
    toWorld(p, v, out = new Vec3()) {
      const zoom = zoomOf(v)
      const sx = hw * zoom
      const sy = hh * zoom
      const a = (p.x - v.width / 2) / sx + (v.x - v.y)
      const b = (p.y - v.height / 2) / sy + (v.x + v.y)
      return out.set((a + b) / 2, (b - a) / 2, 0)
    },
    depth: (p) => p.x + p.y,
    pixelsPerUnit: (v) => th * zoomOf(v),
  }
}
