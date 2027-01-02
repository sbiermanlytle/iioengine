// The game's own draw loop: every tile, back to front, straight onto a 2D context. One function
// owns the frame; nothing else draws.
import { hexCenterX, hexCenterY, hexCorners } from 'iioengine/kernel'
import type { GameState } from '../sim/state'
import { LIFT, RADIUS, SQUASH, type View } from './layout'

/** The part of a 2D context drawing uses, so a test can pass a recorder. */
export type DrawContext = Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'closePath' | 'fill' | 'fillRect' | 'fillStyle'>

const CORNERS = hexCorners(RADIUS)
const TOP = ['#2f6f9f', '#d9c98a', '#7fb069', '#5a9a52', '#8a8f86', '#e9edf0']
const SIDE = ['#255a82', '#b3a56f', '#5f8a4f', '#467a40', '#6c716a', '#c3c8cc']

/** Draws the whole map, with `hover` (a tile number, or -1) outlined by a lighter top. */
export function draw(ctx: DrawContext, state: GameState, view: View, width: number, height: number, hover: number): void {
  ctx.fillStyle = '#14161c'
  ctx.fillRect(0, 0, width, height)
  const { scale } = view
  // Rows from the back; within a row the even columns first, since odd ones sit half a tile nearer.
  for (let row = 0; row < state.rows; row++) {
    for (let parity = 0; parity < 2; parity++) {
      for (let col = parity; col < state.cols; col += 2) {
        const tile = row * state.cols + col
        const level = state.level[tile] ?? 0
        const cx = view.x + hexCenterX(col, RADIUS) * scale
        const ground = view.y + hexCenterY(col, row, RADIUS) * SQUASH * scale
        const top = ground - level * LIFT * scale
        if (level > 0) {
          // The three faces towards the viewer, as one outline from the east corner to the west.
          ctx.fillStyle = SIDE[level] ?? '#000'
          ctx.beginPath()
          for (let i = 0; i <= 3; i++) corner(ctx, i, cx, top, scale, i === 0)
          for (let i = 3; i >= 0; i--) corner(ctx, i, cx, ground, scale, false)
          ctx.closePath()
          ctx.fill()
        }
        ctx.fillStyle = tile === hover ? '#ffffff' : (TOP[level] ?? '#000')
        ctx.beginPath()
        for (let i = 0; i < 6; i++) corner(ctx, i, cx, top, scale, i === 0)
        ctx.closePath()
        ctx.fill()
      }
    }
  }
}

function corner(ctx: DrawContext, i: number, cx: number, cy: number, scale: number, first: boolean): void {
  const [x, y] = CORNERS[i] ?? [0, 0]
  if (first) ctx.moveTo(cx + x * scale, cy + y * SQUASH * scale)
  else ctx.lineTo(cx + x * scale, cy + y * SQUASH * scale)
}
