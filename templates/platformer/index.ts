/**
 * A platformer made from a manifest of images and settings:
 *
 *   import { start } from 'iioengine/templates/platformer'
 *   const { ready, destroy } = start(el, { version: 1, images: [] })
 *
 * Run and jump to the flag, collecting coins and dodging or landing on enemies. Whatever the
 * manifest has no image for is drawn with shapes.
 */
import * as iio from 'iioengine'
import { ENEMY_HEIGHT, loadArt, PLAYER_HEIGHT, type CharacterArt, type PlatformerArt } from './art.js'
import { autopilot } from './autopilot.js'
import { parseLevel } from './level.js'
import { resolveSettings, type PlatformerManifest, type PlatformerSettings } from './manifest.js'

export { DEFAULT_SETTINGS } from './manifest.js'
export type {
  PlatformerAnimation,
  PlatformerImage,
  PlatformerManifest,
  PlatformerRole,
  PlatformerSettings,
} from './manifest.js'

/** Options for `start()`. */
export interface PlatformerOptions {
  /** Runs as a small preview: the canvas takes no focus, no text is drawn, and the game plays itself. */
  readonly preview?: boolean
  /** Called with what happens in the game (coins, losing, winning), for a live region. */
  readonly onStatus?: (message: string) => void
  /** Id of the element describing the controls, set as the canvas's `aria-describedby`. */
  readonly describedBy?: string
}

/** What `start()` returns, at once. */
export interface PlatformerHandle {
  /** The game. It has no entities until its images have loaded or failed. */
  readonly game: iio.Game
  /** Resolves once the game is running, or once it is destroyed before that. An image that fails to load does not reject it. */
  readonly ready: Promise<void>
  /** Stops the game and removes its canvas. Safe at any point, and more than once. */
  destroy(): void
}

/** Screen pixels per world unit. */
const UNIT = 40
/** Collider sizes in world units. */
const PLAYER_SIZE = [0.7, 0.9] as const
const ENEMY_SIZE = [0.8, 0.8] as const
/** Height in world units of the bounce off an enemy landed on. */
const STOMP_BOUNCE = 1.2
/** Seconds after going back to the start during which enemies do no harm, in case one is standing there. */
const SAFE_SECONDS = 1
/** Seconds off the ground before the player shows as jumping, so small drops do not flicker. */
const AIRBORNE_SECONDS = 0.08
/** Shortest stretch of floor, in world units, an enemy walks on; on less it stands still. */
const MIN_PATROL = 0.5
/** How much of the camera's movement the farthest and nearest background follow: 1 stays put on screen, 0 moves with the level. */
const FAR_FOLLOW = 0.85
const NEAR_FOLLOW = 0.4
/** World units backgrounds reach past each edge of the view: they are placed from the camera's position one update ago. */
const BACKGROUND_MARGIN = 1
/** Overlap between copies of a background in world units, so no gap shows between them. */
const BACKGROUND_OVERLAP = 0.02

const NO_ART: PlatformerArt = {
  player: null,
  enemy: null,
  ground: null,
  buried: null,
  platform: null,
  pickup: null,
  backgrounds: [],
}

/**
 * Starts a platformer in `el`. To change its images or settings, destroy it and start another.
 * Throws a RangeError if the manifest's settings or sheet sizes cannot be used, or its level has no
 * start.
 */
export function start(el: HTMLElement, manifest: PlatformerManifest, options: PlatformerOptions = {}): PlatformerHandle {
  const settings = resolveSettings(manifest)
  const projection = iio.sideScroller({ unit: UNIT, gravity: settings.gravity })
  const game = iio.start(el, { projection, background: '#1d2433', label: 'Platformer' })
  if (options.describedBy) game.canvas.setAttribute('aria-describedby', options.describedBy)
  // Keys go to the focused game canvas.
  if (options.preview) game.canvas.tabIndex = -1
  else game.canvas.focus()

  const ready = new Promise<void>((resolve, reject) => {
    // Destroying the game settles `ready` even if an image never answers.
    game.onDestroy(resolve)
    if (manifest.images.length === 0) {
      build(game, settings, NO_ART, options)
      resolve()
      return
    }
    loadArt(game.assets, manifest.images)
      .then((art) => {
        if (!game.destroyed) build(game, settings, art, options)
      })
      .then(resolve, reject)
  })
  return { game, ready, destroy: () => game.destroy() }
}

/** The anchor that puts a sprite's bottom edge on the bottom of a collider centred on `pos`. */
function feetAnchor(spriteHeight: number, colliderHeight: number): [number, number] {
  return [0.5, 1 - colliderHeight / 2 / spriteHeight]
}

const flip = (animation: iio.Animation): iio.Animation => ({ ...animation, flipX: true })

/** An animator for a character, with each animation mirrored for facing left. */
function characterAnimator({ idle, run, jump }: CharacterArt) {
  return iio.animator(
    { idle, run, jump, idleLeft: flip(idle), runLeft: flip(run), jumpLeft: flip(jump) },
    'idle',
  )
}

/** Builds the level and everything in it. */
function build(game: iio.Game, settings: PlatformerSettings, art: PlatformerArt, options: PlatformerOptions): void {
  const preview = options.preview === true
  const level = parseLevel(settings.level)

  game.input.map({
    left: ['arrowleft', 'a', 'pad:left'],
    right: ['arrowright', 'd', 'pad:right'],
    jump: ['space', 'arrowup', 'w', 'pad:a'],
    restart: ['r', 'pad:start'],
  })

  game.add(
    iio.tilemap({
      rows: level.tiles(),
      yUp: true,
      tiles: {
        G: { sprite: art.ground ?? iio.rect(1, '#a3be8c', { outline: '#8fae79' }), solid: true },
        '#': { sprite: art.buried ?? iio.rect(1, '#5b4a3f', { outline: '#4c3e35' }), solid: true },
        '=': { sprite: art.platform ?? iio.rect(1, '#d08770', { outline: '#b8735e' }), solid: true },
      },
    }),
  )

  const flag = level.cells('F')[0]
  if (flag) {
    const [x, y] = level.cell(...flag)
    game.add({ pos: [x, y + 1], sprite: iio.rect([0.12, 3], '#d8dee9'), layer: -1 })
    game.add({ pos: [x + 0.45, y + 2.1], sprite: iio.poly([[0, 0], [0.9, 0.35], [0, 0.7]], '#bf616a'), layer: -1 })
    game.add({ pos: [x, y + 1], collider: { box: [1, 3] }, tags: ['goal'] })
  }

  let total = 0
  let score = 0
  let finished = false

  function addCoins(): void {
    const cells = level.cells('o')
    total = cells.length
    for (const at of cells) {
      game.add({
        pos: level.cell(...at),
        sprite: art.pickup ?? iio.circle(0.25, '#ebcb8b', { outline: '#d4b06a', lineWidth: 2 }),
        collider: { circle: 0.25 },
        tags: ['coin'],
      })
    }
  }

  function addEnemies(): void {
    for (const at of level.cells('e')) addEnemy(game, level.walk(...at), level.cell(...at)[0], settings.enemySpeed, art.enemy)
  }

  addCoins()
  addEnemies()

  // `resolveSettings` has checked that the level has a start.
  const home = level.cell(...level.cells('@')[0]!)
  const run = iio.platformer({
    speed: settings.speed,
    jump: settings.jump,
    gravity: settings.gravity,
    controls: () => {
      if (finished) return { move: 0, jump: false }
      if (pilot) return { move: 1, jump: pilot() }
      return {
        move: Number(game.input.isDown('right')) - Number(game.input.isDown('left')),
        jump: game.input.isDown('jump'),
      }
    },
  })
  const look = art.player ? characterAnimator(art.player) : null
  const player = game.add({
    pos: home,
    collider: { box: PLAYER_SIZE },
    tags: ['player'],
    behaviors: look ? [run, look] : [run],
    ...(look
      ? { anchor: feetAnchor(PLAYER_HEIGHT, PLAYER_SIZE[1]) }
      : {
          sprite: iio.rect(PLAYER_SIZE, '#88c0d0', { outline: '#eceff4', lineWidth: 2 }),
          children: [{ pos: [0.14, 0.15] as const, sprite: iio.rect([0.12, 0.2], '#2e3440') }],
        }),
  })
  const pilot = preview ? autopilot(game, level, settings, player, PLAYER_SIZE) : null
  let facing = 1
  let airborne = 0
  let safeUntil = 0

  const hud = game.add({ fixed: true, pos: [16, 24] })

  /** Updates the HUD, and tells the live region. */
  function showScore(): void {
    const message = finished
      ? `You made it${total ? ` with ${score} of ${total} coins` : ''}! Press R to play again.`
      : total
        ? `Coins ${score} of ${total}.`
        : 'Reach the flag.'
    options.onStatus?.(message)
    if (preview) return
    const hint = finished ? '' : '   ·   arrows or A/D to run, space to jump, R to restart'
    hud.sprite = iio.text(`${message}${hint}`, {
      size: 16,
      color: '#eceff4',
      align: 'left',
      // Keeps the text readable over a light background image.
      shadow: { color: '#1d2433', blur: 4 },
    })
  }

  /** Puts the player at the start, keeping the coins. */
  function goHome(): void {
    player.pos.set(...home)
    player.vel.set(0, 0)
    player.savePrev()
    safeUntil = game.scene.time + SAFE_SECONDS
  }

  function lose(): void {
    goHome()
    options.onStatus?.('Back to the start.')
  }

  /** Plays a character's `die` animation once where it was, if it has one. */
  function playDeath(who: iio.Entity, character: CharacterArt | null, left: boolean): void {
    if (!character?.die) return
    game.add({
      pos: [who.pos.x, who.pos.y],
      ...(who.anchor ? { anchor: who.anchor } : {}),
      behaviors: [
        iio.animator({ die: left ? flip(character.die) : character.die }, 'die', {
          repeat: 1,
          onComplete: (e) => e.remove(),
        }),
      ],
    })
  }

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
  /** Game time of the last landing on an enemy: landing on two at once counts for both. */
  let stompedAt = -1
  game.collide('player', 'enemy', (_player, enemy) => {
    if (finished) return
    const now = game.scene.time
    const above = player.pos.y - PLAYER_SIZE[1] / 2 > enemy.pos.y
    if (above && (player.vel.y < 0 || stompedAt === now)) {
      stompedAt = now
      playDeath(enemy, art.enemy, enemy.data.left === true)
      enemy.remove()
      player.vel.y = Math.sqrt(2 * settings.gravity * STOMP_BOUNCE)
    } else if (now >= safeUntil) {
      playDeath(player, art.player, facing < 0)
      lose()
    }
  })

  const moveScenery = art.backgrounds.length ? addBackgrounds(game, art.backgrounds) : addHills(game)

  /**
   * Keeps the camera's view inside the level, with the ground at the bottom of the screen when the
   * view is taller than the level. Bounds are for the camera's centre, so they depend on the canvas size.
   */
  function fitCamera(): void {
    const halfW = game.width / 2 / UNIT
    const halfH = game.height / 2 / UNIT
    const minX = Math.min(halfW, level.width / 2)
    game.camera.bounds = {
      min: [minX, halfH],
      max: [Math.max(minX, level.width - halfW), Math.max(halfH, level.height - halfH)],
    }
  }

  function restart(): void {
    for (const e of [...game.find('coin'), ...game.find('enemy')]) e.remove()
    addCoins()
    addEnemies()
    score = 0
    finished = false
    goHome()
    game.camera.moveTo(home)
    moveScenery(true)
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

  game.onUpdate((dt) => {
    // Fell into a gap.
    if (player.pos.y < -3) lose()

    // Face the way the player is running.
    if (player.vel.x !== 0) facing = Math.sign(player.vel.x)
    const eye = player.children[0]
    if (eye) eye.pos.x = facing * 0.14
    airborne = run.grounded ? 0 : airborne + dt
    if (look) {
      const pose = airborne > AIRBORNE_SECONDS ? 'jump' : player.vel.x !== 0 ? 'run' : 'idle'
      look.play(facing < 0 ? `${pose}Left` : pose)
    }

    moveScenery()
  })

  game.onResize(() => {
    fitCamera()
    game.camera.moveTo(game.camera.pos)
    moveScenery(true)
  })
  fitCamera()
  game.camera.follow(player, { lerp: 0.12, deadzone: [1.5, 1] })
  game.camera.moveTo(home)
  moveScenery(true)
  showScore()
}

/** Adds an enemy at `x` that walks back and forth over its stretch of floor. `data.left` is whether it faces left. */
function addEnemy(
  game: iio.Game,
  floor: { readonly minX: number; readonly maxX: number; readonly y: number },
  x: number,
  speed: number,
  character: CharacterArt | null,
): void {
  const minX = floor.minX + ENEMY_SIZE[0] / 2
  const maxX = floor.maxX - ENEMY_SIZE[0] / 2
  const walks = speed > 0 && maxX - minX >= MIN_PATROL
  const look = character ? characterAnimator(character) : null
  look?.play(walks ? 'run' : 'idle')
  const patrol: iio.Behavior = {
    update(e, dt) {
      if (!walks) return
      let left = e.data.left === true
      const to = e.pos.x + (left ? -speed : speed) * dt
      e.pos.x = iio.clamp(to, minX, maxX)
      if (to !== e.pos.x) left = !left
      e.data.left = left
      look?.play(left ? 'runLeft' : 'run')
      const eye = e.children[0]
      if (eye) eye.pos.x = left ? -0.18 : 0.18
    },
  }
  game.add({
    pos: [x, floor.y + ENEMY_SIZE[1] / 2],
    collider: { box: ENEMY_SIZE },
    tags: ['enemy'],
    data: { left: false },
    behaviors: look ? [patrol, look] : [patrol],
    ...(look
      ? { anchor: feetAnchor(ENEMY_HEIGHT, ENEMY_SIZE[1]) }
      : {
          sprite: iio.rect(ENEMY_SIZE, '#b48ead', { outline: '#8f6f8a', lineWidth: 2 }),
          children: [{ pos: [0.18, 0.12] as const, sprite: iio.rect([0.12, 0.2], '#2e3440') }],
        }),
  })
}

/** Moves the scenery for the camera's position; `jump` skips drawing the move, after the camera has jumped too. */
type MoveScenery = (jump?: boolean) => void

/** Hills and clouds drawn with shapes, scrolling slower than the level. */
function addHills(game: iio.Game): MoveScenery {
  const scenery: { entity: iio.Entity; x: number; y: number; follow: number }[] = []
  function backdrop(x: number, y: number, follow: number, sprite: iio.Sprite, layer: number): void {
    scenery.push({ entity: game.add({ pos: [x, y], sprite, layer }), x, y, follow })
  }
  for (let i = 0; i < 8; i++) {
    const w = 10 + (i % 3) * 4
    backdrop(i * 12, 1, 0.6, iio.poly([[0, 0], [w / 2, w * 0.45], [w, 0]], '#2e3a4f'), -3)
  }
  for (let i = 0; i < 10; i++) {
    backdrop(i * 9 + 3, 9 + (i % 3) * 1.5, 0.85, iio.rect([2.5 + (i % 2), 0.8], '#34405a'), -4)
  }
  return (jump) => {
    const cam = game.camera.pos
    for (const s of scenery) {
      s.entity.pos.set(s.x + cam.x * s.follow, s.y + cam.y * s.follow)
      if (jump) s.entity.savePrev()
    }
  }
}

/**
 * Background pictures, farthest first. Each is as tall as the view, stays level with it, and is
 * repeated sideways far enough to cover the view wherever the camera goes.
 */
function addBackgrounds(game: iio.Game, pictures: readonly iio.Frame[]): MoveScenery {
  const layers = pictures.map((picture, i) => ({
    picture,
    follow: pictures.length > 1 ? iio.lerp(FAR_FOLLOW, NEAR_FOLLOW, i / (pictures.length - 1)) : FAR_FOLLOW,
    // The nearest is on layer -3, under everything in the level.
    entity: game.add({ layer: i - pictures.length - 2, tags: ['background'] }),
  }))
  let width = 0
  let height = 0

  /** Sizes and repeats the pictures for the view, whose limits are the camera's bounds. */
  function cover(): void {
    width = game.width
    height = game.height
    const viewW = width / UNIT + BACKGROUND_MARGIN * 2
    const h = height / UNIT + BACKGROUND_MARGIN * 2
    const bounds = game.camera.bounds
    const minX = bounds ? iio.Vec2.from(bounds.min).x : 0
    const maxX = bounds ? iio.Vec2.from(bounds.max).x : 0
    for (const { picture, follow, entity } of layers) {
      for (const copy of entity.children) copy.remove()
      const w = (h * picture.w) / picture.h
      const sprite = iio.image(picture.image, { frame: picture, size: [w + BACKGROUND_OVERLAP, h] })
      const left = minX * (1 - follow) - viewW / 2
      const count = Math.ceil(((maxX - minX) * (1 - follow) + viewW) / w)
      for (let i = 0; i < count; i++) entity.add({ pos: [left + (i + 0.5) * w, 0], sprite, layer: entity.layer })
    }
  }

  return (jump) => {
    if (game.width !== width || game.height !== height) cover()
    const cam = game.camera.pos
    for (const { entity, follow } of layers) {
      entity.pos.set(cam.x * follow, cam.y)
      if (jump) entity.savePrev()
    }
  }
}
