// Isometric explorer, step 3: P swaps between the top-down and isometric views.
import * as iio from 'iioengine'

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

export function start(el: HTMLElement, options: { onStatus?: (message: string) => void } = {}) {
  // The same game, drawn two ways.
  const views = [iio.topDown({ unit: 40 }), iio.isometric({ tile: [64, 32] })]
  let view = 0
  const game = iio.start(el, { projection: views[0]!, background: '#14161c', label: 'Isometric explorer' })
  game.canvas.focus()
  const say = (message: string) => options.onStatus?.(message)

  game.input.map({
    left: ['arrowleft', 'a', 'pad:left'],
    right: ['arrowright', 'd', 'pad:right'],
    up: ['arrowup', 'w', 'pad:up'],
    down: ['arrowdown', 's', 'pad:down'],
    view: ['p', 'pad:y'],
  })

  // Floor and walls. flat: true lays a shape on the ground, so in the isometric view it is drawn
  // as a diamond on the floor rather than standing up.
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
  MAP.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch !== 'o') return
      total++
      game.add({
        pos: [x + 0.5, y + 0.5],
        sprite: iio.rect(0.35, '#ebcb8b'), // not flat: it stands up in the isometric view
        collider: { circle: 0.25 },
        tags: ['coin'],
        behaviors: [iio.spin(2)],
      })
    }),
  )

  const startRow = MAP.findIndex((row) => row.includes('@'))
  const player = game.add({
    pos: [MAP[startRow]!.indexOf('@') + 0.5, startRow + 0.5],
    sprite: iio.rect(0.6, '#88c0d0', { outline: '#eceff4', lineWidth: 2 }),
    collider: { box: [0.6, 0.6] },
    tags: ['player'],
    onUpdate(e) {
      const dx = Number(game.input.isDown('right')) - Number(game.input.isDown('left'))
      const dy = Number(game.input.isDown('down')) - Number(game.input.isDown('up'))
      e.vel.set(dx, dy).normalize().scale(SPEED)
    },
  })

  game.collide('player', 'solid', undefined, { response: 'block' }) // walls stop the player

  const hud = game.add({ fixed: true, pos: [16, 24] })

  function showScore(): void {
    const label = view === 0 ? 'top-down' : 'isometric'
    say(`Coins ${score} of ${total}. ${label} view.`)
    hud.sprite = iio.text(`Coins ${score}/${total}   ·   ${label} (P to switch)`, { size: 16, color: '#eceff4', align: 'left' })
  }
  showScore()

  game.collide('player', 'coin', (_player, coin) => {
    coin.untag('coin') // so this rule does not run again while it goes
    coin.collider = null
    coin.addBehavior(iio.tween({ scale: 2.5, z: 1 }, 0.3, iio.easeOut)) // up, off the ground
    coin.addBehavior(iio.fade(0.3)) // removes the coin when it has faded
    score++
    showScore()
  })

  // Swapping the projection while the game runs: nothing else changes.
  game.input.on('press', 'view', () => {
    view = (view + 1) % views.length
    game.projection = views[view]!
    showScore()
  })

  game.camera.follow(player, { lerp: 0.15 })
  game.camera.moveTo([player.pos.x, player.pos.y])

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
