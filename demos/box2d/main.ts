// iio 1's Box2D demo, rebuilt: boxes, balls and triangles rain into a walled box in the
// side-scroller view. Press on a shape and drag to grab and throw it.
import * as iio from '../../src'
import { box2d, type Drag } from '../../src/box2d'

/** The box's inside, in world units. */
const WIDTH = 24
const HEIGHT = 15
const WALL = 0.5
const MAX_SHAPES = 90

const game = iio.start('#game', {
  projection: iio.sideScroller({ unit: 40, gravity: 20 }),
  background: '#0b0d12',
  label: 'Box2D demo',
})
game.canvas.setAttribute('aria-describedby', 'controls')
game.canvas.focus()
const status = document.querySelector('#status')!

const physics = await box2d(game)

// Fit the whole box on screen, whatever the canvas size.
game.camera.moveTo([WIDTH / 2, HEIGHT / 2])
function fit(width: number, height: number): void {
  game.camera.zoom = Math.min(width / ((WIDTH + 2 * WALL + 1) * 40), height / ((HEIGHT + 2 * WALL + 1) * 40))
}
fit(game.width, game.height)
game.onResize(fit)

// The walls: static bodies, open at the top so shapes can fall in.
const walls: [x: number, y: number, w: number, h: number][] = [
  [WIDTH / 2, -WALL / 2, WIDTH + 2 * WALL, WALL],
  [-WALL / 2, HEIGHT / 2, WALL, HEIGHT],
  [WIDTH + WALL / 2, HEIGHT / 2, WALL, HEIGHT],
]
for (const [x, y, w, h] of walls) {
  game.add({
    pos: [x, y],
    collider: { box: [w, h] },
    sprite: iio.rect([w, h], '#3b1f24', { outline: '#bf616a', lineWidth: 2 }),
    behaviors: [physics.body({ type: 'static' })],
  })
}

const COLORS = ['#88c0d0', '#81a1c1', '#a3be8c', '#ebcb8b', '#d08770', '#b48ead']
const random = (min: number, max: number) => min + Math.random() * (max - min)
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!

/** One random shape, dropped just above the box. Outlined, as in iio 1, with fill showing which way is up. */
function drop(): void {
  const color = pick(COLORS)
  const style = { outline: color, lineWidth: 2 }
  const fill = `${color}33`
  const kind = Math.random()
  let shape: Pick<iio.EntityOptions, 'collider' | 'sprite'>
  if (kind < 0.4) {
    const size: [number, number] = [random(0.4, 2), random(0.4, 2)]
    shape = { collider: { box: size }, sprite: iio.rect(size, fill, style) }
  } else if (kind < 0.8) {
    const r = random(0.25, 1)
    shape = { collider: { circle: r }, sprite: iio.circle(r, fill, style) }
  } else {
    const s = random(0.5, 1.2)
    const points: [number, number][] = [[-s, -s * 0.6], [s, -s * 0.6], [0, s]]
    shape = { collider: { poly: points }, sprite: iio.poly(points, fill, style) }
  }
  game.add({
    ...shape,
    pos: [random(1.5, WIDTH - 1.5), HEIGHT + random(1, 4)],
    rotation: random(0, Math.PI),
    tags: ['shape'],
    behaviors: [physics.body({ density: 1, friction: 0.5, restitution: 0.2 })],
  })
}

// Removed entities stay in the scene's list until its next update, so leave them out of the count.
const shapes = () => game.scene.entities.filter((e) => e.tags.has('shape') && !e.removed)

// Rain until the box holds MAX_SHAPES; shapes thrown out of the box are removed, so it refills.
game.every(0.25, () => {
  if (shapes().length < MAX_SHAPES) drop()
})
game.onUpdate(() => {
  for (const e of shapes()) {
    if (e.pos.y < -10 || e.pos.x < -12 || e.pos.x > WIDTH + 12) e.remove()
  }
})

// Grab and throw: the pull follows the pointer until it is let go.
let grab: Drag | null = null
game.input.on('press', 'pointer', () => {
  grab = physics.drag(game.input.pointer.world)
})
game.onUpdate(() => grab?.moveTo(game.input.pointer.world))
game.input.on('release', 'pointer', () => {
  grab?.release()
  grab = null
})

game.input.map({ burst: ['space', 'pad:a'], debug: ['d'], clear: ['r', 'pad:start'] })
// A burst drops up to 12 at once, still never more than MAX_SHAPES in all.
game.input.on('press', 'burst', () => {
  const room = MAX_SHAPES - shapes().length
  for (let i = 0; i < Math.min(12, room); i++) drop()
  if (room <= 0) status.textContent = 'The box is full: throw some shapes out, or press R'
})
game.input.on('press', 'debug', () => {
  physics.debugDraw = physics.debugDraw ? false : { contacts: true }
  status.textContent = physics.debugDraw ? 'Debug drawing on' : 'Debug drawing off'
})
game.input.on('press', 'clear', () => {
  grab?.release()
  grab = null
  for (const e of shapes()) e.remove()
  status.textContent = 'Box cleared'
})

// Instructions, one short line each so they fit narrow screens.
const HELP = ['Drag shapes to throw them', 'Space: more   ·   D: debug draw   ·   R: clear']
HELP.forEach((line, i) => {
  game.add({ fixed: true, pos: [16, 24 + i * 22], layer: 10, sprite: iio.text(line, { size: 15, color: '#eceff4', align: 'left' }) })
})
