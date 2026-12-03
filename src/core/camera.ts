import { clamp, lerp, Vec2, Vec3, type Vec2Like } from '../math/vec.js'
import type { Entity } from './entity.js'

/** Everything a projection needs from the camera to place things on screen. */
export interface CameraView {
  /** World position at the centre of the screen. */
  readonly x: number
  readonly y: number
  readonly zoom: number
  /** Screen size in CSS pixels. */
  readonly width: number
  readonly height: number
}

export interface FollowOptions {
  /** Fraction of the distance to cover each update: 1 snaps, 0.1 eases. */
  readonly lerp?: number
  /** How far (world units) the target can move from the centre before the camera moves. */
  readonly deadzone?: readonly [number, number]
}

export interface CameraBounds {
  readonly min: Vec2Like
  readonly max: Vec2Like
}

/** A camera in world space. The projection turns its position into the centre of the screen. */
export class Camera {
  readonly pos = new Vec2()
  /** Limits for the camera's position, in world units. */
  bounds: CameraBounds | null = null
  width = 0
  height = 0
  private readonly prev = new Vec2()
  private prevZoom = 1
  private target: Entity | null = null
  private followLerp = 1
  private deadzone: readonly [number, number] = [0, 0]
  private readonly scratch = new Vec3()
  private zoomValue = 1

  /** Scale on top of the projection's: 2 shows things twice as large. Must be a positive number. */
  get zoom(): number {
    return this.zoomValue
  }

  set zoom(value: number) {
    if (!(value > 0) || !Number.isFinite(value)) throw new RangeError(`iio: camera zoom must be a positive number, got ${value}`)
    this.zoomValue = value
  }

  follow(entity: Entity, options: FollowOptions = {}): this {
    this.target = entity
    this.followLerp = options.lerp ?? 1
    this.deadzone = options.deadzone ?? [0, 0]
    return this
  }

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

  /** @internal Called before each update. */
  savePrev(): void {
    this.prev.copy(this.pos)
    this.prevZoom = this.zoom
  }

  /** @internal Called after each update. */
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
