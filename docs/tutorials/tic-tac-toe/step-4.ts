// Tic-tac-toe, step 4: three in a row wins, a full board is a draw, and the winning line is
// struck through.
import * as iio from 'iioengine'

/** The eight lines of three: rows, columns and diagonals, as square numbers. */
const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
] as const

export function start(el: HTMLElement, options: { onStatus?: (message: string) => void } = {}) {
  const game = iio.start(el, { projection: iio.topDown(), background: 'black', label: 'Tic-tac-toe' })
  const say = (message: string) => options.onStatus?.(message)

  const board: ('X' | 'O' | null)[] = Array<null>(9).fill(null)
  let xTurn = true
  let over = false

  for (const at of [1, 2]) {
    game.add({ pos: [at, 1.5], sprite: iio.line([0, -1.4], [0, 1.4], 'white', { lineWidth: 10 }) })
    game.add({ pos: [1.5, at], sprite: iio.line([-1.4, 0], [1.4, 0], 'white', { lineWidth: 10 }) })
  }

  /** The winning line, if there is one. */
  function winner(): (typeof LINES)[number] | null {
    return LINES.find((l) => board[l[0]] && board[l[0]] === board[l[1]] && board[l[0]] === board[l[2]]) ?? null
  }

  function play(c: number, r: number): void {
    if (over || board[r * 3 + c]) return
    const mark = xTurn ? 'X' : 'O'
    board[r * 3 + c] = mark
    game.add({
      pos: [c + 0.5, r + 0.5],
      sprite: iio.text(mark, { size: 0.8, color: xTurn ? '#bf616a' : '#5e81ac', font: 'sans-serif' }),
    })
    xTurn = !xTurn
    const line = winner()
    if (line) {
      over = true
      const [a, , b] = line
      const from = [(a % 3) + 0.5, Math.floor(a / 3) + 0.5] as const
      const to = [(b % 3) + 0.5, Math.floor(b / 3) + 0.5] as const
      game.add({
        pos: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2],
        // From the middle of the first mark to the middle of the last, a little past each.
        sprite: iio.line([(from[0] - to[0]) * 0.6, (from[1] - to[1]) * 0.6], [(to[0] - from[0]) * 0.6, (to[1] - from[1]) * 0.6], '#ebcb8b', { lineWidth: 8 }),
      })
      say(`${mark} wins.`)
    } else if (board.every(Boolean)) {
      over = true
      say('A draw.')
    } else {
      say(`${xTurn ? 'X' : 'O'} to play.`)
    }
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
