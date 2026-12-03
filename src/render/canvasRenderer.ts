import { css, type ColorLike } from '../math/colorMath.js'
import type { XY } from '../math/vec.js'
import type { Frame, Shape, ShapeStyle } from '../sprite.js'
import type { DrawParams, Renderer } from './renderer.js'

export interface CanvasRendererOptions {
  /** Turns off image smoothing so pixel art stays sharp. */
  readonly pixelArt?: boolean
}

/** Draws with the Canvas 2D API. */
export class CanvasRenderer implements Renderer {
  private readonly ctx: CanvasRenderingContext2D
  private width = 0
  private height = 0
  private pixelRatio = 1

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: CanvasRendererOptions = {},
  ) {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('iio: this browser cannot create a 2D canvas context')
    this.ctx = ctx
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.width = width
    this.height = height
    this.pixelRatio = pixelRatio
    this.canvas.width = Math.max(1, Math.round(width * pixelRatio))
    this.canvas.height = Math.max(1, Math.round(height * pixelRatio))
  }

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

  drawFrame(frame: Frame, width: number, height: number, p: DrawParams): void {
    const ctx = this.ctx
    ctx.save()
    ctx.globalAlpha = p.alpha
    ctx.translate(p.x, p.y)
    if (p.rotation) ctx.rotate(p.rotation)
    ctx.drawImage(frame.image, frame.x, frame.y, frame.w, frame.h, -p.anchor[0] * width, -p.anchor[1] * height, width, height)
    ctx.restore()
  }

  drawShape(shape: Shape, p: DrawParams): void {
    const ctx = this.ctx
    ctx.save()
    ctx.globalAlpha = p.alpha
    ctx.translate(p.x, p.y)
    if (p.rotation) ctx.rotate(p.rotation)
    if (shape.kind === 'text') {
      ctx.font = `${shape.size * p.scale}px ${shape.font}`
      ctx.textAlign = shape.align
      ctx.textBaseline = 'middle'
      ctx.fillStyle = css(shape.color)
      ctx.fillText(shape.text, 0, 0)
      ctx.restore()
      return
    }
    ctx.beginPath()
    const s = p.scale
    switch (shape.kind) {
      case 'rect': {
        const w = shape.size[0] * s
        const h = shape.size[1] * s
        ctx.rect(-p.anchor[0] * w, -p.anchor[1] * h, w, h)
        break
      }
      case 'circle': {
        const r = shape.radius * s
        ctx.arc((0.5 - p.anchor[0]) * 2 * r, (0.5 - p.anchor[1]) * 2 * r, r, 0, Math.PI * 2)
        break
      }
      case 'poly':
        shape.points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * s, y * s) : ctx.lineTo(x * s, y * s)))
        ctx.closePath()
        break
      case 'line':
        ctx.moveTo(shape.from[0] * s, shape.from[1] * s)
        ctx.lineTo(shape.to[0] * s, shape.to[1] * s)
        break
    }
    this.paint(shape, shape.kind !== 'line')
    ctx.restore()
  }

  drawPath(points: readonly XY[], closed: boolean, style: ShapeStyle, alpha: number): void {
    if (points.length === 0) return
    const ctx = this.ctx
    ctx.save()
    ctx.globalAlpha = alpha
    ctx.beginPath()
    points.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)))
    if (closed) ctx.closePath()
    this.paint(style, closed)
    ctx.restore()
  }

  end(): void {}

  destroy(): void {}

  private paint(style: ShapeStyle, fillable: boolean): void {
    const ctx = this.ctx
    if (fillable && style.color !== undefined) {
      ctx.fillStyle = css(style.color)
      ctx.fill()
    }
    if (style.outline !== undefined) {
      ctx.strokeStyle = css(style.outline)
      ctx.lineWidth = style.lineWidth ?? 1
      ctx.stroke()
    }
  }
}
