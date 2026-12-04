// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CanvasRenderer, Game, isometric, rect, sideScroller, topDown, type DrawParams, type Projection } from '../src'

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

/** A 2D context whose every method does nothing, since happy-dom does not draw. */
function stubCanvasContext(): void {
  const ctx = new Proxy({}, { get: (_, key) => (key === 'canvas' ? undefined : () => {}), set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as CanvasRenderingContext2D)
}

function drawnShapes(): DrawParams[] {
  const drawn: DrawParams[] = []
  vi.spyOn(CanvasRenderer.prototype, 'drawShape').mockImplementation((_s, p) => void drawn.push(p))
  return drawn
}

describe('Entity.pivot', () => {
  it.each<[string, Projection]>([
    ['topDown', topDown({ unit: 10 })],
    ['sideScroller', sideScroller({ unit: 10 })],
  ])('turns an upright shape about its pivot in %s', (_name, projection) => {
    stubCanvasContext()
    const drawn = drawnShapes()
    const game = new Game(document.body, { projection, paused: true })
    const angle = Math.PI / 2
    game.add({ pos: [1, 2], sprite: rect(1, 'red'), rotation: angle, pivot: [3, 0], scale: 2 })
    game.render()
    // pos turns about pos + pivot × scale: (-6, 0) from the pivot turns to (0, -6).
    const pivot = { x: 1 + 6, y: 2 }
    const expected = projection.toScreen(
      { x: pivot.x - 6 * Math.cos(angle), y: pivot.y - 6 * Math.sin(angle), z: 0 },
      game.camera.view(1),
    )
    expect(drawn[0]!.x).toBeCloseTo(expected.x)
    expect(drawn[0]!.y).toBeCloseTo(expected.y)
    game.destroy()
  })

  it('turns a fixed entity about its pivot in pixels', () => {
    stubCanvasContext()
    const drawn = drawnShapes()
    const game = new Game(document.body, { projection: topDown(), paused: true })
    game.add({ pos: [100, 100], sprite: rect(10, 'red'), rotation: Math.PI, pivot: [10, 5], fixed: true })
    game.render()
    expect(drawn[0]!.x).toBeCloseTo(120)
    expect(drawn[0]!.y).toBeCloseTo(110)
    game.destroy()
  })

  it('keeps the pivot of a flat shape still on the ground in isometric', () => {
    stubCanvasContext()
    const paths: { x: number; y: number }[][] = []
    vi.spyOn(CanvasRenderer.prototype, 'drawPath').mockImplementation((pts) => void paths.push(pts.map((p) => ({ x: p.x, y: p.y }))))
    const game = new Game(document.body, { projection: isometric(), paused: true })
    // The pivot is the square's corner at (1, 1), so that corner stays where it is however it turns.
    const square = rect(2, 'red', { flat: true })
    game.add({ pos: [3, 3], sprite: square, pivot: [1, 1] })
    game.add({ pos: [3, 3], sprite: square, pivot: [1, 1], rotation: Math.PI / 2 })
    game.render()
    const corner = game.projection.toScreen({ x: 4, y: 4, z: 0 }, game.camera.view(1))
    for (const path of paths) {
      expect(path.some((p) => Math.abs(p.x - corner.x) < 1e-9 && Math.abs(p.y - corner.y) < 1e-9)).toBe(true)
    }
    expect(paths[0]).not.toEqual(paths[1])
    game.destroy()
  })

  it('draws where it did before when not turned', () => {
    stubCanvasContext()
    const drawn = drawnShapes()
    const game = new Game(document.body, { projection: topDown(), paused: true })
    game.add({ sprite: rect(1, 'red') })
    game.add({ sprite: rect(1, 'red'), pivot: [5, 5] })
    game.render()
    expect([drawn[1]!.x, drawn[1]!.y]).toEqual([drawn[0]!.x, drawn[0]!.y])
    game.destroy()
  })
})

describe('Entity.visible', () => {
  it('skips drawing a hidden entity and its children', () => {
    stubCanvasContext()
    const drawn = drawnShapes()
    const game = new Game(document.body, { projection: topDown(), paused: true })
    const parent = game.add({ sprite: rect(1, 'red'), visible: false, children: [{ sprite: rect(1, 'blue') }] })
    game.add({ sprite: rect(1, 'green') })
    game.render()
    expect(drawn).toHaveLength(1)
    parent.visible = true
    game.render()
    expect(drawn).toHaveLength(4)
    game.destroy()
  })
})
