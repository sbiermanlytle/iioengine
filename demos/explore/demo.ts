// Walk around a small map collecting coins. Press P to switch between the top-down and
// isometric views: the game code is the same, only the projection changes. As a preview, the
// player walks to the nearest coin by itself, the view switches every few seconds, and the coins
// come back once they are all collected.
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

const MAP = [
  '##################',
  '#@...o....#......#',
  '#.####....#..o...#',
  '#.#..o....#......#',
  '#.#.......####.###',
  '#...o.........o..#',
  '#####.####.......#',
  '#o........#..##..#',
  '#.........#..#o..#',
  '#....o....#......#',
  '##################',
]
const SPEED = 5

/** Starts Explore in `el`. */
export function start(el: HTMLElement, options: DemoOptions = {}): DemoHandle {
  const preview = options.preview === true
  const views = [iio.topDown({ unit: 40 }), iio.isometric({ tile: [64, 32] })]
  let view = 0

  const game = iio.start(el, { projection: views[0]!, background: '#14161c', label: 'Explore demo' })
  if (options.describedBy) game.canvas.setAttribute('aria-describedby', options.describedBy)
  // Keys go to the focused game canvas.
  if (preview) game.canvas.tabIndex = -1
  else game.canvas.focus()

  game.input.map({
    left: ['arrowleft', 'a', 'pad:left'],
    right: ['arrowright', 'd', 'pad:right'],
    up: ['arrowup', 'w', 'pad:up'],
    down: ['arrowdown', 's', 'pad:down'],
    view: ['p', 'pad:y'],
  })

  game.add(
    iio.tilemap({
      rows: MAP.map((row) => row.replace(/[o@]/g, '.')),
      tiles: {
        '#': { sprite: iio.rect(1, '#4c566a', { flat: true, outline: '#3b4252' }), solid: true },
        '.': { sprite: iio.rect(1, '#232733', { flat: true, outline: '#2b3040' }) },
      },
    }),
  )

  let total = 0
  let score = 0
  function addCoins(): void {
    total = 0
    MAP.forEach((row, y) =>
      [...row].forEach((ch, x) => {
        if (ch !== 'o') return
        total++
        game.add({
          pos: [x + 0.5, y + 0.5],
          sprite: iio.rect(0.35, '#ebcb8b'),
          collider: { circle: 0.25 },
          tags: ['coin'],
          behaviors: [iio.spin(2)],
        })
      }),
    )
  }
  addCoins()

  const pilot = preview ? autopilot(game) : null
  const startRow = MAP.findIndex((row) => row.includes('@'))
  const player = game.add({
    pos: [MAP[startRow]!.indexOf('@') + 0.5, startRow + 0.5],
    sprite: iio.rect(0.6, '#88c0d0', { outline: '#eceff4', lineWidth: 2 }),
    collider: { box: [0.6, 0.6] },
    tags: ['player'],
    onUpdate(e) {
      const [dx, dy] = pilot
        ? pilot(e)
        : [
            Number(game.input.isDown('right')) - Number(game.input.isDown('left')),
            Number(game.input.isDown('down')) - Number(game.input.isDown('up')),
          ]
      e.vel.set(dx, dy).normalize().scale(SPEED)
    },
  })

  const hud = game.add({ fixed: true, pos: [16, 24] })

  /** Updates the HUD, and tells the live region. */
  function showScore(): void {
    const label = view === 0 ? 'top-down' : 'isometric'
    options.onStatus?.(`Coins ${score} of ${total}. ${label} view.`)
    if (preview) return
    hud.sprite = iio.text(`Coins ${score}/${total}   ·   ${label} (P to switch)   ·   click to ping`, {
      size: 16,
      color: '#eceff4',
      align: 'left',
    })
  }
  showScore()

  game.collide('player', 'solid', undefined, { response: 'block' })
  game.collide('player', 'coin', (_player, coin) => {
    coin.untag('coin')
    coin.collider = null
    coin.addBehavior(iio.tween({ scale: 2.5, z: 1 }, 0.3, iio.easeOut))
    coin.addBehavior(iio.fade(0.3))
    score++
    // A preview starts over with every coin back.
    if (preview && score === total) {
      score = 0
      addCoins()
    }
    showScore()
  })

  const switchView = () => {
    view = (view + 1) % views.length
    game.projection = views[view]!
    showScore()
  }
  game.input.on('press', 'view', switchView)
  if (preview) game.every(6, switchView)

  // The pointer's world position goes through the projection, so the ping lands on the tile
  // under the cursor in either view.
  game.input.on('press', 'pointer', () => {
    const at = game.input.pointer.world
    game.add({
      pos: [at.x, at.y],
      sprite: iio.circle(0.3, undefined, { outline: '#bf616a', lineWidth: 2, flat: true }),
      behaviors: [iio.tween({ scale: 3 }, 0.5, iio.easeOut), iio.fade(0.5)],
    })
  })

  game.camera.follow(player, { lerp: 0.15 })
  game.camera.moveTo([player.pos.x, player.pos.y])

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}

/**
 * The preview's pilot: walks from cell centre to cell centre along the shortest way to the nearest
 * coin, found by a breadth-first search of the map. Returns the direction to move in.
 */
function autopilot(game: iio.Game): (e: iio.Entity) => [number, number] {
  const cols = MAP[0]!.length
  const open = (c: number, r: number) => MAP[r]?.[c] !== undefined && MAP[r]![c] !== '#'
  let target: [number, number] | null = null

  function nextCell(c: number, r: number): [number, number] | null {
    const coins = new Set(game.find('coin').map((e) => Math.floor(e.pos.y) * cols + Math.floor(e.pos.x)))
    const from = new Map<number, number>([[r * cols + c, -1]])
    const queue = [r * cols + c]
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i]!
      if (coins.has(at) && at !== r * cols + c) {
        // Walk back to the step after the start.
        let step = at
        while (from.get(step) !== r * cols + c) step = from.get(step)!
        return [step % cols, Math.floor(step / cols)]
      }
      const x = at % cols
      const y = Math.floor(at / cols)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const next = (y + dy) * cols + x + dx
        if (open(x + dx, y + dy) && !from.has(next)) {
          from.set(next, at)
          queue.push(next)
        }
      }
    }
    return null
  }

  return (e) => {
    const c = Math.floor(e.pos.x)
    const r = Math.floor(e.pos.y)
    if (!target || Math.hypot(target[0] + 0.5 - e.pos.x, target[1] + 0.5 - e.pos.y) < 0.1) target = nextCell(c, r) ?? [c, r]
    const dx = target[0] + 0.5 - e.pos.x
    const dy = target[1] + 0.5 - e.pos.y
    return Math.hypot(dx, dy) < 0.05 ? [0, 0] : [dx, dy]
  }
}
