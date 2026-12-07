// Snake, step 2: a snake that moves one cell at a time, stepped by a timer.
import * as iio from 'iioengine'

const CELL = 24
const START_SPEED = 8 // cells a second

type Dir = readonly [number, number]

export function start(el: HTMLElement) {
  const game = iio.start(el, { projection: iio.topDown({ unit: CELL }), background: 'black', label: 'Snake' })

  let cols = 0
  let rows = 0
  /** The snake's segments, head first. */
  let body: iio.Entity[] = []
  let dir: Dir = [1, 0]

  const segment = (head: boolean) => iio.rect(0.9, head ? '#a3be8c' : '#8fae79')

  /** A new snake of three, in the middle, heading right. */
  function reset(): void {
    for (const s of body) s.remove()
    const c = Math.floor(cols / 2)
    const r = Math.floor(rows / 2)
    body = [0, 1, 2].map((i) => game.add({ pos: [c - i + 0.5, r + 0.5], sprite: segment(i === 0) }))
    dir = [1, 0]
  }

  /** One move: the tail becomes the new head, one cell on. */
  function step(): void {
    const head = body[0]!
    const c = Math.floor(head.pos.x) + dir[0]
    const r = Math.floor(head.pos.y) + dir[1]
    if (c < 0 || r < 0 || c >= cols || r >= rows) return reset() // hit the wall
    const moved = body.pop()!
    moved.sprite = segment(true)
    moved.pos.set(c + 0.5, r + 0.5)
    moved.savePrev() // a jump, not a slide: don't draw it moving across the board
    head.sprite = segment(false)
    body.unshift(moved)
  }
  // Calls step every 1/8 of a second of game time.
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
