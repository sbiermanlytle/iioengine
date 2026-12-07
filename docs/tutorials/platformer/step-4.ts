// Platformer, step 4: coins to collect, a flag to reach, and the score.
import * as iio from 'iioengine'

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

export function start(el: HTMLElement, options: { onStatus?: (message: string) => void } = {}) {
  const projection = iio.sideScroller({ unit: UNIT, gravity: 32 })
  const game = iio.start(el, { projection, background: '#1d2433', label: 'Platformer' })
  const say = (message: string) => options.onStatus?.(message)
  game.canvas.focus()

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

  // The level is written top row first; yUp puts that row at the top of the y-up world.
  game.add(
    iio.tilemap({
      rows: LEVEL.map((row) => row.replace(/[o@F]/g, '.')),
      yUp: true,
      tiles: {
        '#': { sprite: iio.rect(1, '#5b4a3f', { outline: '#4c3e35' }), solid: true },
        '=': { sprite: iio.rect(1, '#d08770', { outline: '#b8735e' }), solid: true },
      },
    }),
  )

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

  // The flag, and a collider over it to reach.
  const goal = find('F')
  game.add({ pos: [goal[0], goal[1] + 1], sprite: iio.rect([0.12, 3], '#d8dee9'), layer: -1 })
  game.add({ pos: [goal[0] + 0.45, goal[1] + 2.1], sprite: iio.poly([[0, 0], [0.9, 0.35], [0, 0.7]], '#bf616a'), layer: -1 })
  game.add({ pos: [goal[0], goal[1] + 1], collider: { box: [1, 3] }, tags: ['goal'] })

  const home = find('@')
  // Runs and jumps on solid tiles. controls is read every update.
  const run = iio.platformer({
    speed: 7,
    jump: 3.6, // world units high
    gravity: projection.gravity, // the same pull as the world's
    controls: () => ({
      move: finished ? 0 : Number(game.input.isDown('right')) - Number(game.input.isDown('left')),
      jump: !finished && game.input.isDown('jump'),
    }),
  })
  const player = game.add({
    pos: home,
    sprite: iio.rect([0.7, 0.9], '#88c0d0', { outline: '#eceff4', lineWidth: 2 }),
    collider: { box: [0.7, 0.9] },
    tags: ['player'],
    behaviors: [run],
  })

  // Solid tiles stop the player, and the ones under its feet (facing up, +y) are ground.
  game.collide('player', 'solid', undefined, { response: 'block', ground: { up: [0, 1] } })

  // The HUD: fixed entities are drawn in screen pixels, over the world.
  const hud = game.add({ fixed: true, pos: [16, 24] })

  /** Updates the HUD, and tells the page. */
  function showScore(): void {
    const message = finished
      ? `You made it with ${score} of ${total} coins! Press R to play again.`
      : `Coins ${score} of ${total}.`
    say(message)
    hud.sprite = iio.text(message, { size: 16, color: '#eceff4', align: 'left' })
  }
  showScore()

  game.collide('player', 'coin', (_player, coin) => {
    coin.untag('coin') // so this rule does not run again while it fades
    coin.collider = null
    coin.addBehavior(iio.tween({ y: coin.pos.y + 1, scale: 1.6 }, 0.3, iio.easeOut))
    coin.addBehavior(iio.fade(0.3)) // removes the coin when it has faded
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

  /**
   * Keeps the camera's view inside the level. Bounds are for the camera's centre, so they depend
   * on the canvas size: half a screen in from each edge.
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
    // Fell into a gap: back to the start.
    if (player.pos.y < -3) {
      player.pos.set(...home)
      player.vel.set(0, 0)
    }
    fitCamera()
  })

  fitCamera()
  game.camera.follow(player, { lerp: 0.12, deadzone: [1.5, 1] })
  game.camera.moveTo(home)

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
