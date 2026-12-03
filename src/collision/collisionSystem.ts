import type { Entity } from '../core/entity.js'
import { Vec3 } from '../math/vec.js'
import { boundsOf, overlap, resolveCollider, type Shape2D } from './collider.js'
import { SpatialHash } from './spatialHash.js'

/**
 * `none` only calls the handler. `block` also pushes the first entity out of the second and stops
 * its velocity into the surface; the second entity does not move.
 */
export type CollisionResponse = 'none' | 'block'

export interface CollideOptions {
  readonly response?: CollisionResponse
}

export type CollideHandler = (a: Entity, b: Entity) => void

interface Rule {
  readonly a: string
  readonly b: string
  readonly fn: CollideHandler | undefined
  readonly response: CollisionResponse
}

/** Checks the collision rules declared with `collide()` once per update. */
export class CollisionSystem {
  private readonly rules = new Set<Rule>()
  private readonly hash: SpatialHash<Entity>
  private readonly scratch = new Vec3()
  private readonly otherScratch = new Vec3()

  constructor(cellSize = 4) {
    this.hash = new SpatialHash<Entity>(cellSize)
  }

  /** Returns a function that removes the rule. */
  add(a: string, b: string, fn?: CollideHandler, options: CollideOptions = {}): () => void {
    const rule: Rule = { a, b, fn, response: options.response ?? 'none' }
    this.rules.add(rule)
    return () => this.rules.delete(rule)
  }

  run(entities: readonly Entity[]): void {
    if (this.rules.size === 0) return
    this.hash.clear()
    const colliding: Entity[] = []
    for (const e of entities) {
      if (!e.collider || e.removed) continue
      colliding.push(e)
      this.hash.insert(e, boundsOf(this.shapeOf(e, this.scratch)))
    }
    for (const rule of this.rules) {
      // With the same tag on both sides, each pair is found from both ends; handle it once.
      const handled = rule.a === rule.b ? new Set<string>() : null
      for (const e of colliding) {
        // An earlier rule's handler may have removed the entity or cleared its collider.
        if (!e.removed && e.collider && e.has(rule.a)) this.check(rule, e, handled)
      }
    }
  }

  /**
   * Runs `rule` for `e` against every entity it overlaps. When the response or the handler moves
   * `e`, it looks again around the new position, so it also meets what is there in this pass.
   */
  private check(rule: Rule, e: Entity, handled: Set<string> | null): void {
    // Pairs already handled. Ones found apart are tested again after a move, since it may reach them.
    const met = new Set<Entity>()
    let at = this.shapeOf(e, this.scratch)
    for (;;) {
      let moved = false
      for (const other of this.hash.query(boundsOf(at))) {
        if (other === e || met.has(other) || other.removed || !other.collider || !other.has(rule.b)) continue
        const pair = handled ? (e.id < other.id ? `${e.id}:${other.id}` : `${other.id}:${e.id}`) : ''
        if (handled?.has(pair)) continue
        // Both from current positions: an earlier handler may have moved either one.
        const push = overlap(this.shapeOf(e, this.scratch), this.shapeOf(other, this.otherScratch))
        if (!push) continue
        met.add(other)
        handled?.add(pair)
        if (rule.response === 'block') this.block(e, push.x, push.y)
        rule.fn?.(e, other)
        if (e.removed || !e.collider) return
        // Either may have moved, so file both where they are now. Old entries stay, which is
        // harmless: every overlap test uses current positions.
        if (!other.removed && other.collider) this.hash.insert(other, boundsOf(this.shapeOf(other, this.otherScratch)))
        const now = this.shapeOf(e, this.scratch)
        if (now.x !== at.x || now.y !== at.y) {
          this.hash.insert(e, boundsOf(now))
          at = now
          moved = true
          break
        }
      }
      if (!moved) return
    }
  }

  /** Moves `e` out by the push and removes the part of its velocity that points into the contact. */
  private block(e: Entity, px: number, py: number): void {
    e.pos.x += px
    e.pos.y += py
    const len = Math.hypot(px, py)
    if (len === 0) return
    const nx = px / len
    const ny = py / len
    const into = e.vel.x * nx + e.vel.y * ny
    if (into < 0) {
      e.vel.x -= into * nx
      e.vel.y -= into * ny
    }
  }

  private shapeOf(e: Entity, out: Vec3): Shape2D {
    return resolveCollider(e.collider as NonNullable<Entity['collider']>, e.worldPos(out))
  }
}
