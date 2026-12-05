/**
 * `iioengine/box2d`: optional rigid-body physics from Box2D v3 (the `box2d3-wasm` package).
 *
 * `box2d3-wasm` is an optional peer dependency: games that want physics install it themselves
 * (`npm install box2d3-wasm`). It is loaded with a dynamic `import()` inside `box2d()`, so importing
 * this entry point costs nothing until physics starts, and the core `iioengine` entry never loads it.
 */
import type { Box2DModule, b2WorldId } from 'box2d3-wasm'
import type { Game } from '../core/game.js'
import type { XY } from '../math/vec.js'

/** Box2D's factory: the default export of `box2d3-wasm`, `box2d3-wasm/compat` or `box2d3-wasm/deluxe`. */
export type Box2DFactory = (options?: Record<string, unknown>) => Promise<Box2DModule>

export interface Box2DOptions {
  /**
   * World gravity in world units per second². Defaults to `[0, -gravity]` in a side-scroller with
   * `gravity`, and `[0, 0]` in every other view.
   */
  readonly gravity?: XY | readonly [number, number]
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
 * The physics world `box2d()` returns. It holds the loaded Box2D module and one Box2D world.
 *
 * Bodies, stepping and syncing with entities are not part of this type yet; they extend it.
 */
export interface Box2DWorld {
  /** The loaded Box2D module, for calls iio does not wrap. */
  readonly module: Box2DModule
  /** The Box2D world's id. Invalid after `destroy()`. */
  readonly worldId: b2WorldId
  /** World gravity in world units per second². */
  readonly gravity: { readonly x: number; readonly y: number }
  /** Whether `destroy()` has run. */
  readonly destroyed: boolean
  /**
   * Frees the Box2D world. `game.destroy()` does not call this; call it yourself when the game ends.
   * Calling it again does nothing.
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

/** The largest magnitude a 32-bit float holds; Box2D stores vectors in these. */
const FLOAT32_MAX = 3.4028234663852886e38

/**
 * Loads Box2D and creates a world for `game`. Rejects if Box2D cannot be imported, if `gravity` is
 * not finite in Box2D's 32-bit floats, or if Box2D refuses to create the world.
 *
 * ```ts
 * import { box2d } from 'iioengine/box2d'
 * const physics = await box2d(game)
 * ```
 */
export async function box2d(game: Game, options: Box2DOptions = {}): Promise<Box2DWorld> {
  const gravity = toXY(options.gravity ?? defaultGravity(game))
  const factory = options.factory ?? (await importFactory(options.threads === true))
  const module = await factory()

  const def = module.b2DefaultWorldDef()
  const g = new module.b2Vec2(gravity.x, gravity.y)
  def.gravity = g
  const worldId = module.b2CreateWorld(def)
  g.delete()
  def.delete()
  // Box2D returns an invalid id instead of throwing when it cannot make a world: input it rejects,
  // or every world slot in use.
  if (!module.b2World_IsValid(worldId)) throw new Error(CREATE_FAILED_MESSAGE)

  let destroyed = false
  return {
    module,
    worldId,
    gravity,
    get destroyed() {
      return destroyed
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      if (module.b2World_IsValid(worldId)) module.b2DestroyWorld(worldId)
    },
  }
}

/** Gravity from the game's projection: down the screen in a side-scroller, none elsewhere. */
function defaultGravity(game: Game): readonly [number, number] {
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
