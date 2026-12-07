// Snake, step 3: steering with input actions.
import * as iio from 'iioengine'

const CELL = 24
const START_SPEED = 8

type Dir = readonly [number, number]
const DIRS: Record<string, Dir> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }

export function start(el: HTMLElement) {
  const game = iio.start(el, { projection: iio.topDown({ unit: CELL }), background: 'black', label: 'Snake' })
  game.canvas.focus()

  // One action per direction, named as in DIRS.
  game.input.map({
    up: ['arrowup', 'w', 'pad:up'],
    down: ['arrowdown', 's', 'pad:down'],
    left: ['arrowleft', 'a', 'pad:left'],
    right: ['arrowright', 'd', 'pad:right'],
  })

  let cols = 0
  let rows = 0
  let body: iio.Entity[] = []
  let dir: Dir = DIRS.right!
  /** Turns asked for since the last step, so two quick presses make two turns. */
  const turns: Dir[] = []

  const segment = (head: boolean) => iio.rect(0.9, head ? '#a3be8c' : '#8fae79')

  function reset(): void {
    for (const s of body) s.remove()
    const c = Math.floor(cols / 2)
    const r = Math.floor(rows / 2)
    body = [0, 1, 2].map((i) => game.add({ pos: [c - i + 0.5, r + 0.5], sprite: segment(i === 0) }))
    dir = DIRS.right!
    turns.length = 0
  }

  // A press queues a turn; the next step takes it.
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

  function step(): void {
    dir = turns.shift() ?? dir
    const head = body[0]!
    const c = Math.floor(head.pos.x) + dir[0]
    const r = Math.floor(head.pos.y) + dir[1]
    if (c < 0 || r < 0 || c >= cols || r >= rows) return reset()
    const moved = body.pop()!
    moved.sprite = segment(true)
    moved.pos.set(c + 0.5, r + 0.5)
    moved.savePrev()
    head.sprite = segment(false)
    body.unshift(moved)
  }
  game.every(1 / START_SPEED, step)

  const wall = game.add({})

  function fit(width: number, height: number): void {
    cols = Math.max(5, Math.floor(width / CELL) - 1)
    rows = Math.max(5, Math.floor(height / CELL) - 1)
    wall.pos.set(cols / 2, rows / 2)
    wall.sprite = iio.rect([cols, rows], undefined, { outline: '#4c566a', lineWidth: 2 })
    game.camera.moveTo([cols / 2, rows / 2])
    reset()
  }
  game.onResize(fit)
  fit(game.width, game.height)

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
