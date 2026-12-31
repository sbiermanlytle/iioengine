import type { ColorLike } from '../../kernel/math/colorMath.js'
import type { XY } from '../../kernel/math/vec.js'
import type { Frame, ImageStyle, Shape, ShapeStyle } from '../sprite.js'

/** Where and how to draw one thing, already projected to screen pixels. */
export interface DrawParams {
  /** Screen x in CSS pixels of the point the anchor places. */
  readonly x: number
  /** Screen y in CSS pixels of the point the anchor places. */
  readonly y: number
  /** Screen pixels per world unit, including zoom and the entity's scale. */
  readonly scale: number
  /** Radians clockwise on screen. */
  readonly rotation: number
  /** Opacity from 0 to 1. */
  readonly alpha: number
  /** Which point of the drawing sits on (x, y), from [0, 0] top-left to [1, 1] bottom-right. */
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
  /** Sets the drawing area's size in CSS pixels and the canvas pixels per CSS pixel. */
  resize(width: number, height: number, pixelRatio: number): void
  /** Starts a frame: clears the canvas and fills it with `background`, if given. */
  begin(background: ColorLike | undefined): void
  /** Draws a frame `width` × `height` pixels in size. */
  drawFrame(frame: Frame, width: number, height: number, p: DrawParams, style?: ImageStyle): void
  /** Draws a shape standing upright, scaled by `p.scale` and placed by `p`. */
  drawShape(shape: Shape, p: DrawParams): void
  /**
   * Draws a shape whose points are already in screen pixels (a flat shape on the ground).
   * `toScreen` maps a point in the shape's own units to screen pixels, for placing its gradients.
   */
  drawPath(points: readonly XY[], closed: boolean, style: ShapeStyle, alpha: number, toScreen?: (x: number, y: number) => XY): void
  /** Draws only inside `region` until the matching `popClip()`. Clips nest. */
  pushClip(region: ClipRegion): void
  /** Ends the most recent `pushClip()`. */
  popClip(): void
  /** Finishes a frame. */
  end(): void
  /** Frees what the renderer holds. */
  destroy(): void
}
