// Noughts and crosses for two players on one screen, taking turns. A rebuild of iio 1's
// Tic-Tac-Toe demo, with three in a row now ending the game. One world unit is one square. As a
// preview, both sides play random moves.
import * as iio from 'iioengine'

/** Options for `start()`. */
export interface DemoOptions {
  /** Runs as a small preview: the canvas takes no focus, no help text is drawn, and the demo plays itself. */
  readonly preview?: boolean
  /** Called with what happens in the game (score, game over), for a live region. */
  readonly onStatus?: (message: string) => void
  /** Id of the element describing the controls, set as the canvas's `aria-describedby`. */
  readonly describedBy?: string
}

/** What `start()` returns, at once. */
export interface DemoHandle {
  /** The demo's game. */
  readonly game: iio.Game
  /** Resolves once the demo is running, or once it is destroyed before that. Rejects if it cannot load. */
  readonly ready: Promise<void>
  /** Stops the demo and removes its canvas. Safe at any point, and more than once. */
  destroy(): void
}

const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
] as const
/** Seconds between a preview's moves. */
const PREVIEW_MOVE = 0.7

/** Starts Tic-Tac-Toe in `el`. */
export function start(el: HTMLElement, options: DemoOptions = {}): DemoHandle {
  const preview = options.preview === true
  const game = iio.start(el, { projection: iio.topDown(), background: 'black', label: 'Tic-Tac-Toe demo' })
  if (options.describedBy) game.canvas.setAttribute('aria-describedby', options.describedBy)
  if (preview) game.canvas.tabIndex = -1
  const say = (message: string) => options.onStatus?.(message)

  let board: ('X' | 'O' | null)[] = []
  let xTurn = true
  let over = false

  // The grid: two lines each way, drawn as wide as the board, with the board 3 units square.
  for (const at of [1, 2]) {
    game.add({ pos: [at, 1.5], sprite: iio.line([0, -1.4], [0, 1.4], 'white', { lineWidth: 10 }) })
    game.add({ pos: [1.5, at], sprite: iio.line([-1.4, 0], [1.4, 0], 'white', { lineWidth: 10 }) })
  }

  function reset(): void {
    for (const mark of game.find('mark')) mark.remove()
    board = Array<null>(9).fill(null)
    xTurn = true
    over = false
    say('X to play.')
  }

  /** The winning line, if there is one. */
  function winner(): (typeof LINES)[number] | null {
    return LINES.find((l) => board[l[0]] && board[l[0]] === board[l[1]] && board[l[0]] === board[l[2]]) ?? null
  }

  /** Plays the square at (c, r) for whoever's turn it is, as a click does. After a game, starts another. */
  function play(c: number, r: number): void {
    if (over) return reset()
    if (board[r * 3 + c]) return
    const mark = xTurn ? 'X' : 'O'
    board[r * 3 + c] = mark
    game.add({
      pos: [c + 0.5, r + 0.5],
      tags: ['mark'],
      sprite: iio.text(mark, { size: 0.8, color: xTurn ? '#bf616a' : '#5e81ac', font: 'sans-serif' }),
      behaviors: [iio.tween({ scale: 1 }, 0.15, iio.easeOut)],
      scale: 0.4,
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
        tags: ['mark'],
        // From the middle of the first mark to the middle of the last, a little past each.
        sprite: iio.line([(from[0] - to[0]) * 0.6, (from[1] - to[1]) * 0.6], [(to[0] - from[0]) * 0.6, (to[1] - from[1]) * 0.6], '#ebcb8b', { lineWidth: 8 }),
      })
      say(`${mark} wins. Click to play again.`)
    } else if (board.every(Boolean)) {
      over = true
      say('A draw. Click to play again.')
    } else {
      say(`${xTurn ? 'X' : 'O'} to play.`)
    }
  }

  // Nine squares to click, each one unit square. They have a collider and no sprite: clicks find
  // them, and nothing is drawn.
  for (let i = 0; i < 9; i++) {
    game.add({ pos: [(i % 3) + 0.5, Math.floor(i / 3) + 0.5], collider: { box: [1, 1] }, tags: ['square'] })
  }
  game.onClick('square', (square) => play(Math.floor(square.pos.x), Math.floor(square.pos.y)))

  // A preview plays a random free square each move, and a new game a moment after one ends.
  if (preview) {
    let wait = 0
    game.every(PREVIEW_MOVE, () => {
      if (over && ++wait < 3) return
      wait = 0
      if (over) return reset()
      const free = board.flatMap((square, i) => (square ? [] : [i]))
      const i = free[Math.floor(Math.random() * free.length)]
      if (i !== undefined) play(i % 3, Math.floor(i / 3))
    })
  }

  /** Keeps the board as big as the smaller side of the screen, in the middle. */
  function fit(width: number, height: number): void {
    game.projection = iio.topDown({ unit: Math.max(1, Math.min(width, height)) / 3.2 })
    game.camera.moveTo([1.5, 1.5])
  }
  game.onResize(fit)
  fit(game.width, game.height)
  reset()

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
