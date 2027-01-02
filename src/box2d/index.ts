/**
 * `iioengine/box2d`: optional rigid-body physics from Box2D v3 (the `box2d3-wasm` package).
 *
 * `box2d3-wasm` is an optional peer dependency: games that want physics install it themselves
 * (`npm install box2d3-wasm`). It is loaded with a dynamic `import()` inside `box2d()`, so importing
 * this entry point costs nothing until physics starts, and the core `iioengine` entry never loads it.
 */
import type { Box2DModule, b2BodyId, b2WorldId } from 'box2d3-wasm'
import type { Behavior, Entity } from '../entity/entity.js'
import type { XY } from '../kernel/math/vec.js'
import type { DebugDrawOptions } from './debugDraw.js'
import type { JointMaker } from './joints.js'
import {
  Physics,
  type Body,
  type BodyOptions,
  type ContactHandler,
  type Drag,
  type DragOptions,
  type PairHandler,
  type PhysicsGame,
  type RayHit,
  type SolidsOptions,
  type VecInput,
} from './physics.js'

export type {
  Body,
  BodyOptions,
  BodyType,
  Contact,
  ContactHandler,
  Drag,
  DragOptions,
  PairHandler,
  PhysicsGame,
  RayHit,
  SolidsOptions,
  VecInput,
} from './physics.js'
export type { DebugDrawOptions } from './debugDraw.js'
export type {
  DistanceJoint,
  DistanceOptions,
  Joint,
  JointKind,
  JointMaker,
  MotorJoint,
  MotorOptions,
  PrismaticJoint,
  PrismaticOptions,
  RevoluteJoint,
  RevoluteOptions,
  Spring,
  WeldJoint,
  WeldOptions,
  WheelJoint,
  WheelOptions,
} from './joints.js'
export { MAX_POLYGON_POINTS } from './shapes.js'

/** Box2D's factory: the default export of `box2d3-wasm`, `box2d3-wasm/compat` or `box2d3-wasm/deluxe`. */
export type Box2DFactory = (options?: Record<string, unknown>) => Promise<Box2DModule>

/** Options for `box2d()`. */
export interface Box2DOptions {
  /**
   * World gravity in world units per second². Defaults to `[0, -gravity]` in a side-scroller with
   * `gravity`, and `[0, 0]` in every other view.
   */
  readonly gravity?: XY | readonly [number, number]
  /**
   * Box2D sub-steps per fixed update: more is stiffer and more accurate, and slower. Defaults to 4.
   */
  readonly subSteps?: number
  /**
   * Use the `deluxe` build (SIMD and threads). It needs a cross-origin-isolated page; elsewhere the
   * `compat` build is used.
   */
  readonly threads?: boolean
  /**
   * An already-imported Box2D factory, for pages that load `box2d3-wasm` from a CDN or serve its wasm
   * from somewhere else. When given, `box2d()` imports nothing.
   */
  readonly factory?: Box2DFactory
}

/**
 * The physics world `box2d()` returns: one Box2D world stepping with the game.
 *
 * After each update's entity updates (and before iio's collision rules), the world steps once with
 * the game's fixed `dt`. Dynamic and kinematic bodies then write their world position back to the
 * entity's `pos` (relative to its parent), their angle to `rotation` and their velocities to `vel`
 * and `spin`; parents are written before their children. Kinematic bodies move by the entity's
 * `vel` and `spin`; static bodies follow the entity when game code moves it. Moving a dynamic or
 * kinematic entity's `pos` or `rotation`, or changing its `vel` or `spin`, passes the change on to
 * its body before the next step.
 *
 * Game code never sees Box2D values: iio creates and deletes them all.
 */
export interface Box2DWorld {
  /** The loaded Box2D module, for calls iio does not wrap. */
  readonly module: Box2DModule
  /** The Box2D world's id. Invalid after `destroy()`. */
  readonly worldId: b2WorldId
  /** World gravity in world units per second². */
  readonly gravity: { readonly x: number; readonly y: number }
  /** Box2D sub-steps per fixed update. */
  readonly subSteps: number
  /** Whether `destroy()` has run. */
  readonly destroyed: boolean
  /**
   * A behaviour making its entity a Box2D body, shaped by the entity's collider (an entity without
   * one is a body with no shape until it gets one). Give each entity its own.
   *
   * While the body exists the entity's `integrate` is false (physics moves it), iio's collision
   * rules skip it, and a `box` collider, or a `circle` with an `offset`, is swapped for the same
   * shape as a `poly` or `ellipse`, which turns with `rotation` as the body does, so clicking and
   * `entity.contains` match the body. Assigning a new collider rebuilds the body's shape at the next
   * step; `null` leaves the body shapeless. Taking the body off (removing the behaviour, or
   * `destroy()`) gives all of that back.
   *
   * The body is created as soon as the entity is in the game's scene; until then it waits.
   */
  body(options?: BodyOptions): Behavior
  /** The entity's body, or null if it has none (or is not in the game's scene yet). */
  bodyOf(entity: Entity): Body | null
  /**
   * Makes static ground from every entity tagged `tag` (tilemap tiles with `solid: true` are tagged
   * `solid`), at their world positions now. Box colliders are merged into chain shapes along the
   * outline of the area they cover, so bodies slide along rows of tiles without catching on the
   * seams; other colliders become shapes of their own. Entities that have bodies are left out.
   * Returns a function that removes this ground again; call `solids()` again after changing tiles.
   */
  solids(tag: string, options?: SolidsOptions): () => void
  /** The entity whose Box2D body this is, or null (ground from `solids()`, or a body iio did not make). */
  entityOf(bodyId: b2BodyId): Entity | null
  /** Every entity with a Box2D body. */
  entities(): Entity[]
  /**
   * Calls `fn` when a body tagged `a` starts touching one tagged `b`, with the contact point and the
   * normal from the first entity to the second. On ground from `solids()` each tile counts on its
   * own, with its own tags: sliding onto the next tile begins a contact with it and ends the one with
   * the tile left. Handlers run after the step, once positions are written
   * back. Returns a function that removes the rule.
   */
  onContact(a: string, b: string, fn: ContactHandler): () => void
  /** Calls `fn` when bodies tagged `a` and `b` stop touching. Not called for bodies that were removed. */
  onContactEnd(a: string, b: string, fn: PairHandler): () => void
  /** Calls `fn(sensor, visitor)` when a body tagged `visitor` starts overlapping a `sensor` body tagged `sensor`. */
  onSensor(sensor: string, visitor: string, fn: PairHandler): () => void
  /** Calls `fn(sensor, visitor)` when a body tagged `visitor` stops overlapping a sensor tagged `sensor`. */
  onSensorEnd(sensor: string, visitor: string, fn: PairHandler): () => void
  /**
   * Joints between entities with bodies, or between one and the world (`null`), with anchors in world
   * coordinates: `revolute`, `prismatic`, `wheel`, `distance`, `weld` and `motor`. A joint goes when
   * either body does.
   */
  readonly joint: JointMaker
  /**
   * Grabs the dynamic body under `point` and pulls it towards where `moveTo` says, with a spring.
   * Returns null if there is no dynamic body there.
   */
  drag(point: VecInput, options?: DragOptions): Drag | null
  /** The closest entity a ray from `from` to `to` hits, with where and the surface normal; null for none. */
  raycast(from: VecInput, to: VecInput): RayHit | null
  /** Entities whose bodies, or ground tiles, cover the point. */
  at(point: VecInput): Entity[]
  /** Entities whose bodies, or ground tiles, overlap the box from `min` to `max`. */
  inBox(min: VecInput, max: VecInput): Entity[]
  /**
   * Draws Box2D's shapes and joints over the game (`true`), or what the options pick; `false` stops.
   * Drawn through the game's projection, so it lines up in every view.
   */
  debugDraw: boolean | DebugDrawOptions
  /**
   * Frees every body and the world, and gives each entity back its own collider. The game calls this
   * when it is destroyed. Calling it again does nothing.
   */
  destroy(): void
}

/** The message `box2d()` rejects with when `box2d3-wasm` cannot be imported. */
export const INSTALL_MESSAGE =
  'iioengine/box2d needs the box2d3-wasm package, which is not installed. ' +
  'Install it with `npm install box2d3-wasm`, or pass a loaded factory as `box2d(game, { factory })`.'

/** The message `box2d()` rejects with when Box2D refuses to create the world. */
export const CREATE_FAILED_MESSAGE =
  'Box2D could not create a physics world. It allows only so many worlds at once: destroy ones you ' +
  'no longer need with `physics.destroy()`. Box2D logs its reason to the console.'

/**
 * The message `box2d()` rejects with when the game is destroyed before Box2D has loaded (or was
 * already destroyed). No world is created. Code that starts physics while the page may tear the
 * game down, such as a demo mounted in a page, checks `game.destroyed` after the rejection and
 * stops quietly.
 */
export const GAME_DESTROYED_MESSAGE =
  'iio box2d: the game was destroyed before Box2D finished loading, so no physics world was created.'

/** The largest magnitude a 32-bit float holds; Box2D stores vectors in these. */
const FLOAT32_MAX = 3.4028234663852886e38

/**
 * Loads Box2D and creates a world for `game`, stepping with it and freed when it is destroyed. Rejects if Box2D cannot be imported, if `gravity` is
 * not finite in Box2D's 32-bit floats, `subSteps` is not a whole number of at least 1, or if Box2D refuses to create the world.
 * If the game is destroyed before Box2D has loaded, it creates no world and rejects with
 * `GAME_DESTROYED_MESSAGE`.
 *
 * ```ts
 * import { box2d } from 'iioengine/box2d'
 * const physics = await box2d(game)
 * ```
 */
export async function box2d(game: PhysicsGame, options: Box2DOptions = {}): Promise<Box2DWorld> {
  const gravity = toXY(options.gravity ?? defaultGravity(game))
  const subSteps = options.subSteps ?? 4
  if (!Number.isInteger(subSteps) || subSteps < 1) {
    throw new RangeError(`box2d subSteps must be a whole number of at least 1, got ${subSteps}`)
  }
  // The game may be destroyed while Box2D loads; a world made after that would never be freed.
  let gone = game.destroyed === true
  const stopWatching = game.onDestroy(() => {
    gone = true
  })
  let module: Box2DModule
  try {
    if (gone) throw new Error(GAME_DESTROYED_MESSAGE)
    const factory = options.factory ?? (await importFactory(options.threads === true))
    if (gone) throw new Error(GAME_DESTROYED_MESSAGE)
    module = await factory()
    if (gone) throw new Error(GAME_DESTROYED_MESSAGE)
  } finally {
    stopWatching()
  }

  const def = module.b2DefaultWorldDef()
  const g = new module.b2Vec2(gravity.x, gravity.y)
  def.gravity = g
  const worldId = module.b2CreateWorld(def)
  g.delete()
  def.delete()
  // Box2D returns an invalid id instead of throwing when it cannot make a world: input it rejects,
  // or every world slot in use.
  if (!module.b2World_IsValid(worldId)) throw new Error(CREATE_FAILED_MESSAGE)

  return new Physics(game, module, worldId, gravity, subSteps)
}

/** Gravity from the game's projection: down the screen in a side-scroller, none elsewhere. */
function defaultGravity(game: PhysicsGame): readonly [number, number] {
  const projection = game.projection as { readonly name: string; readonly gravity?: unknown }
  if (projection.name === 'sideScroller' && typeof projection.gravity === 'number') {
    return [0, -projection.gravity]
  }
  return [0, 0]
}

function toXY(v: XY | readonly [number, number]): { readonly x: number; readonly y: number } {
  const [x, y] = Array.isArray(v) ? (v as readonly [number, number]) : [(v as XY).x, (v as XY).y]
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > FLOAT32_MAX || Math.abs(y) > FLOAT32_MAX) {
    throw new RangeError(
      `box2d gravity must be finite numbers within Box2D's 32-bit range (±${FLOAT32_MAX}), got [${x}, ${y}]`,
    )
  }
  return { x, y }
}

/**
 * Imports Box2D's factory. The specifiers are static strings so bundlers can find them; the package
 * and its subpaths stay external in iio's own build.
 */
async function importFactory(threads: boolean): Promise<Box2DFactory> {
  const isolated = (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated === true
  try {
    const loaded =
      threads && isolated ? await import('box2d3-wasm/deluxe') : await import('box2d3-wasm/compat')
    return loaded.default as Box2DFactory
  } catch (cause) {
    throw new Error(INSTALL_MESSAGE, { cause })
  }
}
