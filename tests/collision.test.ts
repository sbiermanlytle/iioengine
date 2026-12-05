import { describe, expect, it } from 'vitest'
import { overlap, Scene, SpatialHash, type Shape2D } from '../src'

const box = (x: number, y: number, w = 1, h = 1): Shape2D => ({ kind: 'box', x, y, hw: w / 2, hh: h / 2 })
const circle = (x: number, y: number, r: number): Shape2D => ({ kind: 'circle', x, y, r })

describe('overlap', () => {
  it('pushes a box out along the shallower axis', () => {
    expect(overlap(box(0.8, 0.1), box(0, 0))).toEqual({ x: expect.closeTo(0.2), y: 0 })
    expect(overlap(box(0.1, -0.9), box(0, 0))).toEqual({ x: 0, y: expect.closeTo(-0.1) })
  })

  it('treats touching shapes as apart', () => {
    expect(overlap(box(1, 0), box(0, 0))).toBeNull()
    expect(overlap(circle(2, 0, 1), circle(0, 0, 1))).toBeNull()
  })

  it('separates circles along the line between centres', () => {
    const m = overlap(circle(1.5, 0, 1), circle(0, 0, 1))
    expect(m?.x).toBeCloseTo(0.5)
    expect(m?.y).toBeCloseTo(0)
  })

  it('handles a circle against a box corner and the reverse', () => {
    const m = overlap(circle(0.8, 0.8, 0.5), box(0, 0))
    expect(m).not.toBeNull()
    expect(m!.x).toBeGreaterThan(0)
    expect(m!.y).toBeGreaterThan(0)
    const r = overlap(box(0, 0), circle(0.8, 0.8, 0.5))
    expect(r!.x).toBeCloseTo(-m!.x)
    expect(r!.y).toBeCloseTo(-m!.y)
    expect(overlap(circle(2, 2, 0.5), box(0, 0))).toBeNull()
  })
})

describe('SpatialHash', () => {
  it('refuses a cell size that is not a positive number', () => {
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => new SpatialHash(bad)).toThrow(/cellSize must be a positive/)
      expect(() => new Scene({ cellSize: bad })).toThrow(/cellSize must be a positive/)
    }
  })

  it('returns oversized items from every query, and every item from an oversized query', () => {
    const hash = new SpatialHash<string>(1)
    hash.insert('small', { minX: 0, minY: 0, maxX: 0.5, maxY: 0.5 })
    hash.insert('huge', { minX: -1e6, minY: -1e6, maxX: 1e6, maxY: 1e6 })
    expect([...hash.query({ minX: 50, minY: 50, maxX: 51, maxY: 51 })]).toEqual(['huge'])
    expect(new Set(hash.query({ minX: -1e9, minY: -1e9, maxX: 1e9, maxY: 1e9 }))).toEqual(new Set(['small', 'huge']))
  })

  it('finishes a step and still collides with a cell size tiny next to the colliders', () => {
    const scene = new Scene({ cellSize: 1e-320 })
    scene.add({ pos: [1, 0], collider: { circle: 1 }, tags: ['a'] })
    scene.add({ pos: [1.5, 0], collider: { circle: 1 }, tags: ['a'] })
    let calls = 0
    scene.collide('a', 'a', () => calls++)
    scene.step(0)
    expect(calls).toBe(1)
  })

  it('finishes a step and still collides far beyond the range of exact integers', () => {
    const scene = new Scene({ cellSize: 1 })
    scene.add({ pos: [1e20, 0], collider: { circle: 1 }, tags: ['a'] })
    scene.add({ pos: [1e20, 0], collider: { circle: 1 }, tags: ['a'] })
    let calls = 0
    scene.collide('a', 'a', () => calls++)
    scene.step(0)
    expect(calls).toBe(1)
  })

  it('only returns items in nearby cells', () => {
    const hash = new SpatialHash<string>(2)
    hash.insert('near', { minX: 0, minY: 0, maxX: 1, maxY: 1 })
    hash.insert('far', { minX: 10, minY: 10, maxX: 11, maxY: 11 })
    expect([...hash.query({ minX: 0.5, minY: 0.5, maxX: 1.5, maxY: 1.5 })]).toEqual(['near'])
  })
})

describe('Scene collisions', () => {
  it('calls the handler for overlapping tagged entities', () => {
    const scene = new Scene()
    const bullet = scene.add({ pos: [0, 0], collider: { circle: 0.5 }, tags: ['bullet'] })
    scene.add({ pos: [0.6, 0], collider: { box: [1, 1] }, tags: ['enemy'] })
    scene.add({ pos: [9, 9], collider: { box: [1, 1] }, tags: ['enemy'] })
    const hits: number[] = []
    scene.collide('bullet', 'enemy', (b, e) => {
      hits.push(e.pos.x)
      b.remove()
    })
    scene.step(1 / 60)
    expect(hits).toEqual([0.6])
    expect(bullet.removed).toBe(true)
    expect(scene.find('bullet')).toEqual([])
  })

  it('blocks movement into solid entities and stops velocity into them', () => {
    const scene = new Scene()
    const player = scene.add({ pos: [0, 0], collider: { box: [1, 1] }, tags: ['player'] })
    scene.add({ pos: [1.5, 0], collider: { box: [1, 1] }, tags: ['solid'] })
    scene.collide('player', 'solid', undefined, { response: 'block' })
    player.vel.set(6, 0)
    for (let i = 0; i < 30; i++) scene.step(1 / 60)
    expect(player.pos.x).toBeCloseTo(0.5)
    expect(player.vel.x).toBe(0)
  })

  it('records the normal of each block push, and clears them each step', () => {
    const scene = new Scene()
    const a = scene.add({ pos: [0, 0.9], collider: { box: [1, 1] }, tags: ['a'] })
    scene.add({ pos: [0, 0], collider: { box: [1, 1] }, tags: ['wall'] })
    scene.collide('a', 'wall', undefined, { response: 'block' })
    scene.step(1 / 60)
    expect(a.contacts.map((n) => [n.x, n.y])).toEqual([[0, 1]])
    scene.step(1 / 60)
    expect(a.contacts).toEqual([])
  })

  it('pushes sideways off a steep upward surface when the rule says which way is up', () => {
    // A circle touching a big circle where its surface faces 60° from up, overlapping by 0.1.
    const a = (60 * Math.PI) / 180
    const place = (scene: Scene) => {
      const p = scene.add({ pos: [-Math.sin(a) * 2.2, Math.cos(a) * 2.2], collider: { circle: 0.3 }, tags: ['p'] })
      scene.add({ pos: [0, 0], collider: { circle: 2 }, tags: ['wall'] })
      return p
    }
    const plain = new Scene()
    const lifted = place(plain)
    plain.collide('p', 'wall', undefined, { response: 'block' })
    plain.step(1 / 60)
    expect(lifted.pos.y).toBeGreaterThan(Math.cos(a) * 2.2)

    const walls = new Scene()
    const pushed = place(walls)
    walls.collide('p', 'wall', undefined, { response: 'block', ground: { up: [0, 1] } })
    walls.step(1 / 60)
    expect(pushed.pos.y).toBeCloseTo(Math.cos(a) * 2.2, 12)
    expect(pushed.pos.x).toBeCloseTo(-Math.sin(a) * 2.2 - 0.1 / Math.sin(a), 12)
    // The contact still records the surface's own normal.
    expect(pushed.contacts[0]!.x).toBeCloseTo(-Math.sin(a))
    expect(pushed.contacts[0]!.y).toBeCloseTo(Math.cos(a))
  })

  it('still pushes up off ground no steeper than maxSlope', () => {
    const scene = new Scene()
    const a = (30 * Math.PI) / 180
    const p = scene.add({ pos: [-Math.sin(a) * 2.2, Math.cos(a) * 2.2], collider: { circle: 0.3 }, tags: ['p'] })
    scene.add({ pos: [0, 0], collider: { circle: 2 }, tags: ['wall'] })
    scene.collide('p', 'wall', undefined, { response: 'block', ground: { up: [0, 1] } })
    scene.step(1 / 60)
    expect(Math.hypot(p.pos.x, p.pos.y)).toBeCloseTo(2.3, 12)
  })

  it('pushes straight out near the top of a curve even with maxSlope 0', () => {
    for (const deg of [0.001, 2, 29]) {
      const scene = new Scene()
      const a = (deg * Math.PI) / 180
      const p = scene.add({ pos: [-Math.sin(a) * 2.2, Math.cos(a) * 2.2], collider: { circle: 0.3 }, tags: ['p'] })
      scene.add({ pos: [0, 0], collider: { circle: 2 }, tags: ['wall'] })
      scene.collide('p', 'wall', undefined, { response: 'block', ground: { up: [0, 1], maxSlope: 0 } })
      scene.step(1 / 60)
      expect(Math.hypot(p.pos.x, p.pos.y)).toBeCloseTo(2.3, 12)
    }
  })

  it('rejects a ground direction of zero or a slope of 90° or more', () => {
    const scene = new Scene()
    expect(() => scene.collide('a', 'b', undefined, { response: 'block', ground: { up: [0, 0] } })).toThrow(/up/)
    expect(() => scene.collide('a', 'b', undefined, { response: 'block', ground: { up: [0, 1], maxSlope: Math.PI / 2 } })).toThrow(/maxSlope/)
  })

  it('blocks only the part of the velocity that points into a diagonal contact', () => {
    const blockedWith = (vx: number, vy: number) => {
      const scene = new Scene()
      const ball = scene.add({ pos: [0, 0], collider: { circle: 1 }, tags: ['ball'] })
      scene.add({ pos: [1, 1], collider: { circle: 1 }, tags: ['solid'] })
      scene.collide('ball', 'solid', undefined, { response: 'block' })
      ball.vel.set(vx, vy)
      scene.step(1 / 1000)
      return [ball.vel.x, ball.vel.y]
    }
    // Moving away from the contact: nothing to remove.
    expect(blockedWith(1, -2)).toEqual([1, -2])
    // Straight into it: all of it goes.
    expect(blockedWith(1, 1).map((v) => Math.abs(v))).toEqual([expect.closeTo(0), expect.closeTo(0)])
    // Partly into it: the rest slides along the surface.
    expect(blockedWith(2, 1)).toEqual([expect.closeTo(0.5), expect.closeTo(-0.5)])
  })

  it('finds overlaps at the place a handler moves an entity to, in the same step', () => {
    const scene = new Scene()
    scene.add({ pos: [0, 0], collider: { box: [1, 1] }, tags: ['mover'] })
    scene.add({ pos: [0.5, 0], collider: { box: [1, 1] }, tags: ['target'] })
    scene.add({ pos: [100, 0], collider: { box: [1, 1] }, tags: ['target'] })
    const hit: number[] = []
    scene.collide('mover', 'target', (m, t) => {
      hit.push(t.pos.x)
      m.pos.x = 100
    })
    scene.step(1 / 60)
    expect(hit).toEqual([0.5, 100])
  })

  it('checks again a nearby entity that was apart until a handler moved onto it', () => {
    const scene = new Scene()
    scene.add({ pos: [0, 0], collider: { box: [1, 1] }, tags: ['mover'] })
    // Filed first, so it is tested (and found apart) before the handler moves onto it.
    scene.add({ pos: [2, 0], collider: { box: [1, 1] }, tags: ['target'] })
    scene.add({ pos: [0.5, 0], collider: { box: [1, 1] }, tags: ['target'] })
    const hit: number[] = []
    scene.collide('mover', 'target', (m, t) => {
      hit.push(t.pos.x)
      m.pos.x = 2
    })
    scene.step(1 / 60)
    expect(hit).toEqual([0.5, 2])
  })

  it.each([
    ['keeps', false],
    ['removes', true],
  ])('meets a second entity at the place a handler moves it to, when the handler %s the first', (_how, removeFirst) => {
    const scene = new Scene()
    // Checked before the pair below, so only a recheck can find it.
    scene.add({ pos: [10, 0], collider: { circle: 0.5 }, tags: ['a'], data: { name: 'early' } })
    scene.add({ pos: [0, 0], collider: { circle: 0.5 }, tags: ['a'], data: { name: 'mover' } })
    scene.add({ pos: [0.5, 0], collider: { circle: 0.5 }, tags: ['b'], data: { name: 'target' } })
    const hits: unknown[] = []
    scene.collide('a', 'b', (a, b) => {
      hits.push(`${a.data.name}-${b.data.name}`)
      if (a.data.name !== 'mover') return
      b.pos.set(10, 0)
      if (removeFirst) a.remove()
    })
    scene.step(0)
    expect(hits).toEqual(['mover-target', 'early-target'])
  })

  it('handles each pair once per step even when handlers keep moving things back and forth', () => {
    const scene = new Scene()
    scene.add({ pos: [0, 0], collider: { circle: 0.5 }, tags: ['a'] })
    scene.add({ pos: [10, 0], collider: { circle: 0.5 }, tags: ['a'] })
    const ball = scene.add({ pos: [0.5, 0], collider: { circle: 0.5 }, tags: ['b'] })
    let calls = 0
    scene.collide('a', 'b', (a) => {
      calls++
      ball.pos.set(a.pos.x === 0 ? 10.5 : 0.5, 0)
    })
    scene.step(0)
    expect(calls).toBe(2)
  })

  it('stops a check once a handler untags the first entity', () => {
    const scene = new Scene()
    const bullet = scene.add({ pos: [0, 0], collider: { circle: 0.5 }, tags: ['bullet'] })
    scene.add({ pos: [0.5, 0], collider: { circle: 0.5 }, tags: ['enemy'] })
    scene.add({ pos: [-0.5, 0], collider: { circle: 0.5 }, tags: ['enemy'] })
    let calls = 0
    scene.collide('bullet', 'enemy', (b) => {
      calls++
      b.untag('bullet')
    })
    scene.step(0)
    expect(calls).toBe(1)
    expect(bullet.has('bullet')).toBe(false)
  })

  it('visits each pair once when both sides use the same tag', () => {
    const scene = new Scene()
    scene.add({ pos: [0, 0], collider: { circle: 1 }, tags: ['ball'] })
    scene.add({ pos: [1, 0], collider: { circle: 1 }, tags: ['ball'] })
    let calls = 0
    scene.collide('ball', 'ball', () => calls++)
    scene.step(1 / 60)
    expect(calls).toBe(1)
  })

  it('with the same tag, meets an older entity a handler moved it onto, in the same step', () => {
    const scene = new Scene()
    // Created first, so its id is lower than the mover's.
    scene.add({ pos: [10, 0], collider: { circle: 0.5 }, tags: ['ball'], data: { name: 'destination' } })
    const mover = scene.add({ pos: [0, 0], collider: { circle: 0.5 }, tags: ['ball'], data: { name: 'mover' } })
    scene.add({ pos: [0.5, 0], collider: { circle: 0.5 }, tags: ['ball'], data: { name: 'trigger' } })
    const hits: unknown[] = []
    scene.collide('ball', 'ball', (a, b) => {
      if (a !== mover) return
      hits.push(b.data.name)
      if (b.data.name === 'trigger') mover.pos.set(10, 0)
    })
    scene.step(0)
    expect(hits).toEqual(['trigger', 'destination'])
  })

  it('skips an entity whose collider an earlier rule cleared, in the same step', () => {
    const scene = new Scene()
    scene.add({ tags: ['a'], pos: [0, 0], collider: { box: [1, 1] } })
    const b = scene.add({ tags: ['b'], pos: [0.5, 0], collider: { box: [1, 1] } })
    let later = 0
    scene.collide('a', 'b', (_a, other) => (other.collider = null))
    scene.collide('b', 'a', () => later++)
    scene.step(1 / 60)
    expect(b.collider).toBeNull()
    expect(later).toBe(0)
  })

  it('uses world positions for children', () => {
    const scene = new Scene()
    scene.add({ pos: [10, 0], children: [{ pos: [1, 0], collider: { box: [1, 1] }, tags: ['turret'] }] })
    scene.add({ pos: [11, 0], collider: { box: [1, 1] }, tags: ['shell'] })
    let hit = false
    scene.collide('turret', 'shell', () => (hit = true))
    scene.step(1 / 60)
    expect(hit).toBe(true)
  })
})

describe('collisions.ignore', () => {
  it('skips an ignored entity on either side of every rule, counting callers', () => {
    const scene = new Scene()
    const a = scene.add({ pos: [0, 0], collider: { box: [1, 1] }, tags: ['a'] })
    const b = scene.add({ pos: [0.5, 0], collider: { box: [1, 1] }, tags: ['b'] })
    const hits: string[] = []
    scene.collide('a', 'b', () => hits.push('ab'))
    scene.collide('b', 'a', () => hits.push('ba'))
    const first = scene.collisions.ignore(a)
    const second = scene.collisions.ignore(a)
    scene.step(1 / 60)
    expect(hits).toEqual([])
    expect(a.pos.x).toBe(0)
    first()
    first()
    expect(scene.collisions.isIgnored(a)).toBe(true)
    scene.step(1 / 60)
    expect(hits).toEqual([])
    second()
    expect(scene.collisions.isIgnored(a)).toBe(false)
    scene.step(1 / 60)
    expect(hits).toEqual(['ab', 'ba'])
    expect(b.contains({ x: 0.5, y: 0 })).toBe(true)
  })

  it('tells whether some rule names one of an entity\'s tags', () => {
    const scene = new Scene()
    const e = scene.add({ tags: ['crate'] })
    expect(scene.collisions.matches(e)).toBe(false)
    const stop = scene.collide('player', 'crate')
    expect(scene.collisions.matches(e)).toBe(true)
    stop()
    expect(scene.collisions.matches(e)).toBe(false)
  })
})
