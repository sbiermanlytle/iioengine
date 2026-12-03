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

  it('visits each pair once when both sides use the same tag', () => {
    const scene = new Scene()
    scene.add({ pos: [0, 0], collider: { circle: 1 }, tags: ['ball'] })
    scene.add({ pos: [1, 0], collider: { circle: 1 }, tags: ['ball'] })
    let calls = 0
    scene.collide('ball', 'ball', () => calls++)
    scene.step(1 / 60)
    expect(calls).toBe(1)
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
