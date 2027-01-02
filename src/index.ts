/**
 * iio Engine 2. Import everything as one namespace:
 *
 *   import * as iio from 'iioengine'
 *   const game = iio.start(canvas, { projection: iio.topDown() })
 */
/** The engine's version. */
export const version = '2.0.0'

export * from './kernel/index.js'
export * from './browser/index.js'

export { start, Game, type GameOptions, type ClickHandler, type ClickOptions, type Overlay } from './entity/game.js'
export { Scene, type SceneOptions, type Timer } from './entity/scene.js'
export { Entity, type EntityOptions, type Behavior, type BehaviorResult } from './entity/entity.js'
export { roadSurface, type RoadSurfaceOptions } from './entity/roadSurface.js'

export { velocity, acceleration, spin, fade, shrink, bounds, tween, platformer, carHandling } from './entity/behaviors.js'
export { spinAcceleration, drift, bezier, animator } from './entity/behaviors.js'
export type { DriftBehavior, BezierOptions, PlayOptions, AnimatorBehavior } from './entity/behaviors.js'
export type {
  BoundsArea,
  TweenProps,
  PlatformerControls,
  PlatformerOptions,
  PlatformerBehavior,
  CarControls,
  CarRoad,
  CarHandlingOptions,
  CarHandlingBehavior,
} from './entity/behaviors.js'

export { tilemap, cellAt, type TilemapOptions, type TileDef } from './entity/tilemap.js'
export { CollisionSystem, type CollideHandler, type CollideOptions, type CollisionResponse, type GroundOptions } from './entity/collisionSystem.js'
