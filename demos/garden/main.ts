// A walled garden in the three-quarter view: the ground is seen at an angle, walls show their
// fronts, and you can walk behind trees and walls. Q and E tilt the camera.
import * as iio from '../../src'

// # wall, T tree, ~ pond, * gem, @ start.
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
let tilt = 2

const projections = TILTS.map((t) => iio.threeQuarter({ unit: UNIT, tilt: t }))
const game = iio.start('#game', { projection: projections[tilt]!, background: '#14161c', label: 'Garden demo' })
game.canvas.setAttribute('aria-describedby', 'controls')
// Keys go to the focused game canvas.
game.canvas.focus()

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

let start: [number, number] = [0, 0]
at('@', (x, y) => (start = [x, y]))
const player = game.add({
  pos: start,
  collider: { box: [0.5, 0.4] },
  tags: ['player'],
  sprite: iio.rect([0.55, 0.9], '#88c0d0', { outline: '#eceff4', lineWidth: 2 }),
  children: [shadow(0.35)],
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
  const done = score === total
  const message = done ? `All ${total} gems found!` : `Gems ${score} of ${total}.`
  if (status) status.textContent = `${message} Tilt ${TILTS[tilt]}.`
  return iio.text(`${message}   ·   tilt ${TILTS[tilt]} (Q/E)   ·   click to ping`, {
    size: 16,
    color: '#eceff4',
    align: 'left',
  })
}

game.collide('player', 'solid', undefined, { response: 'block' })
game.collide('player', 'gem', (_player, gem) => {
  gem.untag('gem')
  gem.collider = null
  for (const child of gem.children) {
    child.addBehavior(iio.tween({ z: 1.5, scale: 1.5 }, 0.4, iio.easeOut))
    child.addBehavior(iio.fade(0.4))
  }
  score++
  hud.sprite = hudText()
})

function setTilt(next: number): void {
  tilt = Math.max(0, Math.min(TILTS.length - 1, next))
  game.projection = projections[tilt]!
  fitCamera()
  hud.sprite = hudText()
}
game.input.on('press', 'flatter', () => setTilt(tilt - 1))
game.input.on('press', 'steeper', () => setTilt(tilt + 1))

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
game.camera.moveTo(start)
