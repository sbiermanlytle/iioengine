import { containsPoint, resolveCollider, type Collider, type Shape2D } from '../kernel/collision/collider.js'
import { lerp, Vec2, Vec3, type Vec3Like, type XY } from '../kernel/math/vec.js'
import type { Sprite } from '../browser/sprite.js'
import type { Scene } from './scene.js'
import { spriteFootprint } from './spriteFootprint.js'

/**
 * What `Behavior.update` returns: nothing to carry on, `remove` to remove the entity (skipping the rest
 * of its update), or `done` to remove only this behaviour.
 */
export type BehaviorResult = void | 'remove' | 'done'

/**
 * A small piece of behaviour attached to one entity. Behaviours keep state, so give each entity
 * its own instance (`iio.fade(1)` per entity, not one shared object).
 */
export interface Behavior {
  /** Called once when the behaviour is added to an entity. */
  init?(entity: Entity): void
  /**
   * Called every update with `dt` in seconds, in the order behaviours were added, before the entity's
   * `onUpdate` and before it moves by `vel` and `spin`.
   */
  update?(entity: Entity, dt: number): BehaviorResult
}

/** Options for `new Entity()`, `game.add()` and `entity.add()`. Every field is optional. */
export interface EntityOptions {
  /** World position. For a child, relative to its parent. In pixels on a `fixed` entity. */
  readonly pos?: Vec3Like
  /** What the entity draws as: an image, animation or shape. Defaults to nothing. */
  readonly sprite?: Sprite
  /** The shape collisions and clicks test, in world units. Not scaled by `scale`. Defaults to none. */
  readonly collider?: Collider
  /** Tags that `find`, `collide` and `onClick` select entities by. */
  readonly tags?: readonly string[]
  /** Behaviours to add, in order. Each entity needs its own instances. */
  readonly behaviors?: readonly Behavior[]
  /** Draws before (lower) or after (higher) other layers, whatever the projection's depth. */
  readonly layer?: number
  /** Which point of the sprite sits on `pos`, from [0, 0] top-left to [1, 1] bottom-right. Defaults to the projection's. */
  readonly anchor?: readonly [number, number]
  /** Radians, turning from +x towards +y: clockwise on screen where y goes down, counter-clockwise where it goes up. */
  readonly rotation?: number
  /**
   * The point the entity turns around, as an offset from `pos` in world units (pixels on a `fixed`
   * entity), scaled with the entity, x right and y the way the view's y goes. Defaults to [0, 0],
   * turning about `pos`. Only drawing turns about it: `pos` and the collider stay where they are.
   */
  readonly pivot?: readonly [number, number]
  /** Multiplies the sprite's drawn size (and its footprint for clicks). Does not scale the collider. Defaults to 1. */
  readonly scale?: number
  /** Opacity from 0 (not drawn) to 1. Defaults to 1. */
  readonly alpha?: number
  /** False skips drawing the entity and its children; they still update and collide. Defaults to true. */
  readonly visible?: boolean
  /** How fast `animTime` runs: 0 holds the frame, 2 plays twice as fast, -1 plays backwards. Defaults to 1. */
  readonly animSpeed?: number
  /** Drawn in screen pixels on top of the world, ignoring the camera. For scores and other UI. */
  readonly fixed?: boolean
  /** Draws the entity's children (and theirs) only inside its sprite's outline. */
  readonly clip?: boolean
  /** Child entities, created and added with this one. Their `pos` is relative to this entity. */
  readonly children?: readonly EntityOptions[]
  /** Called every update with `dt` in seconds, after the behaviours and before moving by `vel` and `spin`. */
  readonly onUpdate?: (entity: Entity, dt: number) => void
  /**
   * Whether `vel` and `spin` move the entity each update. Defaults to true; false hands `pos` and
   * `rotation` to something else, such as a physics engine, which may still set `vel` for others to read.
   */
  readonly integrate?: boolean
  /** Game state to keep on the entity. Copied (shallowly) into `entity.data`. */
  readonly data?: Record<string, unknown>
}

let nextId = 1

/**
 * A thing in the game: a position, an optional sprite and collider, tags, behaviours and children.
 * Create one with `game.add(options)`, or `new Entity(options)` and add it later.
 */
export class Entity {
  /** Unique, increasing in creation order. Breaks draw-order ties: later entities draw in front. */
  readonly id = nextId++
  /**
   * Position in world units (`z` is height above the ground). Relative to the parent for a child; in
   * CSS pixels on a `fixed` entity. Change its fields; the vector itself cannot be replaced.
   */
  readonly pos: Vec3
  /** World units per second on the ground plane. Added to `pos` after behaviours run. */
  readonly vel = new Vec2()
  /**
   * Unit normals of the `block` collisions that pushed this entity in the last update, each pointing
   * away from what it hit: [0, -1] is a floor where y goes down, [0, 1] where y goes up. Cleared at
   * the start of each collision pass.
   */
  readonly contacts: Vec2[] = []
  /** Radians per second. */
  spin = 0
  /** See `EntityOptions.integrate`. */
  integrate: boolean
  /** Radians. See `EntityOptions.rotation`. */
  rotation: number
  /** The point the entity is drawn turning around, as an offset from `pos`. See `EntityOptions.pivot`. */
  pivot: readonly [number, number]
  /** Multiplies the sprite's drawn size (and its footprint for clicks). Does not scale the collider. */
  scale: number
  /** Opacity from 0 (not drawn) to 1. */
  alpha: number
  /** False skips drawing the entity and its children; they still update and collide. */
  visible: boolean
  /** What the entity draws as, or null to draw nothing. */
  sprite: Sprite | null
  /** The shape collisions and clicks test, in world units, or null for none. Not scaled by `scale`. */
  collider: Collider | null
  /** Draws before (lower) or after (higher) other layers, whatever the projection's depth. Defaults to 0. */
  layer: number
  /** Which point of the sprite sits on `pos`, from [0, 0] top-left to [1, 1] bottom-right; null uses the view's. */
  anchor: readonly [number, number] | null
  /** Drawn in screen pixels on top of the world, ignoring the camera. See `EntityOptions.fixed`. */
  fixed: boolean
  /** Draws the entity's children (and theirs) only inside its sprite's outline. */
  clip: boolean
  /** Called every update with `dt` in seconds, after the behaviours and before moving by `vel` and `spin`. */
  onUpdate: ((entity: Entity, dt: number) => void) | null
  /** Game state to keep on the entity. */
  data: Record<string, unknown>
  /** Seconds of animation played since the entity was created; drives animations. */
  animTime = 0
  /** How fast `animTime` runs: 0 holds the frame, 2 plays twice as fast, -1 plays backwards. */
  animSpeed: number
  /** Whether `remove()` has been called. Read-only for game code. */
  removed = false
  /** The entity this one is a child of, or null at the top level. Read-only for game code; use `add()`. */
  parent: Entity | null = null
  /** The scene the entity is in, or null. Read-only for game code. */
  scene: Scene | null = null
  /** The entity's tags. Change them with `tag()` and `untag()`. */
  readonly tags: Set<string>
  /** The entity's behaviours, in the order they run. Change them with `addBehavior()` and `removeBehavior()`. */
  readonly behaviors: Behavior[] = []
  /** The entity's children, in the order they were added. Change them with `add()` and `remove()`. */
  readonly children: Entity[] = []
  private readonly prev = { x: 0, y: 0, z: 0, rotation: 0 }

  /** Creates an entity outside any scene. See `EntityOptions` for defaults. */
  constructor(options: EntityOptions = {}) {
    this.pos = options.pos ? Vec3.from(options.pos) : new Vec3()
    this.rotation = options.rotation ?? 0
    this.pivot = options.pivot ?? [0, 0]
    this.visible = options.visible ?? true
    this.animSpeed = options.animSpeed ?? 1
    this.scale = options.scale ?? 1
    this.alpha = options.alpha ?? 1
    this.sprite = options.sprite ?? null
    this.collider = options.collider ?? null
    this.layer = options.layer ?? 0
    this.anchor = options.anchor ?? null
    this.fixed = options.fixed ?? false
    this.clip = options.clip ?? false
    this.onUpdate = options.onUpdate ?? null
    this.integrate = options.integrate ?? true
    this.data = { ...options.data }
    this.tags = new Set(options.tags)
    for (const child of options.children ?? []) this.add(child)
    for (const b of options.behaviors ?? []) this.addBehavior(b)
    this.savePrev()
  }

  /** Whether the entity has the tag. */
  has(tag: string): boolean {
    return this.tags.has(tag)
  }

  /** Adds tags. Returns the entity. */
  tag(...tags: string[]): this {
    for (const t of tags) this.tags.add(t)
    return this
  }

  /** Removes tags. Returns the entity. */
  untag(...tags: string[]): this {
    for (const t of tags) this.tags.delete(t)
    return this
  }

  /** Adds a behaviour after the others and calls its `init`. Returns the entity. */
  addBehavior(behavior: Behavior): this {
    this.behaviors.push(behavior)
    behavior.init?.(this)
    return this
  }

  /** Removes a behaviour, if the entity has it. Returns the entity. */
  removeBehavior(behavior: Behavior): this {
    const i = this.behaviors.indexOf(behavior)
    if (i >= 0) this.behaviors.splice(i, 1)
    return this
  }

  /**
   * Adds a child that moves with this entity. Its `pos` is relative to this one. Throws if the
   * child is this entity or one of its ancestors, since that would make a loop.
   */
  add(child: EntityOptions | Entity): Entity {
    const e = child instanceof Entity ? child : new Entity(child)
    for (let a: Entity | null = this; a; a = a.parent) {
      if (a === e) throw new Error('iio: cannot add an entity to itself or to one of its descendants')
    }
    e.unlink()
    e.parent = this
    this.children.push(e)
    // The child joins this entity's scene, or leaves its old one if this entity is in none.
    if (this.scene) this.scene.attach(e)
    else if (e.scene) {
      const from = e.scene
      const failure = from.reportLeft(from.takeOut(e))
      if (failure) throw failure.error
    }
    return e
  }

  /** @internal Takes the entity out of its parent's children or its scene's top-level list, so it can be added elsewhere. */
  unlink(): void {
    const list = this.parent ? this.parent.children : this.scene?.entities
    const i = list ? list.indexOf(this) : -1
    if (list && i >= 0) list.splice(i, 1)
    this.parent = null
  }

  /**
   * Removes the entity and its descendants. In a scene they leave at the end of the current
   * update; outside one, every descendant is marked removed straight away.
   */
  remove(): void {
    if (this.removed) return
    this.removed = true
    if (this.scene) this.scene.queueRemoval(this)
    else for (const c of this.children) c.remove()
  }

  /** Position in the world, adding up parents' positions. */
  worldPos(out = new Vec3()): Vec3 {
    out.set(this.pos.x, this.pos.y, this.pos.z)
    for (let p = this.parent; p; p = p.parent) out.add(p.pos)
    return out
  }

  /**
   * Whether `point` (x and y on the ground, in world units; in pixels on a `fixed` entity) is on
   * this entity: inside its collider, or without one, inside its sprite's footprint. See
   * `footprint()`.
   */
  contains(point: XY): boolean {
    const shape = this.footprint()
    return shape !== null && containsPoint(shape, point)
  }

  /**
   * The area `contains` tests, placed in the world: the collider (turned with `rotation` if it is
   * an ellipse, polygon or line), or without one, the sprite's footprint scaled and turned as it
   * is drawn, turning about the `pivot` as the drawing does. A `flat` shape's footprint is the shape as it lies. An upright sprite's is its
   * bounding box centred on the entity's position, whatever its anchor: in isometric and
   * three-quarter views the art rises above it, so only the ground it stands on counts. A `fixed`
   * entity's sprite is placed by its anchor, in pixels, exactly as drawn. A collider is never moved
   * by the anchor, fixed or not: it sits on the position plus its `offset`, as in collisions. Text, and images without
   * a `size` on entities that are not fixed, have no footprint, so give those a collider.
   */
  footprint(): Shape2D | null {
    const at = this.worldPos()
    if (this.collider) return resolveCollider(this.collider, at, this.rotation)
    if (!this.sprite) return null
    // The sprite turns about the pivot, which moves it by pivot − R(pivot), scaled.
    const [ox, oy] = this.pivot
    const c = Math.cos(this.rotation)
    const s = Math.sin(this.rotation)
    at.x += (ox - (ox * c - oy * s)) * this.scale
    at.y += (oy - (ox * s + oy * c)) * this.scale
    const anchor = this.fixed ? (this.anchor ?? [0, 0]) : undefined
    return spriteFootprint(this.sprite, at, this.rotation, this.scale, this.animTime, anchor)
  }

  /** World position between the last two updates, for smooth drawing. */
  drawPos(alpha: number, out = new Vec3()): Vec3 {
    out.set(0, 0, 0)
    for (let e: Entity | null = this; e; e = e.parent) {
      out.x += lerp(e.prev.x, e.pos.x, alpha)
      out.y += lerp(e.prev.y, e.pos.y, alpha)
      out.z += lerp(e.prev.z, e.pos.z, alpha)
    }
    return out
  }

  /** Rotation between the last two updates, for smooth drawing. */
  drawRotation(alpha: number): number {
    return lerp(this.prev.rotation, this.rotation, alpha)
  }

  /** Records the current position so drawing can interpolate from it. Called before each update. */
  savePrev(): void {
    this.prev.x = this.pos.x
    this.prev.y = this.pos.y
    this.prev.z = this.pos.z
    this.prev.rotation = this.rotation
  }

  /** Runs behaviours and `onUpdate`, then moves by `vel` and `spin` unless `integrate` is false. */
  update(dt: number): void {
    for (const b of [...this.behaviors]) {
      const result = b.update?.(this, dt)
      if (result === 'remove') {
        this.remove()
        return
      }
      if (result === 'done') this.removeBehavior(b)
    }
    this.onUpdate?.(this, dt)
    if (this.removed) return
    if (this.integrate) {
      this.pos.x += this.vel.x * dt
      this.pos.y += this.vel.y * dt
      this.rotation += this.spin * dt
    }
    this.animTime += dt * this.animSpeed
  }
}
