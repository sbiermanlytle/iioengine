import type { ColorLike } from '../math/colorMath.js'
import type { XY } from '../math/vec.js'
import type { Frame, ImageStyle, Shape, ShapeStyle } from '../sprite.js'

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
 * A 2D affine transform `[a, b, c, d, e, f]`, as in Canvas `setTransform`: it maps (x, y) to
 * (a·x + c·y + e, b·x + d·y + f).
 */
export type Affine = readonly [number, number, number, number, number, number]

/**
 * A region to clip to: a shape placed as `drawShape` places it, or a closed outline already in
 * screen pixels (a flat shape on the ground).
 */
export type ClipRegion = { readonly shape: Shape; readonly p: DrawParams } | { readonly points: readonly XY[] }

/**
 * Draws already-projected sprites and shapes. `Game` does the projection, so a renderer only
 * deals in screen pixels. Canvas 2D is the first backend; a WebGL one can implement the same.
 */
export interface Renderer {
  resize(width: number, height: number, pixelRatio: number): void
  begin(background: ColorLike | undefined): void
  /** Draws a frame `width` × `height` pixels in size. */
  drawFrame(frame: Frame, width: number, height: number, p: DrawParams, style?: ImageStyle): void
  drawShape(shape: Shape, p: DrawParams): void
  /**
   * Draws a shape whose points are already in screen pixels (a flat shape on the ground).
   * `toScreen` maps a point in the shape's own units to screen pixels, for placing its gradients.
   */
  drawPath(points: readonly XY[], closed: boolean, style: ShapeStyle, alpha: number, toScreen?: (x: number, y: number) => XY): void
  /** Draws only inside `region` until the matching `popClip()`. Clips nest. */
  pushClip(region: ClipRegion): void
  popClip(): void
  end(): void
  destroy(): void
}
