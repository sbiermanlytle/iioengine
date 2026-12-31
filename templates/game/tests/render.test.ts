// Drawing and picking, against a recorder in place of a canvas.
import { describe, expect, it } from 'vitest'
import { draw, type DrawContext } from '../src/render/draw'
import { fitView, tileAt } from '../src/render/layout'
import { createGame } from '../src/sim/state'
import { hexCenterX, hexCenterY } from 'iioengine/kernel'
import { RADIUS, SQUASH } from '../src/render/layout'

/** A stand-in for a 2D context that counts what is drawn. */
function recorder() {
  const counts = { fill: 0, fillRect: 0, points: 0 }
  const styles: string[] = []
  const ctx: DrawContext = {
    fillStyle: '',
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => void counts.points++,
    lineTo: () => void counts.points++,
    fill: () => {
      counts.fill++
      styles.push(String(ctx.fillStyle))
    },
    fillRect: () => void counts.fillRect++,
  }
  return { ctx, counts, styles }
}

describe('drawing', () => {
  it('clears the frame, then draws a top for every tile and sides for the land', () => {
    const state = createGame(1)
    const land = state.level.filter((level) => level > 0).length
    const { ctx, counts } = recorder()
    draw(ctx, state, fitView(state, 800, 600), 800, 600, -1)
    expect(counts.fillRect).toBe(1)
    expect(counts.fill).toBe(state.level.length + land)
    expect(counts.points).toBe(state.level.length * 6 + land * 8)
  })

  it('draws the tile under the pointer in white', () => {
    const state = createGame(1)
    const { ctx, styles } = recorder()
    draw(ctx, state, fitView(state, 800, 600), 800, 600, 5)
    expect(styles.filter((style) => style === '#ffffff')).toHaveLength(1)
  })
})

describe('picking', () => {
  it('finds the tile whose ground a screen point is on, and nothing outside the map', () => {
    const state = createGame(1)
    const view = fitView(state, 800, 600)
    for (const [col, row] of [[0, 0], [5, 3], [23, 13], [7, 9]] as const) {
      const x = view.x + hexCenterX(col, RADIUS) * view.scale
      const y = view.y + hexCenterY(col, row, RADIUS) * SQUASH * view.scale
      expect(tileAt(state, view, x, y)).toBe(row * state.cols + col)
    }
    expect(tileAt(state, view, -50, -50)).toBe(-1)
    expect(tileAt(state, view, 5000, 5000)).toBe(-1)
  })

  it('fits the whole map on the canvas', () => {
    const state = createGame(1)
    const view = fitView(state, 800, 600)
    expect(view.scale).toBeGreaterThan(0)
    expect(view.x).toBeGreaterThan(0)
    expect(view.x + hexCenterX(state.cols - 1, RADIUS) * view.scale).toBeLessThan(800)
  })
})
