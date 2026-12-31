import type { Behavior, BehaviorResult, Entity } from './entity.js'
import { easeInOut, linear, type Ease } from '../kernel/math/ease.js'
import { clamp, Vec2, Vec3, type Vec2Like } from '../kernel/math/vec.js'
import { animationDuration, frameIndexAt, frameStart, type Animation, type Frame } from '../browser/sprite.js'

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

/** Changes the entity's `spin` by `a` radians per second, every second. The turning counterpart of `acceleration`. */
export function spinAcceleration(a: number): Behavior {
  return {
    update(e, dt) {
      e.spin += a * dt
    },
  }
}

/** The behaviour `drift()` returns, with its velocity and acceleration open to change. */
export interface DriftBehavior extends Behavior {
  /** This drift's own velocity in world units per second. Change it while the game runs. */
  readonly vel: Vec2
  /** Changes `vel` by this much every second. */
  readonly acc: Vec2
}

/**
 * Moves the entity by a velocity of its own, on top of `vel` and any other drift: a conveyor belt
 * under a walking character, or wind on a falling leaf. `acc` changes that velocity over time.
 * Several `acceleration` behaviours already add up on `vel`; drifts are for motions that stay
 * separate, so one can be changed or removed without touching the others.
 */
export function drift(vel: Vec2Like, acc: Vec2Like = [0, 0]): DriftBehavior {
  const v = Vec2.from(vel)
  const a = Vec2.from(acc)
  return {
    vel: v,
    acc: a,
    update(e, dt) {
      v.x += a.x * dt
      v.y += a.y * dt
      e.pos.x += v.x * dt
      e.pos.y += v.y * dt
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

/** An axis-aligned area of the world for `bounds()`, in world units. Edges count as inside. */
export interface BoundsArea {
  /** Smallest x and y inside the area. */
  readonly min: Vec2Like
  /** Largest x and y inside the area. */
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

/** Target values for `tween()`: `x`, `y` and `z` set `pos`; `rotation` is in radians. */
export type TweenProps = Partial<Record<'x' | 'y' | 'z' | 'rotation' | 'scale' | 'alpha', number>>

function read(e: Entity, key: keyof TweenProps): number {
  if (key === 'x' || key === 'y' || key === 'z') return e.pos[key]
  return e[key]
}

function write(e: Entity, key: keyof TweenProps, v: number): void {
  if (key === 'x' || key === 'y' || key === 'z') e.pos[key] = v
  else e[key] = v
}

/**
 * Animates position, rotation, scale or alpha to the given values over `seconds`, eased with `ease`
 * (`easeInOut` by default). At the end it calls `onDone`, if given, and ends; the entity stays.
 */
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

/** Options for `bezier()`. Give exactly one of `speed` and `seconds`; `bezier()` throws otherwise. */
export interface BezierOptions {
  /** World units per second along the curve. Give this or `seconds`. */
  readonly speed?: number
  /** Seconds the whole curve takes. Give this or `speed`. */
  readonly seconds?: number
  /** How progress along the curve's length is eased. Defaults to `linear`, a steady speed. */
  readonly ease?: Ease
  /** Reads the points as offsets from where the entity starts, so one path suits many entities. */
  readonly relative?: boolean
  /** Turns the entity to face the way it is moving along the curve. */
  readonly face?: boolean
  /** Runs when the entity reaches the end. The behaviour then ends; the entity stays. */
  readonly onDone?: (entity: Entity) => void
}

/** Straight pieces a curve is measured in, to move along it at a steady speed. */
const BEZIER_SEGMENTS = 64

/** How far apart, in curve parameter, the two points `face` aims between are. */
const FACE_STEP = 1e-3

/** The point of a Bézier curve at `t` from 0 to 1, by de Casteljau's algorithm. */
function bezierPoint(points: readonly Vec2[], t: number, out: Vec2, work: Vec2[]): Vec2 {
  for (const [i, p] of points.entries()) (work[i] as Vec2).copy(p)
  for (let n = points.length - 1; n > 0; n--) {
    for (let i = 0; i < n; i++) {
      const a = work[i] as Vec2
      const b = work[i + 1] as Vec2
      a.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)
    }
  }
  return out.copy(work[0] as Vec2)
}

/**
 * Moves the entity along a Bézier curve that starts where the entity is. Give one point for a
 * straight line, two (a control point and the end) for a quadratic curve, or three (two control
 * points and the end) for a cubic one. Points are world positions on the ground plane, in the
 * parent's frame for a child, unless `relative` is set. The entity moves at a steady speed along
 * the curve's length, shaped by `ease`.
 */
export function bezier(points: readonly Vec2Like[], options: BezierOptions): Behavior {
  if (points.length < 1 || points.length > 3) {
    throw new RangeError(`iio: bezier takes 1 to 3 points after the start, got ${points.length}`)
  }
  const { speed, seconds } = options
  if ((speed === undefined) === (seconds === undefined)) throw new Error('iio: bezier needs either speed or seconds')
  if (speed !== undefined && !(speed > 0 && Number.isFinite(speed))) {
    throw new RangeError(`iio: bezier speed must be more than 0, got ${speed}`)
  }
  if (seconds !== undefined && !(seconds >= 0 && Number.isFinite(seconds))) {
    throw new RangeError(`iio: bezier seconds must be 0 or more, got ${seconds}`)
  }
  const ease = options.ease ?? linear
  const curve: Vec2[] = []
  const work: Vec2[] = []
  /** Distance along the curve at the end of each segment. */
  const lengths: number[] = []
  let total = 0
  let duration = 0
  let t = 0
  const point = new Vec2()
  const ahead = new Vec2()
  const behind = new Vec2()

  /** The curve parameter at `distance` along it. */
  const paramAt = (distance: number): number => {
    if (total <= 0) return distance > 0 ? 1 : 0
    let lo = 0
    let hi = BEZIER_SEGMENTS
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if ((lengths[mid] as number) < distance) lo = mid + 1
      else hi = mid
    }
    if (lo === 0) return 0
    const before = lengths[lo - 1] as number
    const span = (lengths[lo] as number) - before
    return (lo - 1 + (span > 0 ? (distance - before) / span : 0)) / BEZIER_SEGMENTS
  }

  return {
    init(e) {
      const start = new Vec2(e.pos.x, e.pos.y)
      curve.push(start)
      for (const p of points) {
        const v = Vec2.from(p)
        curve.push(options.relative ? v.add(start) : v)
      }
      for (let i = 0; i < curve.length; i++) work.push(new Vec2())
      const prev = start.clone()
      for (let i = 0; i <= BEZIER_SEGMENTS; i++) {
        bezierPoint(curve, i / BEZIER_SEGMENTS, point, work)
        total += Math.hypot(point.x - prev.x, point.y - prev.y)
        lengths.push(total)
        prev.copy(point)
      }
      duration = seconds ?? total / (speed as number)
    },
    update(e, dt) {
      t += dt
      const k = duration > 0 ? Math.min(1, t / duration) : 1
      const u = paramAt(ease(k) * total)
      bezierPoint(curve, u, point, work)
      e.pos.x = point.x
      e.pos.y = point.y
      if (options.face) {
        // The direction between two points a little apart on the curve, ending at 1.
        const to = Math.min(1, u + FACE_STEP)
        bezierPoint(curve, to, ahead, work)
        bezierPoint(curve, to - FACE_STEP, behind, work)
        if (ahead.x !== behind.x || ahead.y !== behind.y) e.rotation = Math.atan2(ahead.y - behind.y, ahead.x - behind.x)
      }
      if (k < 1) return
      options.onDone?.(e)
      return 'done'
    },
  }
}

/** Share of a frame's duration a backwards play starts at, so the frame shows before the one before it. */
const BACKWARDS_START = 1 - 1e-6

/** Options for `animator()` and `AnimatorBehavior.play`. */
export interface PlayOptions {
  /**
   * Times to play the animation through before stopping on its last frame (its first when playing
   * backwards) and calling `onComplete`. Defaults to forever for a looping animation, once otherwise.
   */
  readonly repeat?: number
  /** Playback rate: 2 is twice as fast, -1 plays backwards from the last frame. Defaults to 1. */
  readonly speed?: number
  /** Frame to start on. Defaults to the first, or the last when playing backwards. */
  readonly frame?: number
  /** Starts again even if this animation is already playing the same way. */
  readonly restart?: boolean
  /** Runs when the repeats are used up. */
  readonly onComplete?: (entity: Entity) => void
}

/** The behaviour `animator()` returns, for playing and stepping its named animations. */
export interface AnimatorBehavior<Name extends string = string> extends Behavior {
  /** The animation being shown, or null before the first `play`. */
  readonly current: Name | null
  /** Whether the current animation is running. False once stopped or complete. */
  readonly playing: boolean
  /** Index of the frame being shown. Set it to jump to a frame. */
  frame: number
  /** Playback rate of the current animation; negative plays backwards. */
  speed: number
  /** Shows the named animation and starts it. Playing the current one again changes nothing unless `restart` is set. */
  play(name: Name, options?: PlayOptions): this
  /** Holds the current frame. */
  stop(): this
  /** Carries on from the current frame after `stop`. */
  resume(): this
  /** Shows the next frame, wrapping to the first. */
  next(): this
  /** Shows the previous frame, wrapping to the last. */
  prev(): this
}

/**
 * Plays animations from a named set on the entity: `animator({ idle, walk, jump }, 'idle')`.
 * It sets the entity's sprite and runs its `animTime` itself (setting `animSpeed` to 0), so frames
 * can be stepped, played backwards, repeated a set number of times and followed by `onComplete`.
 */
export function animator<Name extends string>(
  animations: Readonly<Record<Name, Animation>>,
  initial?: NoInfer<Name>,
  options?: PlayOptions,
): AnimatorBehavior<Name> {
  let entity: Entity | null = null
  let current: Name | null = null
  let playing = false
  let speed = 1
  /** Seconds into the current pass, always within one pass. */
  let time = 0
  /** Passes left to play, counting the current one. */
  let left = Infinity
  let onComplete: ((entity: Entity) => void) | undefined
  /** Counts animations started, so `update` can tell when an `onComplete` started another. */
  let started = 0
  let pending: [Name, PlayOptions | undefined] | null = initial === undefined ? null : [initial, options]

  const anim = (): Animation | null => (current === null ? null : animations[current])
  const show = (): void => {
    const a = anim()
    if (!entity || !a) return
    entity.sprite = a
    entity.animSpeed = 0
    entity.animTime = time
  }
  /** Shows a frame from its start, or from just before its end when playing backwards. */
  const goTo = (index: number): void => {
    const a = anim()
    if (!a) return
    const n = a.frames.length
    const i = ((Math.trunc(index) % n) + n) % n
    time = frameStart(a, i) + (speed < 0 ? (a.frames[i] as Frame).duration * BACKWARDS_START : 0)
    show()
  }
  const complete = (): void => {
    const a = anim() as Animation
    playing = false
    goTo(speed >= 0 ? a.frames.length - 1 : 0)
    if (entity) onComplete?.(entity)
  }

  const self: AnimatorBehavior<Name> = {
    get current() {
      return current
    },
    get playing() {
      return playing
    },
    get frame() {
      const a = anim()
      return a ? frameIndexAt(a, time) : 0
    },
    set frame(index: number) {
      goTo(index)
    },
    get speed() {
      return speed
    },
    set speed(value: number) {
      speed = value
    },
    play(name, opts = {}) {
      if (!entity) {
        pending = [name, opts]
        return self
      }
      const a = animations[name]
      if (!a) throw new Error(`iio: no animation named "${name}"`)
      const nextSpeed = opts.speed ?? 1
      if (!opts.restart && name === current && playing && Math.sign(nextSpeed) === Math.sign(speed)) {
        speed = nextSpeed
        return self
      }
      started++
      current = name
      speed = nextSpeed
      left = opts.repeat ?? (a.loop ? Infinity : 1)
      onComplete = opts.onComplete
      playing = left > 0
      goTo(opts.frame ?? (speed < 0 ? a.frames.length - 1 : 0))
      if (!playing) complete()
      return self
    },
    stop() {
      playing = false
      return self
    },
    resume() {
      if (current !== null && left > 0) playing = true
      return self
    },
    next() {
      goTo(self.frame + 1)
      return self
    },
    prev() {
      goTo(self.frame - 1)
      return self
    },
    init(e) {
      entity = e
      if (pending) {
        const [name, opts] = pending
        pending = null
        self.play(name, opts)
      }
    },
    update(e, dt) {
      const a = anim()
      if (!playing || !a || entity !== e) return
      const total = animationDuration(a)
      if (total <= 0) return
      time += dt * speed
      const run = started
      // Stops once an `onComplete` plays another animation: `total` and `time` were this one's.
      while (playing && run === started && (time >= total || time < 0)) {
        left--
        if (left <= 0) complete()
        else time += time >= total ? -total : total
      }
      // An `onComplete` that played another animation has already shown its first frame, and the
      // rest of this update's time belongs to the animation that finished.
      if (playing && run === started) show()
    },
  }
  return self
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
  /** Half the road's width in world units; the car is off the road when `|pos.x|` is more. */
  readonly halfWidth: number
  /** How fast the road turns at a distance along it, in radians per world unit. */
  curveAt(distance: number): number
}

/** Options for `carHandling()`. Only `controls` is required. */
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

/** The behaviour `carHandling()` returns, with the car's speed and whether it is off the road. */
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

/** Options for `platformer()`. Only `controls` is required. */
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

/** The behaviour `platformer()` returns, with whether the character is standing. */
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
