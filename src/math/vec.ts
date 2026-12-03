/** A 2D point given as a tuple or an object. Options accept either form. */
export type Vec2Like = readonly [number, number] | { readonly x: number; readonly y: number }

/** A 3D point; a 2D one has z = 0. */
export type Vec3Like =
  | readonly [number, number]
  | readonly [number, number, number]
  | { readonly x: number; readonly y: number; readonly z?: number }

export interface XY {
  x: number
  y: number
}

export interface XYZ extends XY {
  z: number
}

function isTuple(v: Vec2Like | Vec3Like): v is readonly [number, number] | readonly [number, number, number] {
  return Array.isArray(v)
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v
}

/** A mutable 2D vector. Methods that change it return `this` so calls chain. */
export class Vec2 implements XY {
  constructor(
    public x = 0,
    public y = 0,
  ) {}

  static from(v: Vec2Like | Vec3Like): Vec2 {
    return isTuple(v) ? new Vec2(v[0], v[1]) : new Vec2(v.x, v.y)
  }

  set(x: number, y: number): this {
    this.x = x
    this.y = y
    return this
  }

  copy(v: Vec2Like): this {
    return isTuple(v) ? this.set(v[0], v[1]) : this.set(v.x, v.y)
  }

  clone(): Vec2 {
    return new Vec2(this.x, this.y)
  }

  add(v: Vec2Like): this {
    return isTuple(v) ? this.set(this.x + v[0], this.y + v[1]) : this.set(this.x + v.x, this.y + v.y)
  }

  sub(v: Vec2Like): this {
    return isTuple(v) ? this.set(this.x - v[0], this.y - v[1]) : this.set(this.x - v.x, this.y - v.y)
  }

  scale(s: number): this {
    return this.set(this.x * s, this.y * s)
  }

  length(): number {
    return Math.hypot(this.x, this.y)
  }

  /** Scales to length 1. A zero vector stays zero. */
  normalize(): this {
    const len = this.length()
    return len > 0 ? this.scale(1 / len) : this
  }

  dot(v: XY): number {
    return this.x * v.x + this.y * v.y
  }

  distance(v: XY): number {
    return Math.hypot(this.x - v.x, this.y - v.y)
  }

  rotate(radians: number): this {
    const c = Math.cos(radians)
    const s = Math.sin(radians)
    return this.set(this.x * c - this.y * s, this.x * s + this.y * c)
  }

  lerp(to: XY, t: number): this {
    return this.set(lerp(this.x, to.x, t), lerp(this.y, to.y, t))
  }

  equals(v: XY, epsilon = 1e-9): boolean {
    return Math.abs(this.x - v.x) <= epsilon && Math.abs(this.y - v.y) <= epsilon
  }
}

/** A mutable 3D vector. In world space, x and y are the ground plane and z is height. */
export class Vec3 implements XYZ {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
  ) {}

  static from(v: Vec3Like): Vec3 {
    return isTuple(v) ? new Vec3(v[0], v[1], v[2] ?? 0) : new Vec3(v.x, v.y, v.z ?? 0)
  }

  set(x: number, y: number, z = 0): this {
    this.x = x
    this.y = y
    this.z = z
    return this
  }

  copy(v: Vec3Like): this {
    return isTuple(v) ? this.set(v[0], v[1], v[2] ?? 0) : this.set(v.x, v.y, v.z ?? 0)
  }

  clone(): Vec3 {
    return new Vec3(this.x, this.y, this.z)
  }

  add(v: XYZ): this {
    return this.set(this.x + v.x, this.y + v.y, this.z + v.z)
  }

  sub(v: XYZ): this {
    return this.set(this.x - v.x, this.y - v.y, this.z - v.z)
  }

  scale(s: number): this {
    return this.set(this.x * s, this.y * s, this.z * s)
  }

  lerp(to: XYZ, t: number): this {
    return this.set(lerp(this.x, to.x, t), lerp(this.y, to.y, t), lerp(this.z, to.z, t))
  }

  equals(v: XYZ, epsilon = 1e-9): boolean {
    return (
      Math.abs(this.x - v.x) <= epsilon && Math.abs(this.y - v.y) <= epsilon && Math.abs(this.z - v.z) <= epsilon
    )
  }
}
