import { CollisionSystem, type CollideHandler, type CollideOptions } from '../collision/collisionSystem.js'
import { Entity, type EntityOptions } from './entity.js'

/** A callback that runs on game time. Returned by `every` and `after`. */
export interface Timer {
  /** Seconds between runs. Changing it moves the next run to that long after the last one. */
  seconds: number
  /** Whether the timer has stopped: cancelled, or an `after` timer that has run. */
  readonly cancelled: boolean
  /** Stops the timer. Calling it again does nothing. */
  cancel(): void
}

interface TimerEntry extends Timer {
  cancelled: boolean
  due: number
  readonly repeat: boolean
  readonly fn: () => void
}

/** The first error a listener threw, held until the work that called it has finished. */
type Failure = { readonly error: unknown } | null

/** Allows for rounding when many small steps add up to a timer's interval. */
const TIME_EPSILON = 1e-9

function checkSeconds(seconds: number): number {
  if (!(seconds > 0 && Number.isFinite(seconds))) throw new RangeError(`iio: seconds must be more than 0, got ${seconds}`)
  return seconds
}

/** Options for `new Scene()`. */
export interface SceneOptions {
  /**
   * Size of the collision grid's cells in world units. Roughly the size of a typical entity or larger.
   * Defaults to 4.
   */
  readonly cellSize?: number
}

/**
 * The entities and rules of a game, without any drawing or browser APIs. `Game` drives a scene;
 * tests and servers can step one directly.
 */
export class Scene {
  /** Top-level entities, in the order they were added. Children are in their parents' `children`. */
  readonly entities: Entity[] = []
  /** The collision rules `collide()` adds, run once per update. */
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

  /** Creates an empty scene. `cellSize` defaults to 4 world units. */
  constructor(options: SceneOptions = {}) {
    this.collisions = new CollisionSystem(options.cellSize)
  }

  /**
   * Adds an entity at the top level (or creates one from options), taking it from any parent or other
   * scene it was in, and returns it.
   */
  add(entity: EntityOptions | Entity): Entity {
    const e = entity instanceof Entity ? entity : new Entity(entity)
    e.unlink()
    this.entities.push(e)
    this.attach(e)
    return e
  }

  /** Removes the entity and its descendants at the end of the update. Same as `entity.remove()`. */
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

  /** Calls `fn` for every entity, removed ones included, parents before their children. */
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
   * scene or under a parent in none, once it has arrived (so `entity.scene` is already its new scene,
   * or null). Moves within the scene are not reported. Entities a listener
   * removes are taken out in the same update. A listener that throws does not stop the others or
   * leave anything half done; its error is rethrown once the update, clear or move has finished.
   * Returns a function that stops it.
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
    const failure = this.flush()
    this.time += dt
    // A removal listener that threw: the update has finished, so its error can surface now.
    if (failure) throw failure.error
  }

  /** Removes every entity. */
  clear(): void {
    for (const e of this.entities) e.remove()
    const failure = this.flush()
    if (failure) throw failure.error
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
    // Moving in from another scene counts as leaving that one. Its listeners hear about it only
    // once the entity is fully in this scene, so a listener that moves it again starts from a
    // consistent place; the first error one throws is rethrown after that.
    const from = e.scene && e.scene !== this ? e.scene : null
    const left = from ? from.takeOut(e) : []
    this.join(e)
    const failure = from ? from.reportLeft(left) : null
    if (failure) throw failure.error
  }

  private join(e: Entity): void {
    e.scene = this
    if (e.removed) this.removals.push(e)
    for (const c of e.children) this.join(c)
  }

  /** @internal */
  queueRemoval(e: Entity): void {
    this.removals.push(e)
  }

  /**
   * Takes out every queued removal, including ones `onRemove` listeners make while it runs, and
   * returns the first error a listener threw.
   */
  private flush(): Failure {
    let failure: Failure = null
    while (this.removals.length) {
      const removals = this.removals
      this.removals = []
      const out: Entity[] = []
      for (const e of removals) {
        const list = e.parent ? e.parent.children : this.entities
        const i = list.indexOf(e)
        if (i >= 0) list.splice(i, 1)
        this.detach(e, out)
      }
      // Report every batch, even after an earlier one failed; keep only the first error.
      const batchFailure = this.report(out)
      failure ??= batchFailure
    }
    return failure
  }

  /**
   * @internal Takes an entity and its descendants out of this scene without removing them, as they
   * move under a parent in no scene or into another scene, and returns them. The caller finishes the
   * move, then passes them to `reportLeft`.
   */
  takeOut(e: Entity): Entity[] {
    const out: Entity[] = []
    const take = (x: Entity) => {
      if (x.scene !== this) return
      x.scene = null
      out.push(x)
      for (const c of x.children) take(c)
    }
    take(e)
    return out
  }

  /**
   * @internal Tells `onRemove` listeners about entities `takeOut` returned, once their move is
   * done. Returns the first error a listener threw, for the caller to rethrow.
   */
  reportLeft(entities: readonly Entity[]): Failure {
    return this.report(entities)
  }

  /**
   * Marks a removed entity and its descendants removed and out of the scene, adding each to `out`.
   * One already out (a child removed with its parent in the same update) is skipped.
   */
  private detach(e: Entity, out: Entity[]): void {
    if (e.scene !== this) return
    e.removed = true
    e.scene = null
    out.push(e)
    for (const c of e.children) this.detach(c, out)
  }

  /** Tells `onRemove` listeners about each entity; one that throws does not stop the rest. */
  private report(entities: readonly Entity[]): Failure {
    let failure: Failure = null
    for (const e of entities) {
      for (const fn of [...this.removeListeners]) {
        try {
          fn(e)
        } catch (error) {
          failure ??= { error }
        }
      }
    }
    return failure
  }
}
