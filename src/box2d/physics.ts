/**
 * The physics world behind `box2d()`: bodies as entity behaviours, stepping and syncing with
 * entities, static ground from tiles, and every Box2D value's lifetime.
 */
import type { b2BodyId, b2BodyType, b2ShapeDef, b2ShapeId, b2Rot, b2Vec2, b2WorldId, Box2DModule } from 'box2d3-wasm'
import type { Collider } from '../collision/collider.js'
import type { Behavior, Entity } from '../core/entity.js'
import type { Game } from '../core/game.js'
import { Vec2, Vec3, type XY } from '../math/vec.js'
import { createShape, placeShape, shapeOf, turningCollider, type ShapeSpec } from './shapes.js'
import { outline, type Rect } from './solids.js'

/** What `box2d()` needs from a game. A `Game` has all of it; a server can supply its own around a `Scene`. */
export type PhysicsGame = Pick<Game, 'projection' | 'scene' | 'onAfterUpdate' | 'onRemove' | 'onDestroy'>

/**
 * `dynamic` bodies move under forces and collisions. `kinematic` bodies move only by their entity's
 * `vel` and `spin` and push dynamic ones aside. `static` bodies stay where their entity is put.
 */
export type BodyType = 'dynamic' | 'kinematic' | 'static'

/** Options for `physics.body()`. Sizes come from the entity's collider. */
export interface BodyOptions {
  /** Defaults to `dynamic`. */
  readonly type?: BodyType
  /** Mass per square world unit. Defaults to 1. */
  readonly density?: number
  /** Defaults to 0.6. 0 is ice. */
  readonly friction?: number
  /** Bounciness: 0 does not bounce (the default), 1 bounces back as fast as it came. */
  readonly restitution?: number
  /** Slows the body's movement over time. Defaults to 0. */
  readonly linearDamping?: number
  /** Slows the body's turning over time. Defaults to 0. */
  readonly angularDamping?: number
  /** Multiplies the world's gravity for this body: 0 floats. Defaults to 1. */
  readonly gravityScale?: number
  /** Stops the body turning, at whatever `rotation` it starts at. */
  readonly fixedRotation?: boolean
  /** Continuous collision against other moving bodies, for fast things such as bullets. */
  readonly bullet?: boolean
  /** Detects overlaps without colliding. */
  readonly sensor?: boolean
  /** False leaves the body out of the simulation until `body.enabled = true`. Defaults to true. */
  readonly enabled?: boolean
}

/** Options for `physics.solids()`. */
export interface SolidsOptions {
  /** Defaults to 0.6. */
  readonly friction?: number
  /** Defaults to 0. */
  readonly restitution?: number
}

export type VecInput = XY | readonly [number, number]

/**
 * An entity's Box2D body, from `physics.bodyOf(entity)`. Positions and vectors are in world units.
 * Once the body is gone (its entity removed, its behaviour taken off, or the world destroyed),
 * `valid` is false, reads return zero and changes do nothing.
 */
export interface Body {
  readonly entity: Entity
  /** Whether the body still exists. */
  readonly valid: boolean
  /** The Box2D body's id, for Box2D calls iio does not wrap (ids need no freeing); null once it is gone. */
  readonly id: b2BodyId | null
  type: BodyType
  /** World units per second. Setting it also sets the entity's `vel`. */
  get velocity(): Vec2
  set velocity(value: VecInput)
  /** Radians per second, turning from +x towards +y. Setting it also sets the entity's `spin`. */
  angularVelocity: number
  /** Whether the body is simulating; resting bodies fall asleep. Setting it wakes or sleeps it. */
  awake: boolean
  /** Whether the body is part of the simulation. */
  enabled: boolean
  /** Pushes for the next step, at a world point (its centre of mass if left out). Wakes the body. */
  applyForce(force: VecInput, point?: VecInput): void
  /** Changes velocity at once, at a world point (its centre of mass if left out). Wakes the body. */
  applyImpulse(impulse: VecInput, point?: VecInput): void
  /** Turns the body over the next step. Wakes the body. */
  applyTorque(torque: number): void
  /**
   * Moves the body to a world position and, if given, rotation, and moves the entity with it (its
   * `pos` stays relative to its parent). Velocity is kept.
   */
  setTransform(position: VecInput, rotation?: number): void
}

/** One entity's body: the behaviour's state and, once the entity is in the scene, the Box2D body. */
interface BodyRecord {
  readonly entity: Entity
  readonly behavior: Behavior
  readonly options: BodyOptions
  readonly handle: Body
  /** Number stored as the Box2D body's user data, to find this record from a body id. */
  readonly key: number
  type: BodyType
  /** The collider game code last gave the entity, as written. */
  original: Collider | null
  /** The collider physics put on the entity in its place (the turning version of `original`). */
  installed: Collider | null
  spec: ShapeSpec | null
  readonly integrateWas: boolean
  readonly unignore: () => void
  /** The Box2D body; null until the entity is in the scene. */
  id: b2BodyId | null
  shape: b2ShapeId | null
  /** What physics last wrote to the entity (or read from it, for static bodies), to see what game code changed. */
  readonly last: { px: number; py: number; rotation: number; vx: number; vy: number; spin: number }
  /** Box2D's last angle, to keep `rotation` continuous past ±π. */
  angle: number
  /** The body's world position and angle read after a step, before writing them back. */
  readonly world: { x: number; y: number; angle: number }
  depth: number
}

/** Static ground that `solids()` made. Its body has no entity. */
interface GroundRecord {
  readonly key: number
  readonly tag: string
  id: b2BodyId | null
}

const BODY_TYPES: readonly BodyType[] = ['dynamic', 'kinematic', 'static']

export class Physics {
  readonly module: Box2DModule
  readonly worldId: b2WorldId
  readonly gravity: { readonly x: number; readonly y: number }
  readonly subSteps: number
  private readonly game: PhysicsGame
  private readonly bodies = new Map<Entity, BodyRecord>()
  /** Records by the key in their Box2D body's user data. */
  private readonly byKey = new Map<number, BodyRecord | GroundRecord>()
  private nextKey = 1
  private readonly stops: (() => void)[]
  /** Reused for values passed into Box2D, which copies them. */
  private readonly v: b2Vec2
  private readonly v2: b2Vec2
  private readonly rot: b2Rot
  private readonly scratch = new Vec3()
  private warned = false
  private isDestroyed = false

  constructor(game: PhysicsGame, module: Box2DModule, worldId: b2WorldId, gravity: { x: number; y: number }, subSteps: number) {
    this.game = game
    this.module = module
    this.worldId = worldId
    this.gravity = gravity
    this.subSteps = subSteps
    this.v = new module.b2Vec2(0, 0)
    this.v2 = new module.b2Vec2(0, 0)
    this.rot = new module.b2Rot()
    this.stops = [
      game.onAfterUpdate((dt) => this.step(dt)),
      game.onRemove((entity) => this.left(entity)),
      game.onDestroy(() => this.destroy()),
    ]
  }

  get destroyed(): boolean {
    return this.isDestroyed
  }

  body(options: BodyOptions = {}): Behavior {
    const type = options.type ?? 'dynamic'
    if (!BODY_TYPES.includes(type)) throw new RangeError(`iio box2d: body type must be dynamic, kinematic or static, got ${String(type)}`)
    let owner: Entity | null = null
    const behavior: Behavior = {
      init: (entity) => {
        if (owner) throw new Error('iio box2d: each entity needs its own physics.body(); this one is already on another entity')
        if (this.isDestroyed) throw new Error('iio box2d: this physics world has been destroyed')
        if (this.bodies.has(entity)) throw new Error('iio box2d: this entity already has a body')
        owner = entity
        this.attach(entity, behavior, { ...options, type })
      },
    }
    return behavior
  }

  bodyOf(entity: Entity): Body | null {
    const rec = this.bodies.get(entity)
    if (!rec) return null
    if (!rec.id) this.materialize(rec)
    return rec.id ? rec.handle : null
  }

  solids(tag: string, options: SolidsOptions = {}): () => void {
    this.checkAlive()
    const m = this.module
    const rects: Rect[] = []
    const others: ShapeSpec[] = []
    for (const e of this.game.scene.find(tag)) {
      if (!e.collider || this.bodies.has(e)) continue
      const at = e.worldPos(this.scratch)
      if ('box' in e.collider) {
        const [w, h] = e.collider.box
        const [ox, oy] = e.collider.offset ?? [0, 0]
        rects.push({ minX: at.x + ox - w / 2, minY: at.y + oy - h / 2, maxX: at.x + ox + w / 2, maxY: at.y + oy + h / 2 })
      } else {
        // A circle's offset does not turn in iio, so neither does its place here.
        const spec = shapeOf(e.collider)
        others.push('circle' in e.collider ? placeShape(spec, at.x, at.y, 0) : placeShape(spec, at.x, at.y, e.rotation))
      }
    }
    const ground: GroundRecord = { key: this.nextKey++, tag, id: null }
    const bodyDef = m.b2DefaultBodyDef()
    bodyDef.userData = ground.key
    const id = m.b2CreateBody(this.worldId, bodyDef)
    bodyDef.delete()
    ground.id = id
    this.byKey.set(ground.key, ground)

    const loops = outline(rects)
    for (const loop of loops) {
      const points = loop.map(([x, y]) => new m.b2Vec2(x, y))
      const chainDef = m.b2DefaultChainDef()
      chainDef.SetPoints(points)
      chainDef.isLoop = true
      chainDef.enableSensorEvents = true
      const material = m.b2DefaultSurfaceMaterial()
      material.friction = options.friction ?? material.friction
      material.restitution = options.restitution ?? 0
      chainDef.SetMaterials([material])
      m.b2CreateChain(id, chainDef)
      material.delete()
      chainDef.delete()
      for (const p of points) p.delete()
    }
    const def = this.shapeDef({ friction: options.friction, restitution: options.restitution, density: 0 }, ground.key)
    try {
      for (const spec of others) createShape(m, id, def, spec)
    } finally {
      def.delete()
    }
    return () => {
      if (!ground.id) return
      if (!this.isDestroyed) m.b2DestroyBody(ground.id)
      ground.id = null
      this.byKey.delete(ground.key)
    }
  }

  /** Frees every body and the world, and gives each entity back its own collider. Safe to call twice. */
  destroy(): void {
    if (this.isDestroyed) return
    for (const rec of [...this.bodies.values()]) this.detach(rec)
    for (const r of this.byKey.values()) r.id = null
    this.byKey.clear()
    this.isDestroyed = true
    for (const stop of this.stops) stop()
    if (this.module.b2World_IsValid(this.worldId)) this.module.b2DestroyWorld(this.worldId)
    this.v.delete()
    this.v2.delete()
    this.rot.delete()
  }

  /** The entity whose body has this id, or null for ground from `solids()` and bodies iio did not make. */
  entityOf(bodyId: b2BodyId): Entity | null {
    const rec = this.byKey.get(this.module.b2Body_GetUserData(bodyId))
    return rec && 'entity' in rec ? rec.entity : null
  }

  /** Every entity with a Box2D body. */
  entities(): Entity[] {
    return [...this.bodies.values()].filter((r) => r.id).map((r) => r.entity)
  }

  // ---- attaching and detaching ----

  private attach(entity: Entity, behavior: Behavior, options: BodyOptions & { type: BodyType }): void {
    const spec = entity.collider ? shapeOf(entity.collider) : null
    const original = entity.collider
    const installed = original ? turningCollider(original) : null
    const rec: BodyRecord = {
      entity,
      behavior,
      options,
      handle: null as unknown as Body,
      key: this.nextKey++,
      type: options.type,
      original,
      installed,
      spec,
      integrateWas: entity.integrate,
      unignore: this.game.scene.collisions.ignore(entity),
      id: null,
      shape: null,
      last: { px: 0, py: 0, rotation: 0, vx: 0, vy: 0, spin: 0 },
      angle: 0,
      world: { x: 0, y: 0, angle: 0 },
      depth: 0,
    }
    ;(rec as { handle: Body }).handle = this.handle(rec)
    entity.collider = installed
    entity.integrate = false
    this.bodies.set(entity, rec)
    this.byKey.set(rec.key, rec)
    try {
      this.materialize(rec)
    } catch (error) {
      this.detach(rec)
      throw error
    }
  }

  /** Creates the Box2D body once the entity is in the scene, so its world position is known. */
  private materialize(rec: BodyRecord): void {
    const { entity } = rec
    if (rec.id || this.isDestroyed || entity.removed || entity.scene !== this.game.scene) return
    const m = this.module
    const o = rec.options
    const at = entity.worldPos(this.scratch)
    const def = m.b2DefaultBodyDef()
    def.type = this.b2Type(rec.type)
    def.position = this.vec(at.x, at.y)
    def.rotation = this.rotation(entity.rotation)
    def.linearVelocity = this.vec(entity.vel.x, entity.vel.y)
    def.angularVelocity = entity.spin
    def.linearDamping = o.linearDamping ?? 0
    def.angularDamping = o.angularDamping ?? 0
    def.gravityScale = o.gravityScale ?? 1
    def.isBullet = o.bullet ?? false
    def.isEnabled = o.enabled ?? true
    def.motionLocks.angularZ = o.fixedRotation ?? false
    def.userData = rec.key
    rec.id = m.b2CreateBody(this.worldId, def)
    def.delete()
    if (rec.spec) this.buildShape(rec)
    this.readBack(rec)
    rec.angle = rec.world.angle
    this.write(rec, true)
  }

  private buildShape(rec: BodyRecord): void {
    const def = this.shapeDef(rec.options, rec.key)
    try {
      rec.shape = createShape(this.module, rec.id!, def, rec.spec!)
    } finally {
      def.delete()
    }
  }

  private shapeDef(o: { density?: number | undefined; friction?: number | undefined; restitution?: number | undefined; sensor?: boolean | undefined }, key: number): b2ShapeDef {
    const def = this.module.b2DefaultShapeDef()
    def.density = o.density ?? 1
    def.material.friction = o.friction ?? def.material.friction
    def.material.restitution = o.restitution ?? 0
    def.isSensor = o.sensor ?? false
    // Sensors only see shapes with sensor events on; contact events are for contact listeners.
    def.enableSensorEvents = true
    def.enableContactEvents = true
    def.userData = key
    return def
  }

  /** Takes the body off: frees it, and gives the entity back its collider, rules and `integrate`. */
  private detach(rec: BodyRecord): void {
    this.destroyBody(rec)
    this.bodies.delete(rec.entity)
    this.byKey.delete(rec.key)
    rec.unignore()
    rec.entity.integrate = rec.integrateWas
    // Only if game code has not replaced it since the last step.
    if (rec.entity.collider === rec.installed) rec.entity.collider = rec.original
  }

  private destroyBody(rec: BodyRecord): void {
    if (rec.id && !this.isDestroyed) this.module.b2DestroyBody(rec.id)
    rec.id = null
    rec.shape = null
  }

  /** An entity left the scene: removed for good, its body goes; moved elsewhere, it waits to come back. */
  private left(entity: Entity): void {
    const rec = this.bodies.get(entity)
    if (!rec) return
    if (entity.removed) this.detach(rec)
    else this.destroyBody(rec)
  }

  // ---- stepping ----

  private step(dt: number): void {
    if (this.isDestroyed) return
    const records = [...this.bodies.values()]
    for (const rec of records) {
      if (rec.entity.removed || !rec.entity.behaviors.includes(rec.behavior)) {
        this.detach(rec)
        continue
      }
      if (!rec.id) this.materialize(rec)
      if (rec.id) this.readEntity(rec)
    }
    this.warnAboutRules()
    this.module.b2World_Step(this.worldId, dt, this.subSteps)

    // Read every moving body first, then write parents before children, so a child's `pos` is
    // taken from its parent's position as just written.
    const moving: BodyRecord[] = []
    for (const rec of this.bodies.values()) {
      if (!rec.id || rec.type === 'static') continue
      this.readBack(rec)
      let depth = 0
      for (let p = rec.entity.parent; p; p = p.parent) depth++
      rec.depth = depth
      moving.push(rec)
    }
    moving.sort((a, b) => a.depth - b.depth)
    for (const rec of moving) this.write(rec, false)
    // Static bodies under a moving body have just been carried along with it.
    if (moving.length) for (const rec of this.bodies.values()) if (rec.id && rec.type === 'static') this.follow(rec)
  }

  /** Before a step: follows collider changes, and passes on what game code changed on the entity. */
  private readEntity(rec: BodyRecord): void {
    const m = this.module
    const { entity, last } = rec
    const id = rec.id!
    if (entity.collider !== rec.installed) this.replaceCollider(rec)
    if (rec.type === 'static') {
      this.follow(rec)
      return
    }
    if (entity.pos.x !== last.px || entity.pos.y !== last.py || entity.rotation !== last.rotation) {
      // Moved by game code: the body jumps to the entity.
      const at = entity.worldPos(this.scratch)
      m.b2Body_SetTransform(id, this.vec(at.x, at.y), this.rotation(entity.rotation))
      this.readBack(rec)
      rec.angle = rec.world.angle
      last.px = entity.pos.x
      last.py = entity.pos.y
      last.rotation = entity.rotation
    }
    if (rec.type === 'kinematic' || entity.vel.x !== last.vx || entity.vel.y !== last.vy) {
      m.b2Body_SetLinearVelocity(id, this.vec(entity.vel.x, entity.vel.y))
    }
    if (rec.type === 'kinematic' || entity.spin !== last.spin) m.b2Body_SetAngularVelocity(id, entity.spin)
  }

  /**
   * Moves a static body to its entity's world position and rotation if either changed since it
   * last did, whether game code moved the entity or a parent body's write-back did.
   */
  private follow(rec: BodyRecord): void {
    const { entity, last } = rec
    const at = entity.worldPos(this.scratch)
    if (at.x === last.px && at.y === last.py && entity.rotation === last.rotation) return
    this.module.b2Body_SetTransform(rec.id!, this.vec(at.x, at.y), this.rotation(entity.rotation))
    this.readBack(rec)
    rec.angle = rec.world.angle
    last.px = at.x
    last.py = at.y
    last.rotation = entity.rotation
  }

  /** Builds the Box2D shape again from a collider game code assigned (or none, for null). */
  private replaceCollider(rec: BodyRecord): void {
    const collider = rec.entity.collider
    const spec = collider ? shapeOf(collider) : null
    if (rec.shape) this.module.b2DestroyShape(rec.shape, true)
    rec.shape = null
    rec.original = collider
    rec.installed = collider ? turningCollider(collider) : null
    rec.spec = spec
    rec.entity.collider = rec.installed
    if (spec) this.buildShape(rec)
  }

  /** Reads the body's world position and angle from Box2D into `rec.world`. */
  private readBack(rec: BodyRecord): void {
    const m = this.module
    const p = m.b2Body_GetPosition(rec.id!)
    const q = m.b2Body_GetRotation(rec.id!)
    rec.world.x = p.x
    rec.world.y = p.y
    rec.world.angle = Math.atan2(q.s, q.c)
    p.delete()
    q.delete()
  }

  /**
   * Writes the body's world position as `pos` relative to the parent, its angle as `rotation`
   * (continuing past ±π rather than jumping), and its velocities as `vel` and `spin`.
   */
  private write(rec: BodyRecord, initial: boolean): void {
    const m = this.module
    const { entity, last, world } = rec
    if (rec.type === 'static') {
      // Static bodies follow the entity, so the entity keeps its own numbers; physics remembers
      // its world position to see when game code moves it.
      const at = entity.worldPos(this.scratch)
      last.px = at.x
      last.py = at.y
      last.rotation = entity.rotation
      return
    }
    const parent = entity.parent ? entity.parent.worldPos(this.scratch) : null
    entity.pos.x = world.x - (parent ? parent.x : 0)
    entity.pos.y = world.y - (parent ? parent.y : 0)
    if (!initial) {
      entity.rotation = last.rotation + wrapAngle(world.angle - rec.angle)
      rec.angle = world.angle
    }
    last.px = entity.pos.x
    last.py = entity.pos.y
    last.rotation = entity.rotation
    const v = m.b2Body_GetLinearVelocity(rec.id!)
    entity.vel.x = v.x
    entity.vel.y = v.y
    v.delete()
    entity.spin = m.b2Body_GetAngularVelocity(rec.id!)
    last.vx = entity.vel.x
    last.vy = entity.vel.y
    last.spin = entity.spin
  }

  private warnAboutRules(): void {
    if (this.warned) return
    for (const rec of this.bodies.values()) {
      if (rec.id && this.game.scene.collisions.matches(rec.entity)) {
        this.warned = true
        console.warn(
          `iio box2d: a collision rule (game.collide) names a tag of an entity with a physics body (tags: ${[...rec.entity.tags].join(', ')}). ` +
            'Collision rules skip physics bodies; use physics contacts for them instead.',
        )
        return
      }
    }
  }

  // ---- the body handle ----

  private handle(rec: BodyRecord): Body {
    const physics = this
    const m = this.module
    const live = () => (rec.id && !physics.isDestroyed ? rec.id : null)
    return {
      entity: rec.entity,
      get valid() {
        return live() !== null
      },
      get id() {
        return live()
      },
      get type() {
        return rec.type
      },
      set type(type: BodyType) {
        if (!BODY_TYPES.includes(type)) throw new RangeError(`iio box2d: body type must be dynamic, kinematic or static, got ${String(type)}`)
        rec.type = type
        const id = live()
        if (!id) return
        m.b2Body_SetType(id, physics.b2Type(type))
        physics.readBack(rec)
        rec.angle = rec.world.angle
        physics.write(rec, true)
      },
      get velocity(): Vec2 {
        const id = live()
        if (!id) return new Vec2()
        const v = m.b2Body_GetLinearVelocity(id)
        const out = new Vec2(v.x, v.y)
        v.delete()
        return out
      },
      set velocity(value: VecInput) {
        const id = live()
        if (!id) return
        const [x, y] = xy(value)
        rec.entity.vel.x = x
        rec.entity.vel.y = y
        m.b2Body_SetLinearVelocity(id, physics.vec(x, y))
        rec.last.vx = x
        rec.last.vy = y
      },
      get angularVelocity() {
        const id = live()
        return id ? m.b2Body_GetAngularVelocity(id) : 0
      },
      set angularVelocity(value: number) {
        const id = live()
        if (!id) return
        rec.entity.spin = value
        m.b2Body_SetAngularVelocity(id, value)
        rec.last.spin = value
      },
      get awake() {
        const id = live()
        return id ? m.b2Body_IsAwake(id) : false
      },
      set awake(value: boolean) {
        const id = live()
        if (id) m.b2Body_SetAwake(id, value)
      },
      get enabled() {
        const id = live()
        return id ? m.b2Body_IsEnabled(id) : false
      },
      set enabled(value: boolean) {
        const id = live()
        if (!id) return
        if (value) m.b2Body_Enable(id)
        else m.b2Body_Disable(id)
      },
      applyForce(force, point) {
        const id = live()
        if (!id) return
        const [fx, fy] = xy(force)
        if (point === undefined) m.b2Body_ApplyForceToCenter(id, physics.vec(fx, fy), true)
        else m.b2Body_ApplyForce(id, physics.vec(fx, fy), physics.vec2(...xy(point)), true)
      },
      applyImpulse(impulse, point) {
        const id = live()
        if (!id) return
        const [ix, iy] = xy(impulse)
        if (point === undefined) m.b2Body_ApplyLinearImpulseToCenter(id, physics.vec(ix, iy), true)
        else m.b2Body_ApplyLinearImpulse(id, physics.vec(ix, iy), physics.vec2(...xy(point)), true)
        // The impulse changed the velocity at once; keep the entity's in step.
        const v = m.b2Body_GetLinearVelocity(id)
        rec.entity.vel.x = rec.last.vx = v.x
        rec.entity.vel.y = rec.last.vy = v.y
        v.delete()
        rec.entity.spin = rec.last.spin = m.b2Body_GetAngularVelocity(id)
      },
      applyTorque(torque) {
        const id = live()
        if (id) m.b2Body_ApplyTorque(id, torque, true)
      },
      setTransform(position, rotation) {
        const id = live()
        if (!id) return
        const [x, y] = xy(position)
        const turn = rotation ?? rec.entity.rotation
        const parent = rec.entity.parent ? rec.entity.parent.worldPos(physics.scratch) : null
        rec.entity.pos.x = x - (parent ? parent.x : 0)
        rec.entity.pos.y = y - (parent ? parent.y : 0)
        rec.entity.rotation = turn
        m.b2Body_SetTransform(id, physics.vec(x, y), physics.rotation(turn))
        physics.readBack(rec)
        rec.angle = rec.world.angle
        const { last } = rec
        last.rotation = turn
        if (rec.type === 'static') {
          last.px = x
          last.py = y
        } else {
          last.px = rec.entity.pos.x
          last.py = rec.entity.pos.y
        }
      },
    }
  }

  // ---- helpers ----

  private checkAlive(): void {
    if (this.isDestroyed) throw new Error('iio box2d: this physics world has been destroyed')
  }

  private b2Type(type: BodyType): b2BodyType {
    const t = this.module.b2BodyType
    return type === 'dynamic' ? t.b2_dynamicBody : type === 'kinematic' ? t.b2_kinematicBody : t.b2_staticBody
  }

  /** The shared scratch vector, set to (x, y). Box2D copies it, so it is only good until the next call. */
  private vec(x: number, y: number): b2Vec2 {
    this.v.x = x
    this.v.y = y
    return this.v
  }

  /** A second scratch vector, for calls that take two. */
  private vec2(x: number, y: number): b2Vec2 {
    this.v2.x = x
    this.v2.y = y
    return this.v2
  }

  /** The shared scratch rotation, set to `angle` exactly (Box2D's own `b2MakeRot` approximates). */
  private rotation(angle: number): b2Rot {
    this.rot.c = Math.cos(angle)
    this.rot.s = Math.sin(angle)
    return this.rot
  }
}

/** The angle brought into (-π, π]. */
function wrapAngle(a: number): number {
  const turn = Math.PI * 2
  const w = a - turn * Math.floor((a + Math.PI) / turn)
  return w === -Math.PI ? Math.PI : w
}

function xy(v: VecInput): [number, number] {
  return Array.isArray(v) ? [(v as readonly number[])[0]!, (v as readonly number[])[1]!] : [(v as XY).x, (v as XY).y]
}
