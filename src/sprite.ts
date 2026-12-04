import type { ColorLike } from './math/colorMath.js'

/** Image types iio can draw. All of them have a pixel width and height. */
export type ImageSource = HTMLImageElement | HTMLCanvasElement | ImageBitmap | OffscreenCanvas

/** A rectangle of an image, shown for `duration` seconds when part of an animation. */
export interface Frame {
  readonly image: ImageSource
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
  readonly duration: number
}

/**
 * `size` is in world units. Without it the image is drawn at its own pixel size times the camera
 * zoom, which suits pixel art and isometric tiles drawn at a fixed size.
 */
export interface ImageSprite {
  readonly kind: 'image'
  readonly frame: Frame
  readonly size?: readonly [number, number]
}

export interface Animation {
  readonly kind: 'animation'
  readonly frames: readonly Frame[]
  readonly loop: boolean
  readonly size?: readonly [number, number]
}

/**
 * Shapes are measured in world units. `lineWidth` is in screen pixels.
 * A `flat` shape lies on the ground plane: each corner goes through the projection, so a flat
 * square is a square in top-down and a diamond in isometric. Other shapes stand upright, facing
 * the screen.
 */
export interface ShapeStyle {
  readonly color?: ColorLike
  readonly outline?: ColorLike
  readonly lineWidth?: number
  readonly flat?: boolean
}

export interface RectShape extends ShapeStyle {
  readonly kind: 'rect'
  readonly size: readonly [number, number]
}

export interface CircleShape extends ShapeStyle {
  readonly kind: 'circle'
  readonly radius: number
}

export interface PolyShape extends ShapeStyle {
  readonly kind: 'poly'
  readonly points: readonly (readonly [number, number])[]
}

export interface LineShape extends ShapeStyle {
  readonly kind: 'line'
  readonly from: readonly [number, number]
  readonly to: readonly [number, number]
}

/** `size` is the font size in world units, or in pixels on a `fixed` entity. */
export interface TextShape {
  readonly kind: 'text'
  readonly text: string
  readonly size: number
  readonly color: ColorLike
  readonly font: string
  readonly align: CanvasTextAlign
}

export type Shape = RectShape | CircleShape | PolyShape | LineShape | TextShape
export type Sprite = ImageSprite | Animation | Shape

const DEFAULT_FRAME_SECONDS = 0.1

export interface ImageOptions {
  readonly size?: readonly [number, number]
  readonly frame?: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
}

export function image(source: ImageSource, options: ImageOptions = {}): ImageSprite {
  const f = options.frame ?? { x: 0, y: 0, w: source.width, h: source.height }
  return {
    kind: 'image',
    frame: { image: source, ...f, duration: DEFAULT_FRAME_SECONDS },
    ...(options.size ? { size: options.size } : {}),
  }
}

export interface AnimationOptions {
  readonly loop?: boolean
  readonly size?: readonly [number, number]
}

export function animation(frames: readonly Frame[], options: AnimationOptions = {}): Animation {
  if (frames.length === 0) throw new Error('iio: an animation needs at least one frame')
  return {
    kind: 'animation',
    frames,
    loop: options.loop ?? true,
    ...(options.size ? { size: options.size } : {}),
  }
}

export interface SheetOptions extends AnimationOptions {
  /** Frame width and height in pixels. */
  readonly w: number
  readonly h: number
  /** Number of frames; defaults to one row's worth. */
  readonly count?: number
  /** Row to start on. Frames run left to right and wrap to the next row. */
  readonly row?: number
  readonly fps?: number
}

/** An animation cut from a grid of equal-sized frames. */
export function sheet(source: ImageSource, options: SheetOptions): Animation {
  const columns = Math.max(1, Math.floor(source.width / options.w))
  const count = options.count ?? columns
  const duration = 1 / (options.fps ?? 1 / DEFAULT_FRAME_SECONDS)
  const row = options.row ?? 0
  const frames: Frame[] = []
  for (let i = 0; i < count; i++) {
    frames.push({
      image: source,
      x: (i % columns) * options.w,
      y: (row + Math.floor(i / columns)) * options.h,
      w: options.w,
      h: options.h,
      duration,
    })
  }
  return animation(frames, options)
}

/** Seconds one pass through an animation's frames takes. */
export function animationDuration(anim: Animation): number {
  return anim.frames.reduce((sum, f) => sum + f.duration, 0)
}

/** The frame an animation shows after `time` seconds. */
export function frameAt(anim: Animation, time: number): Frame {
  return anim.frames[frameIndexAt(anim, time)] as Frame
}

/** The index of the frame an animation shows after `time` seconds. */
export function frameIndexAt(anim: Animation, time: number): number {
  const frames = anim.frames
  const total = animationDuration(anim)
  const last = frames.length - 1
  if (total <= 0) return last
  if (!anim.loop && time >= total) return last
  // Played backwards past its start, an animation that does not loop holds its first frame.
  if (!anim.loop && time < 0) return 0
  let t = time % total
  if (t < 0) t += total
  // Compare against each frame's end time rather than subtracting durations one by one. Adding
  // up durations can leave the end a few ulps high (0.1 + 0.1 + 0.1 > 0.3), so allow that much,
  // so a time exactly on a boundary shows the next frame. The allowance stays under half of the
  // frame, so however short a frame is, it is never skipped.
  let end = 0
  for (const [i, f] of frames.entries()) {
    end += f.duration
    const rounding = Math.min((i + 1) * end * Number.EPSILON, f.duration / 2)
    if (t < end - rounding) return i
  }
  return anim.loop ? 0 : last
}

/** Seconds into an animation at which frame `index` starts. */
export function frameStart(anim: Animation, index: number): number {
  let start = 0
  for (let i = 0; i < index && i < anim.frames.length; i++) start += (anim.frames[i] as Frame).duration
  return start
}

function size2(size: number | readonly [number, number]): readonly [number, number] {
  return typeof size === 'number' ? [size, size] : size
}

export function rect(size: number | readonly [number, number], color?: ColorLike, style: ShapeStyle = {}): RectShape {
  return { kind: 'rect', size: size2(size), ...(color !== undefined ? { color } : {}), ...style }
}

export function circle(radius: number, color?: ColorLike, style: ShapeStyle = {}): CircleShape {
  return { kind: 'circle', radius, ...(color !== undefined ? { color } : {}), ...style }
}

/**
 * A polygon in world units, with y going the way the view's y does (up in the side-scroller).
 * The entity's anchor picks a point of the points' bounding box.
 */
export function poly(points: readonly (readonly [number, number])[], color?: ColorLike, style: ShapeStyle = {}): PolyShape {
  return { kind: 'poly', points, ...(color !== undefined ? { color } : {}), ...style }
}

/** A line in world units, with y going the way the view's y does. The entity's anchor picks a point of its bounding box. */
export function line(
  from: readonly [number, number],
  to: readonly [number, number],
  color: ColorLike = 'white',
  style: ShapeStyle = {},
): LineShape {
  return { kind: 'line', from, to, outline: color, ...style }
}

export interface TextOptions {
  readonly size?: number
  readonly color?: ColorLike
  readonly font?: string
  readonly align?: CanvasTextAlign
}

export function text(value: string, options: TextOptions = {}): TextShape {
  return {
    kind: 'text',
    text: value,
    size: options.size ?? 1,
    color: options.color ?? 'white',
    font: options.font ?? 'sans-serif',
    align: options.align ?? 'center',
  }
}
