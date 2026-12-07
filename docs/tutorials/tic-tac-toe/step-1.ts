// Tic-tac-toe, step 1: the board, three world units square, fitted to the canvas.
import * as iio from 'iioengine'

export function start(el: HTMLElement) {
  const game = iio.start(el, { projection: iio.topDown(), background: 'black', label: 'Tic-tac-toe' })

  // The grid: two lines each way. One world unit is one square, so the board runs from 0 to 3.
  for (const at of [1, 2]) {
    game.add({ pos: [at, 1.5], sprite: iio.line([0, -1.4], [0, 1.4], 'white', { lineWidth: 10 }) })
    game.add({ pos: [1.5, at], sprite: iio.line([-1.4, 0], [1.4, 0], 'white', { lineWidth: 10 }) })
  }

  /** Keeps the board as big as the smaller side of the screen, in the middle. */
  function fit(width: number, height: number): void {
    game.projection = iio.topDown({ unit: Math.max(1, Math.min(width, height)) / 3.2 })
    game.camera.moveTo([1.5, 1.5])
  }
  game.onResize(fit)
  fit(game.width, game.height)

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
