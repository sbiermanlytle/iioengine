/**
 * iio Engine 2. Import everything as one namespace:
 *
 *   import * as iio from 'iioengine'
 */
export const version = '2.0.0-alpha.0'

export { Scene, type SceneOptions } from './core/scene.js'
export { Entity, type EntityOptions, type Behavior, type BehaviorResult } from './core/entity.js'
export { Camera, type CameraView, type CameraBounds, type FollowOptions } from './core/camera.js'
export { Loop, type LoopOptions } from './core/loop.js'

export { topDown, sideScroller, isometric } from './projection/projection.js'
export type {
  Projection,
  TopDownOptions,
  SideScrollerOptions,
  SideScrollerProjection,
  IsometricOptions,
} from './projection/projection.js'

export { velocity, acceleration, spin, fade, shrink, bounds, tween } from './behaviors.js'
export type { BoundsArea, TweenProps } from './behaviors.js'

export { image, animation, sheet, frameAt, rect, circle, poly, line, text } from './sprite.js'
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
} from './sprite.js'

export { overlap, resolveCollider, boundsOf, type Collider, type Shape2D, type Bounds } from './collision/collider.js'
export { SpatialHash } from './collision/spatialHash.js'
export { CollisionSystem, type CollideHandler, type CollideOptions, type CollisionResponse } from './collision/collisionSystem.js'

export { CanvasRenderer, type CanvasRendererOptions } from './render/canvasRenderer.js'
export type { Renderer, DrawParams } from './render/renderer.js'

export { Vec2, Vec3, lerp, clamp, type Vec2Like, type Vec3Like, type XY, type XYZ } from './math/vec.js'
export { Color, css, type ColorLike } from './math/colorMath.js'
export { linear, easeIn, easeOut, easeInOut, type Ease } from './math/ease.js'
export { MIN_SCALE, MAX_SCALE } from './math/scaleRange.js'
