// Walk around a small map collecting coins. Press P to switch between the top-down and
// isometric views: the game code is the same, only the projection changes.
import * as iio from '../../src'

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

const views = [iio.topDown({ unit: 40 }), iio.isometric({ tile: [64, 32] })]
let view = 0

const game = iio.start('#game', { projection: views[0]!, background: '#14161c', label: 'Explore demo' })
game.canvas.setAttribute('aria-describedby', 'controls')
// Keys go to the focused game canvas.
game.canvas.focus()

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

const start = MAP.findIndex((row) => row.includes('@'))
const player = game.add({
  pos: [MAP[start]!.indexOf('@') + 0.5, start + 0.5],
  sprite: iio.rect(0.6, '#88c0d0', { outline: '#eceff4', lineWidth: 2 }),
  collider: { box: [0.6, 0.6] },
  tags: ['player'],
  onUpdate(e) {
    const speed = 5
    const dx = Number(game.input.isDown('right')) - Number(game.input.isDown('left'))
    const dy = Number(game.input.isDown('down')) - Number(game.input.isDown('up'))
    e.vel.set(dx, dy).normalize().scale(speed)
  },
})

let score = 0
const status = document.getElementById('status')
const hud = game.add({ fixed: true, pos: [16, 24], sprite: hudText() })

/** The HUD sprite, also mirrored into a live region for screen readers. */
function hudText(): iio.TextShape {
  const label = view === 0 ? 'top-down' : 'isometric'
  if (status) status.textContent = `Coins ${score} of ${total}. ${label} view.`
  return iio.text(`Coins ${score}/${total}   ·   ${label} (P to switch)   ·   click to ping`, {
    size: 16,
    color: '#eceff4',
    align: 'left',
  })
}

game.collide('player', 'solid', undefined, { response: 'block' })
game.collide('player', 'coin', (_player, coin) => {
  coin.untag('coin')
  coin.collider = null
  coin.addBehavior(iio.tween({ scale: 2.5, z: 1 }, 0.3, iio.easeOut))
  coin.addBehavior(iio.fade(0.3))
  score++
  hud.sprite = hudText()
})

game.input.on('press', 'view', () => {
  view = (view + 1) % views.length
  game.projection = views[view]!
  hud.sprite = hudText()
})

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
