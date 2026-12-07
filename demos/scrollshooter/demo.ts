// A space shooter: fly a ship through a field of meteors and blast them apart. A rebuild of iio 1's
// Scroll Shooter, with iio 1's images and sounds. World units are screen pixels and speeds are per
// second (iio 1's were per frame at 60 frames a second). As a preview, the ship weaves and fires
// on its own, with the sound off.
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

/** Options for the Scroll Shooter's `start()`. */
export interface ScrollShooterOptions extends DemoOptions {
  /**
   * Where the images and sounds are, with `images/` and `sounds/` inside. Defaults to iio 1's copies
   * on the CDN, which only iioengine.com may fetch the sounds from; the repo's demo page passes
   * `archived-v1`'s copies.
   */
  readonly assetBase?: string
}

const CDN_ASSETS = 'https://cdn.iioinc.com/iioengine.com/assets'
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

/** Starts the Scroll Shooter in `el`. Its images and sounds load first; `ready` resolves once they have. */
export function start(el: HTMLElement, options: ScrollShooterOptions = {}): DemoHandle {
  const game = iio.start(el, { projection: iio.topDown({ unit: 1 }), background: 'black', label: 'Scroll Shooter demo' })
  if (options.describedBy) game.canvas.setAttribute('aria-describedby', options.describedBy)
  if (options.preview) game.canvas.tabIndex = -1
  else game.canvas.focus()

  /** World units are pixels with the origin at the top-left, wherever the canvas is resized to. */
  function fit(width: number, height: number): void {
    game.camera.moveTo([width / 2, height / 2])
  }
  game.onResize(fit)
  fit(game.width, game.height)

  const base = options.assetBase ?? CDN_ASSETS
  // Settles when the game is destroyed, so `ready` does too even if loading never finishes.
  const unmounted = new Promise<void>((resolve) => game.onDestroy(resolve))
  const loaded = game.assets
    .load({
      starSmall: `${base}/images/starSmall.png`,
      starBig: `${base}/images/starBig.png`,
      meteorBig: `${base}/images/meteorBig.png`,
      meteorSmall: `${base}/images/meteorSmall.png`,
      player: `${base}/images/player.png`,
      playerLeft: `${base}/images/playerLeft.png`,
      playerRight: `${base}/images/playerRight.png`,
      laser: `${base}/images/laserRed.png`,
      laserFlash: `${base}/images/laserRedShot.png`,
      laserSound: `${base}/sounds/laser.wav`,
      explodeSound: `${base}/sounds/explode.wav`,
    })
    .then(
      (assets) => {
        if (!game.destroyed) build(game, assets, options)
      },
      (error: unknown) => {
        // Destroyed while loading: there is nothing to report.
        if (!game.destroyed) throw error
      },
    )
  const ready = Promise.race([loaded, unmounted])
  return { game, ready, destroy: () => game.destroy() }
}

interface Assets {
  readonly starSmall: iio.ImageSprite
  readonly starBig: iio.ImageSprite
  readonly meteorBig: iio.ImageSprite
  readonly meteorSmall: iio.ImageSprite
  readonly player: iio.ImageSprite
  readonly playerLeft: iio.ImageSprite
  readonly playerRight: iio.ImageSprite
  readonly laser: iio.ImageSprite
  readonly laserFlash: iio.ImageSprite
  readonly laserSound: iio.Sound
  readonly explodeSound: iio.Sound
}

function build(game: iio.Game, assets: Assets, options: DemoOptions): void {
  const preview = options.preview === true
  const say = (message: string) => options.onStatus?.(message)

  game.input.map({
    left: ['arrowleft', 'a', 'pad:left'],
    right: ['arrowright', 'd', 'pad:right'],
    up: ['arrowup', 'w', 'pad:up'],
    down: ['arrowdown', 's', 'pad:down'],
    fire: ['space', 'control', 'pad:a'],
    mute: ['m'],
  })

  const random = (min: number, max: number) => min + Math.random() * (max - min)

  let muted = preview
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

  /** The preview's pilot: weave across the screen and keep firing. */
  function autopilot(e: iio.Entity): { right: boolean; left: boolean; fire: boolean } {
    const target = game.width / 2 + Math.sin(game.scene.time * 0.8) * game.width * 0.35
    return { right: target > e.pos.x + 8, left: target < e.pos.x - 8, fire: true }
  }

  let cooldown = 0
  const ship = assets.player.frame
  const player = game.add({
    pos: [game.width / 2, game.height - (preview ? ship.h : 100)],
    sprite: assets.player,
    layer: LAYER.player,
    onUpdate(e, dt) {
      const halfW = ship.w / 2
      const halfH = ship.h / 2
      const auto = preview ? autopilot(e) : null
      const right = (auto ? auto.right : game.input.isDown('right')) && e.pos.x + halfW < game.width
      const left = !right && (auto ? auto.left : game.input.isDown('left')) && e.pos.x - halfW > 0
      e.vel.x = right ? 480 : left ? -480 : 0
      e.sprite = right ? assets.playerRight : left ? assets.playerLeft : assets.player
      const up = !auto && game.input.isDown('up') && e.pos.y - halfH > 0
      const down = !auto && !up && game.input.isDown('down') && e.pos.y + halfH < game.height
      e.vel.y = up ? -540 : down ? 300 : 0

      const firing = auto ? auto.fire : game.input.isDown('fire')
      if (firing && cooldown <= 0) {
        fireLaser(e.pos.x - ship.w / 3, e.pos.y + 10)
        fireLaser(e.pos.x + ship.w / 3, e.pos.y + 10)
        cooldown = COOLDOWN
      } else cooldown -= firing ? dt : dt * 2
    },
  })

  const hud = game.add({ fixed: true, pos: [16, 24], layer: 10 })
  function showScore(): void {
    if (preview) return
    hud.sprite = iio.text(`Score ${score}   ·   wave ${wave}   ·   arrows or WASD to fly, space to fire, M ${muted ? 'unmutes' : 'mutes'}`, {
      size: 16,
      color: '#eceff4',
      align: 'left',
    })
  }
  showScore()

  game.input.on('press', 'mute', () => {
    muted = !muted
    showScore()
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
    showScore()
  })

  // When the field is clear, the next wave comes in from above.
  game.every(0.5, () => {
    if (game.find('meteor').length > 0) return
    wave++
    say(`Wave ${wave}.`)
    addWave()
    showScore()
  })

  player.savePrev()
}
