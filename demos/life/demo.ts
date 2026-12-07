// Conway's Game of Life: cells live, die and are born by four simple rules. It starts from a
// pulsar; click to seed your own cells. A rebuild of iio 1's demo, on a grid that wraps round at
// the edges and steps on a timer. As a preview, gliders are seeded every few seconds.
//
//   A live cell with fewer than two live neighbours dies.
//   A live cell with two or three live neighbours lives on.
//   A live cell with more than three live neighbours dies.
//   A dead cell with exactly three live neighbours comes alive.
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

/** Cells across the shorter side of the screen. */
const CELLS_ACROSS = 18
const GENERATIONS_PER_SECOND = 10
/** Seconds between a preview's gliders. */
const PREVIEW_GLIDER = 4

/** Starts the Game of Life in `el`. */
export function start(el: HTMLElement, options: DemoOptions = {}): DemoHandle {
  const preview = options.preview === true
  const game = iio.start(el, { projection: iio.topDown(), background: 'black', label: "Conway's Game of Life demo" })
  if (options.describedBy) game.canvas.setAttribute('aria-describedby', options.describedBy)
  if (preview) game.canvas.tabIndex = -1
  else game.canvas.focus()
  const say = (message: string) => options.onStatus?.(message)

  game.input.map({ pause: ['space', 'p'], step: ['arrowright'] })

  let cols = 0
  let rows = 0
  let alive: boolean[] = []
  let cells: iio.Entity[] = []
  let generation = 0
  let color: iio.ColorLike = '#51ff00'
  let running = true

  const hud = game.add({ fixed: true, pos: [16, 24] })
  function showStatus(): void {
    if (preview) return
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
    say(running ? 'Running.' : `Paused at generation ${generation}.`)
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

  // A preview seeds a glider in a new colour every few seconds, heading a random way.
  if (preview) {
    game.every(PREVIEW_GLIDER, () => {
      color = iio.Color.random()
      const c = Math.floor(Math.random() * cols)
      const r = Math.floor(Math.random() * rows)
      const sx = Math.random() < 0.5 ? 1 : -1
      const sy = Math.random() < 0.5 ? 1 : -1
      for (const [x, y] of [[1, 0], [2, 1], [0, 2], [1, 2], [2, 2]] as const) set(c + x * sx, r + y * sy, true)
    })
  }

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

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
