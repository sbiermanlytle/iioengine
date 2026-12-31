import { Color, type ColorLike } from '../kernel/math/colorMath.js'

/** Image types iio can draw. All of them have a pixel width and height. */
export type ImageSource = HTMLImageElement | HTMLCanvasElement | ImageBitmap | OffscreenCanvas

/** A rectangle of an image, shown for `duration` seconds when part of an animation. */
export interface Frame {
  /** The image the frame is cut from. */
  readonly image: ImageSource
  /** Left edge of the rectangle in the image's pixels. */
  readonly x: number
  /** Top edge of the rectangle in the image's pixels. */
  readonly y: number
  /** Width of the rectangle in the image's pixels. */
  readonly w: number
  /** Height of the rectangle in the image's pixels. */
  readonly h: number
  /** Seconds the frame shows for in an animation. */
  readonly duration: number
}

/** One colour of a gradient, at `offset` from 0 (its start) to 1 (its end). */
export type GradientStop = readonly [offset: number, color: ColorLike]

/**
 * A gradient's points are in the shape's own world units: the points' coordinates for a `poly` or
 * `line`, and from the centre for a `rect`, `circle` or `ellipse` (from the text's anchor for
 * `text`). So the gradient moves, scales and turns with the shape.
 */
export interface LinearGradient {
  readonly kind: 'linear'
  /** Where offset 0 is, in the shape's own units. */
  readonly from: readonly [number, number]
  /** Where offset 1 is, in the shape's own units. */
  readonly to: readonly [number, number]
  /** Colours along the gradient, by offset. */
  readonly stops: readonly GradientStop[]
}

/** Runs from a circle at `inner` of `innerRadius` (offset 0) out to one at `center` of `radius` (offset 1). */
export interface RadialGradient {
  readonly kind: 'radial'
  /** Centre of the outer circle, in the shape's own units. */
  readonly center: readonly [number, number]
  /** Radius of the outer circle, where offset 1 is. */
  readonly radius: number
  /** Centre of the inner circle. */
  readonly inner: readonly [number, number]
  /** Radius of the inner circle, where offset 0 is. */
  readonly innerRadius: number
  /** Colours along the gradient, by offset. */
  readonly stops: readonly GradientStop[]
}

/** A linear or radial gradient. Make one with `linearGradient()` or `radialGradient()`. */
export type Gradient = LinearGradient | RadialGradient

/** What a shape is filled or outlined with: a colour or a gradient. */
export type Paint = ColorLike | Gradient

/** Whether a paint is a gradient rather than a colour. */
export function isGradient(paint: Paint): paint is Gradient {
  return typeof paint === 'object' && !(paint instanceof Color)
}

/**
 * A shadow behind a shape or image. `blur` and `offset` are in screen pixels, with y going down,
 * like `lineWidth`, so a shadow falls the same way however the shape turns. `offset` defaults to
 * [0, 0] and `blur` to 0, so set at least one of them.
 */
export interface Shadow {
  /** The shadow's colour; a translucent one usually looks best. */
  readonly color: ColorLike
  /** Blur in screen pixels. Defaults to 0. */
  readonly blur?: number
  /** How far the shadow falls, in screen pixels, y down. Defaults to [0, 0]. */
  readonly offset?: readonly [number, number]
}

/** How an image or animation is drawn. */
export interface ImageStyle {
  /** Mirrors the image left to right. */
  readonly flipX?: boolean
  /** Mirrors the image top to bottom. */
  readonly flipY?: boolean
  /**
   * Rounds the image's corners, in the same units as its `size`: world units with a `size`, the
   * image's own pixels without one.
   */
  readonly cornerRadius?: number
  /** Smooths the image when it is scaled. Defaults to the game's: on, unless `pixelArt` is set. */
  readonly smooth?: boolean
  /** A shadow behind the image. */
  readonly shadow?: Shadow
}

/**
 * `size` is in world units. Without it the image is drawn at its own pixel size times the camera
 * zoom, which suits pixel art and isometric tiles drawn at a fixed size.
 */
export interface ImageSprite extends ImageStyle {
  readonly kind: 'image'
  /** The part of the image drawn. */
  readonly frame: Frame
  /** Drawn width and height in world units (pixels on a `fixed` entity). */
  readonly size?: readonly [number, number]
}

/**
 * Frames shown one after another as the entity's `animTime` runs. `size` works as on an `ImageSprite`.
 * Make one with `animation()` or `sheet()`, or load one with `assets.load`.
 */
export interface Animation extends ImageStyle {
  readonly kind: 'animation'
  /** The frames in order, each shown for its own `duration`. At least one. */
  readonly frames: readonly Frame[]
  /** Whether it starts again after the last frame; otherwise it holds the last frame. */
  readonly loop: boolean
  /** Drawn width and height in world units (pixels on a `fixed` entity). Without it, frames' pixel size times zoom. */
  readonly size?: readonly [number, number]
}

/**
 * Shapes are measured in world units. `lineWidth`, `dash` and `dashOffset` are in screen pixels.
 * `color` and `outline` take a colour or a gradient.
 * A `flat` shape lies on the ground plane: each corner goes through the projection, so a flat
 * square is a square in top-down and a diamond in isometric. Other shapes stand upright, facing
 * the screen.
 */
export interface ShapeStyle {
  /** Fill. Without it the shape is not filled. Lines are never filled. */
  readonly color?: Paint
  /** Outline (a line's colour). Without it no outline is drawn. */
  readonly outline?: Paint
  /** Outline width in screen pixels. Defaults to 1. */
  readonly lineWidth?: number
  /** Dashes the outline: lengths of dash, gap, dash, gap… */
  readonly dash?: readonly number[]
  /** How far into the `dash` pattern the outline starts. */
  readonly dashOffset?: number
  /** How outline ends are drawn: `butt` (the canvas default), `round` or `square`. */
  readonly lineCap?: CanvasLineCap
  /** How outline corners are drawn: `miter` (the canvas default), `round` or `bevel`. */
  readonly lineJoin?: CanvasLineJoin
  /** A shadow behind the shape. */
  readonly shadow?: Shadow
  /** Lies on the ground plane instead of standing upright. Ignored on `fixed` entities. */
  readonly flat?: boolean
}

/** A rectangle. Make one with `rect()`. */
export interface RectShape extends ShapeStyle {
  readonly kind: 'rect'
  /** Width and height in world units. */
  readonly size: readonly [number, number]
}

/** A circle. Make one with `circle()`. */
export interface CircleShape extends ShapeStyle {
  readonly kind: 'circle'
  /** Radius in world units. */
  readonly radius: number
}

/** An ellipse with x and y radii. */
export interface EllipseShape extends ShapeStyle {
  readonly kind: 'ellipse'
  /** x and y radii in world units. */
  readonly radius: readonly [number, number]
}

/** A closed polygon. Make one with `poly()`. */
export interface PolyShape extends ShapeStyle {
  readonly kind: 'poly'
  /** Corners in world units, y going the way the view's y does. */
  readonly points: readonly (readonly [number, number])[]
}

/** A straight line drawn with `outline`. Make one with `line()`. */
export interface LineShape extends ShapeStyle {
  readonly kind: 'line'
  /** Start point in world units, y going the way the view's y does. */
  readonly from: readonly [number, number]
  /** End point in world units, y going the way the view's y does. */
  readonly to: readonly [number, number]
}

/** `size` is the font size in world units, or in pixels on a `fixed` entity. */
export interface TextShape {
  readonly kind: 'text'
  /** The text drawn, on one line. */
  readonly text: string
  /** Font size in world units, or in pixels on a `fixed` entity. */
  readonly size: number
  /** Fill colour or gradient. */
  readonly color: Paint
  /** CSS font family, such as `sans-serif`. */
  readonly font: string
  /** Where the text sits against its position: `center`, `left`, `right`, `start` or `end`. Centred vertically. */
  readonly align: CanvasTextAlign
  /** A shadow behind the text. */
  readonly shadow?: Shadow
}

/** Any shape an entity can draw as. Tell them apart by `kind`. */
export type Shape = RectShape | CircleShape | EllipseShape | PolyShape | LineShape | TextShape
/** What an entity draws as: an image, an animation or a shape. Tell them apart by `kind`. */
export type Sprite = ImageSprite | Animation | Shape

const DEFAULT_FRAME_SECONDS = 0.1

/** The `ImageStyle` fields of `options` that are set, so a sprite carries no undefined keys. */
function imageStyle(options: ImageStyle): ImageStyle {
  const out: { -readonly [K in keyof ImageStyle]: ImageStyle[K] } = {}
  if (options.flipX !== undefined) out.flipX = options.flipX
  if (options.flipY !== undefined) out.flipY = options.flipY
  if (options.cornerRadius !== undefined) out.cornerRadius = options.cornerRadius
  if (options.smooth !== undefined) out.smooth = options.smooth
  if (options.shadow !== undefined) out.shadow = options.shadow
  return out
}

/** Options for `image()`, with the `ImageStyle` fields. */
export interface ImageOptions extends ImageStyle {
  /** Drawn width and height in world units. See `ImageSprite.size`. */
  readonly size?: readonly [number, number]
  /** The part of the image to draw, in its pixels. Defaults to the whole image. */
  readonly frame?: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
}

/**
 * A sprite showing an image, or the `frame` of it given. Without a `frame` the image's width and height
 * are read now, so load it first (`assets.load` does).
 */
export function image(source: ImageSource, options: ImageOptions = {}): ImageSprite {
  const f = options.frame ?? { x: 0, y: 0, w: source.width, h: source.height }
  return {
    kind: 'image',
    frame: { image: source, ...f, duration: DEFAULT_FRAME_SECONDS },
    ...(options.size ? { size: options.size } : {}),
    ...imageStyle(options),
  }
}

/** Options for `animation()` and `sheet()`, with the `ImageStyle` fields. */
export interface AnimationOptions extends ImageStyle {
  /** Whether it starts again after the last frame. Defaults to true. */
  readonly loop?: boolean
  /** Drawn width and height in world units. See `ImageSprite.size`. */
  readonly size?: readonly [number, number]
}

/** An animation from frames, each shown for its own `duration`. Throws if `frames` is empty. */
export function animation(frames: readonly Frame[], options: AnimationOptions = {}): Animation {
  if (frames.length === 0) throw new Error('iio: an animation needs at least one frame')
  return {
    kind: 'animation',
    frames,
    loop: options.loop ?? true,
    ...(options.size ? { size: options.size } : {}),
    ...imageStyle(options),
  }
}

/** Options for `sheet()`. `w` and `h` are required. */
export interface SheetOptions extends AnimationOptions {
  /** Frame width and height in pixels. */
  readonly w: number
  /** See `w`. */
  readonly h: number
  /** Number of frames; defaults to one row's worth. */
  readonly count?: number
  /** Row to start on. Frames run left to right and wrap to the next row. */
  readonly row?: number
  /** Frames per second. Defaults to 10. */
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

/** A rectangle `size` world units across (one number for a square), filled with `color` if given. */
export function rect(size: number | readonly [number, number], color?: Paint, style: ShapeStyle = {}): RectShape {
  return { kind: 'rect', size: size2(size), ...(color !== undefined ? { color } : {}), ...style }
}

/** A circle of `radius` world units, filled with `color` if given. */
export function circle(radius: number, color?: Paint, style: ShapeStyle = {}): CircleShape {
  return { kind: 'circle', radius, ...(color !== undefined ? { color } : {}), ...style }
}

/** An ellipse with x and y radii in world units; a single number makes a circle. */
export function ellipse(radius: number | readonly [number, number], color?: Paint, style: ShapeStyle = {}): EllipseShape {
  return { kind: 'ellipse', radius: size2(radius), ...(color !== undefined ? { color } : {}), ...style }
}

/**
 * A polygon in world units, with y going the way the view's y does (up in the side-scroller).
 * The entity's anchor picks a point of the points' bounding box.
 */
export function poly(points: readonly (readonly [number, number])[], color?: Paint, style: ShapeStyle = {}): PolyShape {
  return { kind: 'poly', points, ...(color !== undefined ? { color } : {}), ...style }
}

/**
 * A line in world units, with y going the way the view's y does, drawn in `color` (white by default).
 * The entity's anchor picks a point of its bounding box.
 */
export function line(
  from: readonly [number, number],
  to: readonly [number, number],
  color: Paint = 'white',
  style: ShapeStyle = {},
): LineShape {
  return { kind: 'line', from, to, outline: color, ...style }
}

/** Options for `text()`. */
export interface TextOptions {
  /** Font size in world units (pixels on a `fixed` entity). Defaults to 1. */
  readonly size?: number
  /** Fill colour or gradient. Defaults to white. */
  readonly color?: Paint
  /** CSS font family. Defaults to `sans-serif`. */
  readonly font?: string
  /** Where the text sits against its position. Defaults to `center`. */
  readonly align?: CanvasTextAlign
  /** A shadow behind the text. */
  readonly shadow?: Shadow
}

/** A line of text. On a non-`fixed` entity `size` is in world units, so it scales with zoom. */
export function text(value: string, options: TextOptions = {}): TextShape {
  return {
    kind: 'text',
    text: value,
    size: options.size ?? 1,
    color: options.color ?? 'white',
    font: options.font ?? 'sans-serif',
    align: options.align ?? 'center',
    ...(options.shadow ? { shadow: options.shadow } : {}),
  }
}

/** Gradient stops: `[offset, colour]` pairs, or plain colours spread evenly from 0 to 1. */
export type StopsInput = readonly (ColorLike | GradientStop)[]

function toStops(stops: StopsInput): GradientStop[] {
  if (stops.length === 0) throw new Error('iio: a gradient needs at least one stop')
  const last = Math.max(1, stops.length - 1)
  return stops.map((s, i) => (Array.isArray(s) ? (s as GradientStop) : ([i / last, s as ColorLike] as const)))
}

/** A gradient along the line from `from` to `to`, in the shape's own units. Throws if `stops` is empty. */
export function linearGradient(from: readonly [number, number], to: readonly [number, number], stops: StopsInput): LinearGradient {
  return { kind: 'linear', from, to, stops: toStops(stops) }
}

/** Options for `radialGradient()`. */
export interface RadialGradientOptions {
  /** Centre of the inner circle. Defaults to `center`. */
  readonly inner?: readonly [number, number]
  /** Radius of the inner circle, where offset 0 is. Defaults to 0. */
  readonly innerRadius?: number
}

/** A gradient out from `center` to `radius`, in the shape's own units. Throws if `stops` is empty. */
export function radialGradient(
  center: readonly [number, number],
  radius: number,
  stops: StopsInput,
  options: RadialGradientOptions = {},
): RadialGradient {
  return {
    kind: 'radial',
    center,
    radius,
    inner: options.inner ?? center,
    innerRadius: options.innerRadius ?? 0,
    stops: toStops(stops),
  }
}
