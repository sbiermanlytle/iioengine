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
