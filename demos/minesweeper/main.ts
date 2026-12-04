// Clear the grid without setting off a mine; each number counts the mines around its square.
// Left click to uncover, right click to flag. A rebuild of iio 1's Minesweeper demo; the first
// click is always safe.
import * as iio from '../../src'

const COLS = 16
const ROWS = 12
const MINES = 30
const NUMBER_COLORS = ['', '#81a1c1', '#a3be8c', '#bf616a', '#5e81ac', '#d08770', '#88c0d0', '#eceff4', '#4c566a']

const game = iio.start('#game', { projection: iio.topDown(), background: 'black', label: 'Minesweeper' })
game.canvas.setAttribute('aria-describedby', 'controls')
const status = document.getElementById('status')
game.input.map({ flag: ['pointer:right', 'f'] })

interface Square {
  mine: boolean
  open: boolean
  flagged: boolean
  around: number
  readonly cover: iio.Entity
  readonly mark: iio.Entity
}

let squares: Square[] = []
let started = false
let over = false

const at = (c: number, r: number) => (c >= 0 && r >= 0 && c < COLS && r < ROWS ? squares[r * COLS + c] : undefined)
const neighbours = (c: number, r: number) => {
  const out: [number, number][] = []
  for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) if ((dc || dr) && at(c + dc, r + dr)) out.push([c + dc, r + dr])
  return out
}

const hud = game.add({ fixed: true, pos: [16, 24], sprite: iio.text('', { size: 16, color: '#eceff4', align: 'left' }) })
function say(message: string): void {
  if (status) status.textContent = message
  hud.sprite = iio.text(message, { size: 16, color: '#eceff4', align: 'left' })
}
function flagsLeft(): string {
  return `${MINES - squares.filter((s) => s.flagged).length} mines left   ·   left click to uncover, right click (or F) to flag`
}

function reset(): void {
  for (const e of game.find('board')) e.remove()
  squares = []
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      game.add({ pos: [c + 0.5, r + 0.5], tags: ['board'], sprite: iio.rect(0.96, '#2e3440') })
      squares.push({
        mine: false,
        open: false,
        flagged: false,
        around: 0,
        // Numbers, mines and flags draw over the cover.
        mark: game.add({ pos: [c + 0.5, r + 0.5], tags: ['board'], layer: 1 }),
        cover: game.add({ pos: [c + 0.5, r + 0.5], tags: ['board'], sprite: iio.rect(0.83, '#d8dee9') }),
      })
    }
  }
  started = false
  over = false
  say(flagsLeft())
}

/** Places the mines anywhere but around the first square opened. */
function layMines(safeC: number, safeR: number): void {
  let placed = 0
  while (placed < MINES) {
    const c = Math.floor(Math.random() * COLS)
    const r = Math.floor(Math.random() * ROWS)
    const s = at(c, r)!
    if (s.mine || (Math.abs(c - safeC) <= 1 && Math.abs(r - safeR) <= 1)) continue
    s.mine = true
    placed++
  }
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) at(c, r)!.around = neighbours(c, r).filter(([x, y]) => at(x, y)!.mine).length
}

/** Uncovers a square, and every square around a 0, spreading out. */
function open(c: number, r: number): void {
  const queue: [number, number][] = [[c, r]]
  while (queue.length) {
    const [x, y] = queue.pop()!
    const s = at(x, y)!
    if (s.open || s.flagged) continue
    s.open = true
    s.cover.sprite = null
    if (s.mine) s.mark.sprite = iio.circle(0.3, '#bf616a')
    else if (s.around) s.mark.sprite = iio.text(String(s.around), { size: 0.7, color: NUMBER_COLORS[s.around]!, font: 'sans-serif' })
    else queue.push(...neighbours(x, y))
  }
}

game.input.on('press', 'pointer', () => {
  if (over) return reset()
  const [c, r] = iio.cellAt(game.input.pointer.world)
  const s = at(c, r)
  if (!s || s.open || s.flagged) return
  if (!started) {
    layMines(c, r)
    started = true
  }
  open(c, r)
  if (s.mine) {
    over = true
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (at(x, y)!.mine) open(x, y)
    s.mark.sprite = iio.circle(0.35, '#ebcb8b', { outline: '#bf616a', lineWidth: 3 })
    say('Boom. Click to play again.')
  } else if (squares.every((q) => q.mine || q.open)) {
    over = true
    say('Cleared! Click to play again.')
  }
})

game.input.on('press', 'flag', () => {
  if (over) return
  const [c, r] = iio.cellAt(game.input.pointer.world)
  const s = at(c, r)
  if (!s || s.open) return
  s.flagged = !s.flagged
  s.mark.sprite = s.flagged ? iio.poly([[0, 0], [0.35, 0.15], [0, 0.3]], '#bf616a') : null
  say(flagsLeft())
})

/** Fits the board to the screen with a little room for the status line. */
function fit(width: number, height: number): void {
  const unit = Math.max(1, Math.min(width / (COLS + 1), (height - 48) / (ROWS + 1)))
  game.projection = iio.topDown({ unit })
  game.camera.moveTo([COLS / 2, ROWS / 2 - 0.4])
}
game.onResize(fit)
fit(game.width, game.height)
reset()
