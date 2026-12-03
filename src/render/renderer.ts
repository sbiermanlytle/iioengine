import type { ColorLike } from '../math/colorMath.js'
import type { XY } from '../math/vec.js'
import type { Frame, Shape, ShapeStyle } from '../sprite.js'

/** Where and how to draw one thing, already projected to screen pixels. */
export interface DrawParams {
  readonly x: number
  readonly y: number
  /** Screen pixels per world unit, including zoom and the entity's scale. */
  readonly scale: number
  readonly rotation: number
  readonly alpha: number
  readonly anchor: readonly [number, number]
}

/**
 * Draws already-projected sprites and shapes. `Game` does the projection, so a renderer only
 * deals in screen pixels. Canvas 2D is the first backend; a WebGL one can implement the same.
 */
export interface Renderer {
  resize(width: number, height: number, pixelRatio: number): void
  begin(background: ColorLike | undefined): void
  /** Draws a frame `width` × `height` pixels in size. */
  drawFrame(frame: Frame, width: number, height: number, p: DrawParams): void
  drawShape(shape: Shape, p: DrawParams): void
  /** Draws a shape whose points are already in screen pixels (a flat shape on the ground). */
  drawPath(points: readonly XY[], closed: boolean, style: ShapeStyle, alpha: number): void
  end(): void
  destroy(): void
}
