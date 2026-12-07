// Run and jump to the flag, collecting coins on the way. The side-scroller view has y going up;
// the level is still written top row first, and `tilemap({ yUp: true })` turns it the right way
// up. As a preview, the player runs right and jumps at walls and gaps by itself, starting again at
// the flag.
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


// # ground, = platform, o coin, @ home, F flag.
const LEVEL = [
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '.........................ooo....................................................',
  '...............o........=====...............o.o.o...............................',
  '..............===.........................=========.....o.o...............F.....',
  '.......o..............o.o..............................=====..........##########',
  '......===............=====...........o.....o........................############',
  '.....................................==....==.......o.............##############',
  '.@...............................==...................==........################',
  '#############....###########..#########..........############.##################',
  '#############....###########..#########..........############.##################',
]
const WIDTH = LEVEL[0]!.length
const HEIGHT = LEVEL.length
const UNIT = 40

/** Starts the Platformer in `el`. */
export function start(el: HTMLElement, options: DemoOptions = {}): DemoHandle {
  const preview = options.preview === true
  const projection = iio.sideScroller({ unit: UNIT, gravity: 32 })
  const game = iio.start(el, { projection, background: '#1d2433', label: 'Platformer demo' })
  if (options.describedBy) game.canvas.setAttribute('aria-describedby', options.describedBy)
  // Keys go to the focused game canvas.
  if (preview) game.canvas.tabIndex = -1
  else game.canvas.focus()

  game.input.map({
    left: ['arrowleft', 'a', 'pad:left'],
    right: ['arrowright', 'd', 'pad:right'],
    jump: ['space', 'arrowup', 'w', 'pad:a'],
    restart: ['r', 'pad:start'],
  })

  /** World position of the centre of the cell at (column, row), with row 0 at the top. */
  function cell(col: number, row: number): [number, number] {
    return [col + 0.5, HEIGHT - 1 - row + 0.5]
  }

  function find(ch: string): [number, number] {
    const row = LEVEL.findIndex((r) => r.includes(ch))
    return cell(LEVEL[row]!.indexOf(ch), row)
  }

  // Ground with nothing above it gets a grass top.
  const rows = LEVEL.map((row, r) =>
    [...row].map((ch, c) => (ch === '#' ? (LEVEL[r - 1]?.[c] === '#' ? '#' : 'G') : ch === '=' ? '=' : '.')).join(''),
  )
  game.add(
    iio.tilemap({
      rows,
      yUp: true,
      tiles: {
        G: { sprite: iio.rect(1, '#a3be8c', { outline: '#8fae79' }), solid: true },
        '#': { sprite: iio.rect(1, '#5b4a3f', { outline: '#4c3e35' }), solid: true },
        '=': { sprite: iio.rect(1, '#d08770', { outline: '#b8735e' }), solid: true },
      },
    }),
  )

  // Background hills and clouds, moved each update so they scroll slower than the level.
  const scenery: { entity: iio.Entity; x: number; y: number; depth: number }[] = []
  function backdrop(x: number, y: number, depth: number, sprite: iio.Sprite, layer: number): void {
    scenery.push({ entity: game.add({ pos: [x, y], sprite, layer }), x, y, depth })
  }
  for (let i = 0; i < 8; i++) {
    const w = 10 + (i % 3) * 4
    backdrop(i * 12, 1, 0.6, iio.poly([[0, 0], [w / 2, w * 0.45], [w, 0]], '#2e3a4f'), -3)
  }
  for (let i = 0; i < 10; i++) {
    backdrop(i * 9 + 3, 9 + (i % 3) * 1.5, 0.85, iio.rect([2.5 + (i % 2), 0.8], '#34405a'), -4)
  }

  const goal = find('F')
  game.add({ pos: [goal[0], goal[1] + 1], sprite: iio.rect([0.12, 3], '#d8dee9'), layer: -1 })
  game.add({
    pos: [goal[0] + 0.45, goal[1] + 2.1],
    sprite: iio.poly([[0, 0], [0.9, 0.35], [0, 0.7]], '#bf616a'),
    layer: -1,
  })
  game.add({ pos: [goal[0], goal[1] + 1], collider: { box: [1, 3] }, tags: ['goal'] })

  let total = 0
  let score = 0
  let finished = false

  function addCoins(): void {
    total = 0
    LEVEL.forEach((row, r) =>
      [...row].forEach((ch, c) => {
        if (ch !== 'o') return
        total++
        game.add({
          pos: cell(c, r),
          sprite: iio.circle(0.25, '#ebcb8b', { outline: '#d4b06a', lineWidth: 2 }),
          collider: { circle: 0.25 },
          tags: ['coin'],
        })
      }),
    )
  }
  addCoins()

  const home = find('@')
  const pilot = preview ? autopilot() : null
  const run = iio.platformer({
    speed: 7,
    jump: 3.6,
    gravity: projection.gravity,
    controls: () =>
      pilot
        ? { move: finished ? 0 : 1, jump: !finished && pilot() }
        : {
            move: finished ? 0 : Number(game.input.isDown('right')) - Number(game.input.isDown('left')),
            jump: !finished && game.input.isDown('jump'),
          },
  })
  const player: iio.Entity = game.add({
    pos: home,
    sprite: iio.rect([0.7, 0.9], '#88c0d0', { outline: '#eceff4', lineWidth: 2 }),
    collider: { box: [0.7, 0.9] },
    tags: ['player'],
    behaviors: [run],
    children: [{ pos: [0.14, 0.15], sprite: iio.rect([0.12, 0.2], '#2e3440') }],
  })
  const eye = player.children[0]!

  const hud = game.add({ fixed: true, pos: [16, 24] })

  /** Updates the HUD, and tells the live region. */
  function showScore(): void {
    const message = finished
      ? `You made it with ${score} of ${total} coins! Press R to play again.`
      : `Coins ${score} of ${total}.`
    options.onStatus?.(message)
    if (preview) return
    const hint = finished ? '' : '   ·   arrows or A/D to run, space to jump, R to restart'
    hud.sprite = iio.text(`${message}${hint}`, { size: 16, color: '#eceff4', align: 'left' })
  }
  showScore()

  game.collide('player', 'solid', undefined, { response: 'block', ground: { up: [0, 1] } })
  game.collide('player', 'coin', (_player, coin) => {
    coin.untag('coin')
    coin.collider = null
    coin.addBehavior(iio.tween({ y: coin.pos.y + 1, scale: 1.6 }, 0.3, iio.easeOut))
    coin.addBehavior(iio.fade(0.3))
    score++
    showScore()
  })
  game.collide('player', 'goal', () => {
    if (finished) return
    finished = true
    showScore()
  })

  function restart(): void {
    for (const coin of game.find('coin')) coin.remove()
    addCoins()
    score = 0
    finished = false
    player.pos.set(...home)
    player.vel.set(0, 0)
    game.camera.moveTo(home)
    showScore()
  }
  game.input.on('press', 'restart', restart)

  // A preview starts again a little after reaching the flag, or when it has not moved for a while.
  if (preview) {
    let last = home[0]
    let still = 0
    game.every(0.5, () => {
      if (Math.abs(player.pos.x - last) > 0.5) {
        last = player.pos.x
        still = 0
      } else if (++still >= (finished ? 4 : 6)) {
        still = 0
        restart()
      }
    })
  }

  /**
   * Keeps the camera's view inside the level, with the ground at the bottom of the screen when the
   * view is taller than the level. Bounds are for the camera's centre, so they depend on the canvas size.
   */
  function fitCamera(): void {
    const halfW = game.width / 2 / UNIT
    const halfH = game.height / 2 / UNIT
    const minX = Math.min(halfW, WIDTH / 2)
    game.camera.bounds = {
      min: [minX, halfH],
      max: [Math.max(minX, WIDTH - halfW), Math.max(halfH, HEIGHT - halfH)],
    }
  }

  game.onUpdate(() => {
    // Fell into a gap: back to the home, keeping the coins.
    if (player.pos.y < -3) {
      player.pos.set(...home)
      player.vel.set(0, 0)
    }
    // Face the way the player is running.
    if (player.vel.x !== 0) eye.pos.x = Math.sign(player.vel.x) * 0.14

    fitCamera()

    // depth 1 stays put on screen, 0 moves with the level; in between scrolls slower than the level.
    const cam = game.camera.pos
    for (const s of scenery) s.entity.pos.set(s.x + cam.x * s.depth, s.y + cam.y * s.depth)
  })

  fitCamera()
  game.camera.follow(player, { lerp: 0.12, deadzone: [1.5, 1] })
  game.camera.moveTo(home)

  /**
   * The preview's pilot, for running right: whether to hold jump. It jumps at the last moment
   * before a gap or a wall. A jump is held for a moment, then let go
   * for a moment, since only a new press jumps.
   */
  function autopilot(): () => boolean {
    const solid = (col: number, row: number) => LEVEL[row]?.[col] === '#' || LEVEL[row]?.[col] === '='
    let holdUntil = -1
    return () => {
      const now = game.scene.time
      if (now < holdUntil) return true
      if (now < holdUntil + 0.1) return false
      const { x, y } = player.pos
      // The row the player's feet are in, counted from the top as LEVEL is.
      const row = HEIGHT - 1 - Math.floor(y - 0.4)
      // A press in the air does nothing, and holding it would miss the next one.
      const grounded = Math.abs(player.vel.y) < 0.01 && (solid(Math.floor(x - 0.3), row + 1) || solid(Math.floor(x + 0.3), row + 1))
      if (!grounded) return false
      const wall = solid(Math.floor(x + 0.8), row)
      // Any ledge: the way on is often up, onto the next platform.
      const gap = !solid(Math.floor(x + 0.6), row + 1)
      if (!wall && !gap) return false
      holdUntil = now + 0.45
      return true
    }
  }

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
