// One game being played on a canvas: its state, its loop and the player's pointer. This is the
// only layer that knows about the page.
import { Loop } from 'iioengine/browser'
import { draw } from '../render/draw'
import { fitView, tileAt, type View } from '../render/layout'
import { issue } from '../sim/commands'
import { createGame, type GameState } from '../sim/state'
import { step } from '../sim/step'

/** Ticks the simulation advances each second. */
export const TICKS_PER_SECOND = 30

export interface Session {
  readonly state: GameState
  /** Stops the loop and takes the listeners off the canvas. Safe more than once. */
  destroy(): void
}

/** Starts a game from `seed` on `canvas`. Click raises a tile; shift-click lowers it. */
export function startSession(canvas: HTMLCanvasElement, seed: number): Session {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This canvas has no 2D context')
  const state = createGame(seed)
  let view: View = { scale: 1, x: 0, y: 0 }
  let width = 0
  let height = 0
  let hover = -1

  function resize(): void {
    const ratio = window.devicePixelRatio || 1
    const box = canvas.getBoundingClientRect()
    width = box.width
    height = box.height
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    context?.setTransform(ratio, 0, 0, ratio, 0, 0)
    view = fitView(state, width, height)
  }

  const tileUnder = (event: PointerEvent): number => {
    const box = canvas.getBoundingClientRect()
    return tileAt(state, view, event.clientX - box.left, event.clientY - box.top)
  }
  const onMove = (event: PointerEvent): void => void (hover = tileUnder(event))
  const onLeave = (): void => void (hover = -1)
  const onDown = (event: PointerEvent): void => {
    const tile = tileUnder(event)
    if (tile >= 0) issue(state, { kind: event.shiftKey ? 'lower' : 'raise', tile })
  }

  const loop = new Loop(
    () => {
      step(state)
      // Nothing here reads events yet; a game with sound or a log would, before emptying them.
      state.events.length = 0
    },
    () => draw(context, state, view, width, height, hover),
    { step: 1 / TICKS_PER_SECOND },
  )

  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerleave', onLeave)
  canvas.addEventListener('pointerdown', onDown)
  window.addEventListener('resize', resize)
  resize()
  loop.start()

  return {
    state,
    destroy() {
      loop.stop()
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerleave', onLeave)
      canvas.removeEventListener('pointerdown', onDown)
      window.removeEventListener('resize', resize)
    },
  }
}
