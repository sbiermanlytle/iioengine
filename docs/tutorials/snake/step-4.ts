// Snake, step 4: food to eat, a snake that grows and speeds up, and running into yourself.
import * as iio from 'iioengine'

const CELL = 24
const START_SPEED = 8

type Dir = readonly [number, number]
const DIRS: Record<string, Dir> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }

export function start(el: HTMLElement) {
  const game = iio.start(el, { projection: iio.topDown({ unit: CELL }), background: 'black', label: 'Snake' })
  game.canvas.focus()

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
  const turns: Dir[] = []

  const segment = (head: boolean) => iio.rect(0.9, head ? '#a3be8c' : '#8fae79')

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
  }

  for (const name of Object.keys(DIRS)) {
    game.input.on('press', name, () => {
      const next = DIRS[name]!
      const last = turns[turns.length - 1] ?? dir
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
    const ate = food !== null && isAt(food, c, r)
    // The tail moves out of the way this step unless the snake grows, so moving into it is fine.
    const hitsSelf = body.slice(0, ate ? body.length : -1).some((s) => isAt(s, c, r))
    if (c < 0 || r < 0 || c >= cols || r >= rows || hitsSelf) return reset()
    // The tail becomes the new head, or a new head is added when the snake eats.
    const moved = ate ? game.add({ sprite: segment(true) }) : body.pop()!
    moved.sprite = segment(true)
    moved.pos.set(c + 0.5, r + 0.5)
    moved.savePrev()
    head.sprite = segment(false)
    body.unshift(moved)
    if (ate) {
      if (!placeFood()) return reset()
      // One cell a second faster for every bite.
      tick.seconds = 1 / (START_SPEED + body.length - 3)
    }
  }
  // The timer is kept, so the game can change its seconds.
  const tick = game.every(1 / START_SPEED, step)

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
