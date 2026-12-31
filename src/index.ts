/**
 * iio Engine 2. Import everything as one namespace:
 *
 *   import * as iio from 'iioengine'
 *   const game = iio.start(canvas, { projection: iio.topDown() })
 */
/** The engine's version. */
export const version = '2.0.0'

export { start, Game, type GameOptions, type ClickHandler, type ClickOptions, type Overlay } from './entity/game.js'
export { Scene, type SceneOptions, type Timer } from './entity/scene.js'
export { Entity, type EntityOptions, type Behavior, type BehaviorResult } from './entity/entity.js'
export { Camera, type CameraView, type CameraBounds, type CameraTarget, type FollowOptions } from './kernel/camera.js'
export { Clock, type ClockOptions } from './kernel/clock.js'
export { Loop, type LoopOptions } from './browser/loop.js'

export { topDown, sideScroller, isometric, threeQuarter } from './kernel/projection/projection.js'
export { road, type RoadOptions, type RoadProjection, type RoadSection } from './kernel/projection/road.js'
export { roadSurface, type RoadSurfaceOptions } from './entity/roadSurface.js'
export type {
  Projection,
  TopDownOptions,
  SideScrollerOptions,
  SideScrollerProjection,
  IsometricOptions,
  ThreeQuarterOptions,
  ThreeQuarterProjection,
} from './kernel/projection/projection.js'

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

export { image, animation, sheet, frameAt, rect, circle, poly, line, text } from './browser/sprite.js'
export { frameIndexAt, frameStart, animationDuration } from './browser/sprite.js'
export { ellipse, linearGradient, radialGradient, isGradient } from './browser/sprite.js'
export type {
  Sprite,
  ImageSprite,
  Animation,
  Frame,
  ImageSource,
  Shape,
  ShapeStyle,
  RectShape,
  CircleShape,
  PolyShape,
  LineShape,
  TextShape,
  ImageOptions,
  AnimationOptions,
  SheetOptions,
  TextOptions,
  EllipseShape,
  ImageStyle,
  Shadow,
  Paint,
  Gradient,
  LinearGradient,
  RadialGradient,
  RadialGradientOptions,
  GradientStop,
  StopsInput,
} from './browser/sprite.js'

export { tilemap, cellAt, type TilemapOptions, type TileDef } from './entity/tilemap.js'

export { overlap, resolveCollider, boundsOf, containsPoint, type Collider, type Shape2D, type Bounds } from './kernel/collision/collider.js'
export { SpatialHash } from './kernel/collision/spatialHash.js'
export { CollisionSystem, type CollideHandler, type CollideOptions, type CollisionResponse, type GroundOptions } from './entity/collisionSystem.js'

export { Input, keyName, type Pointer, type InputEvent } from './browser/input/input.js'
export { Assets, Sound, type AssetSource, type AssetOf, type JsonSheetSource, type GridSheetSource, type LoadOptions } from './browser/assets/assets.js'

export { CanvasRenderer, type CanvasRendererOptions } from './browser/render/canvasRenderer.js'
export type { Renderer, DrawParams, Affine, ClipRegion } from './browser/render/renderer.js'

export { Vec2, Vec3, lerp, clamp, type Vec2Like, type Vec3Like, type XY, type XYZ } from './kernel/math/vec.js'
export { Color, css, type ColorLike } from './kernel/math/colorMath.js'
export { linear, easeIn, easeOut, easeInOut, type Ease } from './kernel/math/ease.js'
export { MIN_SCALE, MAX_SCALE } from './kernel/math/scaleRange.js'
