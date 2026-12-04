// Every collider shape, blocking a ball you steer, and lighting up when clicked. Press V to switch
// between top-down and isometric: collisions and clicks work the same in both.
import * as iio from '../../src'

const views = [iio.topDown({ unit: 48 }), iio.isometric({ tile: [96, 48] })]
let view = 0
const game = iio.start('#game', { projection: views[view]!, background: '#14161c', label: 'Collision shapes demo' })
const status = document.querySelector('#status')!

const OFF = '#4c566a'
const ON = '#ebcb8b'

type Point = readonly [number, number]

/** An ellipse drawn as a flat polygon, to match an ellipse collider. */
function ellipsePoints(rx: number, ry: number, segments = 32): Point[] {
  return Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * Math.PI * 2
    return [Math.cos(a) * rx, Math.sin(a) * ry] as const
  })
}

interface ShapeDef {
  readonly name: string
  readonly pos: Point
  readonly collider: iio.Collider
  readonly sprite: (color: string) => iio.Sprite
  readonly rotation?: number
  readonly spin?: number
}

const rectPoints: Point[] = [[-1.5, -0.4], [1.5, -0.4], [1.5, 0.4], [-1.5, 0.4]]
const triangle: Point[] = [[-1, 0.8], [1, 0.8], [0, -1]]

const shapes: ShapeDef[] = [
  { name: 'box', pos: [-4, -2], collider: { box: [2, 1.5] }, sprite: (c) => iio.rect([2, 1.5], c, { flat: true }) },
  { name: 'circle', pos: [0, -3], collider: { circle: 1 }, sprite: (c) => iio.circle(1, c, { flat: true }) },
  { name: 'ellipse', pos: [4, -2], rotation: 0.5, collider: { ellipse: [1.6, 0.8] }, sprite: (c) => iio.poly(ellipsePoints(1.6, 0.8), c, { flat: true }) },
  { name: 'turning bar', pos: [-4, 2.5], spin: 0.6, collider: { poly: rectPoints }, sprite: (c) => iio.poly(rectPoints, c, { flat: true }) },
  { name: 'triangle', pos: [4, 2.5], spin: -0.4, collider: { poly: triangle }, sprite: (c) => iio.poly(triangle, c, { flat: true }) },
  { name: 'line', pos: [0, 3.5], rotation: -0.3, collider: { line: [[-2, 0], [2, 0]] }, sprite: (c) => iio.line([-2, 0], [2, 0], c, { flat: true, lineWidth: 4 }) },
]

for (const def of shapes) {
  let lit = false
  const e = game.add({
    pos: def.pos,
    rotation: def.rotation ?? 0,
    collider: def.collider,
    sprite: def.sprite(OFF),
    tags: ['solid'],
  })
  e.spin = def.spin ?? 0
  game.onClick(e, () => {
    lit = !lit
    e.sprite = def.sprite(lit ? ON : OFF)
    status.textContent = `${def.name} ${lit ? 'lit' : 'dimmed'}`
  })
}

game.input.map({
  left: ['arrowleft', 'a', 'pad:left'],
  right: ['arrowright', 'd', 'pad:right'],
  up: ['arrowup', 'w', 'pad:up'],
  down: ['arrowdown', 's', 'pad:down'],
})

const SPEED = 5
game.add({
  pos: [0, 0],
  collider: { circle: 0.4 },
  sprite: iio.circle(0.4, '#88c0d0', { flat: true }),
  tags: ['ball'],
  layer: 1,
  onUpdate(e) {
    const x = Number(game.input.isDown('right')) - Number(game.input.isDown('left'))
    const y = Number(game.input.isDown('down')) - Number(game.input.isDown('up'))
    const len = Math.hypot(x, y) || 1
    e.vel.set((x / len) * SPEED, (y / len) * SPEED)
  },
})
game.collide('ball', 'solid', undefined, { response: 'block' })

game.input.on('press', 'v', () => {
  view = 1 - view
  game.projection = views[view]!
  status.textContent = view === 0 ? 'top-down view' : 'isometric view'
})
