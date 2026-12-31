import { poly } from '../browser/sprite.js'
import { checkScale } from '../kernel/math/scaleRange.js'
import type { RoadProjection } from '../kernel/projection/road.js'
import type { EntityOptions } from './entity.js'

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
