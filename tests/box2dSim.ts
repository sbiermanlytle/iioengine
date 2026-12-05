import { afterEach, vi } from 'vitest'
import type { Box2DModule } from 'box2d3-wasm'
import { box2d, type Box2DFactory, type Box2DWorld, type PhysicsGame } from '../src/box2d'
import { Entity, Scene, type EntityOptions, type Overlay, type Projection, type XY } from '../src'

export const dt = 1 / 60

/** One Box2D module for the whole test file, so each test only creates a world. */
let shared: Promise<Box2DModule> | null = null
export const factory: Box2DFactory = () => {
  shared ??= import('box2d3-wasm/compat').then(({ default: load }) => load())
  return shared
}

/** A game without a canvas: a scene, a projection, the hooks physics uses, and `draw()` for overlays. */
export interface Sim extends PhysicsGame {
  add(e: EntityOptions | Entity): Entity
  run(seconds: number): void
  destroy(): void
  /** Runs `onDraw` listeners with an overlay that records each path. */
  draw(): { points: readonly XY[]; closed: boolean }[]
}

export function sim(projection: Projection): Sim {
  const scene = new Scene()
  const destroyers = new Set<() => void>()
  const drawers = new Set<(overlay: Overlay) => void>()
  return {
    projection,
    scene,
    onAfterUpdate: (fn) => scene.onAfterUpdate(fn),
    onRemove: (fn) => scene.onRemove(fn),
    onDestroy: (fn) => {
      destroyers.add(fn)
      return () => destroyers.delete(fn)
    },
    onDraw: (fn) => {
      drawers.add(fn)
      return () => drawers.delete(fn)
    },
    add: (e) => scene.add(e),
    run(seconds) {
      for (let t = 0; t < seconds - 1e-9; t += dt) scene.step(dt)
    },
    destroy() {
      for (const fn of [...destroyers]) fn()
    },
    draw() {
      const paths: { points: readonly XY[]; closed: boolean }[] = []
      const overlay: Overlay = { path: (points, style) => paths.push({ points: [...points], closed: style.closed ?? false }) }
      for (const fn of [...drawers]) fn(overlay)
      return paths
    },
  }
}

const worlds: Box2DWorld[] = []
export async function physicsFor(game: PhysicsGame, gravity?: readonly [number, number]): Promise<Box2DWorld> {
  const physics = await box2d(game, gravity ? { factory, gravity } : { factory })
  worlds.push(physics)
  return physics
}

afterEach(() => {
  for (const w of worlds.splice(0)) w.destroy()
  vi.restoreAllMocks()
})

/** Whether a world point is inside any of the entity's Box2D shapes. */
export function box2dContains(physics: Box2DWorld, entity: Entity, p: XY): boolean {
  const m = physics.module
  const id = physics.bodyOf(entity)!.id!
  const shapes = m.b2Body_GetShapes(id, m.b2Body_GetShapeCount(id)) as Parameters<Box2DModule['b2Shape_TestPoint']>[0][]
  const v = new m.b2Vec2(p.x, p.y)
  const hit = shapes.some((s) => m.b2Shape_TestPoint(s, v))
  v.delete()
  return hit
}

export function heapInUse(physics: Box2DWorld): number {
  return (physics.module as unknown as { GetMemoryStats(): { uordblks: number } }).GetMemoryStats().uordblks
}
