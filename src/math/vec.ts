/** A 2D point given as a tuple or an object. Options accept either form. */
export type Vec2Like = readonly [number, number] | { readonly x: number; readonly y: number }

/** A 3D point; a 2D one has z = 0. */
export type Vec3Like =
  | readonly [number, number]
  | readonly [number, number, number]
  | { readonly x: number; readonly y: number; readonly z?: number }

/** Any object with numeric `x` and `y`, such as a `Vec2`, a `Vec3` or `input.pointer`. */
export interface XY {
  /** The x coordinate. */
  x: number
  /** The y coordinate. */
  y: number
}

/** Any object with numeric `x`, `y` and `z`, such as a `Vec3`. */
export interface XYZ extends XY {
  /** The z coordinate: height, in world space. */
  z: number
}

function isTuple(v: Vec2Like | Vec3Like): v is readonly [number, number] | readonly [number, number, number] {
  return Array.isArray(v)
}

/** The value `t` of the way from `a` to `b`: `a` at 0, `b` at 1. `t` is not clamped. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** `v` limited to the range `min` to `max`. */
export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

/** A mutable 2D vector. Methods that change it return `this` so calls chain. */
export class Vec2 implements XY {
  /** Creates a vector; both parts default to 0. */
  constructor(
    public x = 0,
    public y = 0,
  ) {}

  /** A new vector from a tuple or object. A z part is dropped. */
  static from(v: Vec2Like | Vec3Like): Vec2 {
    return isTuple(v) ? new Vec2(v[0], v[1]) : new Vec2(v.x, v.y)
  }

  /** Sets both parts. */
  set(x: number, y: number): this {
    this.x = x
    this.y = y
    return this
  }

  /** Sets this vector to `v`'s parts. */
  copy(v: Vec2Like): this {
    return isTuple(v) ? this.set(v[0], v[1]) : this.set(v.x, v.y)
  }

  /** A new vector with the same parts. */
  clone(): Vec2 {
    return new Vec2(this.x, this.y)
  }

  /** Adds `v` to this vector. */
  add(v: Vec2Like): this {
    return isTuple(v) ? this.set(this.x + v[0], this.y + v[1]) : this.set(this.x + v.x, this.y + v.y)
  }

  /** Subtracts `v` from this vector. */
  sub(v: Vec2Like): this {
    return isTuple(v) ? this.set(this.x - v[0], this.y - v[1]) : this.set(this.x - v.x, this.y - v.y)
  }

  /** Multiplies both parts by `s`. */
  scale(s: number): this {
    return this.set(this.x * s, this.y * s)
  }

  /** The vector's length. */
  length(): number {
    return Math.hypot(this.x, this.y)
  }

  /** Scales to length 1. A zero vector stays zero. */
  normalize(): this {
    const len = this.length()
    return len > 0 ? this.scale(1 / len) : this
  }

  /** The dot product with `v`. */
  dot(v: XY): number {
    return this.x * v.x + this.y * v.y
  }

  /** The distance to the point `v`. */
  distance(v: XY): number {
    return Math.hypot(this.x - v.x, this.y - v.y)
  }

  /** Turns the vector by `radians` about the origin, from +x towards +y. */
  rotate(radians: number): this {
    const c = Math.cos(radians)
    const s = Math.sin(radians)
    return this.set(this.x * c - this.y * s, this.x * s + this.y * c)
  }

  /** Moves this vector `t` of the way to `to` (0 stays, 1 arrives). */
  lerp(to: XY, t: number): this {
    return this.set(lerp(this.x, to.x, t), lerp(this.y, to.y, t))
  }

  /** Whether each part is within `epsilon` of `v`'s. */
  equals(v: XY, epsilon = 1e-9): boolean {
    return Math.abs(this.x - v.x) <= epsilon && Math.abs(this.y - v.y) <= epsilon
  }
}

/** A mutable 3D vector. In world space, x and y are the ground plane and z is height. */
export class Vec3 implements XYZ {
  /** Creates a vector; every part defaults to 0. */
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
  ) {}

  /** A new vector from a tuple or object. A missing z is 0. */
  static from(v: Vec3Like): Vec3 {
    return isTuple(v) ? new Vec3(v[0], v[1], v[2] ?? 0) : new Vec3(v.x, v.y, v.z ?? 0)
  }

  /** Sets the parts; `z` defaults to 0. */
  set(x: number, y: number, z = 0): this {
    this.x = x
    this.y = y
    this.z = z
    return this
  }

  /** Sets this vector to `v`'s parts; a missing z is 0. */
  copy(v: Vec3Like): this {
    return isTuple(v) ? this.set(v[0], v[1], v[2] ?? 0) : this.set(v.x, v.y, v.z ?? 0)
  }

  /** A new vector with the same parts. */
  clone(): Vec3 {
    return new Vec3(this.x, this.y, this.z)
  }

  /** Adds `v` to this vector. */
  add(v: XYZ): this {
    return this.set(this.x + v.x, this.y + v.y, this.z + v.z)
  }

  /** Subtracts `v` from this vector. */
  sub(v: XYZ): this {
    return this.set(this.x - v.x, this.y - v.y, this.z - v.z)
  }

  /** Multiplies every part by `s`. */
  scale(s: number): this {
    return this.set(this.x * s, this.y * s, this.z * s)
  }

  /** Moves this vector `t` of the way to `to` (0 stays, 1 arrives). */
  lerp(to: XYZ, t: number): this {
    return this.set(lerp(this.x, to.x, t), lerp(this.y, to.y, t), lerp(this.z, to.z, t))
  }

  /** Whether each part is within `epsilon` of `v`'s. */
  equals(v: XYZ, epsilon = 1e-9): boolean {
    return (
      Math.abs(this.x - v.x) <= epsilon && Math.abs(this.y - v.y) <= epsilon && Math.abs(this.z - v.z) <= epsilon
    )
  }
}
