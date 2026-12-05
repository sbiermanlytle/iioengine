import { describe, expect, it } from 'vitest'
import { Entity, Scene, velocity } from '../src'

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

describe('scene.onRemove edge cases', () => {
  it('reports a child once when it and its parent are both removed in one update', () => {
    const scene = new Scene()
    const gone: string[] = []
    const parent = scene.add({ data: { name: 'parent' }, children: [{ data: { name: 'child' } }] })
    scene.onRemove((e) => gone.push(e.data.name as string))
    parent.remove()
    parent.children[0]!.remove()
    scene.step(1 / 60)
    expect(gone).toEqual(['parent', 'child'])
  })

  it('reports a child removed before its parent once', () => {
    const scene = new Scene()
    const gone: string[] = []
    const parent = scene.add({ data: { name: 'parent' }, children: [{ data: { name: 'child' } }] })
    scene.onRemove((e) => gone.push(e.data.name as string))
    parent.children[0]!.remove()
    parent.remove()
    scene.step(1 / 60)
    expect(gone.sort()).toEqual(['child', 'parent'])
  })

  it('reports entities moved out of the scene under a parent that is in none', () => {
    const scene = new Scene()
    const gone: string[] = []
    const child = scene.add({ data: { name: 'child' }, children: [{ data: { name: 'grandchild' } }] })
    scene.onRemove((e) => gone.push(e.data.name as string))
    const outside = new Entity()
    outside.add(child)
    expect(gone).toEqual(['child', 'grandchild'])
    expect(scene.entities).toEqual([])
    expect(child.scene).toBeNull()
    expect(child.removed).toBe(false)
  })

  it('reports entities moved to another scene to the scene they left', () => {
    const a = new Scene()
    const b = new Scene()
    const gone: Entity[] = []
    a.onRemove((e) => gone.push(e))
    const e = a.add({ children: [{}] })
    b.add(e)
    expect(gone).toEqual([e, e.children[0]])
    expect(e.scene).toBe(b)
    expect(e.children[0]!.scene).toBe(b)
  })

  it('does not report entities moved within the scene', () => {
    const scene = new Scene()
    const gone: Entity[] = []
    scene.onRemove((e) => gone.push(e))
    const parent = scene.add({})
    const child = scene.add({})
    parent.add(child)
    scene.add(child)
    expect(gone).toEqual([])
  })
})

describe('scene.onRemove listeners that remove or throw', () => {
  it('reports and takes out entities a listener removes, in the same update', () => {
    const scene = new Scene()
    const gone: string[] = []
    const first = scene.add({ data: { name: 'first' } })
    const companion = scene.add({ data: { name: 'companion' } })
    scene.onRemove((e) => {
      gone.push(e.data.name as string)
      if (e === first) companion.remove()
    })
    first.remove()
    scene.step(1 / 60)
    expect(gone).toEqual(['first', 'companion'])
    expect(scene.entities).toEqual([])
    expect(companion.scene).toBeNull()
  })

  it('still reports entities a throwing listener removed, in the same update', () => {
    const scene = new Scene()
    const gone: string[] = []
    const first = scene.add({ data: { name: 'first' } })
    const companion = scene.add({ data: { name: 'companion' } })
    scene.onRemove((e) => {
      gone.push(e.data.name as string)
      if (e === first) {
        companion.remove()
        throw new Error('listener failed')
      }
    })
    first.remove()
    expect(() => scene.step(1 / 60)).toThrow('listener failed')
    expect(gone).toEqual(['first', 'companion'])
    expect(scene.entities).toEqual([])
  })

  it('finishes moving an entity to another scene when a listener throws, then rethrows', () => {
    const a = new Scene()
    const b = new Scene()
    const heard: Entity[] = []
    a.onRemove(() => {
      throw new Error('listener failed')
    })
    a.onRemove((e) => heard.push(e))
    const e = a.add({ children: [{}] })
    expect(() => b.add(e)).toThrow('listener failed')
    expect(e.scene).toBe(b)
    expect(e.children[0]!.scene).toBe(b)
    expect(b.entities).toEqual([e])
    expect(a.entities).toEqual([])
    expect(heard).toEqual([e, e.children[0]])
  })

  it('finishes moving an entity under a parent in no scene when a listener throws', () => {
    const scene = new Scene()
    scene.onRemove(() => {
      throw new Error('listener failed')
    })
    const e = scene.add({ children: [{}] })
    const outside = new Entity()
    expect(() => outside.add(e)).toThrow('listener failed')
    expect(e.scene).toBeNull()
    expect(e.children[0]!.scene).toBeNull()
    expect(outside.children).toEqual([e])
  })

  it('finishes the update and every removal when a listener throws, then rethrows', () => {
    const scene = new Scene()
    let calls = 0
    scene.onRemove(() => {
      calls++
      throw new Error('listener failed')
    })
    const a = scene.add({})
    const b = scene.add({})
    a.remove()
    b.remove()
    expect(() => scene.step(1)).toThrow('listener failed')
    expect(calls).toBe(2)
    expect(scene.entities).toEqual([])
    expect(scene.time).toBe(1)
  })
})

describe('scene.onRemove listeners that move entities', () => {
  it('leaves an entity in one scene when a listener moves it elsewhere during a move', () => {
    const original = new Scene()
    const destination = new Scene()
    const pool = new Scene()
    const e = original.add({})
    let updates = 0
    e.onUpdate = () => updates++
    original.onRemove((x) => pool.add(x))
    destination.add(e)
    const count = (s: Scene) => s.all().filter((x) => x === e).length
    expect([count(original), count(destination), count(pool)]).toEqual([0, 0, 1])
    expect(e.scene).toBe(pool)
    for (const s of [original, destination, pool]) s.step(1 / 60)
    expect(updates).toBe(1)
  })

  it('leaves an entity in one place when a listener moves it during a move out of the scene', () => {
    const scene = new Scene()
    const pool = new Scene()
    const e = scene.add({})
    scene.onRemove((x) => pool.add(x))
    const outside = new Entity()
    outside.add(e)
    expect(e.scene).toBe(pool)
    expect(outside.children).toEqual([])
    expect(pool.entities).toEqual([e])
  })
})
