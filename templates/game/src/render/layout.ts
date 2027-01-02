// Where tiles are on screen. Drawing and picking both read it, so a click lands on the tile drawn.
import { hexCenterX, hexCenterY, hexHalfHeight } from 'iioengine/kernel'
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

/**
 * The tile seen at a screen point, its raised top and its sides included, or -1 where no tile is
 * drawn. Where tall land hides a tile behind it, that is the land.
 */
export function tileAt(state: GameState, view: View, screenX: number, screenY: number): number {
  const x = (screenX - view.x) / view.scale
  const y = (screenY - view.y) / view.scale
  // A column of tiles is two radii wide and starts every one and a half, so two can be at `x`.
  const first = Math.max(0, Math.ceil((x - RADIUS) / hexCenterX(1, RADIUS)))
  const last = Math.min(state.cols - 1, Math.floor((x + RADIUS) / hexCenterX(1, RADIUS)))
  let found = -1
  let nearest = -Infinity
  for (let col = first; col <= last; col++) {
    // Half the height of a tile's outline at `x`: full across the middle, narrowing to the corners.
    const half = hexHalfHeight(RADIUS) * Math.min(1, 2 - (2 * Math.abs(x - hexCenterX(col, RADIUS))) / RADIUS) * SQUASH
    for (let row = 0; row < state.rows; row++) {
      const tile = row * state.cols + col
      const ground = hexCenterY(col, row, RADIUS) * SQUASH
      const top = ground - (state.level[tile] ?? 0) * LIFT
      // Of the tiles that cover the point, the one drawn last is the one nearest the viewer.
      if (ground > nearest && y >= top - half && y <= ground + half) {
        found = tile
        nearest = ground
      }
    }
  }
  return found
}
