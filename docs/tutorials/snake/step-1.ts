// Snake, step 1: a grid of one-unit cells as big as the canvas, with a wall round it.
import * as iio from 'iioengine'

/** Pixels per cell: one world unit is one cell. */
const CELL = 24

export function start(el: HTMLElement) {
  const game = iio.start(el, { projection: iio.topDown({ unit: CELL }), background: 'black', label: 'Snake' })

  let cols = 0
  let rows = 0

  // A border to show where the walls are: an outlined rectangle as big as the grid.
  const wall = game.add({})

  /** Sizes the grid to the canvas, and centres the camera on it. */
  function fit(width: number, height: number): void {
    cols = Math.max(5, Math.floor(width / CELL) - 1)
    rows = Math.max(5, Math.floor(height / CELL) - 1)
    wall.pos.set(cols / 2, rows / 2)
    wall.sprite = iio.rect([cols, rows], undefined, { outline: '#4c566a', lineWidth: 2 })
    game.camera.moveTo([cols / 2, rows / 2])
  }
  game.onResize(fit)
  fit(game.width, game.height)

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
