// Where tiles are on screen. Drawing and picking both read it, so a click lands on the tile drawn.
import { hexAt, hexCenterX, hexCenterY, hexHalfHeight } from 'iioengine/kernel'
import type { GameState } from '../sim/state'

/** Centre-to-corner radius of a tile, in pixels at scale 1. */
export const RADIUS = 22
/** Vertical foreshortening of the ground. */
export const SQUASH = 0.6
/** Pixels a tile rises per level, at scale 1. */
export const LIFT = 7

/** How the map is placed on a canvas `width` × `height` CSS pixels in size. */
export interface View {
  /** Pixels per map pixel. */
  readonly scale: number
  /** Screen position of the map's top-left corner. */
  readonly x: number
  readonly y: number
}

/** The view that fits the whole map on the canvas, centred. */
export function fitView(state: GameState, width: number, height: number): View {
  const mapWidth = hexCenterX(state.cols - 1, RADIUS) + 2 * RADIUS
  const mapHeight = (hexCenterY(1, state.rows - 1, RADIUS) + hexHalfHeight(RADIUS)) * SQUASH + LIFT * 6
  const scale = Math.min(width / mapWidth, height / mapHeight)
  return { scale, x: (width - mapWidth * scale) / 2 + RADIUS * scale, y: (height - mapHeight * scale) / 2 + LIFT * 6 * scale }
}

/** The tile whose ground hexagon holds a screen point, or -1 outside the map. */
export function tileAt(state: GameState, view: View, screenX: number, screenY: number): number {
  const [col, row] = hexAt((screenX - view.x) / view.scale, (screenY - view.y) / view.scale / SQUASH, RADIUS)
  return col < 0 || row < 0 || col >= state.cols || row >= state.rows ? -1 : row * state.cols + col
}
