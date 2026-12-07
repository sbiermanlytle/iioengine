// Tic-tac-toe, step 3: X and O take turns, a square can only be played once, and the page is
// told whose turn it is.
import * as iio from 'iioengine'

export function start(el: HTMLElement, options: { onStatus?: (message: string) => void } = {}) {
  const game = iio.start(el, { projection: iio.topDown(), background: 'black', label: 'Tic-tac-toe' })
  const say = (message: string) => options.onStatus?.(message)

  const board: ('X' | 'O' | null)[] = Array<null>(9).fill(null)
  let xTurn = true

  for (const at of [1, 2]) {
    game.add({ pos: [at, 1.5], sprite: iio.line([0, -1.4], [0, 1.4], 'white', { lineWidth: 10 }) })
    game.add({ pos: [1.5, at], sprite: iio.line([-1.4, 0], [1.4, 0], 'white', { lineWidth: 10 }) })
  }

  function play(c: number, r: number): void {
    if (board[r * 3 + c]) return // taken
    const mark = xTurn ? 'X' : 'O'
    board[r * 3 + c] = mark
    game.add({
      pos: [c + 0.5, r + 0.5],
      sprite: iio.text(mark, { size: 0.8, color: xTurn ? '#bf616a' : '#5e81ac', font: 'sans-serif' }),
    })
    xTurn = !xTurn
    say(`${xTurn ? 'X' : 'O'} to play.`)
  }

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
  say('X to play.')

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
