import { clamp, lerp, Vec2, Vec3, type Vec2Like } from './math/vec.js'
import { checkScale } from './math/scaleRange.js'

/** Everything a projection needs from the camera to place things on screen. */
export interface CameraView {
  /** World position at the centre of the screen. */
  readonly x: number
  /** See `x`. */
  readonly y: number
  /** The camera's zoom: 2 shows things twice as large. */
  readonly zoom: number
  /** Screen size in CSS pixels. */
  readonly width: number
  /** See `width`. */
  readonly height: number
}

/** What a camera can follow: anything with a world position that can be removed. An `Entity` is one. */
export interface CameraTarget {
  /** Whether it is gone; the camera stops following it. */
  readonly removed: boolean
  /** Writes its world position into `out` and returns it. */
  worldPos(out: Vec3): Vec3
}

/** Options for `Camera.follow`. */
export interface FollowOptions {
  /** Fraction of the distance to cover each update: 1 snaps, 0.1 eases. */
  readonly lerp?: number
  /** How far (world units) the target can move from the centre before the camera moves. */
  readonly deadzone?: readonly [number, number]
}

/** The area the camera's centre is kept inside, in world units. */
export interface CameraBounds {
  /** Smallest x and y the camera's position can take. */
  readonly min: Vec2Like
  /** Largest x and y the camera's position can take. */
  readonly max: Vec2Like
}

/** A camera in world space. The projection turns its position into the centre of the screen. */
export class Camera {
  /** World position the screen is centred on. Set it, or use `moveTo()` to also skip interpolation. */
  readonly pos = new Vec2()
  /** Limits for the camera's position, in world units. */
  bounds: CameraBounds | null = null
  /** Screen width in CSS pixels. `Game` keeps it in step with the canvas. */
  width = 0
  /** Screen height in CSS pixels. `Game` keeps it in step with the canvas. */
  height = 0
  private readonly prev = new Vec2()
  private prevZoom = 1
  private target: CameraTarget | null = null
  private followLerp = 1
  private deadzone: readonly [number, number] = [0, 0]
  private readonly scratch = new Vec3()
  private zoomValue = 1

  /**
   * Scale on top of the projection's: 2 shows things twice as large. Setting it throws a RangeError
   * outside `MIN_SCALE` to `MAX_SCALE` (1e-6 to 1e6). Defaults to 1.
   */
  get zoom(): number {
    return this.zoomValue
  }

  set zoom(value: number) {
    this.zoomValue = checkScale('camera zoom', value)
  }

  /**
   * Moves the camera towards the target's world position after every update, until `unfollow()` or
   * the target is removed. Defaults: `lerp` 1 (snaps), no deadzone.
   */
  follow(target: CameraTarget, options: FollowOptions = {}): this {
    this.target = target
    this.followLerp = options.lerp ?? 1
    this.deadzone = options.deadzone ?? [0, 0]
    return this
  }

  /** Stops following. The camera stays where it is. */
  unfollow(): this {
    this.target = null
    return this
  }

  /** Jumps to a position without easing. */
  moveTo(p: Vec2Like): this {
    this.pos.copy(p)
    this.clampToBounds()
    this.prev.copy(this.pos)
    return this
  }

  /**
   * Remembers where the camera is, as the position `view(alpha)` draws from. `Game` calls this
   * before each step. A game with a loop of its own calls it at the start of each tick, before
   * it moves the camera, and `update()` at the end of the same tick; without it `view(alpha)`
   * draws part-way from wherever the camera last was when this was called.
   */
  savePrev(): void {
    this.prev.copy(this.pos)
    this.prevZoom = this.zoom
  }

  /**
   * Moves the camera towards the target it follows, if any, and keeps it inside its bounds.
   * `Game` calls this after each step; a game with a loop of its own calls it at the end of each
   * tick, after its rules have moved the target.
   */
  update(): void {
    const t = this.target
    if (t) {
      if (t.removed) this.target = null
      else {
        const w = t.worldPos(this.scratch)
        this.pos.x = lerp(this.pos.x, this.towards(this.pos.x, w.x, this.deadzone[0]), this.followLerp)
        this.pos.y = lerp(this.pos.y, this.towards(this.pos.y, w.y, this.deadzone[1]), this.followLerp)
      }
    }
    this.clampToBounds()
  }

  /** The camera between the last two updates, for drawing. */
  view(alpha = 1): CameraView {
    return {
      x: lerp(this.prev.x, this.pos.x, alpha),
      y: lerp(this.prev.y, this.pos.y, alpha),
      zoom: lerp(this.prevZoom, this.zoom, alpha),
      width: this.width,
      height: this.height,
    }
  }

  private towards(current: number, target: number, deadzone: number): number {
    const d = target - current
    if (Math.abs(d) <= deadzone) return current
    return target - Math.sign(d) * deadzone
  }

  private clampToBounds(): void {
    if (!this.bounds) return
    const min = Vec2.from(this.bounds.min)
    const max = Vec2.from(this.bounds.max)
    this.pos.set(clamp(this.pos.x, min.x, max.x), clamp(this.pos.y, min.y, max.y))
  }
}
