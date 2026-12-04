import type { Behavior, Entity } from './core/entity.js'
import { easeInOut, type Ease } from './math/ease.js'
import { clamp, Vec2, Vec3, type Vec2Like } from './math/vec.js'

/** Sets the entity's velocity, in world units per second. */
export function velocity(v: Vec2Like): Behavior {
  return {
    init(e) {
      e.vel.copy(v)
    },
  }
}

/** Changes velocity by `a` world units per second, every second. */
export function acceleration(a: Vec2Like): Behavior {
  const acc = Vec2.from(a)
  return {
    update(e, dt) {
      e.vel.x += acc.x * dt
      e.vel.y += acc.y * dt
    },
  }
}

/** Turns the entity at a steady rate, in radians per second. */
export function spin(radiansPerSecond: number): Behavior {
  return {
    init(e) {
      e.spin = radiansPerSecond
    },
  }
}

/** Fades from the current alpha to 0 over `seconds`, then removes the entity. */
export function fade(seconds: number): Behavior {
  let start = 1
  let t = 0
  return {
    init(e) {
      start = e.alpha
    },
    update(e, dt) {
      t += dt
      e.alpha = Math.max(0, start * (1 - t / seconds))
      return t >= seconds ? 'remove' : undefined
    },
  }
}

/** Shrinks from the current scale to 0 over `seconds`, then removes the entity. */
export function shrink(seconds: number): Behavior {
  let start = 1
  let t = 0
  return {
    init(e) {
      start = e.scale
    },
    update(e, dt) {
      t += dt
      e.scale = Math.max(0, start * (1 - t / seconds))
      return t >= seconds ? 'remove' : undefined
    },
  }
}

export interface BoundsArea {
  readonly min: Vec2Like
  readonly max: Vec2Like
}

/**
 * Watches for the entity leaving an area of the world. Without `onExit` it is removed;
 * with it, `onExit` decides (wrap it around, bounce it, end the game).
 */
export function bounds(area: BoundsArea, onExit?: (entity: Entity) => void): Behavior {
  const min = Vec2.from(area.min)
  const max = Vec2.from(area.max)
  const scratch = new Vec3()
  return {
    update(e) {
      const p = e.worldPos(scratch)
      if (p.x >= min.x && p.x <= max.x && p.y >= min.y && p.y <= max.y) return
      if (!onExit) return 'remove'
      onExit(e)
    },
  }
}

export type TweenProps = Partial<Record<'x' | 'y' | 'z' | 'rotation' | 'scale' | 'alpha', number>>

function read(e: Entity, key: keyof TweenProps): number {
  if (key === 'x' || key === 'y' || key === 'z') return e.pos[key]
  return e[key]
}

function write(e: Entity, key: keyof TweenProps, v: number): void {
  if (key === 'x' || key === 'y' || key === 'z') e.pos[key] = v
  else e[key] = v
}

/** Animates position, rotation, scale or alpha to the given values over `seconds`. */
export function tween(to: TweenProps, seconds: number, ease: Ease = easeInOut, onDone?: (entity: Entity) => void): Behavior {
  const keys = Object.keys(to) as (keyof TweenProps)[]
  const from: TweenProps = {}
  let t = 0
  return {
    init(e) {
      for (const k of keys) from[k] = read(e, k)
    },
    update(e, dt) {
      t += dt
      const k = seconds > 0 ? Math.min(1, t / seconds) : 1
      const p = ease(k)
      for (const key of keys) {
        const a = from[key] as number
        write(e, key, a + ((to[key] as number) - a) * p)
      }
      if (k < 1) return
      onDone?.(e)
      return 'done'
    },
  }
}

/** What a platformer character is asked to do this update. */
export interface PlatformerControls {
  /** From -1 (full left) to 1 (full right). */
  readonly move: number
  /** Whether the jump button is held. Pressing it jumps; letting go early cuts the jump short. */
  readonly jump: boolean
}

export interface PlatformerOptions {
  /** Read once per update. */
  readonly controls: () => PlatformerControls
  /** Running speed in world units per second. Defaults to 6. */
  readonly speed?: number
  /** Height of a full jump in world units. Defaults to 3. */
  readonly jump?: number
  /** Downward acceleration in world units per second². Pass the side-scroller projection's `gravity`. Defaults to 30. */
  readonly gravity?: number
  /** Fastest fall in world units per second. Defaults to 20. */
  readonly maxFall?: number
  /** Seconds after running off a ledge during which a jump still works. Defaults to 0.1. */
  readonly coyoteTime?: number
  /** Seconds a jump pressed just before landing is remembered. 0 turns this off. Defaults to 0.1. */
  readonly jumpBuffer?: number
  /** Steepest surface it can stand on, in radians from flat. Match the collide rule's `ground.maxSlope`. Defaults to π/4 (45°). */
  readonly maxSlope?: number
}

export interface PlatformerBehavior extends Behavior {
  /** Whether the entity was standing on something at its last update. */
  readonly grounded: boolean
}

/**
 * Running, jumping and falling for a side-scroller, where y goes up. The entity needs a collider
 * and a `block` collision rule against the ground with y as up:
 * `game.collide('player', 'solid', undefined, { response: 'block', ground: { up: [0, 1] } })`.
 * It counts as standing when one of those collisions pushed it out of a surface no steeper than
 * `maxSlope` (see `Entity.contacts`); with `ground` set, steeper surfaces push it sideways, so it
 * slides down them instead of running up them.
 */
export function platformer(options: PlatformerOptions): PlatformerBehavior {
  const speed = options.speed ?? 6
  const gravity = options.gravity ?? 30
  const maxFall = options.maxFall ?? 20
  const coyoteTime = options.coyoteTime ?? 0.1
  const jumpBuffer = options.jumpBuffer ?? 0.1
  const jumpSpeed = Math.sqrt(2 * gravity * (options.jump ?? 3))
  const minUp = Math.cos(options.maxSlope ?? Math.PI / 4)
  let grounded = false
  let sinceGround = Infinity
  let buffered = 0
  let held = false
  let rising = false
  return {
    get grounded() {
      return grounded
    },
    update(e, dt) {
      const c = options.controls()
      // Standing: last update's collisions pushed it out of a surface facing up, no steeper than
      // maxSlope. Running into a steeper wall pushes it sideways, so that does not count.
      grounded = e.contacts.some((n) => n.y >= minUp)
      sinceGround = grounded ? 0 : sinceGround + dt

      const pressed = c.jump && !held
      buffered = pressed ? jumpBuffer : Math.max(0, buffered - dt)
      held = c.jump
      if ((pressed || buffered > 0) && sinceGround <= coyoteTime) {
        e.vel.y = jumpSpeed
        buffered = 0
        sinceGround = Infinity
        grounded = false
        rising = true
      }
      // Letting go while still going up halves what is left of the jump.
      if (rising && e.vel.y <= 0) rising = false
      if (rising && !c.jump) {
        e.vel.y *= 0.5
        rising = false
      }

      e.vel.x = clamp(c.move, -1, 1) * speed
      e.vel.y = Math.max(e.vel.y - gravity * dt, -maxFall)
    },
  }
}
