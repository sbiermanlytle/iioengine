import type { CameraView } from '../core/camera.js'
import { checkScale } from '../math/scaleRange.js'
import type { EntityOptions } from '../core/entity.js'
import { Vec2, Vec3, type XY } from '../math/vec.js'
import { poly } from '../sprite.js'
import type { Projection } from './projection.js'

/** One stretch of track. */
export interface RoadSection {
  /** Length in world units. */
  readonly length: number
  /**
   * How fast the road turns, in radians per world unit (1 / radius). Positive bends right.
   * 0.005 is a long sweeping bend; 0.02 is sharp.
   */
  readonly curve?: number
  /** Height gained over the section (negative to go down), eased in and out. */
  readonly hill?: number
}

/** Options for `road()`. Only `track` is required. */
export interface RoadOptions {
  /** The track's sections, in order from the start. Needs at least one; `road()` throws otherwise. */
  readonly track: readonly RoadSection[]
  /** Half the road's width in world units. Defaults to 5. */
  readonly halfWidth?: number
  /** Camera height above the road. Defaults to 3. */
  readonly height?: number
  /** How far the camera sits behind the point it follows. Defaults to 6. */
  readonly behind?: number
  /** How far ahead of the camera things are drawn. Defaults to 300. */
  readonly drawDistance?: number
  /** Horizontal field of view in degrees, from 10 to 170. Defaults to 100. */
  readonly fov?: number
  /** Where the horizon of a level road sits, from 0 (top of the screen) to 1 (bottom). Defaults to 0.5. */
  readonly horizon?: number
  /**
   * Whether the end of the track joins its start, so driving on comes round again. Defaults to
   * true. A looping track should come back to the height it started at.
   */
  readonly loop?: boolean
}

/** The projection `road()` returns, with queries about the track. */
export interface RoadProjection extends Projection {
  /** Total length of the track. */
  readonly length: number
  /** Half the road's width in world units. */
  readonly halfWidth: number
  /** Whether the end of the track joins its start. */
  readonly loop: boolean
  /** How far ahead of the camera things are drawn, in world units. */
  readonly drawDistance: number
  /** Curvature at a distance along the track. */
  curveAt(distance: number): number
  /** Height of the road surface at a distance along the track. */
  heightAt(distance: number): number
  /** How far the road has turned since the start, in radians: for scenery that swings round on bends. */
  headingAt(distance: number): number
  /** A distance brought into 0 to `length` on a looping track; unchanged otherwise. */
  wrap(distance: number): number
}

/** Things nearer than this to the camera are not drawn, and points nearer are drawn as if this far. */
const NEAR = 0.5

/**
 * A pseudo-3D road seen from behind the car, as in classic arcade racers. World `x` is the sideways
 * offset from the middle of the road, `y` is the distance along the track and `z` is height above
 * the road surface, so whatever is placed on the track follows its bends and hills. The camera's
 * position is the point it follows (usually the player's car); the eye sits `behind` units further
 * back and `height` above the road. Sprites shrink with distance, and nearer things draw in front.
 *
 * Bends are drawn relative to the way the camera faces: the road ahead swings to the side by how much
 * it turns between the camera and that point, so a road that keeps turning keeps sweeping away.
 */
export function road(options: RoadOptions): RoadProjection {
  const sections = options.track
  if (sections.length === 0) throw new RangeError('iio: a road needs at least one section')
  const halfWidth = checkScale('halfWidth', options.halfWidth ?? 5)
  const height = checkScale('height', options.height ?? 3)
  const behind = options.behind ?? 6
  if (!(behind >= 0 && Number.isFinite(behind))) throw new RangeError(`iio: behind must be 0 or more, got ${behind}`)
  const drawDistance = checkScale('drawDistance', options.drawDistance ?? 300)
  const fov = options.fov ?? 100
  if (!(fov >= 10 && fov <= 170)) throw new RangeError(`iio: fov must be from 10 to 170 degrees, got ${fov}`)
  const focal = 1 / Math.tan((fov * Math.PI) / 360)
  const horizon = options.horizon ?? 0.5
  const loop = options.loop ?? true

  // Per section: where it starts, the heading and sideways drift at its start, and its start height.
  const starts: number[] = []
  const headings: number[] = []
  const drifts: number[] = []
  const heights: number[] = []
  let at = 0
  let heading = 0
  let drift = 0
  let h = 0
  for (const s of sections) {
    checkScale('section length', s.length)
    const k = s.curve ?? 0
    starts.push(at)
    headings.push(heading)
    drifts.push(drift)
    heights.push(h)
    drift += heading * s.length + (k * s.length * s.length) / 2
    heading += k * s.length
    h += s.hill ?? 0
    at += s.length
  }
  const length = at
  const endHeading = heading
  const endDrift = drift
  const endHeight = h

  /** The section holding `r`, for 0 ≤ r < length. */
  function sectionAt(r: number): number {
    let lo = 0
    let hi = sections.length - 1
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1
      if (starts[mid]! <= r) lo = mid
      else hi = mid - 1
    }
    return lo
  }

  /** Laps before `d` and the distance into the current one, or no laps on an open track. */
  function split(d: number): [number, number] {
    if (!loop) return [0, d]
    const n = Math.floor(d / length)
    return [n, d - n * length]
  }

  function curveAt(d: number): number {
    const [, r] = split(d)
    if (r < 0 || r >= length) return 0
    return sections[sectionAt(r)]!.curve ?? 0
  }

  function headingAt(d: number): number {
    const [n, r] = split(d)
    if (r < 0) return 0
    if (r >= length) return endHeading
    const i = sectionAt(r)
    return n * endHeading + headings[i]! + (sections[i]!.curve ?? 0) * (r - starts[i]!)
  }

  /** Sideways drift of the road's middle at `d`: the integral of the heading from the start. */
  function driftAt(d: number): number {
    const [n, r] = split(d)
    if (r < 0) return 0
    if (r >= length) return endDrift + endHeading * (r - length)
    const i = sectionAt(r)
    const t = r - starts[i]!
    const within = drifts[i]! + headings[i]! * t + ((sections[i]!.curve ?? 0) * t * t) / 2
    // Each earlier lap adds its own drift, plus the heading it ended on carried over the distance since.
    return n * endDrift + endHeading * ((length * n * (n - 1)) / 2 + n * r) + within
  }

  function heightAt(d: number): number {
    const [, r] = split(d)
    if (r < 0) return 0
    if (r >= length) return endHeight
    const i = sectionAt(r)
    const s = sections[i]!
    const t = (r - starts[i]!) / s.length
    return heights[i]! + ((s.hill ?? 0) * (1 - Math.cos(Math.PI * t))) / 2
  }

  /** Distance from the eye to `y`: on a looping track, the nearer way round, ahead or behind. */
  function ahead(y: number, eye: number): number {
    const raw = y - eye
    if (!loop) return raw
    return raw - Math.floor((raw + length / 2) / length) * length
  }

  /** Screen pixels per world unit at `dz` units ahead of the eye. */
  function scaleAt(dz: number, v: CameraView): number {
    return ((v.width / 2) * focal * checkScale('view zoom', v.zoom)) / Math.max(dz, NEAR)
  }

  /** Where the eye is, and the sideways offset of the road ahead relative to the way it faces. */
  function eyeOf(v: CameraView): { y: number; height: number; drift: number; heading: number } {
    const y = v.y - behind
    return { y, height: heightAt(v.y) + height, drift: driftAt(y), heading: headingAt(y) }
  }

  function project(x: number, dz: number, z: number, v: CameraView, eye: ReturnType<typeof eyeOf>, out: Vec2): Vec2 {
    const d = eye.y + dz
    const bend = driftAt(d) - eye.drift - eye.heading * dz
    const s = scaleAt(dz, v)
    return out.set(v.width / 2 + (x + bend - v.x) * s, v.height * horizon + (eye.height - heightAt(d) - z) * s)
  }

  return {
    name: 'road',
    anchor: [0.5, 1],
    length,
    halfWidth,
    loop,
    drawDistance,
    curveAt,
    heightAt,
    headingAt,
    wrap: (d) => (loop ? split(d)[1] : d),
    toScreen(p, v, out = new Vec2()) {
      const eye = eyeOf(v)
      return project(p.x, ahead(p.y, eye.y), p.z, v, eye, out)
    },
    toWorld(p: XY, v, out = new Vec3()) {
      // The nearest ground point drawn at the pointer's height on screen: step out from the eye until
      // the road rises past it, then narrow down between the last two steps.
      const eye = eyeOf(v)
      const screen = new Vec2()
      const groundY = (dz: number) => project(0, dz, 0, v, eye, screen).y
      let near = NEAR
      let far = NEAR
      while (far < drawDistance) {
        far = Math.min(drawDistance, far * 1.05 + 0.25)
        if (groundY(far) <= p.y) break
        near = far
      }
      if (groundY(far) <= p.y) {
        for (let i = 0; i < 60; i++) {
          const mid = (near + far) / 2
          if (groundY(mid) <= p.y) far = mid
          else near = mid
        }
      }
      const dz = far
      const d = eye.y + dz
      const bend = driftAt(d) - eye.drift - eye.heading * dz
      const x = (p.x - v.width / 2) / scaleAt(dz, v) + v.x - bend
      return out.set(x, loop ? split(d)[1] : d, 0)
    },
    depth: (p, v) => (v ? -ahead(p.y, v.y - behind) : -p.y),
    visible(p, v) {
      const dz = ahead(p.y, v.y - behind)
      return dz > NEAR && dz < drawDistance
    },
    pixelsPerUnit: (v, p) => scaleAt(p ? ahead(p.y, v.y - behind) : behind, v),
  }
}

/** Options for `roadSurface()`. */
export interface RoadSurfaceOptions {
  /** Length of each drawn strip in world units. Shorter follows bends more smoothly. Defaults to 3. */
  readonly segment?: number
  /** Strips per colour band; the bands rushing past show the speed. Defaults to 3. */
  readonly stripe?: number
  /** Number of lanes, with dashed lines between them. Defaults to 3. */
  readonly lanes?: number
  /**
   * CSS colours, each pair alternating band by band. Defaults to a grey road, green grass and white and
   * red rumble strips, with white lane lines.
   */
  readonly colors?: {
    readonly road?: readonly [string, string]
    readonly grass?: readonly [string, string]
    readonly rumble?: readonly [string, string]
    readonly lane?: string
  }
}

/**
 * The road, its rumble strips, lane lines and the grass either side, as one parent entity with flat
 * strips along the whole track. Add it with `game.add(...)`.
 *
 * Each strip's position is its far edge, so it sorts behind anything standing on it, and a nearer
 * strip on a hill crest still hides what is beyond.
 */
export function roadSurface(projection: RoadProjection, options: RoadSurfaceOptions = {}): EntityOptions {
  const segment = checkScale('segment', options.segment ?? 3)
  const stripe = Math.max(1, Math.round(options.stripe ?? 3))
  const lanes = Math.max(1, Math.round(options.lanes ?? 3))
  const colors = options.colors ?? {}
  const roadColors = colors.road ?? ['#5a5f6b', '#555a66']
  const grassColors = colors.grass ?? ['#4f7a42', '#47703b']
  const rumbleColors = colors.rumble ?? ['#d8dee9', '#bf616a']
  const laneColor = colors.lane ?? '#e5e9f0'
  const w = projection.halfWidth
  const count = Math.max(1, Math.round(projection.length / segment))
  const step = projection.length / count
  /** A flat strip `half` either side of `x`, reaching back `step` from its far edge. */
  const strip = (half: number, color: string, x = 0) =>
    poly(
      [
        [x - half, -step],
        [x + half, -step],
        [x + half, 0],
        [x - half, 0],
      ],
      color,
      { flat: true },
    )
  const children: EntityOptions[] = []
  for (let i = 0; i < count; i++) {
    const band = Math.floor(i / stripe) % 2
    const sprites = [strip(w * 20, grassColors[band]!), strip(w * 1.15, rumbleColors[band]!), strip(w, roadColors[band]!)]
    if (band === 0) {
      for (let lane = 1; lane < lanes; lane++) sprites.push(strip(w * 0.02, laneColor, -w + (2 * w * lane) / lanes))
    }
    for (const sprite of sprites) children.push({ pos: [0, (i + 1) * step], sprite })
  }
  return { tags: ['road'], children }
}
