// Tic-tac-toe, step 2: nine squares to click, each putting an X on the board.
import * as iio from 'iioengine'

export function start(el: HTMLElement) {
  const game = iio.start(el, { projection: iio.topDown(), background: 'black', label: 'Tic-tac-toe' })

  // What is on each square, row by row: the game's state, kept apart from what is drawn.
  const board: ('X' | 'O' | null)[] = Array<null>(9).fill(null)

  for (const at of [1, 2]) {
    game.add({ pos: [at, 1.5], sprite: iio.line([0, -1.4], [0, 1.4], 'white', { lineWidth: 10 }) })
    game.add({ pos: [1.5, at], sprite: iio.line([-1.4, 0], [1.4, 0], 'white', { lineWidth: 10 }) })
  }

  /** Plays the square at column c, row r. */
  function play(c: number, r: number): void {
    board[r * 3 + c] = 'X'
    game.add({
      pos: [c + 0.5, r + 0.5],
      sprite: iio.text('X', { size: 0.8, color: '#bf616a', font: 'sans-serif' }),
    })
  }

  // Nine squares, each one unit square. They have a collider and no sprite: clicks find them, and
  // nothing is drawn.
  for (let i = 0; i < 9; i++) {
    game.add({ pos: [(i % 3) + 0.5, Math.floor(i / 3) + 0.5], collider: { box: [1, 1] }, tags: ['square'] })
  }
  game.onClick('square', (square) => play(Math.floor(square.pos.x), Math.floor(square.pos.y)))

  function fit(width: number, height: number): void {
    game.projection = iio.topDown({ unit: Math.max(1, Math.min(width, height)) / 3.2 })
    game.camera.moveTo([1.5, 1.5])
  }
  game.onResize(fit)
  fit(game.width, game.height)

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
