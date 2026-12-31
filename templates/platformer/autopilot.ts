import type * as iio from 'iioengine'
import type { Level } from './level.js'
import type { PlatformerSettings } from './manifest.js'

/** Seconds the pilot can hold jump for, longest first. */
const HOLDS = [0.45, 0.3, 0.2, 0.1] as const
/** Seconds the pilot lets go for after a jump, since only a new press jumps. */
const RELEASE_SECONDS = 0.1
/** How far ahead in world units the pilot jumps over an enemy. */
const ENEMY_AHEAD = 2
/** The fixed step a jump is tried out with, and the longest it is followed, in seconds. */
const TRIAL_STEP = 1 / 60
const TRIAL_SECONDS = 4
/** Fastest fall in world units per second, the `platformer` behaviour's default. */
const MAX_FALL = 20

/**
 * The preview's pilot, for running right: whether to hold jump. It looks for a jump at the last
 * moment before a gap or a wall, or a little before an enemy, and picks how long to hold it by
 * trying each length out on the level and taking the highest, then furthest, landing.
 */
export function autopilot(
  game: iio.Game,
  level: Level,
  settings: PlatformerSettings,
  player: iio.Entity,
  size: readonly [number, number],
): () => boolean {
  const { speed, gravity } = settings
  const jumpSpeed = Math.sqrt(2 * gravity * settings.jump)
  const halfW = size[0] / 2
  const halfH = size[1] / 2

  /** Whether the player would overlap something solid at (x, y). */
  const blocked = (x: number, y: number): boolean => {
    const bottom = level.height - 1 - Math.floor(y - halfH)
    for (let row = level.height - 1 - Math.floor(y + halfH); row <= bottom; row++) {
      for (let col = Math.floor(x - halfW); col <= Math.floor(x + halfW); col++) if (level.solid(col, row)) return true
    }
    return false
  }

  /** Where the player comes down running right with jump held for `hold` seconds (0: no jump), or null in a gap. */
  const landing = (hold: number): { x: number; y: number } | null => {
    let { x, y } = player.pos
    let vy = hold > 0 ? jumpSpeed : 0
    let held = hold > 0
    // Lifted off the floor it stands on, which would otherwise count as a landing.
    y += 0.01
    for (let t = 0; t < TRIAL_SECONDS; t += TRIAL_STEP) {
      if (held && t >= hold) {
        if (vy > 0) vy /= 2
        held = false
      }
      vy = Math.max(vy - gravity * TRIAL_STEP, -MAX_FALL)
      if (!blocked(x + speed * TRIAL_STEP, y)) x += speed * TRIAL_STEP
      if (!blocked(x, y + vy * TRIAL_STEP)) y += vy * TRIAL_STEP
      else if (vy > 0) vy = 0
      // Walking on to the edge is not a landing; it still has to come off it.
      else if (hold > 0 || y < player.pos.y - 0.5) return { x, y }
      else vy = 0
      if (y < 0) return null
    }
    return { x, y }
  }

  let holdUntil = -1
  return () => {
    const now = game.scene.time
    if (now < holdUntil) return true
    if (now < holdUntil + RELEASE_SECONDS) return false
    const { x, y } = player.pos
    // The row the player's feet are in, counted from the top as the level is.
    const row = level.height - 1 - Math.floor(y - halfH + 0.05)
    // A press in the air does nothing, and holding it would miss the next one.
    const grounded =
      Math.abs(player.vel.y) < 0.01 && (level.solid(Math.floor(x - 0.3), row + 1) || level.solid(Math.floor(x + 0.3), row + 1))
    if (!grounded) return false
    const wall = level.solid(Math.floor(x + 0.8), row)
    const ledge = !level.solid(Math.floor(x + 0.6), row + 1)
    const enemy = game.find('enemy').some((e) => e.pos.x > x && e.pos.x < x + ENEMY_AHEAD && Math.abs(e.pos.y - y) < 1)
    if (!wall && !ledge && !enemy) return false

    // Walking off is a choice only at a ledge. With no safe landing it jumps as far as it can.
    let best = ledge && !enemy ? landing(0) : null
    let hold: number = best ? 0 : HOLDS[0]
    for (const h of HOLDS) {
      const at = landing(h)
      if (!at || (best && (at.y < best.y - 0.1 || (at.y < best.y + 0.1 && at.x <= best.x)))) continue
      best = at
      hold = h
    }
    if (hold === 0) return false
    holdUntil = now + hold
    return true
  }
}
