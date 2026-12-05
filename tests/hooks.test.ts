import { describe, expect, it } from 'vitest'
import { Scene, velocity, type Entity } from '../src'

const dt = 1 / 60

describe('scene.onAfterUpdate', () => {
  it('runs after entity updates and before collision rules', () => {
    const scene = new Scene()
    const log: string[] = []
    scene.add({ onUpdate: () => log.push('entity'), collider: { box: [1, 1] }, tags: ['a'] })
    scene.add({ collider: { box: [1, 1] }, tags: ['b'] })
    scene.onUpdate(() => log.push('before'))
    scene.onAfterUpdate(() => log.push('after'))
    scene.collide('a', 'b', () => log.push('collide'))
    scene.step(dt)
    expect(log).toEqual(['before', 'entity', 'after', 'collide'])
  })

  it('stops when its returned function is called', () => {
    const scene = new Scene()
    let runs = 0
    const stop = scene.onAfterUpdate(() => runs++)
    scene.step(dt)
    stop()
    scene.step(dt)
    expect(runs).toBe(1)
  })

  it('moves entities after savePrev, so their drawn positions interpolate', () => {
    const scene = new Scene()
    const e = scene.add({ integrate: false })
    scene.onAfterUpdate(() => (e.pos.x += 1))
    scene.step(dt)
    expect(e.drawPos(0).x).toBe(0)
    expect(e.drawPos(1).x).toBe(1)
  })
})

describe('entity.integrate', () => {
  it('leaves pos and rotation alone when false, keeping vel and spin for others to read', () => {
    const scene = new Scene()
    const e = scene.add({ integrate: false, behaviors: [velocity([3, 0])] })
    e.spin = 2
    scene.step(1)
    expect(e.pos.x).toBe(0)
    expect(e.rotation).toBe(0)
    expect(e.vel.x).toBe(3)
    e.integrate = true
    scene.step(1)
    expect(e.pos.x).toBe(3)
    expect(e.rotation).toBe(2)
  })
})

describe('scene.onRemove', () => {
  it('reports each removed entity and its descendants once, at the end of the update', () => {
    const scene = new Scene()
    const gone: string[] = []
    const parent = scene.add({ data: { name: 'parent' }, children: [{ data: { name: 'child' } }] })
    scene.add({ data: { name: 'stays' } })
    scene.onRemove((e: Entity) => gone.push(e.data.name as string))
    parent.remove()
    expect(gone).toEqual([])
    scene.step(dt)
    expect(gone).toEqual(['parent', 'child'])
    scene.step(dt)
    expect(gone).toEqual(['parent', 'child'])
  })

  it('reports everything on clear', () => {
    const scene = new Scene()
    const gone: Entity[] = []
    scene.add({})
    scene.add({})
    scene.onRemove((e) => gone.push(e))
    scene.clear()
    expect(gone).toHaveLength(2)
  })
})
