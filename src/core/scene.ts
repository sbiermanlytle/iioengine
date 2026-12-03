import { Entity, type EntityOptions } from './entity.js'

/**
 * The entities and rules of a game, without any drawing or browser APIs. `Game` drives a scene;
 * tests and servers can step one directly.
 */
export class Scene {
  readonly entities: Entity[] = []
  /** Seconds of game time stepped so far. */
  time = 0
  private removals: Entity[] = []
  private readonly listeners = new Set<(dt: number) => void>()

  add(entity: EntityOptions | Entity): Entity {
    const e = entity instanceof Entity ? entity : new Entity(entity)
    e.unlink()
    this.entities.push(e)
    this.attach(e)
    return e
  }

  remove(entity: Entity): void {
    entity.remove()
  }

  /** Entities with the tag, including children. */
  find(tag: string): Entity[] {
    const out: Entity[] = []
    this.forEach((e) => {
      if (!e.removed && e.has(tag)) out.push(e)
    })
    return out
  }

  /** Every entity, parents before their children. */
  all(): Entity[] {
    const out: Entity[] = []
    this.forEach((e) => out.push(e))
    return out
  }

  forEach(fn: (entity: Entity) => void): void {
    const visit = (list: readonly Entity[]) => {
      for (const e of list) {
        fn(e)
        if (e.children.length) visit(e.children)
      }
    }
    visit(this.entities)
  }

  /** Calls `fn` at the start of every update. Returns a function that stops it. */
  onUpdate(fn: (dt: number) => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  /** Advances the game by `dt` seconds: listeners, entity updates, then removals. */
  step(dt: number): void {
    const list = this.all()
    for (const e of list) e.savePrev()
    for (const fn of [...this.listeners]) fn(dt)
    for (const e of list) if (!e.removed) e.update(dt)
    this.flush()
    this.time += dt
  }

  /** Removes every entity. */
  clear(): void {
    for (const e of this.entities) e.remove()
    this.flush()
  }

  /** @internal */
  attach(e: Entity): void {
    e.scene = this
    if (e.removed) this.removals.push(e)
    for (const c of e.children) this.attach(c)
  }

  /** @internal */
  queueRemoval(e: Entity): void {
    this.removals.push(e)
  }

  private flush(): void {
    const removals = this.removals
    this.removals = []
    for (const e of removals) {
      const list = e.parent ? e.parent.children : this.entities
      const i = list.indexOf(e)
      if (i >= 0) list.splice(i, 1)
      this.detach(e)
    }
  }

  /** Takes a removed entity and its descendants out of the scene; the descendants count as removed too. */
  private detach(e: Entity): void {
    e.removed = true
    e.scene = null
    for (const c of e.children) this.detach(c)
  }
}
