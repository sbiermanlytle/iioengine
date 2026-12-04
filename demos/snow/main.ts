// Hundreds of snowflakes drifting down, each a circle with its own size and speed. A rebuild of
// iio 1's Snow demo: world units are screen pixels here, so the flakes keep their old sizes.
import * as iio from '../../src'

/** Flakes on a 1920 × 1080 screen; smaller screens get fewer, so they snow as thickly. */
const COUNT_FULL_HD = 400
const SIZE = 40

const game = iio.start('#game', { projection: iio.topDown({ unit: 1 }), background: 'black', label: 'Snow demo' })
const random = (min: number, max: number) => min + Math.random() * (max - min)

/** Fades the flake out slowly. When it has gone, it stays put until it falls past the bottom. */
function fadeSlowly(flake: iio.Entity): void {
  const fade = iio.fade(random(17, 170), () => {})
  flake.data.fade = fade
  flake.addBehavior(fade)
}

/** Puts a flake back above the top of the screen at full strength. */
function respawn(flake: iio.Entity, height: number): void {
  flake.pos.set(random(0, game.width), random(-height, -100))
  flake.alpha = 1
  const old = flake.data.fade as iio.Behavior | undefined
  if (old) flake.removeBehavior(old)
  fadeSlowly(flake)
}

const count = Math.round((COUNT_FULL_HD * game.width * game.height) / (1920 * 1080))
for (let i = 0; i < count; i++) {
  const flake = game.add({
    // Spread down the screen as well as above it, so it starts out snowing.
    pos: [random(0, game.width), random(-game.height, game.height)],
    sprite: iio.circle(random(SIZE - 15, SIZE + 15), 'white'),
    onUpdate(e, dt) {
      // Meander: nudge the sideways speed a little every update, and turn back at the sides.
      e.vel.x += random(-3.6, 3.6) * dt
      if ((e.pos.x < 0 && e.vel.x < 0) || (e.pos.x > game.width && e.vel.x > 0)) e.vel.x *= -1
      if (e.pos.y > game.height + 140) respawn(e, game.height)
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
