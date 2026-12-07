// Hundreds of snowflakes drifting down, each a circle with its own size and speed. A rebuild of
// iio 1's Snow demo: world units are screen pixels here, so the flakes keep their old sizes. A
// preview has smaller flakes, and enough of them to snow on a small canvas.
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

/** Flakes on a 1920 × 1080 screen; smaller screens get fewer, so they snow as thickly. */
const COUNT_FULL_HD = 400
/** The fewest flakes a preview has, however small. */
const PREVIEW_COUNT = 60
const SIZE = 40
/** How much smaller a preview's flakes are. */
const PREVIEW_SCALE = 0.25

/** Starts Snow in `el`. */
export function start(el: HTMLElement, options: DemoOptions = {}): DemoHandle {
  const preview = options.preview === true
  const game = iio.start(el, { projection: iio.topDown({ unit: 1 }), background: 'black', label: 'Snow demo' })
  if (options.describedBy) game.canvas.setAttribute('aria-describedby', options.describedBy)
  if (preview) game.canvas.tabIndex = -1
  const random = (min: number, max: number) => min + Math.random() * (max - min)
  const scale = preview ? PREVIEW_SCALE : 1

  /** Fades the flake out slowly. When it has gone, it stays put until it falls past the bottom. */
  function fadeSlowly(flake: iio.Entity): void {
    const fade = iio.fade(random(17, 170), () => {})
    flake.data.fade = fade
    flake.addBehavior(fade)
  }

  /** Puts a flake back above the top of the screen at full strength. */
  function respawn(flake: iio.Entity, height: number): void {
    flake.pos.set(random(0, game.width), random(-height, -100 * scale))
    flake.alpha = 1
    const old = flake.data.fade as iio.Behavior | undefined
    if (old) flake.removeBehavior(old)
    fadeSlowly(flake)
  }

  const fullCount = Math.round((COUNT_FULL_HD * game.width * game.height) / (1920 * 1080))
  const count = preview ? Math.max(PREVIEW_COUNT, fullCount) : fullCount
  for (let i = 0; i < count; i++) {
    const flake = game.add({
      // Spread down the screen as well as above it, so it starts out snowing.
      pos: [random(0, game.width), random(-game.height, game.height)],
      sprite: iio.circle(random(SIZE - 15, SIZE + 15) * scale, 'white'),
      onUpdate(e, dt) {
        // Meander: nudge the sideways speed a little every update, and turn back at the sides.
        e.vel.x += random(-3.6, 3.6) * dt
        if ((e.pos.x < 0 && e.vel.x < 0) || (e.pos.x > game.width && e.vel.x > 0)) e.vel.x *= -1
        if (e.pos.y > game.height + 140 * scale) respawn(e, game.height)
      },
    })
    flake.vel.set(random(-6, 6), random(6, 18))
    fadeSlowly(flake)
  }

  /** World units are pixels with the origin at the top-left, wherever the canvas is resized to. */
  function fit(width: number, height: number): void {
    game.camera.moveTo([width / 2, height / 2])
  }
  game.onResize(fit)
  fit(game.width, game.height)

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
