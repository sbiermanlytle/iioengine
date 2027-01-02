/**
 * The parts of iio Engine that need a page: sprites and the renderer that draws them, input, assets and
 * the frame loop. They can be used without `Game`.
 *
 *   import { CanvasRenderer, Input, Assets, Loop } from 'iioengine/browser'
 */
export { Loop, type LoopOptions } from './loop.js'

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

export { Input, keyName, type Pointer, type InputEvent } from './input/input.js'
export { Assets, Sound, type AssetSource, type AssetOf, type JsonSheetSource, type GridSheetSource, type LoadOptions } from './assets/assets.js'

export { CanvasRenderer, type CanvasRendererOptions } from './render/canvasRenderer.js'
export type { Renderer, DrawParams, Affine, ClipRegion } from './render/renderer.js'
