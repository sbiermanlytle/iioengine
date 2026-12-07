import { describe, expect, it, vi } from 'vitest'
import type { Box2DModule } from 'box2d3-wasm'
import { box2d, CREATE_FAILED_MESSAGE, GAME_DESTROYED_MESSAGE, INSTALL_MESSAGE, type Box2DFactory, type Box2DWorld, type PhysicsGame } from '../src/box2d'
import { isometric, Scene, sideScroller, topDown, type Projection } from '../src'

/** A game without a canvas, so these tests run in Node: a scene, a projection and the hooks physics uses. */
function gameWith(projection: Projection): PhysicsGame {
  const scene = new Scene()
  return {
    projection,
    scene,
    onAfterUpdate: (fn) => scene.onAfterUpdate(fn),
    onRemove: (fn) => scene.onRemove(fn),
    onDestroy: () => () => {},
  }
}

/** A canvas-free game that can be destroyed, running its `onDestroy` listeners as `Game` does. */
function destroyableGame(): PhysicsGame & { destroy(): void; readonly listeners: Set<() => void> } {
  const scene = new Scene()
  const listeners = new Set<() => void>()
  let destroyed = false
  return {
    projection: topDown(),
    scene,
    listeners,
    get destroyed() {
      return destroyed
    },
    onAfterUpdate: (fn) => scene.onAfterUpdate(fn),
    onRemove: (fn) => scene.onRemove(fn),
    onDestroy: (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    destroy() {
      destroyed = true
      for (const fn of [...listeners]) fn()
    },
  }
}

describe('box2d()', () => {
  it('loads box2d3-wasm, creates a world and destroys it', async () => {
    const physics = await box2d(gameWith(topDown()))
    const { module, worldId } = physics
    expect(module.b2World_IsValid(worldId)).toBe(true)
    expect(physics.destroyed).toBe(false)

    physics.destroy()
    expect(physics.destroyed).toBe(true)
    expect(module.b2World_IsValid(worldId)).toBe(false)
    physics.destroy()
  })

  it("takes gravity from a side-scroller's projection, pointing down", async () => {
    const physics = await box2d(gameWith(sideScroller({ gravity: 25 })))
    expect(physics.gravity).toEqual({ x: 0, y: -25 })
    const g = physics.module.b2World_GetGravity(physics.worldId)
    expect([g.x, g.y]).toEqual([0, -25])
    physics.destroy()
  })

  it('has no gravity in other views, and takes gravity from options', async () => {
    const flat = await box2d(gameWith(isometric({ tile: [64, 32] })))
    expect(flat.gravity).toEqual({ x: 0, y: 0 })
    flat.destroy()

    const custom = await box2d(gameWith(sideScroller()), { gravity: { x: 1, y: 2 } })
    expect(custom.module.b2World_GetGravity(custom.worldId).y).toBe(2)
    custom.destroy()
  })

  it('rejects gravity that is not finite', async () => {
    await expect(box2d(gameWith(topDown()), { gravity: [0, Number.NaN] })).rejects.toThrow(RangeError)
  })

  it("rejects gravity too large for Box2D's 32-bit floats, before loading Box2D", async () => {
    let calls = 0
    const factory: Box2DFactory = async () => {
      calls++
      throw new Error('should not load')
    }
    await expect(box2d(gameWith(topDown()), { gravity: [0, 1e40], factory })).rejects.toThrow(/32-bit/)
    expect(calls).toBe(0)
  })

  it('rejects when Box2D has no world to give, and works again once one is destroyed', async () => {
    // One module for every world, so they share its world slots.
    const { default: real } = await import('box2d3-wasm/compat')
    const module = await real()
    const factory: Box2DFactory = async () => module
    const worlds: Box2DWorld[] = []
    let failure: unknown = null
    for (let i = 0; i < 4096 && !failure; i++) {
      try {
        worlds.push(await box2d(gameWith(topDown()), { factory }))
      } catch (error) {
        failure = error
      }
    }
    expect((failure as Error | null)?.message).toBe(CREATE_FAILED_MESSAGE)
    expect(worlds.every((w) => module.b2World_IsValid(w.worldId))).toBe(true)

    worlds.pop()!.destroy()
    const again = await box2d(gameWith(topDown()), { factory })
    expect(module.b2World_IsValid(again.worldId)).toBe(true)
    for (const w of [...worlds, again]) w.destroy()
  })

  it('uses a factory it is given instead of importing one', async () => {
    const { default: real } = await import('box2d3-wasm/compat')
    let calls = 0
    const factory: Box2DFactory = (options) => {
      calls++
      return real(options)
    }
    const physics = await box2d(gameWith(topDown()), { factory })
    expect(calls).toBe(1)
    physics.destroy()
  })

  it('falls back to compat when threads are asked for on a page that is not cross-origin isolated', async () => {
    const physics = await box2d(gameWith(topDown()), { threads: true })
    expect(physics.module.b2World_IsValid(physics.worldId)).toBe(true)
    physics.destroy()
  })

  it('creates no world when the game is destroyed while the factory is pending', async () => {
    const { default: real } = await import('box2d3-wasm/compat')
    const module = await real()
    const create = vi.spyOn(module, 'b2CreateWorld')
    let resolve: (m: Box2DModule) => void = () => {}
    const factory: Box2DFactory = () => new Promise((r) => (resolve = r))
    const game = destroyableGame()

    const loading = box2d(game, { factory })
    game.destroy()
    resolve(module)
    await expect(loading).rejects.toThrow(GAME_DESTROYED_MESSAGE)
    expect(create).not.toHaveBeenCalled()
    // Nothing is left listening to the game, and the module still has every world slot free.
    expect(game.listeners.size).toBe(0)
    const world = await box2d(gameWith(topDown()), { factory: async () => module })
    expect(module.b2World_IsValid(world.worldId)).toBe(true)
    world.destroy()
  })

  it('creates no world when the game is destroyed while Box2D is imported', async () => {
    const game = destroyableGame()
    const loading = box2d(game)
    game.destroy()
    await expect(loading).rejects.toThrow(GAME_DESTROYED_MESSAGE)
    expect(game.listeners.size).toBe(0)
  })

  it('loads nothing for a game that is already destroyed', async () => {
    const game = destroyableGame()
    game.destroy()
    let calls = 0
    const factory: Box2DFactory = async () => {
      calls++
      throw new Error('should not load')
    }
    await expect(box2d(game, { factory })).rejects.toThrow(GAME_DESTROYED_MESSAGE)
    expect(calls).toBe(0)
  })

  it('stops listening to the game once the world is made', async () => {
    const game = destroyableGame()
    const physics = await box2d(game)
    // Only the world's own listener, which frees it with the game.
    expect(game.listeners.size).toBe(1)
    game.destroy()
    expect(physics.destroyed).toBe(true)
  })

  it('names the package to install in its error', () => {
    expect(INSTALL_MESSAGE).toContain('npm install box2d3-wasm')
  })
})
