/**
 * Joint options, handles, and building Box2D joint definitions from them. Anchors and axes are in
 * world coordinates at the moment the joint is made; each is turned into the frames Box2D wants on
 * either body.
 */
import type { b2BodyId, b2JointDef, b2JointId, Box2DModule } from 'box2d3-wasm'
import type { Entity } from '../entity/entity.js'
import type { XY } from '../kernel/math/vec.js'

/** A 2D point or vector in world units, as an `{ x, y }` object or an `[x, y]` tuple. */
export type VecInput = XY | readonly [number, number]

/** A spring: `hertz` is how stiff (0 is off), `damping` how quickly it settles (1 does not overshoot). */
export interface Spring {
  /** Stiffness as a frequency in hertz; 0 turns the spring off. */
  readonly hertz: number
  /** Defaults to 0.7. */
  readonly damping?: number
}

interface JointBase {
  /** Whether the two joined bodies still collide with each other. Defaults to false. */
  readonly collide?: boolean
}

/** Options for `physics.joint.revolute()`: a hinge the bodies turn about. */
export interface RevoluteOptions extends JointBase {
  /** The world point the bodies turn about. Defaults to the first entity's position. */
  readonly at?: VecInput
  /** Lowest and highest angle of the second body relative to the first, in radians from where they start. */
  readonly limits?: readonly [number, number]
  /** Turns the joint at `speed` radians per second, with at most `maxTorque`. */
  readonly motor?: { readonly speed: number; readonly maxTorque: number }
  /** Pulls the joint back towards the angle it started at. */
  readonly spring?: Spring
}

/** Options for `physics.joint.prismatic()`: a slider along one axis, with no turning between the bodies. */
export interface PrismaticOptions extends JointBase {
  /** A world point on the line the bodies slide along. Defaults to the first entity's position. */
  readonly at?: VecInput
  /** The world direction they slide in. Defaults to [1, 0]. */
  readonly axis?: VecInput
  /** Lowest and highest distance along the axis from where they start. */
  readonly limits?: readonly [number, number]
  /** Slides the joint at `speed` world units per second, with at most `maxForce`. */
  readonly motor?: { readonly speed: number; readonly maxForce: number }
  /** Pulls the joint back towards where it started along the axis. */
  readonly spring?: Spring
}

/** Options for `physics.joint.wheel()`: a wheel that turns freely on a springy suspension axis. */
export interface WheelOptions extends JointBase {
  /** The wheel's centre in the world. Defaults to the first entity's (the wheel's) position. */
  readonly at?: VecInput
  /** The suspension's world direction. Defaults to [0, 1]. */
  readonly axis?: VecInput
  /** Lowest and highest suspension travel along the axis. */
  readonly limits?: readonly [number, number]
  /** Drives the wheel at `speed` radians per second, with at most `maxTorque`. */
  readonly motor?: { readonly speed: number; readonly maxTorque: number }
  /** The suspension spring. Defaults to 4 hertz, damping 0.7. */
  readonly spring?: Spring
}

/** Options for `physics.joint.distance()`: a rod, rope or spring between two points. */
export interface DistanceOptions extends JointBase {
  /** The world point on the first body the rope or rod is tied to. Defaults to its position. */
  readonly from?: VecInput
  /** The world point on the second body. Defaults to its position. */
  readonly to?: VecInput
  /** Rest length. Defaults to the distance between `from` and `to`. */
  readonly length?: number
  /**
   * Shortest and longest it may get. Between them it goes slack (pulled only by `spring`, if
   * given): `[0, length]` is a rope. Without limits or a spring it is a rigid rod.
   */
  readonly limits?: readonly [number, number]
  /** Makes it springy instead of a rigid rod. */
  readonly spring?: Spring
}

/** Options for `physics.joint.weld()`: holds the bodies together at their current position and angle. */
export interface WeldOptions extends JointBase {
  /** The world point the bodies are welded at. Defaults to the first entity's position. */
  readonly at?: VecInput
  /** Softens the weld's hold on position; left out, it is rigid. */
  readonly linear?: Spring
  /** Softens the weld's hold on angle; left out, it is rigid. */
  readonly angular?: Spring
}

/**
 * Options for `physics.joint.motor()`: holds the second body where it is relative to the first, with
 * limited force, so it can be pushed away and comes back.
 */
export interface MotorOptions extends JointBase {
  /** The most force it uses to hold the second body where it is relative to the first. Defaults to 1000. */
  readonly maxForce?: number
  /** The most torque it uses to hold its angle. Defaults to 1000. */
  readonly maxTorque?: number
  /** How stiffly it holds them. Defaults to 5 hertz, damping 0.7. */
  readonly spring?: Spring
}

/** Which kind of joint a `Joint` is. */
export type JointKind = 'revolute' | 'prismatic' | 'wheel' | 'distance' | 'weld' | 'motor'

/**
 * A joint between two entities' bodies (or one body and the world, where an entity is null).
 * It goes when either body goes; `valid` then turns false and changes do nothing.
 */
export interface Joint {
  /** Which kind of joint this is. */
  readonly kind: JointKind
  /** The first entity, or null for the world. */
  readonly a: Entity | null
  /** The second entity, or null for the world. */
  readonly b: Entity | null
  /** Whether the joint still exists. */
  readonly valid: boolean
  /** The Box2D joint's id, for calls iio does not wrap; null once it is gone. */
  readonly id: b2JointId | null
  /** Removes the joint. Calling it again does nothing. */
  remove(): void
}

/** A hinge joint from `physics.joint.revolute()`. */
export interface RevoluteJoint extends Joint {
  readonly kind: 'revolute'
  /** The motor's speed in radians per second (with a `motor`). Setting it wakes the bodies. */
  motorSpeed: number
  /** The second body's angle relative to the first, in radians from where they started. */
  readonly angle: number
}

/** A slider joint from `physics.joint.prismatic()`. */
export interface PrismaticJoint extends Joint {
  readonly kind: 'prismatic'
  /** The motor's speed in world units per second (with a `motor`). Setting it wakes the bodies. */
  motorSpeed: number
  /** How far the bodies have slid along the axis from where they started. */
  readonly translation: number
}

/** A wheel joint from `physics.joint.wheel()`. */
export interface WheelJoint extends Joint {
  readonly kind: 'wheel'
  /** The motor's speed in radians per second (with a `motor`). Setting it wakes the bodies. */
  motorSpeed: number
}

/** A distance joint from `physics.joint.distance()`. */
export interface DistanceJoint extends Joint {
  readonly kind: 'distance'
  /** The rest length in world units. Setting it wakes the bodies. */
  length: number
}

/** A weld joint from `physics.joint.weld()`. */
export interface WeldJoint extends Joint {
  readonly kind: 'weld'
}

/** A motor joint from `physics.joint.motor()`. */
export interface MotorJoint extends Joint {
  readonly kind: 'motor'
}

/**
 * `physics.joint`: makes joints between entities with bodies, or between one and the world (`null`).
 * Each throws if both entities are null, if an entity has no body in this world, if `limits` are not
 * `[lowest, highest]`, or if Box2D cannot make the joint.
 */
export interface JointMaker {
  /** A hinge: the bodies turn about one point. */
  revolute(a: Entity | null, b: Entity | null, options?: RevoluteOptions): RevoluteJoint
  /** A slider: the bodies move apart only along an axis, without turning. */
  prismatic(a: Entity | null, b: Entity | null, options?: PrismaticOptions): PrismaticJoint
  /** A wheel on `body`: `wheel` turns freely and rides a sprung suspension along an axis. */
  wheel(wheel: Entity | null, body: Entity | null, options?: WheelOptions): WheelJoint
  /** A rod, rope or spring between a point on each body. */
  distance(a: Entity | null, b: Entity | null, options?: DistanceOptions): DistanceJoint
  /** Holds the bodies together as they are now, rigidly or softly. */
  weld(a: Entity | null, b: Entity | null, options?: WeldOptions): WeldJoint
  /** Holds `b` where it is now relative to `a`, with limited force and torque. */
  motor(a: Entity | null, b: Entity | null, options?: MotorOptions): MotorJoint
}

export function xy(v: VecInput): [number, number] {
  return Array.isArray(v) ? [(v as readonly number[])[0]!, (v as readonly number[])[1]!] : [(v as XY).x, (v as XY).y]
}

/** A body as a joint end: its id, and where it is now. */
export interface JointEnd {
  readonly id: b2BodyId
  readonly x: number
  readonly y: number
  readonly angle: number
}

/**
 * Sets a joint definition's bodies and frames. Each frame sits at a world point, turned to
 * `frameAngle` in the world, expressed on its own body.
 */
export function setFrames(
  m: Box2DModule,
  base: b2JointDef,
  a: JointEnd,
  b: JointEnd,
  pointA: readonly [number, number],
  pointB: readonly [number, number],
  frameAngle: number,
  collide: boolean,
): void {
  base.bodyIdA = a.id
  base.bodyIdB = b.id
  const frameA = frame(m, a, pointA, frameAngle)
  const frameB = frame(m, b, pointB, frameAngle)
  base.localFrameA = frameA
  base.localFrameB = frameB
  frameA.delete()
  frameB.delete()
  base.collideConnected = collide
}

function frame(m: Box2DModule, end: JointEnd, [wx, wy]: readonly [number, number], angle: number) {
  // The world point and direction in the body's own coordinates.
  const c = Math.cos(-end.angle)
  const s = Math.sin(-end.angle)
  const dx = wx - end.x
  const dy = wy - end.y
  const t = new m.b2Transform()
  const p = new m.b2Vec2(dx * c - dy * s, dx * s + dy * c)
  const q = new m.b2Rot()
  q.c = Math.cos(angle - end.angle)
  q.s = Math.sin(angle - end.angle)
  t.p = p
  t.q = q
  p.delete()
  q.delete()
  return t
}

export function axisAngle(axis: VecInput | undefined, fallback: readonly [number, number]): number {
  const [x, y] = axis === undefined ? fallback : xy(axis)
  if (!(Number.isFinite(x) && Number.isFinite(y)) || (x === 0 && y === 0)) {
    throw new RangeError('iio box2d: a joint axis must be a non-zero direction')
  }
  return Math.atan2(y, x)
}

export function checkLimits(limits: readonly [number, number] | undefined): void {
  if (limits && !(limits[0] <= limits[1])) throw new RangeError('iio box2d: joint limits must be [lowest, highest]')
}
