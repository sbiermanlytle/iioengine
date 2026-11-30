/**
 * iio Engine 2. Import everything as one namespace:
 *
 *   import * as iio from 'iioengine'
 *   const game = iio.start(canvas, { projection: iio.topDown() })
 */
export const version = '2.0.0-alpha.0'

export { start, Game, type GameOptions } from './core/game'
export { Scene, type SceneOptions } from './core/scene'
export { Entity, type EntityOptions, type Behavior, type BehaviorResult } from './core/entity'
export { Camera, type CameraView, type CameraBounds, type FollowOptions } from './core/camera'
export { Loop, type LoopOptions } from './core/loop'

export { topDown, sideScroller, isometric } from './projection/projection'
export type {
  Projection,
  TopDownOptions,
  SideScrollerOptions,
  SideScrollerProjection,
  IsometricOptions,
} from './projection/projection'

export { velocity, acceleration, spin, fade, shrink, bounds, tween } from './behaviors'
export type { BoundsArea, TweenProps } from './behaviors'

export { image, animation, sheet, frameAt, rect, circle, poly, line, text } from './sprite'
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
} from './sprite'

export { tilemap, type TilemapOptions, type TileDef } from './tilemap'

export { overlap, resolveCollider, boundsOf, type Collider, type Shape2D, type Bounds } from './collision/collider'
export { SpatialHash } from './collision/spatialHash'
export { CollisionSystem, type CollideHandler, type CollideOptions, type CollisionResponse } from './collision/collisionSystem'

export { Input, keyName, type Pointer, type InputEvent } from './input/input'
export { Assets, Sound, type AssetSource, type AssetOf, type JsonSheetSource, type GridSheetSource, type LoadOptions } from './assets/assets'

export { CanvasRenderer, type CanvasRendererOptions } from './render/canvasRenderer'
export type { Renderer, DrawParams } from './render/renderer'

export { Vec2, Vec3, lerp, clamp, type Vec2Like, type Vec3Like, type XY, type XYZ } from './math/vec'
export { Color, css, type ColorLike } from './math/colorMath'
export { linear, easeIn, easeOut, easeInOut, type Ease } from './math/ease'
