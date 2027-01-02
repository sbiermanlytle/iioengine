// @vitest-environment happy-dom
// The layer that owns the loop and the pointer, with the real picture: it starts on a canvas, turns
// a click into a command, draws only when something changed, and leaves the canvas as it found it.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startSession } from '../src/game/session'
import { createPicture } from '../src/render/picture'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** A canvas 800 × 600 on the page whose context draws nothing, since happy-dom does not draw. */
function canvasOnPage(): HTMLCanvasElement {
  const context = new Proxy({}, { get: () => () => {}, set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 800, height: 600 } as DOMRect)
  return document.body.appendChild(document.createElement('canvas'))
}
const start = (canvas: HTMLCanvasElement) => startSession(canvas, createPicture(canvas), 1)
const press = (canvas: HTMLCanvasElement, x: number, y: number, shiftKey = false) =>
  canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, shiftKey }))

describe('a session', () => {
  it('queues a command for the tile clicked, and none for a click off the map', () => {
    const canvas = canvasOnPage()
    const session = start(canvas)
    press(canvas, 400, 300)
    press(canvas, 400, 300, true)
    press(canvas, 2, 2)
    expect(session.state.pending.map((command) => command.kind)).toEqual(['raise', 'lower'])
    expect(session.state.pending[0]?.tile).toBe(session.state.pending[1]?.tile)
    session.destroy()
  })

  it('leaves the land alone for any button but the main one', () => {
    const canvas = canvasOnPage()
    const session = start(canvas)
    for (const button of [1, 2]) canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: 400, clientY: 300, button }))
    expect(session.state.pending).toEqual([])
    session.destroy()
  })

  it('draws a frame only when the picture would differ', () => {
    let next: FrameRequestCallback = () => {}
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => ((next = callback), 1))
    vi.stubGlobal('cancelAnimationFrame', () => {})
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const canvas = canvasOnPage()
    const picture = createPicture(canvas)
    const draw = vi.spyOn(picture, 'draw')
    const session = startSession(canvas, picture, 1)
    /** Runs one frame, 40 ms after the last, and says how many times it drew. */
    const frame = (): number => {
      draw.mockClear()
      now += 40
      next(now)
      return draw.mock.calls.length
    }
    expect(frame()).toBe(1)
    expect([frame(), frame()]).toEqual([0, 0])
    canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: 400, clientY: 300 }))
    expect([frame(), frame()]).toEqual([1, 0])
    canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: 400, clientY: 300 }))
    expect(frame()).toBe(0)
    press(canvas, 400, 300)
    expect([frame(), frame()]).toEqual([1, 0])
    window.dispatchEvent(new Event('resize'))
    expect([frame(), frame()]).toEqual([1, 0])
    session.destroy()
  })

  it('marks the tile under a still pointer when the land or the canvas changes under it', () => {
    let next: FrameRequestCallback = () => {}
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => ((next = callback), 1))
    vi.stubGlobal('cancelAnimationFrame', () => {})
    let now = 0
    vi.spyOn(performance, 'now').mockImplementation(() => now)
    const canvas = canvasOnPage()
    const picture = createPicture(canvas)
    const draw = vi.spyOn(picture, 'draw')
    const session = startSession(canvas, picture, 1)
    /** Runs one frame, 40 ms after the last, and returns the tile marked in the last picture drawn. */
    const marked = (): number | undefined => {
      now += 40
      next(now)
      return draw.mock.lastCall?.[1]
    }
    marked()
    // A point near the top edge of a raised tile's top, which shows another tile once it is lowered.
    let point: [number, number] | undefined
    for (let y = 100; y < 500 && !point; y++) {
      const tile = picture.tileAt(session.state, 400, y)
      if ((session.state.level[tile] ?? 0) > 1 && picture.tileAt(session.state, 400, y - 1) !== tile) point = [400, y]
    }
    if (!point) throw new Error('this map has no raised tile down its middle')
    const [x, y] = point
    canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y }))
    const before = picture.tileAt(session.state, x, y)
    expect(marked()).toBe(before)

    press(canvas, x, y, true)
    const lowered = marked()
    expect(lowered).toBe(picture.tileAt(session.state, x, y))
    expect(lowered).not.toBe(before)

    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 30, top: 10, width: 500, height: 700 } as DOMRect)
    window.dispatchEvent(new Event('resize'))
    const resized = marked()
    expect(resized).toBe(picture.tileAt(session.state, x - 30, y - 10))
    expect(resized).not.toBe(lowered)

    canvas.dispatchEvent(new PointerEvent('pointerleave'))
    expect(marked()).toBe(-1)
    window.dispatchEvent(new Event('resize'))
    expect(marked()).toBe(-1)
    session.destroy()
  })

  it('takes its listeners off the canvas when destroyed', () => {
    const canvas = canvasOnPage()
    const session = start(canvas)
    session.destroy()
    session.destroy()
    press(canvas, 400, 300)
    expect(session.state.pending).toEqual([])
  })

  it('refuses a canvas it cannot draw on', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    expect(() => createPicture(document.createElement('canvas'))).toThrow('no 2D context')
  })
})
