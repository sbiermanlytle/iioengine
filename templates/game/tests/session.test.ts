// @vitest-environment happy-dom
// The layer that owns the page: it starts on a canvas, turns a click into a command, and leaves
// the canvas as it found it.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startSession } from '../src/game/session'

afterEach(() => vi.restoreAllMocks())

/** A canvas 800 × 600 on the page whose context draws nothing, since happy-dom does not draw. */
function canvasOnPage(): HTMLCanvasElement {
  const context = new Proxy({}, { get: () => () => {}, set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 800, height: 600 } as DOMRect)
  return document.body.appendChild(document.createElement('canvas'))
}
const press = (canvas: HTMLCanvasElement, x: number, y: number, shiftKey = false) =>
  canvas.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, clientY: y, shiftKey }))

describe('a session', () => {
  it('queues a command for the tile clicked, and none for a click off the map', () => {
    const canvas = canvasOnPage()
    const session = startSession(canvas, 1)
    press(canvas, 400, 300)
    press(canvas, 400, 300, true)
    press(canvas, 2, 2)
    expect(session.state.pending.map((command) => command.kind)).toEqual(['raise', 'lower'])
    expect(session.state.pending[0]?.tile).toBe(session.state.pending[1]?.tile)
    session.destroy()
  })

  it('takes its listeners off the canvas when destroyed', () => {
    const canvas = canvasOnPage()
    const session = startSession(canvas, 1)
    session.destroy()
    session.destroy()
    press(canvas, 400, 300)
    expect(session.state.pending).toEqual([])
  })

  it('refuses a canvas it cannot draw on', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    expect(() => startSession(document.createElement('canvas'), 1)).toThrow('no 2D context')
  })
})
