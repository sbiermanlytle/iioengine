import { css, type ColorLike } from '../../kernel/math/colorMath.js'
import type { XY } from '../../kernel/math/vec.js'
import { isGradient, type Frame, type Gradient, type ImageStyle, type Paint, type Shadow, type Shape, type ShapeStyle } from '../sprite.js'
import type { Affine, ClipRegion, DrawParams, Renderer } from './renderer.js'

/** Options for `new CanvasRenderer()`. */
export interface CanvasRendererOptions {
  /** Turns off image smoothing so pixel art stays sharp. */
  readonly pixelArt?: boolean
}

const IDENTITY: Affine = [1, 0, 0, 1, 0, 0]

/**
 * How far (in canvas pixels) a shape is moved off the canvas so that only its shadow, offset back
 * by the same amount, is drawn.
 */
const SHADOW_THROW = 100_000

/** Draws with the Canvas 2D API. */
export class CanvasRenderer implements Renderer {
  private readonly ctx: CanvasRenderingContext2D
  private width = 0
  private height = 0
  private pixelRatio = 1

  /** Draws on `canvas`. Throws if the browser cannot give it a 2D context. */
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: CanvasRendererOptions = {},
  ) {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('iio: this browser cannot create a 2D canvas context')
    this.ctx = ctx
  }

  /**
   * Sets the drawing area to `width` × `height` CSS pixels and the canvas to that times `pixelRatio`
   * (at least 1 × 1). Resizing clears the canvas.
   */
  resize(width: number, height: number, pixelRatio: number): void {
    this.width = width
    this.height = height
    this.pixelRatio = pixelRatio
    this.canvas.width = Math.max(1, Math.round(width * pixelRatio))
    this.canvas.height = Math.max(1, Math.round(height * pixelRatio))
  }

  /** Starts a frame: resets the transform and alpha, clears the canvas and fills it with `background`, if given. */
  begin(background: ColorLike | undefined): void {
    const ctx = this.ctx
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0)
    ctx.imageSmoothingEnabled = !this.options.pixelArt
    ctx.globalAlpha = 1
    ctx.clearRect(0, 0, this.width, this.height)
    if (background !== undefined) {
      ctx.fillStyle = css(background)
      ctx.fillRect(0, 0, this.width, this.height)
    }
  }

  /** `style.cornerRadius` is in screen pixels here. */
  drawFrame(frame: Frame, width: number, height: number, p: DrawParams, style: ImageStyle = {}): void {
    const ctx = this.ctx
    ctx.save()
    ctx.globalAlpha = p.alpha
    ctx.translate(p.x, p.y)
    if (p.rotation) ctx.rotate(p.rotation)
    if (style.smooth !== undefined) ctx.imageSmoothingEnabled = style.smooth
    // Work from the centre of the image, so flipping mirrors it in place.
    ctx.translate((0.5 - p.anchor[0]) * width, (0.5 - p.anchor[1]) * height)
    const x = -width / 2
    const y = -height / 2
    const radius = Math.min(style.cornerRadius ?? 0, Math.abs(width) / 2, Math.abs(height) / 2)
    if (radius > 0) {
      // A clip would cut the image's shadow off, so the rounded rectangle casts it instead.
      if (style.shadow) this.castShadow(style.shadow, p.rotation, () => roundedRect(ctx, x, y, width, height, radius))
      ctx.beginPath()
      roundedRect(ctx, x, y, width, height, radius)
      ctx.clip()
    } else if (style.shadow) {
      this.applyShadow(style.shadow)
    }
    if (style.flipX || style.flipY) ctx.scale(style.flipX ? -1 : 1, style.flipY ? -1 : 1)
    ctx.drawImage(frame.image, frame.x, frame.y, frame.w, frame.h, x, y, width, height)
    ctx.restore()
  }

  /** Draws a shape standing upright, scaled by `p.scale` and placed by `p`. */
  drawShape(shape: Shape, p: DrawParams): void {
    const ctx = this.ctx
    ctx.save()
    ctx.globalAlpha = p.alpha
    ctx.translate(p.x, p.y)
    if (p.rotation) ctx.rotate(p.rotation)
    if (shape.shadow) this.applyShadow(shape.shadow)
    if (shape.kind === 'text') {
      ctx.font = `${shape.size * p.scale}px ${shape.font}`
      ctx.textAlign = shape.align
      ctx.textBaseline = 'middle'
      ctx.fillStyle = this.paintStyle(shape.color, [p.scale, 0, 0, p.scale, 0, 0])
      ctx.fillText(shape.text, 0, 0)
      ctx.restore()
      return
    }
    ctx.beginPath()
    const local = this.trace(shape, p)
    this.paint(shape, shape.kind !== 'line', local)
    ctx.restore()
  }

  /**
   * Draws a line through `points` (already in CSS pixels), closed and fillable when `closed` is set, in
   * `style`. `toScreen` maps the shape's own units to the screen, for its gradients.
   */
  drawPath(
    points: readonly XY[],
    closed: boolean,
    style: ShapeStyle,
    alpha: number,
    toScreen?: (x: number, y: number) => XY,
  ): void {
    if (points.length === 0) return
    const ctx = this.ctx
    ctx.save()
    ctx.globalAlpha = alpha
    if (style.shadow) this.applyShadow(style.shadow)
    ctx.beginPath()
    points.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)))
    if (closed) ctx.closePath()
    this.paint(style, closed, toScreen ?? IDENTITY)
    ctx.restore()
  }

  /** Draws only inside `region` until the matching `popClip()`. Clips nest. Text regions do not clip. */
  pushClip(region: ClipRegion): void {
    const ctx = this.ctx
    ctx.save()
    ctx.beginPath()
    if ('points' in region) {
      region.points.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)))
      ctx.closePath()
    } else {
      // Text has no outline to clip to.
      if (region.shape.kind === 'text') return
      ctx.translate(region.p.x, region.p.y)
      if (region.p.rotation) ctx.rotate(region.p.rotation)
      this.trace(region.shape, region.p)
    }
    ctx.clip()
    // The clip keeps the path as it was placed; later drawing starts from the base transform.
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0)
  }

  /** Ends the most recent `pushClip()`. */
  popClip(): void {
    this.ctx.restore()
  }

  /** Finishes a frame. Canvas 2D needs nothing here. */
  end(): void {}

  /** Frees what the renderer holds. Canvas 2D holds nothing to free. */
  destroy(): void {}

  /**
   * Adds a shape's outline to the current path, around the origin as `p.anchor` places it, and
   * returns the transform from the shape's own units (where its gradients are) to the canvas's.
   */
  private trace(shape: Exclude<Shape, { kind: 'text' }>, p: DrawParams): Affine {
    const ctx = this.ctx
    const s = p.scale
    switch (shape.kind) {
      case 'rect': {
        const w = shape.size[0] * s
        const h = shape.size[1] * s
        ctx.rect(-p.anchor[0] * w, -p.anchor[1] * h, w, h)
        return [s, 0, 0, s, (0.5 - p.anchor[0]) * w, (0.5 - p.anchor[1]) * h]
      }
      case 'circle': {
        const r = shape.radius * s
        const cx = (0.5 - p.anchor[0]) * 2 * r
        const cy = (0.5 - p.anchor[1]) * 2 * r
        ctx.arc(cx, cy, r, 0, Math.PI * 2)
        return [s, 0, 0, s, cx, cy]
      }
      case 'ellipse': {
        const rx = Math.abs(shape.radius[0] * s)
        const ry = Math.abs(shape.radius[1] * s)
        const cx = (0.5 - p.anchor[0]) * 2 * rx
        const cy = (0.5 - p.anchor[1]) * 2 * ry
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
        return [s, 0, 0, s, cx, cy]
      }
      case 'poly': {
        const [ox, oy] = anchorOffset(shape.points, p.anchor)
        shape.points.forEach(([x, y], i) =>
          i === 0 ? ctx.moveTo((x - ox) * s, (y - oy) * s) : ctx.lineTo((x - ox) * s, (y - oy) * s),
        )
        ctx.closePath()
        return [s, 0, 0, s, -ox * s, -oy * s]
      }
      case 'line': {
        const [ox, oy] = anchorOffset([shape.from, shape.to], p.anchor)
        ctx.moveTo((shape.from[0] - ox) * s, (shape.from[1] - oy) * s)
        ctx.lineTo((shape.to[0] - ox) * s, (shape.to[1] - oy) * s)
        return [s, 0, 0, s, -ox * s, -oy * s]
      }
    }
  }

  private paint(style: ShapeStyle, fillable: boolean, local: Local): void {
    const ctx = this.ctx
    if (fillable && style.color !== undefined) this.fill(style.color, local)
    if (style.outline !== undefined) {
      ctx.strokeStyle = this.paintStyle(style.outline, local)
      ctx.lineWidth = style.lineWidth ?? 1
      if (style.dash) ctx.setLineDash(style.dash as number[])
      if (style.dashOffset) ctx.lineDashOffset = style.dashOffset
      if (style.lineCap) ctx.lineCap = style.lineCap
      if (style.lineJoin) ctx.lineJoin = style.lineJoin
      ctx.stroke()
    }
  }

  private fill(paint: Paint, to: Local): void {
    const ctx = this.ctx
    const local = isGradient(paint) ? gradientAffine(paint, to) : IDENTITY
    // A circle squashed by the ground projection (an ellipse) cannot be a canvas radial
    // gradient, so fill under the shape's own transform. The path is already placed, so the
    // transform moves only the gradient.
    if (isGradient(paint) && paint.kind === 'radial' && !isSimilarity(local)) {
      if (Math.abs(local[0] * local[3] - local[1] * local[2]) < 1e-12) return
      ctx.save()
      ctx.transform(...local)
      ctx.fillStyle = this.gradient(paint, IDENTITY)
      ctx.fill()
      ctx.restore()
      return
    }
    ctx.fillStyle = this.paintStyle(paint, local)
    ctx.fill()
  }

  private paintStyle(paint: Paint, to: Local): string | CanvasGradient {
    return isGradient(paint) ? this.gradient(paint, gradientAffine(paint, to)) : css(paint)
  }

  /**
   * A canvas gradient for `g` with its points mapped by `m`. A linear gradient maps exactly under
   * any transform. A radial one maps exactly under turns and even scaling. Under uneven scaling
   * its circles should become ellipses, which a canvas gradient cannot be: `fill` draws those under
   * the transform instead, and an outline gets circles of the same area, since a stroke under a
   * transform would stretch its line width and dashes too.
   */
  private gradient(g: Gradient, m: Affine): CanvasGradient {
    const ctx = this.ctx
    const [a, b, c, d] = m
    let out: CanvasGradient
    if (g.kind === 'linear' && isSimilarity(m)) {
      out = ctx.createLinearGradient(...apply(m, g.from), ...apply(m, g.to))
    } else if (g.kind === 'linear') {
      const [fx, fy] = apply(m, g.from)
      const dx = g.to[0] - g.from[0]
      const dy = g.to[1] - g.from[1]
      const det = a * d - b * c
      const len2 = dx * dx + dy * dy
      // Under uneven scaling or skew the gradient's lines stop being square to from→to, so it
      // runs along their transformed normal instead: (m⁻¹)ᵀ applied to the direction, over its squared length.
      const gx = (d * dx - b * dy) / det / len2
      const gy = (-c * dx + a * dy) / det / len2
      const g2 = gx * gx + gy * gy
      out = len2 > 0 && det !== 0 && g2 > 0 ? ctx.createLinearGradient(fx, fy, fx + gx / g2, fy + gy / g2) : ctx.createLinearGradient(fx, fy, fx, fy)
    } else {
      const k = Math.sqrt(Math.abs(a * d - b * c))
      const [ix, iy] = apply(m, g.inner)
      const [cx, cy] = apply(m, g.center)
      out = ctx.createRadialGradient(ix, iy, Math.max(0, g.innerRadius * k), cx, cy, Math.max(0, g.radius * k))
    }
    for (const [offset, color] of g.stops) out.addColorStop(Math.min(1, Math.max(0, offset)), css(color))
    return out
  }

  /** Canvas shadows ignore the transform, so they are scaled to CSS pixels here. */
  private applyShadow(shadow: Shadow, throwX = 0, throwY = 0): void {
    const ctx = this.ctx
    const r = this.pixelRatio
    ctx.shadowColor = css(shadow.color)
    ctx.shadowBlur = (shadow.blur ?? 0) * r
    ctx.shadowOffsetX = (shadow.offset?.[0] ?? 0) * r + throwX
    ctx.shadowOffsetY = (shadow.offset?.[1] ?? 0) * r + throwY
  }

  /**
   * Draws only the shadow of the path `trace` makes: the path is filled far off the canvas and
   * its shadow is offset back. `rotation` is the turn applied since the base transform.
   */
  private castShadow(shadow: Shadow, rotation: number, trace: () => void): void {
    const ctx = this.ctx
    const r = this.pixelRatio
    ctx.save()
    // Move SHADOW_THROW canvas pixels to the right, undoing the rotation and pixel ratio.
    const local = SHADOW_THROW / r
    ctx.translate(local * Math.cos(rotation), -local * Math.sin(rotation))
    this.applyShadow(shadow, -SHADOW_THROW, 0)
    ctx.fillStyle = 'black'
    ctx.beginPath()
    trace()
    ctx.fill()
    ctx.restore()
  }
}

/** Where a shape's own units go on the canvas: a transform, or a projection that may bend (perspective). */
type Local = Affine | ((x: number, y: number) => XY)

/**
 * The transform from shape units to the canvas for one gradient. Canvas gradients are affine, so
 * under a projection that bends this fits one through three of the gradient's own points (its ends,
 * or its centre and two radii), which then land exactly where the projection puts them.
 */
function gradientAffine(g: Gradient, to: Local): Affine {
  if (typeof to !== 'function') return to
  let o: readonly [number, number]
  let u: [number, number]
  if (g.kind === 'linear') {
    o = g.from
    u = [g.to[0] - g.from[0], g.to[1] - g.from[1]]
    if (u[0] === 0 && u[1] === 0) u = [1, 0]
  } else {
    o = g.center
    u = [g.radius || 1, 0]
  }
  const v: [number, number] = [-u[1], u[0]]
  const p0 = to(o[0], o[1])
  const pu = to(o[0] + u[0], o[1] + u[1])
  const pv = to(o[0] + v[0], o[1] + v[1])
  const U = [pu.x - p0.x, pu.y - p0.y]
  const V = [pv.x - p0.x, pv.y - p0.y]
  // L·u = U and L·v = V, so L = [U V]·[u v]⁻¹; u and v are square and equally long.
  const n = u[0] * u[0] + u[1] * u[1]
  const a = (U[0]! * u[0] + V[0]! * v[0]) / n
  const c = (U[0]! * u[1] + V[0]! * v[1]) / n
  const b = (U[1]! * u[0] + V[1]! * v[0]) / n
  const d = (U[1]! * u[1] + V[1]! * v[1]) / n
  return [a, b, c, d, p0.x - a * o[0] - c * o[1], p0.y - b * o[0] - d * o[1]]
}

function apply(m: Affine, [x, y]: readonly [number, number]): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]
}

/** True when `m` only turns, scales evenly and moves (and perhaps mirrors), so circles stay circles. */
function isSimilarity(m: Affine): boolean {
  const [a, b, c, d] = m
  const eps = 1e-9 * Math.max(1, Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d))
  return (Math.abs(a - d) < eps && Math.abs(b + c) < eps) || (Math.abs(a + d) < eps && Math.abs(b - c) < eps)
}

/** Adds a rectangle with corners rounded to `r` to the current path. */
function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** The point of the points' bounding box that `anchor` picks, which is drawn at the entity's position. */
function anchorOffset(points: readonly (readonly [number, number])[], anchor: readonly [number, number]): [number, number] {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of points) {
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  if (minX > maxX) return [0, 0]
  return [minX + anchor[0] * (maxX - minX), minY + anchor[1] * (maxY - minY)]
}
