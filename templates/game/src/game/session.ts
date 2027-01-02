// One game being played on a canvas: its state, its loop and the player's pointer.
import { Loop } from 'iioengine/browser'
import { issue } from '../sim/commands'
import { createGame, type GameState } from '../sim/state'
import { step } from '../sim/step'

/** Ticks the simulation advances each second. */
export const TICKS_PER_SECOND = 30

/** What a session needs of whatever draws the game. `main.ts` hands it one, made in `render/`. */
export interface SessionPicture {
  /** Fits the picture to the canvas's size on the page. It is blank until drawn again. */
  resize(state: GameState): void
  /** Draws `state`, with `hover` (a tile number, or -1) marked. */
  draw(state: GameState, hover: number): void
  /** The tile at a point in CSS pixels from the canvas's top-left corner, or -1. */
  tileAt(state: GameState, x: number, y: number): number
}

export interface Session {
  readonly state: GameState
  /** Stops the loop and takes the listeners off the canvas. Safe more than once. */
  destroy(): void
}

/** Starts a game from `seed` on `canvas`, drawn by `picture`. Click raises a tile; shift-click lowers it. */
export function startSession(canvas: HTMLCanvasElement, picture: SessionPicture, seed: number): Session {
  const state = createGame(seed)
  let hover = -1
  // Whether the picture is out of date. A frame in which nothing changed draws nothing.
  let stale = true

  const resize = (): void => {
    picture.resize(state)
    stale = true
  }
  const pointAt = (tile: number): void => {
    if (tile !== hover) stale = true
    hover = tile
  }
  const tileUnder = (event: PointerEvent): number => {
    const box = canvas.getBoundingClientRect()
    return picture.tileAt(state, event.clientX - box.left, event.clientY - box.top)
  }
  const onMove = (event: PointerEvent): void => pointAt(tileUnder(event))
  const onLeave = (): void => pointAt(-1)
  const onDown = (event: PointerEvent): void => {
    const tile = tileUnder(event)
    if (tile >= 0) issue(state, { kind: event.shiftKey ? 'lower' : 'raise', tile })
  }

  const loop = new Loop(
    () => {
      // A game with sound or a log would read the events here too.
      for (const event of step(state)) if (event.kind === 'levelChanged') stale = true
    },
    () => {
      if (!stale) return
      stale = false
      picture.draw(state, hover)
    },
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
