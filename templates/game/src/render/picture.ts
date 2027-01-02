// The picture of a game on one canvas: its size, where the map sits on it, and drawing and picking
// through the same view.
import type { GameState } from '../sim/state'
import { draw } from './draw'
import { fitView, tileAt, type View } from './layout'

export interface Picture {
  /** Fits the picture to the canvas's size on the page. It is blank until drawn again. */
  resize(state: GameState): void
  /** Draws `state`, with `hover` (a tile number, or -1) marked. */
  draw(state: GameState, hover: number): void
  /** The tile at a point in CSS pixels from the canvas's top-left corner, or -1. */
  tileAt(state: GameState, x: number, y: number): number
}

/** A picture on `canvas`. */
export function createPicture(canvas: HTMLCanvasElement): Picture {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This canvas has no 2D context')
  let view: View = { scale: 1, x: 0, y: 0 }
  let width = 0
  let height = 0
  return {
    resize(state) {
      const ratio = window.devicePixelRatio || 1
      const box = canvas.getBoundingClientRect()
      width = box.width
      height = box.height
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      view = fitView(state, width, height)
    },
    draw: (state, hover) => draw(context, state, view, width, height, hover),
    tileAt: (state, x, y) => tileAt(state, view, x, y),
  }
}
