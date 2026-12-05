/**
 * iio Engine 2. Import everything as one namespace:
 *
 *   import * as iio from 'iioengine'
 *   const game = iio.start(canvas, { projection: iio.topDown() })
 */
/** The engine's version. */
export const version = '2.0.0-alpha.0'

export { start, Game, type GameOptions, type ClickHandler, type ClickOptions, type Overlay } from './core/game.js'
export { Scene, type SceneOptions, type Timer } from './core/scene.js'
export { Entity, type EntityOptions, type Behavior, type BehaviorResult } from './core/entity.js'
export { Camera, type CameraView, type CameraBounds, type FollowOptions } from './core/camera.js'
export { Loop, type LoopOptions } from './core/loop.js'

export { topDown, sideScroller, isometric, threeQuarter } from './projection/projection.js'
export { road, roadSurface, type RoadOptions, type RoadProjection, type RoadSection, type RoadSurfaceOptions } from './projection/road.js'
export type {
  Projection,
  TopDownOptions,
  SideScrollerOptions,
  SideScrollerProjection,
  IsometricOptions,
  ThreeQuarterOptions,
  ThreeQuarterProjection,
} from './projection/projection.js'

export { velocity, acceleration, spin, fade, shrink, bounds, tween, platformer, carHandling } from './behaviors.js'
export { spinAcceleration, drift, bezier, animator } from './behaviors.js'
export type { DriftBehavior, BezierOptions, PlayOptions, AnimatorBehavior } from './behaviors.js'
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
} from './behaviors.js'

export { image, animation, sheet, frameAt, rect, circle, poly, line, text } from './sprite.js'
export { frameIndexAt, frameStart, animationDuration } from './sprite.js'
export { ellipse, linearGradient, radialGradient, isGradient } from './sprite.js'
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
} from './sprite.js'

export { tilemap, cellAt, type TilemapOptions, type TileDef } from './tilemap.js'

export { overlap, resolveCollider, boundsOf, containsPoint, type Collider, type Shape2D, type Bounds } from './collision/collider.js'
export { SpatialHash } from './collision/spatialHash.js'
export { CollisionSystem, type CollideHandler, type CollideOptions, type CollisionResponse, type GroundOptions } from './collision/collisionSystem.js'

export { Input, keyName, type Pointer, type InputEvent } from './input/input.js'
export { Assets, Sound, type AssetSource, type AssetOf, type JsonSheetSource, type GridSheetSource, type LoadOptions } from './assets/assets.js'

export { CanvasRenderer, type CanvasRendererOptions } from './render/canvasRenderer.js'
export type { Renderer, DrawParams, Affine, ClipRegion } from './render/renderer.js'

export { Vec2, Vec3, lerp, clamp, type Vec2Like, type Vec3Like, type XY, type XYZ } from './math/vec.js'
export { Color, css, type ColorLike } from './math/colorMath.js'
export { linear, easeIn, easeOut, easeInOut, type Ease } from './math/ease.js'
export { MIN_SCALE, MAX_SCALE } from './math/scaleRange.js'
