/**
 * The kernel: the parts of iio Engine that run anywhere (Node, a worker, a page) and that both
 * game state models stand on. Nothing here names the browser, so a game's pure layers can import
 * it and still type-check with no browser types.
 *
 *   import { Clock, isometric, SpatialHash } from 'iioengine/kernel'
 */
export { Clock, type ClockOptions } from './clock.js'
export { Camera, type CameraView, type CameraBounds, type CameraTarget, type FollowOptions } from './camera.js'

export { topDown, sideScroller, isometric, threeQuarter } from './projection/projection.js'
export { road, type RoadOptions, type RoadProjection, type RoadSection } from './projection/road.js'
export type {
  Projection,
  TopDownOptions,
  SideScrollerOptions,
  SideScrollerProjection,
  IsometricOptions,
  ThreeQuarterOptions,
  ThreeQuarterProjection,
} from './projection/projection.js'

export { overlap, resolveCollider, boundsOf, containsPoint, type Collider, type Shape2D, type Bounds } from './collision/collider.js'
export { SpatialHash } from './collision/spatialHash.js'

export { Vec2, Vec3, lerp, clamp, type Vec2Like, type Vec3Like, type XY, type XYZ } from './math/vec.js'
export { Color, css, type ColorLike } from './math/colorMath.js'
export { linear, easeIn, easeOut, easeInOut, type Ease } from './math/ease.js'
export { MIN_SCALE, MAX_SCALE } from './math/scaleRange.js'
export { smoothstep } from './math/smoothstep.js'

export { seededRandom, nextRandom, makeRng, randomInt, type Rng, type RandomState } from './random.js'
export { makeNoise, fbm, type Noise2D } from './noise.js'
export { hashState } from './hash.js'
export {
  HEX_DIRECTIONS,
  hexHalfHeight,
  hexCenterX,
  hexCenterY,
  hexCorners,
  hexNeighbor,
  hexDistance,
  hexAt,
  offsetToAxial,
  axialToOffset,
  type HexPair,
} from './grid/hex.js'
