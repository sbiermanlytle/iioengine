// The classic: steer the snake to the food and grow longer without running into the walls or
// yourself. It speeds up with every bite. A rebuild of iio 1's Snake demo, on a grid of
// one-unit cells stepped by a timer. As a preview, the snake steers itself towards the food.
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

const CELL = 24
const START_SPEED = 8

type Dir = readonly [number, number]
const DIRS: Record<string, Dir> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }

/** Starts Snake in `el`. */
export function start(el: HTMLElement, options: DemoOptions = {}): DemoHandle {
  const preview = options.preview === true
  const game = iio.start(el, { projection: iio.topDown({ unit: CELL }), background: 'black', label: 'Snake demo' })
  if (options.describedBy) game.canvas.setAttribute('aria-describedby', options.describedBy)
  if (preview) game.canvas.tabIndex = -1
  else game.canvas.focus()
  const say = (message: string) => options.onStatus?.(message)

  game.input.map({
    up: ['arrowup', 'w', 'pad:up'],
    down: ['arrowdown', 's', 'pad:down'],
    left: ['arrowleft', 'a', 'pad:left'],
    right: ['arrowright', 'd', 'pad:right'],
  })

  let cols = 0
  let rows = 0
  let body: iio.Entity[] = []
  let food: iio.Entity | null = null
  let dir: Dir = DIRS.right!
  /** Turns asked for since the last step, so two quick presses make two turns. */
  const turns: Dir[] = []
  let best = 0

  const segment = (head: boolean) => iio.rect(0.9, head ? '#a3be8c' : '#8fae79')
  const hud = game.add({ fixed: true, pos: [16, 24] })

  function showScore(): void {
    const score = body.length - 3
    best = Math.max(best, score)
    if (preview) return
    hud.sprite = iio.text(`Length ${body.length}   ·   best ${best + 3}   ·   arrows or WASD`, { size: 16, color: '#eceff4', align: 'left' })
  }

  const isAt = (s: iio.Entity, c: number, r: number) => s.pos.x === c + 0.5 && s.pos.y === r + 0.5
  const occupied = (c: number, r: number) => body.some((s) => isAt(s, c, r))

  /** Puts the food on a free cell. Returns false when there is none: the snake fills the board. */
  function placeFood(): boolean {
    const free: [number, number][] = []
    for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) if (!occupied(c, r)) free.push([c, r])
    const pick = free[Math.floor(Math.random() * free.length)]
    if (!pick) return false
    if (!food) food = game.add({ sprite: iio.rect(0.7, '#bf616a') })
    food.pos.set(pick[0] + 0.5, pick[1] + 0.5)
    food.savePrev()
    return true
  }

  function reset(): void {
    for (const s of body) s.remove()
    const c = Math.floor(cols / 2)
    const r = Math.floor(rows / 2)
    body = [0, 1, 2].map((i) => game.add({ pos: [c - i + 0.5, r + 0.5], sprite: segment(i === 0) }))
    dir = DIRS.right!
    turns.length = 0
    tick.seconds = 1 / START_SPEED
    placeFood()
    showScore()
  }

  for (const name of Object.keys(DIRS)) {
    game.input.on('press', name, () => {
      const next = DIRS[name]!
      const last = turns[turns.length - 1] ?? dir
      // No turning straight back into yourself, and no repeats.
      if (next[0] === -last[0] && next[1] === -last[1]) return
      if (next[0] === last[0] && next[1] === last[1]) return
      if (turns.length < 3) turns.push(next)
    })
  }

  /** The preview's pilot: the free cell next to the head that is closest to the food. */
  function steer(): void {
    const head = body[0]!
    const c = Math.floor(head.pos.x)
    const r = Math.floor(head.pos.y)
    let choice: Dir | null = null
    let bestDistance = Infinity
    for (const d of Object.values(DIRS)) {
      if (d[0] === -dir[0] && d[1] === -dir[1]) continue
      const nc = c + d[0]
      const nr = r + d[1]
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows || body.slice(0, -1).some((s) => isAt(s, nc, nr))) continue
      const distance = food ? Math.abs(food.pos.x - 0.5 - nc) + Math.abs(food.pos.y - 0.5 - nr) + Math.random() * 0.5 : 0
      if (distance < bestDistance) {
        bestDistance = distance
        choice = d
      }
    }
    if (choice) turns.splice(0, turns.length, choice)
  }

  function step(): void {
    if (preview) steer()
    dir = turns.shift() ?? dir
    const head = body[0]!
    const c = Math.floor(head.pos.x) + dir[0]
    const r = Math.floor(head.pos.y) + dir[1]
    const ate = food !== null && isAt(food, c, r)
    // The tail moves out of the way this step unless the snake grows, so moving into it is fine.
    const hitsSelf = body.slice(0, ate ? body.length : -1).some((s) => isAt(s, c, r))
    if (c < 0 || r < 0 || c >= cols || r >= rows || hitsSelf) {
      say(`Game over at length ${body.length}.`)
      reset()
      return
    }
    // The tail becomes the new head, or a new head is added when the snake eats.
    const moved = ate ? game.add({ sprite: segment(true) }) : body.pop()!
    moved.sprite = segment(true)
    moved.pos.set(c + 0.5, r + 0.5)
    moved.savePrev()
    head.sprite = segment(false)
    body.unshift(moved)
    if (ate) {
      if (!placeFood()) {
        say(`You filled the board at length ${body.length}!`)
        showScore()
        reset()
        return
      }
      tick.seconds = 1 / (START_SPEED + body.length - 3)
      showScore()
    }
  }
  const tick = game.every(1 / START_SPEED, step)

  // A border to show where the walls are.
  const wall = game.add({ sprite: iio.rect(1, undefined, { outline: '#4c566a', lineWidth: 2 }) })

  function fit(width: number, height: number): void {
    cols = Math.max(5, Math.floor(width / CELL) - 1)
    rows = Math.max(5, Math.floor(height / CELL) - (preview ? 1 : 2))
    wall.pos.set(cols / 2, rows / 2)
    wall.sprite = iio.rect([cols, rows], undefined, { outline: '#4c566a', lineWidth: 2 })
    game.camera.moveTo([cols / 2, rows / 2 - (preview ? 0 : 0.5)])
    reset()
  }
  game.onResize(fit)
  fit(game.width, game.height)

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
