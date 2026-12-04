import type { Behavior, BehaviorResult, Entity } from './core/entity.js'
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

/** What a car is asked to do this update. */
export interface CarControls {
  /** From 0 to 1. */
  readonly throttle: number
  /** From 0 to 1. */
  readonly brake: number
  /** From -1 (full left) to 1 (full right). */
  readonly steer: number
}

/** The parts of a road `carHandling` reads: bends push the car outwards, and grass slows it. */
export interface CarRoad {
  readonly halfWidth: number
  curveAt(distance: number): number
}

export interface CarHandlingOptions {
  /** Read once per update. */
  readonly controls: () => CarControls
  /** The road the car is on, for bends and the edge of the road. Pass the `road` projection. */
  readonly road?: CarRoad
  /** Top speed in world units per second. Defaults to 60. */
  readonly maxSpeed?: number
  /** Speed gained per second at full throttle. Defaults to 20. */
  readonly accel?: number
  /** Speed lost per second at full brake. Defaults to 45. */
  readonly braking?: number
  /** Speed lost per second when coasting. Defaults to 6. */
  readonly drag?: number
  /** Sideways speed at full steer and top speed, in world units per second. Defaults to 12. */
  readonly steering?: number
  /**
   * How well the car holds a bend. A bend pushes the car outwards at curve × speed² / grip world
   * units per second, so higher slides out less. Defaults to 6.
   */
  readonly grip?: number
  /** Top speed off the road, as a share of `maxSpeed`. Defaults to 0.4. */
  readonly offRoad?: number
}

export interface CarHandlingBehavior extends Behavior {
  /** Forward speed in world units per second. */
  readonly speed: number
  /** Whether the car's middle is past the edge of the road. */
  readonly offRoad: boolean
  /** Brings the car to a standstill, for a restart or a respawn. Its next update starts from zero speed. */
  stop(): void
}

function checkGrip(grip: number): number {
  if (!(grip > 0 && Number.isFinite(grip))) throw new RangeError(`iio: grip must be more than 0, got ${grip}`)
  return grip
}

/**
 * Drives a car along a `road`: x is across the road and y along it. Speed builds with throttle and
 * falls with brake and drag; steering moves the car across the road faster the faster it goes; a bend
 * pushes it towards the outside; off the road its top speed drops. A `block` collision that stops the
 * car (another car ahead, say) takes its speed away too.
 */
export function carHandling(options: CarHandlingOptions): CarHandlingBehavior {
  const maxSpeed = options.maxSpeed ?? 60
  const accel = options.accel ?? 20
  const braking = options.braking ?? 45
  const drag = options.drag ?? 6
  const steering = options.steering ?? 12
  const grip = checkGrip(options.grip ?? 6)
  const offRoadShare = options.offRoad ?? 0.4
  let speed = 0
  let lastVy = 0
  let offRoad = false
  return {
    get speed() {
      return speed
    },
    get offRoad() {
      return offRoad
    },
    stop() {
      speed = 0
      lastVy = 0
    },
    update(e, dt) {
      // Something blocked the car since its last update.
      if (e.vel.y < lastVy - 1e-9) speed = Math.max(0, e.vel.y)
      const c = options.controls()
      const throttle = clamp(c.throttle, 0, 1)
      const brake = clamp(c.brake, 0, 1)
      speed += (throttle * accel - brake * braking - (throttle > 0 ? 0 : drag)) * dt
      offRoad = options.road ? Math.abs(e.pos.x) > options.road.halfWidth : false
      const top = offRoad ? maxSpeed * offRoadShare : maxSpeed
      // Over the top speed (just left the road): slow down hard, but not instantly.
      speed = speed > top ? Math.max(top, speed - braking * dt) : Math.max(0, speed)

      const share = speed / maxSpeed
      const outward = options.road ? (options.road.curveAt(e.pos.y) * speed * speed) / grip : 0
      e.vel.x = clamp(c.steer, -1, 1) * steering * Math.min(1, share * 1.5) - outward
      e.vel.y = speed
      lastVy = speed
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
