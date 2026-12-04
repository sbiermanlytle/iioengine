import type { Behavior, BehaviorResult, Entity } from './core/entity.js'
import { easeInOut, type Ease } from './math/ease.js'
import { Vec2, Vec3, type Vec2Like } from './math/vec.js'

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

/** Ends a fade or shrink: removes the entity, or hands it to `onDone` and ends only the behaviour. */
function finish(e: Entity, onDone: ((entity: Entity) => void) | undefined): BehaviorResult {
  if (!onDone) return 'remove'
  onDone(e)
  return 'done'
}

/**
 * Fades from the current alpha to 0 over `seconds`. Then, without `onDone`, it removes the entity;
 * with it, `onDone` decides (bring it back somewhere else, say) and the entity stays.
 */
export function fade(seconds: number, onDone?: (entity: Entity) => void): Behavior {
  let start = 1
  let t = 0
  return {
    init(e) {
      start = e.alpha
    },
    update(e, dt) {
      t += dt
      e.alpha = Math.max(0, start * (1 - t / seconds))
      return t >= seconds ? finish(e, onDone) : undefined
    },
  }
}

/**
 * Shrinks from the current scale to 0 over `seconds`. Then, without `onDone`, it removes the entity;
 * with it, `onDone` decides and the entity stays.
 */
export function shrink(seconds: number, onDone?: (entity: Entity) => void): Behavior {
  let start = 1
  let t = 0
  return {
    init(e) {
      start = e.scale
    },
    update(e, dt) {
      t += dt
      e.scale = Math.max(0, start * (1 - t / seconds))
      return t >= seconds ? finish(e, onDone) : undefined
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
