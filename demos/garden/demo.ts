// A walled garden in the three-quarter view: the ground is seen at an angle, walls show their
// fronts, and you can walk behind trees and walls. Q and E tilt the camera. As a preview, the
// player walks to the nearest gem by itself, the tilt changes every few seconds, and the gems come
// back once they are all found.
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

// # wall, T tree, ~ pond, * gem, @ home.
const MAP = [
  '##########################',
  '#........................#',
  '#..T.....T.......*....T..#',
  '#.......................T#',
  '#....######......T.......#',
  '#....#....#..............#',
  '#..*.#..*.#.....~~~~.....#',
  '#....#....#.....~~~~..*..#',
  '#....##..##.....~~~~.....#',
  '#.T......................#',
  '#.........@......T.......#',
  '#....T..........*....##..#',
  '#..*.........T.......##..#',
  '#......T.................#',
  '#.........*......T.......#',
  '##########################',
]
const WIDTH = MAP[0]!.length
const HEIGHT = MAP.length
const UNIT = 48
const TILTS = [0.5, 0.625, 0.75, 0.875, 1]
const SPEED = 5

/** Starts Garden in `el`. */
export function start(el: HTMLElement, options: DemoOptions = {}): DemoHandle {
  const preview = options.preview === true
  let tilt = 2
  const projections = TILTS.map((t) => iio.threeQuarter({ unit: UNIT, tilt: t }))
  const game = iio.start(el, { projection: projections[tilt]!, background: '#14161c', label: 'Garden demo' })
  if (options.describedBy) game.canvas.setAttribute('aria-describedby', options.describedBy)
  // Keys go to the focused game canvas.
  if (preview) game.canvas.tabIndex = -1
  else game.canvas.focus()

  game.input.map({
    left: ['arrowleft', 'a', 'pad:left'],
    right: ['arrowright', 'd', 'pad:right'],
    up: ['arrowup', 'w', 'pad:up'],
    down: ['arrowdown', 's', 'pad:down'],
    flatter: ['q', 'pad:lb'],
    steeper: ['e', 'pad:rb'],
  })

  const at = (ch: string, fn: (x: number, y: number) => void) =>
    MAP.forEach((row, y) => [...row].forEach((c, x) => c === ch && fn(x + 0.5, y + 0.5)))
  const isWall = (x: number, y: number) => MAP[y]?.[x] === '#'

  // Grass, with a checker so the tilt is easy to see. Flat shapes lie on the ground.
  game.add(
    iio.tilemap({
      rows: MAP.map((row) => [...row].map((c, x) => (c === '~' ? '~' : x % 2 ? 'a' : 'b')).join('')),
      tiles: {
        a: { sprite: iio.rect(1, '#3f5a3a', { flat: true }) },
        b: { sprite: iio.rect(1, '#46623f', { flat: true }) },
        '~': { sprite: iio.rect(1, '#4c7a9c', { flat: true, outline: '#5b8bad' }), solid: true },
      },
    }),
  )
  // Alternate rows a shade apart, drawn over the checker at half strength.
  for (let y = 0; y < HEIGHT; y += 2) {
    game.add({ pos: [WIDTH / 2, y + 0.5], sprite: iio.rect([WIDTH, 1], '#00000014', { flat: true }), layer: -1 })
  }

  // A wall block is a top face one unit up, plus a front face where nothing hides it.
  at('#', (x, y) => {
    const children: iio.EntityOptions[] = [{ pos: [0, 0, 1], sprite: iio.rect(1, '#8a94a6', { flat: true, outline: '#7a8496' }) }]
    if (!isWall(x - 0.5, y + 0.5)) children.push({ pos: [0, 0.5], sprite: iio.rect(1, '#5d6678', { outline: '#535b6b' }) })
    game.add({ pos: [x, y], collider: { box: [1, 1] }, tags: ['solid'], children })
  })

  const shadow = (radius: number): iio.EntityOptions => ({
    sprite: iio.circle(radius, '#00000040', { flat: true }),
    layer: -0.5,
  })

  // Trees: the trunk blocks, the canopy is tall enough to hide whoever walks behind it.
  at('T', (x, y) => {
    game.add({
      pos: [x, y],
      collider: { box: [0.4, 0.3] },
      tags: ['solid'],
      sprite: iio.rect([0.25, 0.7], '#6b4f3a'),
      children: [shadow(0.55), { pos: [0, 0, 0.55], sprite: iio.circle(0.7, '#5e8c4f', { outline: '#4f7a42', lineWidth: 2 }) }],
    })
  })

  let total = 0
  function addGems(): void {
    total = 0
    at('*', (x, y) => {
      total++
      game.add({
        pos: [x, y],
        collider: { circle: 0.3 },
        tags: ['gem'],
        children: [
          shadow(0.2),
          {
            pos: [0, 0, 0.3],
            sprite: iio.poly([[0.2, 0], [0.4, 0.25], [0.2, 0.5], [0, 0.25]], '#b48ead', { outline: '#e5c7e0', lineWidth: 2 }),
            onUpdate(e) {
              e.pos.z = 0.3 + Math.sin(e.animTime * 3) * 0.08
            },
          },
        ],
      })
    })
  }
  addGems()

  let home: [number, number] = [0, 0]
  at('@', (x, y) => (home = [x, y]))
  const pilot = preview ? autopilot(game) : null
  const player = game.add({
    pos: home,
    collider: { box: [0.5, 0.4] },
    tags: ['player'],
    sprite: iio.rect([0.55, 0.9], '#88c0d0', { outline: '#eceff4', lineWidth: 2 }),
    children: [shadow(0.35)],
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

  let score = 0
  const hud = game.add({ fixed: true, pos: [16, 24] })

  /** Updates the HUD, and tells the live region. */
  function showScore(): void {
    const done = score === total
    const message = done ? `All ${total} gems found!` : `Gems ${score} of ${total}.`
    options.onStatus?.(`${message} Tilt ${TILTS[tilt]}.`)
    if (preview) return
    hud.sprite = iio.text(`${message}   ·   tilt ${TILTS[tilt]} (Q/E)   ·   click to ping`, {
      size: 16,
      color: '#eceff4',
      align: 'left',
    })
  }
  showScore()

  game.collide('player', 'solid', undefined, { response: 'block' })
  game.collide('player', 'gem', (_player, gem) => {
    gem.untag('gem')
    gem.collider = null
    for (const child of gem.children) {
      child.addBehavior(iio.tween({ z: 1.5, scale: 1.5 }, 0.4, iio.easeOut))
      child.addBehavior(iio.fade(0.4))
    }
    score++
    // A preview starts over with every gem back.
    if (preview && score === total) {
      score = 0
      addGems()
    }
    showScore()
  })

  function setTilt(next: number): void {
    tilt = Math.max(0, Math.min(TILTS.length - 1, next))
    game.projection = projections[tilt]!
    fitCamera()
    showScore()
  }
  game.input.on('press', 'flatter', () => setTilt(tilt - 1))
  game.input.on('press', 'steeper', () => setTilt(tilt + 1))
  // A preview tilts one way to the end, then back.
  if (preview) {
    let way = 1
    game.every(3, () => {
      if (TILTS[tilt + way] === undefined) way = -way
      setTilt(tilt + way)
    })
  }

  // The pointer's world position goes through the projection, so the ping lands on the ground
  // under the cursor at any tilt.
  game.input.on('press', 'pointer', () => {
    const p = game.input.pointer.world
    game.add({
      pos: [p.x, p.y],
      sprite: iio.circle(0.3, undefined, { outline: '#ebcb8b', lineWidth: 2, flat: true }),
      layer: -0.5,
      behaviors: [iio.tween({ scale: 3 }, 0.5, iio.easeOut), iio.fade(0.5)],
    })
  })

  /**
   * Keeps the view inside the garden, or centred on it when the garden is smaller than the view.
   * Bounds are for the camera's centre in ground units, so they depend on the canvas size and tilt.
   */
  function fitCamera(): void {
    const halfW = game.width / 2 / UNIT
    const halfH = game.height / 2 / (UNIT * TILTS[tilt]!)
    const range = (half: number, size: number): [number, number] =>
      half * 2 >= size ? [size / 2, size / 2] : [half, size - half]
    const [minX, maxX] = range(halfW, WIDTH)
    const [minY, maxY] = range(halfH, HEIGHT)
    game.camera.bounds = { min: [minX, minY], max: [maxX, maxY] }
  }

  game.onUpdate(fitCamera)
  fitCamera()
  game.camera.follow(player, { lerp: 0.15 })
  game.camera.moveTo(home)

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}

/**
 * The preview's pilot: walks from cell centre to cell centre along the shortest way to the nearest
 * gem, found by a breadth-first search of the map around walls, trees and the pond. Returns the
 * direction to move in.
 */
function autopilot(game: iio.Game): (e: iio.Entity) => [number, number] {
  const open = (c: number, r: number) => {
    const ch = MAP[r]?.[c]
    return ch !== undefined && ch !== '#' && ch !== 'T' && ch !== '~'
  }
  let target: [number, number] | null = null

  function nextCell(c: number, r: number): [number, number] | null {
    const gems = new Set(game.find('gem').map((e) => Math.floor(e.pos.y) * WIDTH + Math.floor(e.pos.x)))
    const startAt = r * WIDTH + c
    const from = new Map<number, number>([[startAt, -1]])
    const queue = [startAt]
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i]!
      if (gems.has(at) && at !== startAt) {
        // Walk back to the step after the home.
        let step = at
        while (from.get(step) !== startAt) step = from.get(step)!
        return [step % WIDTH, Math.floor(step / WIDTH)]
      }
      const x = at % WIDTH
      const y = Math.floor(at / WIDTH)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const next = (y + dy) * WIDTH + x + dx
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
