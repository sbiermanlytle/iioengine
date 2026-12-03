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
    const shapes = new Map<Entity, Shape2D>()
    for (const e of entities) {
      if (!e.collider || e.removed) continue
      const s = resolveCollider(e.collider, e.worldPos(this.scratch))
      shapes.set(e, s)
      this.hash.insert(e, boundsOf(s))
    }
    for (const rule of this.rules) {
      for (const e of shapes.keys()) {
        if (e.removed || !e.has(rule.a)) continue
        for (const other of this.hash.query(boundsOf(shapes.get(e) as Shape2D))) {
          if (other === e || other.removed || !other.has(rule.b)) continue
          // With the same tag on both sides, visit each pair once.
          if (rule.a === rule.b && other.id < e.id) continue
          if (!e.collider || !other.collider) continue
          const mine = resolveCollider(e.collider, e.worldPos(this.scratch))
          // Resolve both from current positions: an earlier handler may have moved either one.
          const theirs = resolveCollider(other.collider, other.worldPos(this.otherScratch))
          const push = overlap(mine, theirs)
          if (!push) continue
          if (rule.response === 'block') {
            e.pos.x += push.x
            e.pos.y += push.y
            if (push.x !== 0 && Math.sign(e.vel.x) === -Math.sign(push.x)) e.vel.x = 0
            if (push.y !== 0 && Math.sign(e.vel.y) === -Math.sign(push.y)) e.vel.y = 0
            const moved = resolveCollider(e.collider, e.worldPos(this.scratch))
            shapes.set(e, moved)
            // Also file it under its new cells so later rules find it there. Its old entries stay,
            // which is harmless: the overlap test uses current positions.
            this.hash.insert(e, boundsOf(moved))
          }
          rule.fn?.(e, other)
          if (e.removed) break
        }
      }
    }
  }
}
