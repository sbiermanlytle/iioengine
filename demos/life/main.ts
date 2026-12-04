// Conway's Game of Life: cells live, die and are born by four simple rules. It starts from a
// pulsar; click to seed your own cells. A rebuild of iio 1's demo, on a grid that wraps round at
// the edges and steps on a timer.
//
//   A live cell with fewer than two live neighbours dies.
//   A live cell with two or three live neighbours lives on.
//   A live cell with more than three live neighbours dies.
//   A dead cell with exactly three live neighbours comes alive.
import * as iio from '../../src'

/** Cells across the shorter side of the screen. */
const CELLS_ACROSS = 18
const GENERATIONS_PER_SECOND = 10

const game = iio.start('#game', { projection: iio.topDown(), background: 'black', label: "Conway's Game of Life" })
game.canvas.setAttribute('aria-describedby', 'controls')
game.canvas.focus()
const status = document.getElementById('status')

game.input.map({ pause: ['space', 'p'], step: ['arrowright'] })

let cols = 0
let rows = 0
let alive: boolean[] = []
let cells: iio.Entity[] = []
let generation = 0
let color: iio.ColorLike = '#51ff00'
let running = true

const hud = game.add({ fixed: true, pos: [16, 24], sprite: iio.text('', { size: 16, color: '#eceff4', align: 'left' }) })
function showStatus(): void {
  const count = alive.filter(Boolean).length
  const state = running ? 'space to pause' : 'paused: space to run, → to step'
  hud.sprite = iio.text(`Generation ${generation}   ·   ${count} cells   ·   ${state}   ·   click to seed`, {
    size: 16,
    color: '#eceff4',
    align: 'left',
  })
}

const index = (c: number, r: number) => ((r + rows) % rows) * cols + ((c + cols) % cols)

function set(c: number, r: number, live: boolean): void {
  const i = index(c, r)
  alive[i] = live
  cells[i]!.sprite = live ? iio.rect(0.9, color) : null
}

/** A pulsar, period 3, with its top-left corner at (c, r). */
function pulsar(c: number, r: number): void {
  for (const a of [2, 3, 4, 8, 9, 10]) {
    for (const b of [0, 5, 7, 12]) {
      set(c + a, r + b, true)
      set(c + b, r + a, true)
    }
  }
}

function nextGeneration(): void {
  const next = alive.map((live, i) => {
    const c = i % cols
    const r = Math.floor(i / cols)
    let n = 0
    for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) if ((dc || dr) && alive[index(c + dc, r + dr)]) n++
    return live ? n === 2 || n === 3 : n === 3
  })
  // Cells keep the colour they were born with.
  next.forEach((live, i) => {
    if (live === alive[i]) return
    alive[i] = live
    cells[i]!.sprite = live ? iio.rect(0.9, color) : null
  })
  generation++
  showStatus()
}

const timer = game.every(1 / GENERATIONS_PER_SECOND, () => {
  if (running) nextGeneration()
})

game.input.on('press', 'pause', () => {
  running = !running
  if (status) status.textContent = running ? 'Running.' : `Paused at generation ${generation}.`
  showStatus()
})
game.input.on('press', 'step', () => {
  if (!running) nextGeneration()
})
game.input.on('press', 'pointer', () => {
  const [c, r] = iio.cellAt(game.input.pointer.world)
  if (c < 0 || r < 0 || c >= cols || r >= rows) return
  set(c, r, true)
  // The next cells you seed come in a new colour.
  color = iio.Color.random()
  showStatus()
})

function fit(width: number, height: number): void {
  const size = Math.max(1, Math.min(width, height)) / CELLS_ACROSS
  game.projection = iio.topDown({ unit: size })
  cols = Math.max(15, Math.floor(width / size))
  rows = Math.max(15, Math.floor(height / size))
  for (const cell of cells) cell.remove()
  cells = Array.from({ length: cols * rows }, (_, i) => game.add({ pos: [(i % cols) + 0.5, Math.floor(i / cols) + 0.5] }))
  alive = Array<boolean>(cols * rows).fill(false)
  generation = 0
  pulsar(Math.floor(cols / 2) - 6, Math.floor(rows / 2) - 6)
  game.camera.moveTo([width / 2 / size, height / 2 / size])
  timer.seconds = 1 / GENERATIONS_PER_SECOND
  showStatus()
}
game.onResize(fit)
fit(game.width, game.height)
