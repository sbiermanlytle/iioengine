import { CollisionSystem, type CollideHandler, type CollideOptions } from '../collision/collisionSystem.js'
import { Entity, type EntityOptions } from './entity.js'

/** A callback that runs on game time. Returned by `every` and `after`. */
export interface Timer {
  /** Seconds between runs. Changing it moves the next run to that long after the last one. */
  seconds: number
  readonly cancelled: boolean
  cancel(): void
}

interface TimerEntry extends Timer {
  cancelled: boolean
  due: number
  readonly repeat: boolean
  readonly fn: () => void
}

/** Allows for rounding when many small steps add up to a timer's interval. */
const TIME_EPSILON = 1e-9

function checkSeconds(seconds: number): number {
  if (!(seconds > 0 && Number.isFinite(seconds))) throw new RangeError(`iio: seconds must be more than 0, got ${seconds}`)
  return seconds
}

export interface SceneOptions {
  /** Size of the collision grid's cells in world units. Roughly the size of a typical entity or larger. */
  readonly cellSize?: number
}

/**
 * The entities and rules of a game, without any drawing or browser APIs. `Game` drives a scene;
 * tests and servers can step one directly.
 */
export class Scene {
  readonly entities: Entity[] = []
  readonly collisions: CollisionSystem
  /** Seconds of game time stepped so far. */
  time = 0
  private removals: Entity[] = []
  private readonly listeners = new Set<(dt: number) => void>()
  private timers: TimerEntry[] = []
  private readonly afterUpdate = new Set<(dt: number) => void>()
  private readonly removeListeners = new Set<(entity: Entity) => void>()
  /** While a timer runs, the moment it fell due: "now" for timers it makes. */
  private firing: number | null = null

  constructor(options: SceneOptions = {}) {
    this.collisions = new CollisionSystem(options.cellSize)
  }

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

  /** Calls `fn` whenever an entity tagged `a` overlaps one tagged `b`. Returns a function that removes the rule. */
  collide(a: string, b: string, fn?: CollideHandler, options?: CollideOptions): () => void {
    return this.collisions.add(a, b, fn, options)
  }

  /** Calls `fn` at the start of every update. Returns a function that stops it. */
  onUpdate(fn: (dt: number) => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  /**
   * Calls `fn` after every update's entity updates and before its collision rules, for systems that
   * move entities themselves (a physics engine, say). Returns a function that stops it.
   */
  onAfterUpdate(fn: (dt: number) => void): () => void {
    this.afterUpdate.add(fn)
    return () => this.afterUpdate.delete(fn)
  }

  /**
   * Calls `fn` once for each entity as it leaves the scene, descendants included: at the end of the
   * update it was removed in, straight away from `clear()`, or straight away when it moves to another
   * scene or under a parent in none. Moves within the scene are not reported. Returns a function
   * that stops it.
   */
  onRemove(fn: (entity: Entity) => void): () => void {
    this.removeListeners.add(fn)
    return () => this.removeListeners.delete(fn)
  }

  /**
   * Calls `fn` every `seconds` of game time, starting `seconds` from now. A long update runs it as
   * many times as it fell due. Change the returned timer's `seconds` to speed it up or slow it down.
   */
  every(seconds: number, fn: () => void): Timer {
    return this.addTimer(seconds, fn, true)
  }

  /** Calls `fn` once, `seconds` of game time from now. */
  after(seconds: number, fn: () => void): Timer {
    return this.addTimer(seconds, fn, false)
  }

  /**
   * Advances the game by `dt` seconds: listeners, timers, entity updates, after-update listeners,
   * collisions, then removals.
   */
  step(dt: number): void {
    const list = this.all()
    for (const e of list) e.savePrev()
    for (const fn of [...this.listeners]) fn(dt)
    this.runTimers(this.time + dt)
    for (const e of list) if (!e.removed) e.update(dt)
    for (const fn of [...this.afterUpdate]) fn(dt)
    this.collisions.run(this.all())
    this.flush()
    this.time += dt
  }

  /** Removes every entity. */
  clear(): void {
    for (const e of this.entities) e.remove()
    this.flush()
  }

  private addTimer(seconds: number, fn: () => void, repeat: boolean): Timer {
    let interval = checkSeconds(seconds)
    const scene = this
    const timer: TimerEntry = {
      due: (this.firing ?? this.time) + interval,
      repeat,
      fn,
      cancelled: false,
      get seconds() {
        return interval
      },
      set seconds(value: number) {
        // Counted from the last run (or from when the timer was made).
        timer.due += checkSeconds(value) - interval
        interval = value
      },
      cancel() {
        timer.cancelled = true
        scene.timers = scene.timers.filter((t) => t !== timer)
      },
    }
    this.timers.push(timer)
    return timer
  }

  /** Runs every timer due by `now`, in the order they fall due. */
  private runTimers(now: number): void {
    for (;;) {
      let next: TimerEntry | null = null
      for (const t of this.timers) if (t.due <= now + TIME_EPSILON && (!next || t.due < next.due)) next = t
      if (!next) return
      if (next.repeat) next.due += next.seconds
      else next.cancel()
      this.firing = next.due - (next.repeat ? next.seconds : 0)
      try {
        next.fn()
      } finally {
        this.firing = null
      }
    }
  }

  /** @internal */
  attach(e: Entity): void {
    // Moving in from another scene counts as leaving that one.
    if (e.scene && e.scene !== this) e.scene.leave(e)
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

  /**
   * @internal An entity and its descendants leaving this scene without being removed: put under a
   * parent in no scene, or added to another scene. `onRemove` listeners hear about each.
   */
  leave(e: Entity): void {
    if (e.scene !== this) return
    e.scene = null
    this.reportRemoved(e)
    for (const c of e.children) this.leave(c)
  }

  /**
   * Takes a removed entity and its descendants out of the scene; the descendants count as removed
   * too. One already out (a child removed with its parent in the same update) is not reported again.
   */
  private detach(e: Entity): void {
    if (e.scene !== this) return
    e.removed = true
    e.scene = null
    this.reportRemoved(e)
    for (const c of e.children) this.detach(c)
  }

  private reportRemoved(e: Entity): void {
    for (const fn of [...this.removeListeners]) fn(e)
  }
}
