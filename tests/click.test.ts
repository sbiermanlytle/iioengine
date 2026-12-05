// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Game, isometric, rect, road, threeQuarter, topDown, Vec3, type Entity, type Projection, type XY } from '../src'

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

/** A game on a 300 × 150 canvas whose 2D context draws nothing, since happy-dom does not draw. */
function newGame(projection: Projection = topDown()): Game {
  const ctx = new Proxy({}, { get: (_, key) => (key === 'canvas' ? undefined : () => {}), set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as CanvasRenderingContext2D)
  const canvas = document.createElement('canvas')
  canvas.width = 300
  canvas.height = 150
  document.body.appendChild(canvas)
  return new Game(canvas, { projection, paused: true, pixelRatio: 1 })
}

/** Presses and releases the main button at a canvas point, then runs the update that handles it. */
function click(game: Game, at: XY, button = 0): void {
  const init = { isPrimary: true, pointerId: 1, clientX: at.x, clientY: at.y }
  const bit = button === 2 ? 2 : 1
  game.canvas.dispatchEvent(new PointerEvent('pointerdown', { ...init, button, buttons: bit }))
  game.canvas.dispatchEvent(new PointerEvent('pointerup', { ...init, button, buttons: 0 }))
  game.step(1 / 60)
}

/** Where a world point is drawn. */
function screenOf(game: Game, x: number, y: number, z = 0): XY {
  return game.projection.toScreen(new Vec3(x, y, z), game.camera.view(1))
}

describe('Game.onClick', () => {
  it('gives a press to the topmost entity under the pointer only', () => {
    const game = newGame()
    const low = game.add({ pos: [0, 0], sprite: rect([2, 2], 'red'), tags: ['unit'] })
    const high = game.add({ pos: [0.5, 0], sprite: rect([2, 2], 'blue'), tags: ['unit'], layer: 1 })
    const clicked: Entity[] = []
    game.onClick('unit', (e) => clicked.push(e))
    click(game, screenOf(game, 0.2, 0))
    expect(clicked).toEqual([high])
    // Only the lower one is under the pointer here.
    click(game, screenOf(game, -0.8, 0))
    expect(clicked).toEqual([high, low])
    click(game, screenOf(game, 5, 0))
    expect(clicked).toHaveLength(2)
    game.destroy()
  })

  it('skips entities in front that have no handler, and calls every handler for the one found', () => {
    const game = newGame()
    const target = game.add({ pos: [0, 0], collider: { circle: 1 }, tags: ['unit'] })
    game.add({ pos: [0, 0], sprite: rect([4, 4], 'grey'), layer: 5 })
    const calls: string[] = []
    game.onClick(target, () => calls.push('entity'))
    game.onClick('unit', () => calls.push('tag'))
    game.onClick('other', () => calls.push('other'))
    click(game, screenOf(game, 0, 0))
    expect(calls).toEqual(['entity', 'tag'])
    game.destroy()
  })

  it('puts fixed entities on top, tested in pixels by their anchor', () => {
    const game = newGame()
    game.add({ pos: [0, 0], sprite: rect([100, 100], 'green'), tags: ['ground'] })
    const button = game.add({ pos: [10, 10], sprite: rect([50, 20], 'white'), fixed: true, tags: ['ui'] })
    const clicked: Entity[] = []
    game.onClick('ground', (e) => clicked.push(e))
    game.onClick('ui', (e) => clicked.push(e))
    click(game, { x: 30, y: 20 })
    click(game, { x: 30, y: 40 })
    expect(clicked.map((e) => e === button)).toEqual([true, false])
    game.destroy()
  })

  it('stops after the returned function is called, and listens to other buttons when asked', () => {
    const game = newGame()
    game.add({ pos: [0, 0], collider: { box: [2, 2] }, tags: ['unit'] })
    const calls: string[] = []
    const stop = game.onClick('unit', () => calls.push('left'))
    game.onClick('unit', () => calls.push('right'), { button: 'pointer:right' })
    const centre = screenOf(game, 0, 0)
    click(game, centre)
    click(game, centre, 2)
    stop()
    click(game, centre)
    expect(calls).toEqual(['left', 'right'])
    game.destroy()
  })

  it('follows the camera and zoom through the projection', () => {
    const game = newGame()
    game.camera.moveTo([10, 5])
    game.camera.zoom = 2
    const e = game.add({ pos: [10.4, 5], collider: { box: [0.5, 0.5] }, tags: ['unit'] })
    let hit: Entity | null = null
    game.onClick('unit', (x) => (hit = x))
    click(game, { x: 150 + 0.4 * 32 * 2, y: 75 })
    expect(hit).toBe(e)
    game.destroy()
  })
})

describe('Game.entitiesAt', () => {
  it('skips hidden entities and the children of hidden ones', () => {
    const game = newGame()
    const parent = game.add({ pos: [0, 0], collider: { circle: 1 }, visible: false })
    parent.add({ pos: [0, 0], collider: { circle: 1 } })
    const shown = game.add({ pos: [0, 0], collider: { circle: 1 }, layer: -1 })
    expect(game.entitiesAt(screenOf(game, 0, 0))).toEqual([shown])
    game.destroy()
  })

  it('lists every entity under a point, topmost first, and skips removed ones', () => {
    const game = newGame()
    const a = game.add({ pos: [0, 0], collider: { circle: 1 } })
    const b = game.add({ pos: [0, 0.2], collider: { circle: 1 } })
    const c = game.add({ pos: [0, 0], collider: { circle: 1 }, layer: -1 })
    game.add({ pos: [0, 0], collider: { circle: 1 } }).remove()
    // Top-down draws lower on screen (higher y) in front.
    expect(game.entitiesAt(screenOf(game, 0, 0))).toEqual([b, a, c])
    game.destroy()
  })

  it('in isometric, finds a raised entity where it is drawn, not on the ground below it', () => {
    const game = newGame(isometric())
    const roof = game.add({ pos: [2, 2, 1], collider: { box: [1, 1] } })
    expect(game.entitiesAt(screenOf(game, 2, 2, 1))).toEqual([roof])
    expect(game.entitiesAt(screenOf(game, 2, 2, 0))).toEqual([])
    game.destroy()
  })

  it('with perspective (road), finds a raised entity where it is drawn', () => {
    const game = newGame(road({ track: [{ length: 100 }, { length: 300, hill: 20 }, { length: 800 }], loop: false }))
    game.camera.moveTo([0, 10])
    // Heights stay below the eye (3 up): anything at eye height is drawn on the horizon, wherever it is.
    for (const [x, y, z] of [[0, 150, 1], [2, 60, 1.5], [-1, 30, 0.5]] as const) {
      const e = game.add({ pos: [x, y, z], collider: { box: [1, 1] } })
      const s = screenOf(game, x, y, z)
      const found = game.entitiesAt(s)
      expect(found).toContain(e)
      e.remove()
      game.step(0)
    }
    game.destroy()
  })

  it('in three-quarter view, an upright sprite is found on its footprint, not up its art', () => {
    const game = newGame(threeQuarter())
    // A tree 1 wide and 3 tall standing at the origin, drawn upwards from its base.
    const tree = game.add({ pos: [0, 0], sprite: rect([1, 3], 'green') })
    // Ground lying behind the tree's top, as seen on screen (three-quarter tilt 0.75: 2.5 up is 3.33 back).
    const grass = game.add({ pos: [0, -2.5 / 0.75], sprite: rect([2, 2], 'olive', { flat: true }) })
    expect(game.entitiesAt(screenOf(game, 0, 0.3))).toEqual([tree])
    expect(game.entitiesAt(screenOf(game, 0, 0, 2.5))).toEqual([grass])
    game.destroy()
  })
})

describe('Game.onDraw', () => {
  it('draws overlay paths after the entities, in world units projected to the screen', async () => {
    const { CanvasRenderer } = await import('../src')
    const game = newGame(topDown())
    game.add({ pos: [0, 0], sprite: rect([1, 1], 'red') })
    const order: string[] = []
    vi.spyOn(CanvasRenderer.prototype, 'drawShape').mockImplementation(() => void order.push('entity'))
    const drawPath = vi.spyOn(CanvasRenderer.prototype, 'drawPath').mockImplementation(() => void order.push('overlay'))
    const stop = game.onDraw((o) => o.path([{ x: 1, y: 2 }, { x: 3, y: 2 }], { closed: true, outline: 'lime' }))
    game.render()
    expect(order).toEqual(['entity', 'overlay'])
    const [points, closed, style] = drawPath.mock.calls[0]!
    expect(points).toEqual([screenOf(game, 1, 2), screenOf(game, 3, 2)])
    expect(closed).toBe(true)
    expect(style.outline).toBe('lime')
    stop()
    game.render()
    expect(drawPath).toHaveBeenCalledTimes(1)
    game.destroy()
  })
})
