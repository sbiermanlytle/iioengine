// Drawing and picking, against a recorder in place of a canvas.
import { describe, expect, it } from 'vitest'
import { draw, type DrawContext } from '../src/render/draw'
import { fitView, LIFT, tileAt, type View } from '../src/render/layout'
import { createGame, MAX_LEVEL, type GameState } from '../src/sim/state'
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

interface Outline {
  tile: number
  points: [number, number][]
}

/** Every outline `draw` fills, in order, with the tile it belongs to: each tile's top is white when it is the hovered one. */
function outlines(state: GameState, view: View): Outline[] {
  const paths = (hover: number) => {
    const filled: { style: string; points: [number, number][] }[] = []
    let points: [number, number][] = []
    const ctx: DrawContext = {
      fillStyle: '',
      beginPath: () => void (points = []),
      closePath: () => {},
      moveTo: (x, y) => void points.push([x, y]),
      lineTo: (x, y) => void points.push([x, y]),
      fill: () => void filled.push({ style: String(ctx.fillStyle), points }),
      fillRect: () => {},
    }
    draw(ctx, state, view, 800, 600, hover)
    return filled
  }
  const tileOfTop = new Map(state.level.map((_level, tile) => [paths(tile).findIndex((path) => path.style === '#ffffff'), tile]))
  // A tile's sides are filled just before its top.
  return paths(-1).map(({ points }, i) => ({ tile: tileOfTop.get(i) ?? tileOfTop.get(i + 1) ?? -1, points }))
}

/** Whether a point is inside a polygon (even-odd rule). */
function inside(points: [number, number][], x: number, y: number): boolean {
  let within = false
  for (const [i, [x1, y1]] of points.entries()) {
    const [x2, y2] = points.at(i - 1) ?? [0, 0]
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) within = !within
  }
  return within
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
  it('finds a raised tile by its top and its side, not by the ground behind it', () => {
    const state = createGame(1, 5, 6)
    state.level = state.level.map(() => 0)
    const tile = 3 * state.cols + 2
    state.level[tile] = MAX_LEVEL
    const view = fitView(state, 800, 600)
    const x = view.x + hexCenterX(2, RADIUS) * view.scale
    const ground = view.y + hexCenterY(2, 3, RADIUS) * SQUASH * view.scale
    for (let level = 0; level <= MAX_LEVEL; level++) expect(tileAt(state, view, x, ground - level * LIFT * view.scale)).toBe(tile)
    state.level[tile] = 0
    expect(tileAt(state, view, x, ground)).toBe(tile)
    expect(tileAt(state, view, x, ground - MAX_LEVEL * LIFT * view.scale)).not.toBe(tile)
  })

  it('finds the tile drawn on top at every point of the canvas', () => {
    const state = createGame(1)
    const view = fitView(state, 800, 600)
    const shapes = outlines(state, view)
    for (let x = 3.3; x < 800; x += 9.7) {
      for (let y = 3.1; y < 600; y += 7.3) {
        const seen = shapes.filter((shape) => inside(shape.points, x, y)).at(-1)
        expect([x, y, tileAt(state, view, x, y)]).toEqual([x, y, seen?.tile ?? -1])
      }
    }
  })

  it('finds nothing outside the map', () => {
    const state = createGame(1)
    const view = fitView(state, 800, 600)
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
