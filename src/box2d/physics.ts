/**
 * The physics world behind `box2d()`: bodies as entity behaviours, stepping and syncing with
 * entities, static ground from tiles, and every Box2D value's lifetime.
 */
import type { b2BodyId, b2BodyType, b2QueryFilter, b2ShapeDef, b2ShapeId, b2Rot, b2Vec2, b2WorldId, Box2DModule } from 'box2d3-wasm'
import { boundsOf, containsPoint, overlap, resolveCollider, type Collider, type Shape2D } from '../kernel/collision/collider.js'
import type { Behavior, Entity } from '../entity/entity.js'
import type { Game } from '../entity/game.js'
import { Vec2, Vec3, type XY } from '../kernel/math/vec.js'
import { DebugDrawer, type DebugDrawOptions } from './debugDraw.js'
import {
  axisAngle,
  checkLimits,
  setFrames,
  xy,
  type DistanceJoint,
  type Joint,
  type JointEnd,
  type JointKind,
  type JointMaker,
  type MotorJoint,
  type PrismaticJoint,
  type RevoluteJoint,
  type Spring,
  type VecInput,
  type WeldJoint,
  type WheelJoint,
} from './joints.js'
import { createShape, placeShape, shapeOf, turningCollider, type ShapeSpec } from './shapes.js'
import { outline, type Rect } from './solids.js'

/**
 * What `box2d()` needs from a game. A `Game` has all of it; a server can supply its own around a
 * `Scene`. `onDraw` is only needed for `debugDraw`.
 */
export type PhysicsGame = Pick<Game, 'projection' | 'scene' | 'onAfterUpdate' | 'onRemove' | 'onDestroy'> &
  Partial<Pick<Game, 'onDraw' | 'destroyed'>>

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

export type { VecInput }

/** Where two bodies touch, from `onContact`. */
export interface Contact {
  /** A point where they touch, in the world (the middle of `points` when there are two). */
  readonly point: Vec2
  /** Every point where they touch: one or two. */
  readonly points: readonly Vec2[]
  /** Unit normal pointing from the first entity towards the second. */
  readonly normal: Vec2
}

/** The closest hit of `physics.raycast()`. */
export interface RayHit {
  /** The entity hit: its body's, or the tile `solids()` made ground from. Null for bodies iio did not make. */
  readonly entity: Entity | null
  /** Where the ray hits, in world units. */
  readonly point: Vec2
  /** The surface's unit normal at the hit, facing the ray. */
  readonly normal: Vec2
  /** How far along the ray the hit is, from 0 at `from` to 1 at `to`. */
  readonly fraction: number
}

/** A body being dragged by `physics.drag()`. */
export interface Drag {
  /** The entity whose body is being dragged. */
  readonly entity: Entity
  /** False once released, or once the body is gone. */
  readonly valid: boolean
  /** Moves the point the body is pulled towards. */
  moveTo(point: VecInput): void
  /** Lets go. Calling it again does nothing. */
  release(): void
}

/** Options for `physics.drag()`. */
export interface DragOptions {
  /** The most force the pull uses. Defaults to 1000 times the body's mass. */
  readonly maxForce?: number
  /** How stiffly it pulls. Defaults to 5 hertz, damping 0.7. */
  readonly spring?: Spring
}

/** Called by `onContact` with the entities tagged `a` and `b` (in that order) and where they touch. */
export type ContactHandler = (a: Entity, b: Entity, contact: Contact) => void
/** Called by `onContactEnd`, `onSensor` and `onSensorEnd` with the two entities, in the order the rule's tags give. */
export type PairHandler = (a: Entity, b: Entity) => void

/**
 * An entity's Box2D body, from `physics.bodyOf(entity)`. Positions and vectors are in world units.
 * Once the body is gone (its entity removed, its behaviour taken off, or the world destroyed),
 * `valid` is false, reads return zero and changes do nothing.
 */
export interface Body {
  /** The entity the body belongs to. */
  readonly entity: Entity
  /** Whether the body still exists. */
  readonly valid: boolean
  /** The Box2D body's id, for Box2D calls iio does not wrap (ids need no freeing); null once it is gone. */
  readonly id: b2BodyId | null
  /** The body's type. Setting it changes the Box2D body's type in place; throws on an unknown type. */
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
  /** The entities it was made from, placed, so queries can name the ones involved. */
  readonly parts: readonly GroundPart[]
  /** The parts merged into chains (box colliders), which contacts find by where they touch. */
  readonly tiles: readonly GroundPart[]
  /** The other parts, each a Box2D shape of its own, by shape id. */
  readonly shapes: ReadonlyMap<string, Entity>
}

interface GroundPart {
  readonly entity: Entity
  readonly shape: Shape2D
}

interface JointRecord {
  readonly kind: JointKind
  readonly a: Entity | null
  readonly b: Entity | null
  id: import('box2d3-wasm').b2JointId | null
}

interface Rule<F> {
  readonly a: string
  readonly b: string
  readonly fn: F
}

/**
 * A body touching ground from `solids()`. Box2D sees one contact for a whole merged run of tiles,
 * so physics follows which tiles its points are on, to report each tile the body moves onto or off.
 */
interface GroundTouch {
  readonly contactId: import('box2d3-wasm').b2ContactId
  readonly ground: GroundRecord
  /** The ground's shape in the contact: a chain segment along merged tiles, or one part's own shape. */
  readonly groundShape: b2ShapeId
  /** Whether the ground is Box2D's first shape, which the normal points away from. */
  readonly groundIsA: boolean
  readonly other: Entity
  /** The tiles under the contact points, with the contact as last read. */
  tiles: Map<Entity, Contact>
}

/** How far a contact point may be from a tile and still be on it: Box2D's contact slop, doubled. */
const TOUCH_SLOP = 0.01

/** One event read from Box2D, before handlers run. */
interface PairEvent {
  readonly a: Entity
  readonly b: Entity
  readonly contact: Contact | null
}

const BODY_TYPES: readonly BodyType[] = ['dynamic', 'kinematic', 'static']

export class Physics {
  readonly module: Box2DModule
  readonly worldId: b2WorldId
  readonly gravity: { readonly x: number; readonly y: number }
  readonly subSteps: number
  private readonly game: PhysicsGame
  private readonly bodies = new Map<Entity, BodyRecord>()
  /** Bodies waiting for their entity to join the scene. */
  private readonly pending = new Set<BodyRecord>()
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
  private readonly contactRules = new Set<Rule<ContactHandler>>()
  private readonly contactEndRules = new Set<Rule<PairHandler>>()
  private readonly sensorRules = new Set<Rule<PairHandler>>()
  private readonly sensorEndRules = new Set<Rule<PairHandler>>()
  private readonly joints = new Set<JointRecord>()
  /** Touches on `solids()` ground, by the pair of shapes. */
  private readonly groundTouches = new Map<string, GroundTouch>()
  /** A static body at the origin with no shapes: the world end of joints and drags. */
  private worldBody: b2BodyId | null = null
  private readonly queryFilter: b2QueryFilter
  private drawer: DebugDrawer | null = null
  private drawOptions: boolean | DebugDrawOptions = false
  private stopDrawing: (() => void) | null = null
  readonly joint: JointMaker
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
    this.queryFilter = module.b2DefaultQueryFilter()
    this.joint = this.jointMaker()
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
    const others: { spec: ShapeSpec; entity: Entity }[] = []
    const parts: GroundPart[] = []
    const tiles: GroundPart[] = []
    const shapes = new Map<string, Entity>()
    for (const e of this.game.scene.find(tag)) {
      if (!e.collider || this.bodies.has(e)) continue
      const at = e.worldPos(this.scratch)
      const part = { entity: e, shape: resolveCollider(e.collider, at, e.rotation) }
      parts.push(part)
      if ('box' in e.collider) {
        tiles.push(part)
        const [w, h] = e.collider.box
        const [ox, oy] = e.collider.offset ?? [0, 0]
        rects.push({ minX: at.x + ox - w / 2, minY: at.y + oy - h / 2, maxX: at.x + ox + w / 2, maxY: at.y + oy + h / 2 })
      } else {
        // A circle's offset does not turn in iio, so neither does its place here.
        const spec = shapeOf(e.collider)
        others.push({ entity: e, spec: 'circle' in e.collider ? placeShape(spec, at.x, at.y, 0) : placeShape(spec, at.x, at.y, e.rotation) })
      }
    }
    const ground: GroundRecord = { key: this.nextKey++, tag, id: null, parts, tiles, shapes }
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
      for (const { spec, entity } of others) shapes.set(shapeKey(createShape(m, id, def, spec)), entity)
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
    this.debugDraw = false
    for (const rec of [...this.bodies.values()]) this.detach(rec)
    for (const j of this.joints) j.id = null
    this.joints.clear()
    for (const set of [this.contactRules, this.contactEndRules, this.sensorRules, this.sensorEndRules]) set.clear()
    for (const r of this.byKey.values()) r.id = null
    this.byKey.clear()
    this.isDestroyed = true
    for (const stop of this.stops) stop()
    if (this.module.b2World_IsValid(this.worldId)) this.module.b2DestroyWorld(this.worldId)
    this.v.delete()
    this.v2.delete()
    this.rot.delete()
    this.queryFilter.delete()
  }

  /** The entity whose body has this id, or null for ground from `solids()` and bodies iio did not make. */
  entityOf(bodyId: b2BodyId): Entity | null {
    const rec = this.byKey.get(this.module.b2Body_GetUserData(bodyId))
    return rec && 'entity' in rec ? rec.entity : null
  }

  /** Every entity with a Box2D body. */
  entities(): Entity[] {
    this.settle()
    return [...this.bodies.values()].filter((r) => r.id).map((r) => r.entity)
  }

  // ---- contacts and sensors ----

  /**
   * Calls `fn` when a body tagged `a` starts touching one tagged `b`, with where they touch. The
   * normal points from the first entity to the second. On ground from `solids()` each tile counts on
   * its own: sliding onto the next tile begins a contact with it. Returns a function that removes the rule.
   */
  onContact(a: string, b: string, fn: ContactHandler): () => void {
    return this.addRule(this.contactRules, a, b, fn)
  }

  /** Calls `fn` when bodies tagged `a` and `b` stop touching. Not called for bodies that were removed. */
  onContactEnd(a: string, b: string, fn: PairHandler): () => void {
    return this.addRule(this.contactEndRules, a, b, fn)
  }

  /** Calls `fn` when a body tagged `visitor` starts overlapping a `sensor` body tagged `sensor`. */
  onSensor(sensor: string, visitor: string, fn: PairHandler): () => void {
    return this.addRule(this.sensorRules, sensor, visitor, fn)
  }

  /** Calls `fn` when a body tagged `visitor` stops overlapping a sensor tagged `sensor`. */
  onSensorEnd(sensor: string, visitor: string, fn: PairHandler): () => void {
    return this.addRule(this.sensorEndRules, sensor, visitor, fn)
  }

  private addRule<F>(set: Set<Rule<F>>, a: string, b: string, fn: F): () => void {
    this.checkAlive()
    const tracking = this.contactRules.size > 0 || this.contactEndRules.size > 0
    const rule: Rule<F> = { a, b, fn }
    set.add(rule)
    if (!tracking && (this.contactRules.size || this.contactEndRules.size)) this.followGroundTouches()
    return () => set.delete(rule)
  }

  /**
   * Starts following the bodies already touching `solids()` ground, as contacts begun before any
   * rule was there to see them, so a body resting on one tile when a rule is added is reported
   * when it moves onto the next, and not for the tile it is already on.
   */
  private followGroundTouches(): void {
    const m = this.module
    this.groundTouches.clear()
    for (const ground of this.grounds()) {
      const id = ground.id!
      const contacts = m.b2Body_GetContactData(id, m.b2Body_GetContactCapacity(id)) as import('box2d3-wasm').b2ContactData[]
      for (const data of contacts) {
        const shapeA = data.shapeIdA
        const shapeB = data.shapeIdB
        const contactId = data.contactId
        const touching = data.manifold.pointCount > 0
        data.delete()
        if (!touching) continue
        const recA = this.recordOfShape(shapeA)
        const recB = this.recordOfShape(shapeB)
        const groundIsA = recA === ground
        const other = groundIsA ? recB : recA
        if (!other || !('entity' in other)) continue
        const contact = this.readContact(shapeA, contactId)
        if (!contact) continue
        const groundShape = groundIsA ? shapeA : shapeB
        this.groundTouches.set(shapePairKey(shapeA, shapeB), {
          contactId,
          ground,
          groundShape,
          groundIsA,
          other: other.entity,
          tiles: touched(ground, groundShape, contact),
        })
      }
    }
  }

  /** Reads the step's contact and sensor events, then runs the matching handlers. */
  private dispatchEvents(): void {
    const m = this.module
    const begins: PairEvent[] = []
    const ends: PairEvent[] = []
    const sensorBegins: PairEvent[] = []
    const sensorEnds: PairEvent[] = []
    if (this.contactRules.size || this.contactEndRules.size) this.readContacts(begins, ends)
    else this.groundTouches.clear()
    if (this.sensorRules.size || this.sensorEndRules.size) {
      const events = m.b2World_GetSensorEvents(this.worldId)
      for (let k = 0; k < events.beginCount; k++) {
        const e = events.GetBeginEvent(k)
        const event = this.pairEvent(e.sensorShapeId, e.visitorShapeId)
        if (event) sensorBegins.push(event)
      }
      for (let k = 0; k < events.endCount; k++) {
        const e = events.GetEndEvent(k)
        const event = this.pairEvent(e.sensorShapeId, e.visitorShapeId)
        if (event) sensorEnds.push(event)
      }
      events.delete()
    }
    // Handlers may change the world, so they run only once every event has been read. One that
    // throws does not stop the rest; its error is rethrown after.
    let failure: { error: unknown } | null = null
    const run = (fn: () => void) => {
      try {
        fn()
      } catch (error) {
        failure ??= { error }
      }
    }
    for (const event of begins) {
      for (const rule of [...this.contactRules]) {
        const order = this.match(rule, event)
        if (!order) continue
        const contact = order === 1 ? event.contact! : flip(event.contact!)
        const [first, second] = order === 1 ? [event.a, event.b] : [event.b, event.a]
        run(() => rule.fn(first, second, contact))
      }
    }
    for (const [events, rules] of [
      [ends, this.contactEndRules],
      [sensorBegins, this.sensorRules],
      [sensorEnds, this.sensorEndRules],
    ] as const) {
      for (const event of events) {
        for (const rule of [...rules]) {
          // Sensor rules keep the sensor first.
          const order = rules === this.contactEndRules ? this.match(rule, event) : this.matchInOrder(rule, event)
          if (!order) continue
          run(() => (order === 1 ? rule.fn(event.a, event.b) : rule.fn(event.b, event.a)))
        }
      }
    }
    if (failure) throw (failure as { error: unknown }).error
  }

  /** 1 if the event matches the rule as it is, -1 if the other way round, 0 if not at all. */
  private match(rule: Rule<unknown>, event: PairEvent): 0 | 1 | -1 {
    if (event.a.removed || event.b.removed) return 0
    if (event.a.has(rule.a) && event.b.has(rule.b)) return 1
    if (event.b.has(rule.a) && event.a.has(rule.b)) return -1
    return 0
  }

  private matchInOrder(rule: Rule<unknown>, event: PairEvent): 0 | 1 {
    return !event.a.removed && !event.b.removed && event.a.has(rule.a) && event.b.has(rule.b) ? 1 : 0
  }

  /**
   * Reads the step's contact begin and end events. Contacts between bodies become events as they
   * are. Contacts with ground from `solids()` are followed across tiles: what is reported is the
   * change in which tiles each body touches over the step, so crossing from one tile to the next
   * begins the new tile and ends the old one, and nothing is reported for a tile still touched.
   */
  private readContacts(begins: PairEvent[], ends: PairEvent[]): void {
    const m = this.module
    const before = this.tilePairs()
    const events = m.b2World_GetContactEvents(this.worldId)
    for (let k = 0; k < events.endCount; k++) {
      const e = events.GetEndEvent(k)
      const key = shapePairKey(e.shapeIdA, e.shapeIdB)
      if (this.groundTouches.has(key)) this.groundTouches.delete(key)
      else {
        const event = this.pairEvent(e.shapeIdA, e.shapeIdB)
        if (event) ends.push(event)
      }
    }
    for (let k = 0; k < events.beginCount; k++) {
      const e = events.GetBeginEvent(k)
      const shapeA = e.shapeIdA
      const shapeB = e.shapeIdB
      const contactId = e.contactId
      e.delete()
      const recA = m.b2Shape_IsValid(shapeA) ? this.recordOfShape(shapeA) : undefined
      const recB = m.b2Shape_IsValid(shapeB) ? this.recordOfShape(shapeB) : undefined
      if (!recA || !recB || !m.b2Contact_IsValid(contactId)) continue
      if ('entity' in recA && 'entity' in recB) {
        const contact = this.readContact(shapeA, contactId)
        if (contact) begins.push({ a: recA.entity, b: recB.entity, contact })
      } else if ('entity' in recA !== 'entity' in recB) {
        const groundIsA = !('entity' in recA)
        const ground = (groundIsA ? recA : recB) as GroundRecord
        const other = ((groundIsA ? recB : recA) as BodyRecord).entity
        const groundShape = groundIsA ? shapeA : shapeB
        this.groundTouches.set(shapePairKey(shapeA, shapeB), { contactId, ground, groundShape, groundIsA, other, tiles: new Map() })
      }
    }
    events.delete()
    // Where each ground touch is now; one Box2D has dropped without an end event is gone.
    for (const [key, touch] of this.groundTouches) {
      if (!m.b2Contact_IsValid(touch.contactId)) {
        this.groundTouches.delete(key)
        continue
      }
      const data = m.b2Contact_GetData(touch.contactId)
      const shapeA = data.shapeIdA
      data.delete()
      const contact = this.readContact(shapeA, touch.contactId)
      touch.tiles = contact ? touched(touch.ground, touch.groundShape, contact) : new Map()
    }
    const after = this.tilePairs()
    for (const [key, pair] of after) if (!before.has(key)) begins.push(pair)
    for (const [key, pair] of before) if (!after.has(key)) ends.push({ a: pair.a, b: pair.b, contact: null })
  }

  /** Every body-and-tile pair touching now, in Box2D's order, keyed so a step's changes can be found. */
  private tilePairs(): Map<string, PairEvent> {
    const out = new Map<string, PairEvent>()
    for (const touch of this.groundTouches.values()) {
      for (const [tile, contact] of touch.tiles) {
        const key = `${touch.other.id}:${tile.id}:${touch.groundIsA ? 'a' : 'b'}`
        if (out.has(key)) continue
        out.set(key, touch.groundIsA ? { a: tile, b: touch.other, contact } : { a: touch.other, b: tile, contact })
      }
    }
    return out
  }

  /** A contact's points and normal (from Box2D's first shape to its second), or null if it has gone. */
  private readContact(shapeA: b2ShapeId, contactId: import('box2d3-wasm').b2ContactId): Contact | null {
    const m = this.module
    if (!m.b2Contact_IsValid(contactId) || !m.b2Shape_IsValid(shapeA)) return null
    const data = m.b2Contact_GetData(contactId)
    const manifold = data.manifold
    const normal = new Vec2(manifold.normal.x, manifold.normal.y)
    // Manifold anchors are relative to the first body's origin, in world axes.
    const origin = m.b2Body_GetPosition(m.b2Shape_GetBody(shapeA))
    const points: Vec2[] = []
    for (let i = 0; i < manifold.pointCount; i++) {
      const p = manifold.GetPoint(i)
      points.push(new Vec2(origin.x + p.anchorA.x, origin.y + p.anchorA.y))
      p.delete()
    }
    const point = points.length ? new Vec2(points.reduce((t, p) => t + p.x, 0) / points.length, points.reduce((t, p) => t + p.y, 0) / points.length) : new Vec2(origin.x, origin.y)
    origin.delete()
    data.delete()
    return { point, points, normal }
  }

  /** An event between two shapes, for ground naming the tile nearest the other body. */
  private pairEvent(shapeA: b2ShapeId, shapeB: b2ShapeId): PairEvent | null {
    const m = this.module
    if (!m.b2Shape_IsValid(shapeA) || !m.b2Shape_IsValid(shapeB)) return null
    const near = (other: b2ShapeId) => {
      const p = m.b2Body_GetPosition(m.b2Shape_GetBody(other))
      const out = { x: p.x, y: p.y }
      p.delete()
      return out
    }
    const pb = near(shapeB)
    const pa = near(shapeA)
    const a = this.entityOfShape(shapeA, pb.x, pb.y)
    const b = this.entityOfShape(shapeB, pa.x, pa.y)
    return a && b ? { a, b, contact: null } : null
  }

  /** The entity a shape belongs to; for ground from `solids()`, the tile nearest (x, y). */
  private entityOfShape(shape: b2ShapeId, x: number, y: number): Entity | null {
    const m = this.module
    const rec = this.byKey.get(m.b2Body_GetUserData(m.b2Shape_GetBody(shape)))
    if (!rec) return null
    if ('entity' in rec) return rec.entity
    return rec.shapes.get(shapeKey(shape)) ?? nearestPart(rec.tiles, x, y)
  }

  // ---- queries ----

  /** The closest entity a ray from `from` to `to` hits, or null if it hits nothing. */
  raycast(from: VecInput, to: VecInput): RayHit | null {
    this.checkAlive()
    this.settle()
    const m = this.module
    const [fx, fy] = xy(from)
    const [tx, ty] = xy(to)
    const result = m.b2World_CastRayClosest(this.worldId, this.vec(fx, fy), this.vec2(tx - fx, ty - fy), this.queryFilter)
    try {
      if (!result.hit) return null
      const point = new Vec2(result.point.x, result.point.y)
      return {
        entity: this.entityOfShape(result.shapeId, point.x, point.y),
        point,
        normal: new Vec2(result.normal.x, result.normal.y),
        fraction: result.fraction,
      }
    } finally {
      result.delete()
    }
  }

  /** Entities whose bodies (or ground tiles) cover the point. */
  at(point: VecInput): Entity[] {
    this.checkAlive()
    this.settle()
    const [x, y] = xy(point)
    const out = new Set<Entity>()
    for (const shape of this.shapesAt(x, y)) {
      const rec = this.recordOfShape(shape)
      if (rec && 'entity' in rec && !rec.entity.removed) out.add(rec.entity)
    }
    for (const ground of this.grounds()) {
      for (const part of ground.parts) if (!part.entity.removed && containsPoint(part.shape, { x, y })) out.add(part.entity)
    }
    return [...out]
  }

  /** Entities whose bodies (or ground tiles) overlap the box from `min` to `max`. */
  inBox(min: VecInput, max: VecInput): Entity[] {
    this.checkAlive()
    this.settle()
    const m = this.module
    const [x0, y0] = xy(min)
    const [x1, y1] = xy(max)
    const out = new Set<Entity>()
    const proxy = new m.b2ShapeProxy()
    const corners = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ] as const
    corners.forEach(([cx, cy], i) => proxy.setPoint(i, this.vec(cx, cy)))
    proxy.count = 4
    proxy.radius = 0
    m.b2World_OverlapShape(this.worldId, this.vec(0, 0), proxy, this.queryFilter, (hit: { shapeId: b2ShapeId }) => {
      const rec = this.recordOfShape(hit.shapeId)
      if (rec && 'entity' in rec && !rec.entity.removed) out.add(rec.entity)
      return true
    })
    proxy.delete()
    const box: Shape2D = { kind: 'box', x: (x0 + x1) / 2, y: (y0 + y1) / 2, hw: Math.abs(x1 - x0) / 2, hh: Math.abs(y1 - y0) / 2 }
    for (const ground of this.grounds()) {
      for (const part of ground.parts) if (!part.entity.removed && overlap(part.shape, box)) out.add(part.entity)
    }
    return [...out]
  }

  /**
   * Creates the bodies of entities that have joined the scene since the last step (an entity's
   * behaviours start before `game.add` puts it in the scene), so queries see them straight away.
   */
  private settle(): void {
    for (const rec of [...this.pending]) this.materialize(rec)
  }

  /** Shapes containing a point. */
  private shapesAt(x: number, y: number): b2ShapeId[] {
    const m = this.module
    const aabb = new m.b2AABB()
    aabb.lowerBound = this.vec(x - 1e-3, y - 1e-3)
    aabb.upperBound = this.vec(x + 1e-3, y + 1e-3)
    const found: b2ShapeId[] = []
    m.b2World_OverlapAABB(this.worldId, this.vec2(0, 0), aabb, this.queryFilter, (hit: { shapeId: b2ShapeId }) => {
      found.push(hit.shapeId)
      return true
    })
    aabb.delete()
    const p = this.vec(x, y)
    return found.filter((s) => m.b2Shape_TestPoint(s, p))
  }

  private recordOfShape(shape: b2ShapeId): BodyRecord | GroundRecord | undefined {
    const m = this.module
    return this.byKey.get(m.b2Body_GetUserData(m.b2Shape_GetBody(shape)))
  }

  private grounds(): GroundRecord[] {
    return [...this.byKey.values()].filter((r): r is GroundRecord => 'parts' in r && r.id !== null)
  }

  // ---- dragging ----

  /**
   * Grabs the dynamic body under `point` and pulls that point of it towards wherever `moveTo` says,
   * with a spring (a Box2D motor joint). Returns null if no dynamic body is there.
   */
  drag(point: VecInput, options: DragOptions = {}): Drag | null {
    this.checkAlive()
    this.settle()
    const m = this.module
    const [x, y] = xy(point)
    let rec: BodyRecord | null = null
    for (const shape of this.shapesAt(x, y)) {
      const r = this.recordOfShape(shape)
      if (r && 'entity' in r && r.type === 'dynamic' && r.id && !r.entity.removed) {
        rec = r
        break
      }
    }
    if (!rec) return null
    const body = this.endOf(rec.entity)
    const def = m.b2DefaultMotorJointDef()
    setFrames(m, def.base, this.endOf(null), body, [x, y], [x, y], body.angle, false)
    def.linearHertz = options.spring?.hertz ?? 5
    def.linearDampingRatio = options.spring?.damping ?? 0.7
    def.maxSpringForce = options.maxForce ?? 1000 * Math.max(m.b2Body_GetMass(body.id), 1e-3)
    def.angularHertz = 0
    def.maxSpringTorque = 0
    def.maxVelocityForce = 0
    def.maxVelocityTorque = 0
    const joint = this.addJoint('motor', null, rec.entity, m.b2CreateMotorJoint(this.worldId, def))
    def.delete()
    m.b2Body_SetAwake(body.id, true)
    const physics = this
    const entity = rec.entity
    return {
      entity,
      get valid() {
        return physics.liveJoint(joint) !== null
      },
      moveTo(to) {
        const id = physics.liveJoint(joint)
        if (!id) return
        const [tx, ty] = xy(to)
        const frame = m.b2Joint_GetLocalFrameA(id)
        frame.p = physics.vec(tx, ty)
        m.b2Joint_SetLocalFrameA(id, frame)
        frame.delete()
        m.b2Joint_WakeBodies(id)
      },
      release() {
        physics.removeJoint(joint)
      },
    }
  }

  // ---- joints ----

  private jointMaker(): JointMaker {
    const m = this.module
    const spring = (s: Spring | undefined, fallback?: Spring) => {
      const use = s ?? fallback
      return use ? { on: use.hertz > 0, hertz: use.hertz, damping: use.damping ?? 0.7 } : { on: false, hertz: 0, damping: 0.7 }
    }
    const start = (a: Entity | null, b: Entity | null, at: VecInput | undefined) => {
      if (!a && !b) throw new Error('iio box2d: a joint needs at least one entity')
      const ea = this.endOf(a)
      const eb = this.endOf(b)
      const first = a ? ea : eb
      const point = at ? xy(at) : ([first.x, first.y] as [number, number])
      return { ea, eb, point }
    }
    return {
      revolute: (a, b, o = {}) => {
        checkLimits(o.limits)
        const { ea, eb, point } = start(a, b, o.at)
        const def = m.b2DefaultRevoluteJointDef()
        setFrames(m, def.base, ea, eb, point, point, 0, o.collide ?? false)
        def.enableLimit = o.limits !== undefined
        def.lowerAngle = o.limits?.[0] ?? 0
        def.upperAngle = o.limits?.[1] ?? 0
        def.enableMotor = o.motor !== undefined
        def.motorSpeed = o.motor?.speed ?? 0
        def.maxMotorTorque = o.motor?.maxTorque ?? 0
        const sp = spring(o.spring)
        def.enableSpring = sp.on
        def.hertz = sp.hertz
        def.dampingRatio = sp.damping
        const rec = this.addJoint('revolute', a, b, m.b2CreateRevoluteJoint(this.worldId, def))
        def.delete()
        const physics = this
        return this.jointHandle(rec, {
          get motorSpeed() {
            const id = physics.liveJoint(rec)
            return id ? m.b2RevoluteJoint_GetTargetMotorSpeed(id) : 0
          },
          set motorSpeed(v: number) {
            const id = physics.liveJoint(rec)
            if (!id) return
            m.b2RevoluteJoint_SetTargetMotorSpeed(id, v)
            m.b2Joint_WakeBodies(id)
          },
          get angle() {
            const id = physics.liveJoint(rec)
            return id ? m.b2RevoluteJoint_GetCurrentAngle(id) : 0
          },
        }) as RevoluteJoint
      },
      prismatic: (a, b, o = {}) => {
        checkLimits(o.limits)
        const angle = axisAngle(o.axis, [1, 0])
        const { ea, eb, point } = start(a, b, o.at)
        const def = m.b2DefaultPrismaticJointDef()
        setFrames(m, def.base, ea, eb, point, point, angle, o.collide ?? false)
        def.enableLimit = o.limits !== undefined
        def.lowerTranslation = o.limits?.[0] ?? 0
        def.upperTranslation = o.limits?.[1] ?? 0
        def.enableMotor = o.motor !== undefined
        def.motorSpeed = o.motor?.speed ?? 0
        def.maxMotorForce = o.motor?.maxForce ?? 0
        const sp = spring(o.spring)
        def.enableSpring = sp.on
        def.hertz = sp.hertz
        def.dampingRatio = sp.damping
        const rec = this.addJoint('prismatic', a, b, m.b2CreatePrismaticJoint(this.worldId, def))
        def.delete()
        const physics = this
        return this.jointHandle(rec, {
          get motorSpeed() {
            const id = physics.liveJoint(rec)
            return id ? m.b2PrismaticJoint_GetTargetMotorSpeed(id) : 0
          },
          set motorSpeed(v: number) {
            const id = physics.liveJoint(rec)
            if (!id) return
            m.b2PrismaticJoint_SetTargetMotorSpeed(id, v)
            m.b2Joint_WakeBodies(id)
          },
          get translation() {
            const id = physics.liveJoint(rec)
            return id ? m.b2PrismaticJoint_GetCurrentTranslation(id) : 0
          },
        }) as PrismaticJoint
      },
      wheel: (a, b, o = {}) => {
        checkLimits(o.limits)
        const angle = axisAngle(o.axis, [0, 1])
        const { ea, eb, point } = start(a, b, o.at)
        const def = m.b2DefaultWheelJointDef()
        // Box2D's wheel joint puts the wheel second.
        setFrames(m, def.base, eb, ea, point, point, angle, o.collide ?? false)
        def.enableLimit = o.limits !== undefined
        def.lowerTranslation = o.limits?.[0] ?? 0
        def.upperTranslation = o.limits?.[1] ?? 0
        def.enableMotor = o.motor !== undefined
        def.motorSpeed = o.motor?.speed ?? 0
        def.maxMotorTorque = o.motor?.maxTorque ?? 0
        const sp = spring(o.spring, { hertz: 4 })
        def.enableSpring = sp.on
        def.hertz = sp.hertz
        def.dampingRatio = sp.damping
        const rec = this.addJoint('wheel', a, b, m.b2CreateWheelJoint(this.worldId, def))
        def.delete()
        const physics = this
        return this.jointHandle(rec, {
          get motorSpeed() {
            const id = physics.liveJoint(rec)
            return id ? m.b2WheelJoint_GetTargetMotorSpeed(id) : 0
          },
          set motorSpeed(v: number) {
            const id = physics.liveJoint(rec)
            if (!id) return
            m.b2WheelJoint_SetTargetMotorSpeed(id, v)
            m.b2Joint_WakeBodies(id)
          },
        }) as WheelJoint
      },
      distance: (a, b, o = {}) => {
        checkLimits(o.limits)
        if (!a && !b) throw new Error('iio box2d: a joint needs at least one entity')
        const ea = this.endOf(a)
        const eb = this.endOf(b)
        const from = o.from ? xy(o.from) : ([ea.x, ea.y] as [number, number])
        const to = o.to ? xy(o.to) : ([eb.x, eb.y] as [number, number])
        const def = m.b2DefaultDistanceJointDef()
        setFrames(m, def.base, ea, eb, from, to, 0, o.collide ?? false)
        def.length = o.length ?? Math.hypot(to[0] - from[0], to[1] - from[1])
        def.enableLimit = o.limits !== undefined
        if (o.limits) {
          def.minLength = o.limits[0]
          def.maxLength = o.limits[1]
        }
        const sp = spring(o.spring)
        // Box2D keeps a distance joint rigid at its length unless its spring is on, and only then
        // applies the limits. A spring of 0 hertz pulls with no force, so limits alone make a
        // rope (or a rod with play) that goes slack between them.
        def.enableSpring = sp.on || o.limits !== undefined
        def.hertz = sp.hertz
        def.dampingRatio = sp.damping
        const rec = this.addJoint('distance', a, b, m.b2CreateDistanceJoint(this.worldId, def))
        def.delete()
        const physics = this
        return this.jointHandle(rec, {
          get length() {
            const id = physics.liveJoint(rec)
            return id ? m.b2DistanceJoint_GetRestLength(id) : 0
          },
          set length(v: number) {
            const id = physics.liveJoint(rec)
            if (!id) return
            m.b2DistanceJoint_SetRestLength(id, v)
            m.b2Joint_WakeBodies(id)
          },
        }) as DistanceJoint
      },
      weld: (a, b, o = {}) => {
        const { ea, eb, point } = start(a, b, o.at)
        const def = m.b2DefaultWeldJointDef()
        setFrames(m, def.base, ea, eb, point, point, 0, o.collide ?? false)
        def.linearHertz = o.linear?.hertz ?? 0
        def.linearDampingRatio = o.linear?.damping ?? 0.7
        def.angularHertz = o.angular?.hertz ?? 0
        def.angularDampingRatio = o.angular?.damping ?? 0.7
        const rec = this.addJoint('weld', a, b, m.b2CreateWeldJoint(this.worldId, def))
        def.delete()
        return this.jointHandle(rec, {}) as WeldJoint
      },
      motor: (a, b, o = {}) => {
        if (!a && !b) throw new Error('iio box2d: a joint needs at least one entity')
        const ea = this.endOf(a)
        const eb = this.endOf(b)
        const def = m.b2DefaultMotorJointDef()
        // Holds the second body where it is now, relative to the first.
        setFrames(m, def.base, ea, eb, [eb.x, eb.y], [eb.x, eb.y], eb.angle, o.collide ?? false)
        def.linearHertz = o.spring?.hertz ?? 5
        def.linearDampingRatio = o.spring?.damping ?? 0.7
        def.angularHertz = o.spring?.hertz ?? 5
        def.angularDampingRatio = o.spring?.damping ?? 0.7
        def.maxSpringForce = o.maxForce ?? 1000
        def.maxSpringTorque = o.maxTorque ?? 1000
        const rec = this.addJoint('motor', a, b, m.b2CreateMotorJoint(this.worldId, def))
        def.delete()
        return this.jointHandle(rec, {}) as MotorJoint
      },
    }
  }

  /** A body as a joint end, or the world for null. Throws for an entity without a body here. */
  private endOf(entity: Entity | null): JointEnd {
    const m = this.module
    if (!entity) {
      if (!this.worldBody) {
        const def = m.b2DefaultBodyDef()
        this.worldBody = m.b2CreateBody(this.worldId, def)
        def.delete()
      }
      return { id: this.worldBody, x: 0, y: 0, angle: 0 }
    }
    const body = this.bodyOf(entity)
    if (!body) throw new Error('iio box2d: joints need entities with bodies in this physics world (or null for the world)')
    const rec = this.bodies.get(entity)!
    this.readBack(rec)
    return { id: body.id!, x: rec.world.x, y: rec.world.y, angle: rec.world.angle }
  }

  private addJoint(kind: JointKind, a: Entity | null, b: Entity | null, id: import('box2d3-wasm').b2JointId): JointRecord {
    if (!this.module.b2Joint_IsValid(id)) throw new Error(`iio box2d: Box2D could not make the ${kind} joint`)
    const rec: JointRecord = { kind, a, b, id }
    this.joints.add(rec)
    return rec
  }

  private liveJoint(rec: JointRecord): import('box2d3-wasm').b2JointId | null {
    return rec.id && !this.isDestroyed && this.module.b2Joint_IsValid(rec.id) ? rec.id : null
  }

  private removeJoint(rec: JointRecord): void {
    const id = this.liveJoint(rec)
    if (id) this.module.b2DestroyJoint(id)
    rec.id = null
    this.joints.delete(rec)
  }

  private jointHandle<T extends object>(rec: JointRecord, extra: T): Joint & T {
    const physics = this
    const handle = Object.defineProperties(extra, {
      kind: { value: rec.kind, enumerable: true },
      a: { value: rec.a, enumerable: true },
      b: { value: rec.b, enumerable: true },
      valid: { get: () => physics.liveJoint(rec) !== null, enumerable: true },
      id: { get: () => physics.liveJoint(rec), enumerable: true },
      remove: { value: () => physics.removeJoint(rec) },
    })
    return handle as Joint & T
  }

  // ---- debug drawing ----

  /**
   * Draws Box2D's view of the world over the game: `true` for shapes and joints, or options for
   * more. Needs a game with `onDraw` (any `Game`). `false` stops.
   */
  get debugDraw(): boolean | DebugDrawOptions {
    return this.drawOptions
  }

  set debugDraw(value: boolean | DebugDrawOptions) {
    this.stopDrawing?.()
    this.stopDrawing = null
    this.drawer?.dispose()
    this.drawer = null
    this.drawOptions = value
    if (!value) return
    this.checkAlive()
    const onDraw = this.game.onDraw
    if (!onDraw) throw new Error('iio box2d: debugDraw needs a game that draws (one with onDraw)')
    const drawer = new DebugDrawer(this.module, value === true ? {} : value)
    this.drawer = drawer
    this.stopDrawing = onDraw.call(this.game, (overlay) => {
      if (this.isDestroyed) return
      this.settle()
      drawer.draw(this.worldId, overlay)
    })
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
    this.pending.add(rec)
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
    this.pending.delete(rec)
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
    this.pending.delete(rec)
    this.bodies.delete(rec.entity)
    this.byKey.delete(rec.key)
    rec.unignore()
    rec.entity.integrate = rec.integrateWas
    // Only if game code has not replaced it since the last step.
    if (rec.entity.collider === rec.installed) rec.entity.collider = rec.original
  }

  private destroyBody(rec: BodyRecord): void {
    // Box2D destroys a body's joints with it.
    for (const j of this.joints) {
      if (j.a === rec.entity || j.b === rec.entity) {
        j.id = null
        this.joints.delete(j)
      }
    }
    if (rec.id && !this.isDestroyed) this.module.b2DestroyBody(rec.id)
    rec.id = null
    rec.shape = null
  }

  /** An entity left the scene: removed for good, its body goes; moved elsewhere, it waits to come back. */
  private left(entity: Entity): void {
    const rec = this.bodies.get(entity)
    if (!rec) return
    if (entity.removed) this.detach(rec)
    else {
      this.destroyBody(rec)
      this.pending.add(rec)
    }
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
    this.dispatchEvents()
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
      this.wakeMoved(rec)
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
  /**
   * Wakes what a jump to a new place affects, since Box2D's `SetTransform` wakes nothing: the body
   * itself, so a sleeping one moved into the air falls, or for a static body, whatever rests on it.
   */
  private wakeMoved(rec: BodyRecord): void {
    if (rec.type === 'static') this.module.b2Body_WakeTouching(rec.id!)
    else this.module.b2Body_SetAwake(rec.id!, true)
  }

  private follow(rec: BodyRecord): void {
    const { entity, last } = rec
    const at = entity.worldPos(this.scratch)
    if (at.x === last.px && at.y === last.py && entity.rotation === last.rotation) return
    this.module.b2Body_SetTransform(rec.id!, this.vec(at.x, at.y), this.rotation(entity.rotation))
    this.wakeMoved(rec)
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
        physics.wakeMoved(rec)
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

function flip(c: Contact): Contact {
  return { point: c.point, points: c.points, normal: new Vec2(-c.normal.x, -c.normal.y) }
}

/** The angle brought into (-π, π]. */
function wrapAngle(a: number): number {
  const turn = Math.PI * 2
  const w = a - turn * Math.floor((a + Math.PI) / turn)
  return w === -Math.PI ? Math.PI : w
}

function shapeKey(s: b2ShapeId): string {
  return `${s.index1}.${s.generation}`
}

function shapePairKey(a: b2ShapeId, b: b2ShapeId): string {
  return `${shapeKey(a)}:${shapeKey(b)}`
}

/**
 * The parts of `solids()` ground a contact touches: the part whose own shape it is, or for a chain
 * along merged tiles, the tiles where it touches.
 */
function touched(ground: GroundRecord, groundShape: b2ShapeId, contact: Contact): Map<Entity, Contact> {
  const own = ground.shapes.get(shapeKey(groundShape))
  return own ? new Map([[own, contact]]) : tilesUnder(ground.tiles, contact)
}

/**
 * The tiles a contact touches, each with the contact; the nearest tile if it touches none. Box2D
 * gives at most two points, at the ends of the edge where the shapes meet, so every tile along the
 * segment between them counts, not only the tiles at its ends.
 */
function tilesUnder(parts: readonly GroundPart[], contact: Contact): Map<Entity, Contact> {
  const out = new Map<Entity, Contact>()
  const pts = contact.points.length ? contact.points : [contact.point]
  const a = pts[0]!
  const b = pts[pts.length - 1]!
  for (const part of parts) {
    if (part.entity.removed) continue
    const bounds = boundsOf(part.shape)
    if (segmentNearBox(a.x, a.y, b.x, b.y, bounds.minX - TOUCH_SLOP, bounds.minY - TOUCH_SLOP, bounds.maxX + TOUCH_SLOP, bounds.maxY + TOUCH_SLOP)) {
      out.set(part.entity, contact)
    }
  }
  if (out.size === 0) {
    const nearest = nearestPart(parts, contact.point.x, contact.point.y)
    if (nearest) out.set(nearest, contact)
  }
  return out
}

/** Whether the segment from (ax, ay) to (bx, by) meets the box, edges included (Liang–Barsky clipping). */
function segmentNearBox(ax: number, ay: number, bx: number, by: number, minX: number, minY: number, maxX: number, maxY: number): boolean {
  let t0 = 0
  let t1 = 1
  const dx = bx - ax
  const dy = by - ay
  for (const [p, q] of [
    [-dx, ax - minX],
    [dx, maxX - ax],
    [-dy, ay - minY],
    [dy, maxY - ay],
  ] as const) {
    if (p === 0) {
      if (q < 0) return false
      continue
    }
    const t = q / p
    if (p < 0) t0 = Math.max(t0, t)
    else t1 = Math.min(t1, t)
    if (t0 > t1) return false
  }
  return true
}

/** The part nearest a point: the one containing it, else the one whose bounds are closest. */
function nearestPart(parts: readonly GroundPart[], x: number, y: number): Entity | null {
  let best: Entity | null = null
  let bestD = Infinity
  for (const part of parts) {
    if (part.entity.removed) continue
    const b = boundsOf(part.shape)
    const dx = Math.max(b.minX - x, 0, x - b.maxX)
    const dy = Math.max(b.minY - y, 0, y - b.maxY)
    const d = dx * dx + dy * dy
    if (d < bestD) {
      bestD = d
      best = part.entity
    }
  }
  return best
}
