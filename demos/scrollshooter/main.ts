// A space shooter: fly a ship through a field of meteors and blast them apart. A rebuild of iio 1's
// Scroll Shooter, with its images and sounds from archived-v1. World units are screen pixels and
// speeds are per second (iio 1's were per frame at 60 frames a second).
import * as iio from '../../src'

const ASSETS = '../../archived-v1/demos/scrollshooter/assets'
const SMALL_STARS = 50
const BIG_STARS = 26
const SMALL_METEORS = 20
const BIG_METEORS = 10
/** Hits a big meteor survives; the next one breaks it into small ones, so six in all, as in iio 1. */
const BIG_HEALTH = 5
/** Seconds between shots while fire is held; letting go recovers twice as fast. */
const COOLDOWN = 0.35

// Drawing order, back to front.
const LAYER = { smallStar: 0, bigStar: 1, meteor: 2, laser: 3, flash: 4, player: 5 } as const

const game = iio.start('#game', { projection: iio.topDown({ unit: 1 }), background: 'black', label: 'Scroll Shooter' })
game.canvas.setAttribute('aria-describedby', 'controls')
game.canvas.focus()
const status = document.getElementById('status')

game.input.map({
  left: ['arrowleft', 'a', 'pad:left'],
  right: ['arrowright', 'd', 'pad:right'],
  up: ['arrowup', 'w', 'pad:up'],
  down: ['arrowdown', 's', 'pad:down'],
  fire: ['space', 'control', 'pad:a'],
  mute: ['m'],
})

const random = (min: number, max: number) => min + Math.random() * (max - min)

/** World units are pixels with the origin at the top-left, wherever the canvas is resized to. */
function fit(width: number, height: number): void {
  game.camera.moveTo([width / 2, height / 2])
}
game.onResize(fit)
fit(game.width, game.height)

const assets = await game.assets.load({
  starSmall: `${ASSETS}/images/starSmall.png`,
  starBig: `${ASSETS}/images/starBig.png`,
  meteorBig: `${ASSETS}/images/meteorBig.png`,
  meteorSmall: `${ASSETS}/images/meteorSmall.png`,
  player: `${ASSETS}/images/player.png`,
  playerLeft: `${ASSETS}/images/playerLeft.png`,
  playerRight: `${ASSETS}/images/playerRight.png`,
  laser: `${ASSETS}/images/laserRed.png`,
  laserFlash: `${ASSETS}/images/laserRedShot.png`,
  laserSound: `${ASSETS}/sounds/laser.wav`,
  explodeSound: `${ASSETS}/sounds/explode.wav`,
})

let muted = false
let score = 0
let wave = 1

/** Back above the top of the screen at a random x, for things that scroll off the bottom. */
function wrapToTop(e: iio.Entity): void {
  if (e.pos.y < game.height + 100) return
  e.pos.set(random(0, game.width), -100)
  e.savePrev()
}

interface ScrollOptions {
  readonly sprite: iio.ImageSprite
  readonly layer: number
  readonly vx: readonly [number, number]
  readonly vy: readonly [number, number]
  readonly spin?: number
  readonly tags?: readonly string[]
  readonly health?: number
  readonly pos?: readonly [number, number]
}

function scroller(o: ScrollOptions): iio.Entity {
  const { w, h } = o.sprite.frame
  const e = game.add({
    pos: o.pos ?? [random(0, game.width), random(-100, game.height)],
    sprite: o.sprite,
    layer: o.layer,
    rotation: o.spin ? random(-Math.PI, Math.PI) : 0,
    tags: o.tags ?? [],
    // A circle a little inside the art, so near misses miss.
    ...(o.tags ? { collider: { circle: Math.min(w, h) * 0.42 } } : {}),
    data: o.health !== undefined ? { health: o.health } : {},
    onUpdate: wrapToTop,
  })
  e.vel.set(random(...o.vx), random(...o.vy))
  if (o.spin) e.spin = random(-o.spin, o.spin)
  return e
}

const METEOR = { layer: LAYER.meteor, vx: [-180, 180], vy: [240, 360], spin: 2.4, tags: ['meteor'] } as const

function addWave(): void {
  for (let i = 0; i < BIG_METEORS; i++) scroller({ ...METEOR, sprite: assets.meteorBig, health: BIG_HEALTH, pos: [random(0, game.width), random(-game.height, -100)] })
  for (let i = 0; i < SMALL_METEORS; i++) scroller({ ...METEOR, sprite: assets.meteorSmall, pos: [random(0, game.width), random(-game.height, -100)] })
}

for (let i = 0; i < SMALL_STARS; i++) scroller({ sprite: assets.starSmall, layer: LAYER.smallStar, vx: [0, 0], vy: [60, 120] })
for (let i = 0; i < BIG_STARS; i++) scroller({ sprite: assets.starBig, layer: LAYER.bigStar, vx: [0, 0], vy: [120, 180] })
for (let i = 0; i < BIG_METEORS; i++) scroller({ ...METEOR, sprite: assets.meteorBig, health: BIG_HEALTH })
for (let i = 0; i < SMALL_METEORS; i++) scroller({ ...METEOR, sprite: assets.meteorSmall })

function fireLaser(x: number, y: number): void {
  game.add({
    pos: [x, y],
    sprite: assets.laser,
    layer: LAYER.laser,
    tags: ['laser'],
    collider: { box: [assets.laser.frame.w, assets.laser.frame.h] },
    behaviors: [iio.velocity([0, -1200]), iio.bounds({ min: [-100, -100], max: [game.width + 100, game.height + 100] })],
  })
  if (!muted) assets.laserSound.play({ volume: 0.125 })
}

let cooldown = 0
const ship = assets.player.frame
const player = game.add({
  pos: [game.width / 2, game.height - 100],
  sprite: assets.player,
  layer: LAYER.player,
  onUpdate(e, dt) {
    const halfW = ship.w / 2
    const halfH = ship.h / 2
    const right = game.input.isDown('right') && e.pos.x + halfW < game.width
    const left = !right && game.input.isDown('left') && e.pos.x - halfW > 0
    e.vel.x = right ? 480 : left ? -480 : 0
    e.sprite = right ? assets.playerRight : left ? assets.playerLeft : assets.player
    const up = game.input.isDown('up') && e.pos.y - halfH > 0
    const down = !up && game.input.isDown('down') && e.pos.y + halfH < game.height
    e.vel.y = up ? -540 : down ? 300 : 0

    const firing = game.input.isDown('fire')
    if (firing && cooldown <= 0) {
      fireLaser(e.pos.x - ship.w / 3, e.pos.y + 10)
      fireLaser(e.pos.x + ship.w / 3, e.pos.y + 10)
      cooldown = COOLDOWN
    } else cooldown -= firing ? dt : dt * 2
  },
})

const hud = game.add({ fixed: true, pos: [16, 24], layer: 10, sprite: hudText() })
function hudText(): iio.TextShape {
  return iio.text(`Score ${score}   ·   wave ${wave}   ·   arrows or WASD to fly, space to fire, M ${muted ? 'unmutes' : 'mutes'}`, {
    size: 16,
    color: '#eceff4',
    align: 'left',
  })
}

game.input.on('press', 'mute', () => {
  muted = !muted
  hud.sprite = hudText()
})

game.collide('laser', 'meteor', (laser, meteor) => {
  laser.remove()
  const health = meteor.data.health as number | undefined
  if (health !== undefined && health > 0) {
    meteor.data.health = health - 1
  } else {
    // A big meteor breaks into five small ones; a small one is gone.
    if (health !== undefined) {
      for (let i = 0; i < 5; i++) {
        scroller({
          ...METEOR,
          sprite: assets.meteorSmall,
          pos: [meteor.pos.x + random(-30, 30), meteor.pos.y + random(-30, 30)],
          vx: [-60, 120],
          spin: 12,
        })
      }
    }
    meteor.remove()
    score += health !== undefined ? 50 : 10
  }
  const flash = game.add({
    pos: [laser.pos.x, laser.pos.y - 20],
    sprite: assets.laserFlash,
    layer: LAYER.flash,
    behaviors: [iio.shrink(0.25)],
  })
  flash.vel.copy(meteor.vel)
  if (!muted) assets.explodeSound.play({ volume: 0.25 })
  hud.sprite = hudText()
})

// When the field is clear, the next wave comes in from above.
game.every(0.5, () => {
  if (game.find('meteor').length > 0) return
  wave++
  if (status) status.textContent = `Wave ${wave}.`
  addWave()
  hud.sprite = hudText()
})

player.savePrev()
