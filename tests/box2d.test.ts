import { describe, expect, it } from 'vitest'
import { box2d, INSTALL_MESSAGE, type Box2DFactory } from '../src/box2d'
import { isometric, sideScroller, topDown, type Game, type Projection } from '../src'

/** `box2d()` reads only the game's projection, so these tests run in Node without a canvas. */
function gameWith(projection: Projection): Game {
  return { projection } as unknown as Game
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

  it('names the package to install in its error', () => {
    expect(INSTALL_MESSAGE).toContain('npm install box2d3-wasm')
  })
})
