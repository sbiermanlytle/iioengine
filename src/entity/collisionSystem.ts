import type { Entity } from './entity.js'
import { Vec2, Vec3, type Vec2Like } from '../kernel/math/vec.js'
import { boundsOf, overlap, resolveCollider, samePlace, type Shape2D } from '../kernel/collision/collider.js'
import { SpatialHash } from '../kernel/collision/spatialHash.js'

/**
 * `none` only calls the handler. `block` also pushes the first entity out of the second and stops
 * its velocity into the surface; the second entity does not move.
 */
export type CollisionResponse = 'none' | 'block'

/** Which way is up for a `block` rule, and how steep a surface can be and still be ground. */
export interface GroundOptions {
  /** The world direction of up: [0, 1] in the side-scroller. Need not be unit length. */
  readonly up: Vec2Like
  /** Steepest ground, in radians from flat. Defaults to π/4 (45°). */
  readonly maxSlope?: number
}

/** Options for a collision rule (`game.collide`). */
export interface CollideOptions {
  /** What happens beyond calling the handler. Defaults to `none`. */
  readonly response?: CollisionResponse
  /**
   * With `block`, makes surfaces steeper than `maxSlope` that face upward act as walls: they push
   * the first entity straight out sideways, never up, so running into one does not climb it.
   * Surfaces within 30° of flat always push straight out, whatever `maxSlope` is, so a near-flat
   * surface cannot throw an entity far sideways. Contacts still record the surface's own normal.
   */
  readonly ground?: GroundOptions
}

/** Called with the entity tagged with the rule's first tag and the one tagged with its second. */
export type CollideHandler = (a: Entity, b: Entity) => void

interface Rule {
  readonly a: string
  readonly b: string
  readonly fn: CollideHandler | undefined
  readonly response: CollisionResponse
  /** Unit up, and the cosine of the steepest ground slope; null without `ground`. */
  readonly ground: { readonly x: number; readonly y: number; readonly minCos: number } | null
}

/** One rule's work in one update. */
interface Pass {
  readonly rule: Rule
  /** Entities to check as the rule's first side, in order. Entries before `next` are done. */
  readonly queue: Entity[]
  /** Entities in the queue not checked yet, so none is queued twice at once. */
  readonly pending: Set<Entity>
  /** Pairs already handled, so each meets once per rule per update. */
  readonly handled: Set<string>
}

/**
 * Checks the collision rules declared with `collide()` once per update. When a response or handler
 * moves either entity of a pair, that entity is filed at its new place and everything that may now
 * meet it there is checked again, so overlaps it makes are found in the same update. Moves of other
 * entities (a handler moving a third entity, or a parent and so its children) are seen next update.
 */
export class CollisionSystem {
  private readonly rules = new Set<Rule>()
  /** Entities every rule skips, with how many callers asked for each. */
  private readonly ignored = new Map<Entity, number>()
  private readonly hash: SpatialHash<Entity>
  private readonly scratch = new Vec3()

  /**
   * Creates a system with no rules. `cellSize` is the spatial grid's cell size in world units; throws
   * if it is not a positive number.
   */
  constructor(cellSize = 4) {
    this.hash = new SpatialHash<Entity>(cellSize)
  }

  /**
   * Adds a rule: each update, every entity tagged `a` that overlaps one tagged `b` (both with colliders,
   * not removed or ignored) meets it once, with `block` pushing first and then `fn(a, b)` called. Rules
   * run in the order added. Throws if `options.ground` has a zero `up` or a `maxSlope` outside 0 to
   * below π/2. Returns a function that removes the rule.
   */
  add(a: string, b: string, fn?: CollideHandler, options: CollideOptions = {}): () => void {
    const rule: Rule = { a, b, fn, response: options.response ?? 'none', ground: groundOf(options.ground) }
    this.rules.add(rule)
    return () => this.rules.delete(rule)
  }

  /**
   * Makes every rule skip `entity`, on either side, until the returned function is called. Calls
   * count: an entity two callers ignore stays ignored until both have called theirs. Calling a
   * returned function again does nothing. Ignored entities keep their contacts cleared each update
   * and their colliders for clicking.
   */
  ignore(entity: Entity): () => void {
    this.ignored.set(entity, (this.ignored.get(entity) ?? 0) + 1)
    let done = false
    return () => {
      if (done) return
      done = true
      const n = (this.ignored.get(entity) ?? 0) - 1
      if (n > 0) this.ignored.set(entity, n)
      else this.ignored.delete(entity)
    }
  }

  /** Whether `ignore()` has taken `entity` out of every rule. */
  isIgnored(entity: Entity): boolean {
    return this.ignored.has(entity)
  }

  /** Whether some rule names one of the entity's tags, on either side, ignored or not. */
  matches(entity: Entity): boolean {
    for (const rule of this.rules) if (entity.has(rule.a) || entity.has(rule.b)) return true
    return false
  }

  /**
   * Clears every entity's `contacts`, then runs every rule over `entities`. `Scene.step` calls this once
   * per update; pass every entity, children included.
   */
  run(entities: readonly Entity[]): void {
    for (const e of entities) e.contacts.length = 0
    if (this.rules.size === 0) return
    this.hash.clear()
    const colliding: Entity[] = []
    for (const e of entities) {
      if (!this.active(e)) continue
      colliding.push(e)
      this.hash.insert(e, boundsOf(this.shapeOf(e)))
    }
    for (const rule of this.rules) {
      const queue = colliding.filter((e) => e.has(rule.a))
      const pass: Pass = { rule, queue, pending: new Set(queue), handled: new Set() }
      for (let next = 0; next < queue.length; next++) {
        const e = queue[next]!
        pass.pending.delete(e)
        // An earlier handler may have removed the entity, cleared its collider or untagged it.
        if (this.active(e) && e.has(rule.a)) this.check(pass, e)
      }
    }
  }

  /** Runs the pass's rule for `e` against every entity it overlaps, until either side moves. */
  private check(pass: Pass, e: Entity): void {
    const { rule } = pass
    const at = this.shapeOf(e)
    for (const other of this.hash.query(boundsOf(at))) {
      if (other === e || !this.active(other) || !other.has(rule.b)) continue
      // With the same tag on both sides each pair is found from both ends, so the key ignores order.
      const key = rule.a === rule.b && other.id < e.id ? `${other.id}:${e.id}` : `${e.id}:${other.id}`
      if (pass.handled.has(key)) continue
      // Both from current positions: an earlier handler may have moved either one.
      const otherWas = this.shapeOf(other)
      const push = overlap(this.shapeOf(e), otherWas)
      if (!push) continue
      pass.handled.add(key)
      if (rule.response === 'block') this.block(e, push.x, push.y, rule.ground)
      rule.fn?.(e, other)
      if (this.active(other)) this.refileIfMoved(pass, other, otherWas)
      if (!this.active(e)) return
      // A move is filed even when the handler also untagged `e`, since later rules use the same hash.
      // Untagged, the rest of its pairs no longer apply; moved, it is queued to check again.
      if (this.refileIfMoved(pass, e, at) || !e.has(rule.a)) return
    }
  }

  /**
   * If `x` is no longer where `was` says (moved, resized, or turned if its collider turns), files it at its new place and queues whatever may meet it
   * there: `x` itself as the first side, and first-side entities near it if it is a second side.
   * Old hash entries stay, which is harmless: every overlap test uses current positions.
   */
  private refileIfMoved(pass: Pass, x: Entity, was: Shape2D): boolean {
    const now = this.shapeOf(x)
    if (samePlace(now, was)) return false
    const bounds = boundsOf(now)
    this.hash.insert(x, bounds)
    if (x.has(pass.rule.a)) this.enqueue(pass, x)
    if (x.has(pass.rule.b)) {
      for (const near of this.hash.query(bounds)) if (near !== x && near.has(pass.rule.a)) this.enqueue(pass, near)
    }
    return true
  }

  private enqueue(pass: Pass, e: Entity): void {
    if (pass.pending.has(e)) return
    pass.pending.add(e)
    pass.queue.push(e)
  }

  private active(e: Entity): boolean {
    return !e.removed && e.collider !== null && !this.ignored.has(e)
  }

  /** Moves `e` out by the push and removes the part of its velocity that points into the contact. */
  private block(e: Entity, px: number, py: number, ground: Rule['ground']): void {
    const len = Math.hypot(px, py)
    if (len === 0) return
    let nx = px / len
    let ny = py / len
    e.contacts.push(new Vec2(nx, ny))
    if (ground) {
      // A steep surface facing up is a wall: push along its sideways part only, far enough to clear
      // the same depth, and stop only the velocity going into it sideways. That push is the depth
      // divided by the sideways part, so surfaces nearer flat than WALL_MIN_SIDE allows keep the
      // straight-out push rather than being thrown far sideways.
      const along = nx * ground.x + ny * ground.y
      const sx = nx - along * ground.x
      const sy = ny - along * ground.y
      const side = Math.hypot(sx, sy)
      if (along > 0 && along < ground.minCos && side >= WALL_MIN_SIDE) {
        const scale = len / side
        px = (sx / side) * scale
        py = (sy / side) * scale
        nx = sx / side
        ny = sy / side
      }
    }
    e.pos.x += px
    e.pos.y += py
    const into = e.vel.x * nx + e.vel.y * ny
    if (into < 0) {
      e.vel.x -= into * nx
      e.vel.y -= into * ny
    }
  }

  /** Only for active entities, which have a collider. */
  private shapeOf(e: Entity): Shape2D {
    return resolveCollider(e.collider as NonNullable<Entity['collider']>, e.worldPos(this.scratch), e.rotation)
  }
}

/**
 * Sideways part of a surface normal below which `ground` does not treat the surface as a wall:
 * sin 30°, so a wall push is at most twice the overlap.
 */
const WALL_MIN_SIDE = 0.5

function groundOf(g: GroundOptions | undefined): Rule['ground'] {
  if (!g) return null
  const up = Vec2.from(g.up)
  const len = up.length()
  if (!(len > 0) || !Number.isFinite(len)) throw new RangeError('iio: ground.up must be a non-zero direction')
  const maxSlope = g.maxSlope ?? Math.PI / 4
  if (!(maxSlope >= 0 && maxSlope < Math.PI / 2)) throw new RangeError(`iio: ground.maxSlope must be from 0 to below π/2, got ${maxSlope}`)
  return { x: up.x / len, y: up.y / len, minCos: Math.cos(maxSlope) }
}
