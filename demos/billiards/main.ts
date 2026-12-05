// Billiards in the top-down view: Box2D with no gravity. Press on the white ball, pull back and
// let go to shoot. Pockets are sensor bodies, and cushions are static bodies.
import * as iio from '../../src'
import { box2d, type Body } from '../../src/box2d'

/** The playing surface, in world units, from (0, 0) at the top left. */
const W = 16
const H = 8
const CUSHION = 0.5
const BALL = 0.28
const POCKET = 0.55
const UNIT = 48
const MAX_SHOT = 22

const game = iio.start('#game', { projection: iio.topDown({ unit: UNIT }), background: '#1b1410', label: 'Billiards demo' })
game.canvas.setAttribute('aria-describedby', 'controls')
game.canvas.focus()
const status = document.querySelector('#status')!

const physics = await box2d(game) // top-down: no gravity

game.camera.moveTo([W / 2, H / 2])
function fit(width: number, height: number): void {
  game.camera.zoom = Math.min(width / ((W + 2 * CUSHION + 1.5) * UNIT), height / ((H + 2 * CUSHION + 2.5) * UNIT))
}
fit(game.width, game.height)
game.onResize(fit)

// The cloth, drawn under everything.
game.add({ pos: [W / 2, H / 2], layer: -2, sprite: iio.rect([W + 2 * CUSHION, H + 2 * CUSHION], '#5a3a22') })
game.add({ pos: [W / 2, H / 2], layer: -1, sprite: iio.rect([W, H], iio.radialGradient([0, 0], W * 0.6, ['#2f8f5b', '#1f6b42'])) })

// Cushions: static bodies along each side, a little bouncier than the balls hitting them.
const cushions: [x: number, y: number, w: number, h: number][] = [
  [W / 2, -CUSHION / 2, W, CUSHION],
  [W / 2, H + CUSHION / 2, W, CUSHION],
  [-CUSHION / 2, H / 2, CUSHION, H],
  [W + CUSHION / 2, H / 2, CUSHION, H],
]
for (const [x, y, w, h] of cushions) {
  game.add({
    pos: [x, y],
    collider: { box: [w, h] },
    sprite: iio.rect([w, h], '#2a6e45'),
    behaviors: [physics.body({ type: 'static', restitution: 0.8, friction: 0.1 })],
  })
}

// Pockets: sensors on the corners and the middle of the long sides. A ball that reaches one drops.
const pockets: [number, number][] = [[0, 0], [W / 2, -0.1], [W, 0], [0, H], [W / 2, H + 0.1], [W, H]]
for (const pos of pockets) {
  game.add({
    pos,
    collider: { circle: POCKET },
    sprite: iio.circle(POCKET, '#0b0806'),
    tags: ['pocket'],
    // Above the cushions: within one layer the top-down view draws lower things in front, so the
    // side cushions would cover the top pockets.
    layer: 1,
    behaviors: [physics.body({ type: 'static', sensor: true })],
  })
}

const ballBody = () =>
  physics.body({ density: 1, friction: 0.05, restitution: 0.92, linearDamping: 0.7, angularDamping: 0.7, bullet: true })

const START: [number, number] = [W / 4, H / 2]
const cue = game.add({
  pos: START,
  collider: { circle: BALL },
  sprite: iio.circle(BALL, '#f4f1e8', { shadow: { color: '#0006', blur: 4, offset: [1, 2] } }),
  tags: ['ball', 'cue'],
  layer: 2,
  behaviors: [ballBody()],
})

const COLORS = ['#e5c03a', '#2f5fb3', '#c8382f', '#6a3d9a', '#e0782a', '#2e8b57', '#8b2c2c', '#222222', '#e5c03a', '#2f5fb3']
let left = 0

/** Racks ten coloured balls in a triangle pointing at the white ball. */
function rack(): void {
  for (const e of game.scene.entities.filter((e) => e.tags.has('object') && !e.removed)) e.remove()
  let i = 0
  const gap = BALL * 2 + 0.02
  for (let row = 0; row < 4; row++) {
    for (let k = 0; k <= row; k++) {
      game.add({
        pos: [W * 0.7 + row * gap * 0.87, H / 2 + (k - row / 2) * gap],
        collider: { circle: BALL },
        sprite: iio.circle(BALL, COLORS[i++]!, { shadow: { color: '#0006', blur: 4, offset: [1, 2] } }),
        tags: ['ball', 'object'],
        layer: 2,
        behaviors: [ballBody()],
      })
    }
  }
  left = 10
  resetCue()
}

function cueBody(): Body {
  return physics.bodyOf(cue)!
}

function resetCue(): void {
  cueBody().setTransform(START, 0)
  cueBody().velocity = [0, 0]
  cueBody().angularVelocity = 0
}

physics.onSensor('pocket', 'ball', (_pocket, ball) => {
  if (ball === cue) {
    status.textContent = 'Scratch: the white ball goes back'
    resetCue()
    return
  }
  ball.remove()
  left--
  status.textContent = left ? `Potted. ${left} left` : 'Table cleared! Press R to rack again'
  updateHud()
})

// Aiming: press on or near the white ball and pull back; the guide shows where it will go and how
// hard. "Near" is generous, since the ball is only a few pixels across on a phone.
const GRAB_RADIUS = 1
let aiming = false
const guide = game.add({ pos: [0, 0], layer: 3, visible: false })
game.input.on('press', 'pointer', () => {
  const p = game.input.pointer.world
  aiming = Math.hypot(p.x - cue.pos.x, p.y - cue.pos.y) < GRAB_RADIUS
})
game.onUpdate(() => {
  guide.visible = aiming
  if (!aiming) return
  const shot = shotFrom(game.input.pointer.world)
  const length = 0.15 * Math.hypot(shot[0], shot[1])
  const angle = Math.atan2(shot[1], shot[0])
  // A line sprite is centred on its entity, so the guide sits halfway along and runs both ways.
  const hx = (Math.cos(angle) * length) / 2
  const hy = (Math.sin(angle) * length) / 2
  guide.pos.set(cue.pos.x + hx, cue.pos.y + hy)
  guide.sprite = iio.line([-hx, -hy], [hx, hy], '#ffffffaa', { lineWidth: 3, dash: [6, 6] })
})
game.input.on('release', 'pointer', () => {
  if (!aiming) return
  aiming = false
  const [x, y] = shotFrom(game.input.pointer.world)
  const mass = Math.PI * BALL * BALL
  cueBody().applyImpulse([x * mass, y * mass])
})

/** The white ball's launch velocity: away from the pointer, faster the further it is pulled, up to MAX_SHOT. */
function shotFrom(pointer: iio.XY): [number, number] {
  const dx = cue.pos.x - pointer.x
  const dy = cue.pos.y - pointer.y
  const pull = Math.hypot(dx, dy)
  if (pull < 1e-6) return [0, 0]
  const speed = Math.min(pull * 8, MAX_SHOT)
  return [(dx / pull) * speed, (dy / pull) * speed]
}

game.input.map({ rack: ['r', 'pad:start'], debug: ['d'] })
game.input.on('press', 'rack', () => {
  rack()
  updateHud()
  status.textContent = 'Racked'
})
game.input.on('press', 'debug', () => {
  physics.debugDraw = !physics.debugDraw
})

// Instructions, one short line each so they fit narrow screens; the first counts the balls left.
const hud = game.add({ fixed: true, pos: [16, 24], layer: 10 })
const HELP = ['Pull back from the white ball to shoot', 'R: rack   ·   D: debug draw']
HELP.forEach((line, i) => {
  game.add({ fixed: true, pos: [16, 46 + i * 22], layer: 10, sprite: iio.text(line, { size: 15, color: '#eceff4', align: 'left' }) })
})
function updateHud(): void {
  hud.sprite = iio.text(`Balls left: ${left}`, { size: 15, color: '#eceff4', align: 'left' })
}

rack()
updateHud()
