import { describe, expect, it } from 'vitest'
import { boundsOf, circle, containsPoint, ellipse, Entity, overlap, poly, rect, resolveCollider, Scene, text, type Collider, type Shape2D } from '../src'

const at = (x: number, y: number) => ({ x, y })
const place = (c: Collider, x: number, y: number, rotation = 0): Shape2D => resolveCollider(c, at(x, y), rotation)
const moved = (s: Shape2D, dx: number, dy: number): Shape2D => {
  if (s.kind === 'poly') return { ...s, x: s.x + dx, y: s.y + dy, points: s.points.map((p) => at(p.x + dx, p.y + dy)) }
  if (s.kind === 'line') return { ...s, x: s.x + dx, y: s.y + dy, points: [at(s.points[0].x + dx, s.points[0].y + dy), at(s.points[1].x + dx, s.points[1].y + dy)] }
  return { ...s, x: s.x + dx, y: s.y + dy }
}

const colliders: Record<string, Collider> = {
  box: { box: [2, 1] },
  circle: { circle: 0.75 },
  ellipse: { ellipse: [1.5, 0.5] },
  poly: { poly: [[-1, -0.5], [1, -0.5], [0, 1]] },
  line: { line: [[-1, -0.5], [1, 0.5]] },
}
const kinds = Object.keys(colliders)
const pairs = kinds.flatMap((a, i) => kinds.slice(i).map((b) => [a, b] as const))

describe('overlap for every pair of collider shapes', () => {
  // Several placements of the second shape, turned and not, around the first at the origin.
  const placements = [
    [0.3, 0.2, 0],
    [-0.3, 0.3, 0.7],
    [0.9, -0.3, -1.2],
    [0.1, 0.1, Math.PI / 2],
  ] as const

  it.each(pairs)('%s against %s: a push that separates, nearly the shortest, and the reverse', (ka, kb) => {
    for (const [x, y, r] of placements) {
      const a = place(colliders[ka]!, 0, 0, 0.3)
      const b = place(colliders[kb]!, x, y, r)
      const push = overlap(a, b)
      expect(push, `${ka} vs ${kb} at ${x},${y}`).not.toBeNull()
      // Moving by the push leaves them touching, so apart; a little less still overlaps.
      expect(overlap(moved(a, push!.x * 1.000001, push!.y * 1.000001), b)).toBeNull()
      expect(overlap(moved(a, push!.x * 0.99, push!.y * 0.99), b)).not.toBeNull()
      const back = overlap(b, a)!
      expect(Math.hypot(back.x, back.y)).toBeCloseTo(Math.hypot(push!.x, push!.y), 6)
    }
  })

  it.each(pairs)('%s against %s: apart when far, whichever way round', (ka, kb) => {
    for (const [x, y] of [[4, 0], [0, 4], [-3, -3]] as const) {
      const a = place(colliders[ka]!, 0, 0, 0.3)
      const b = place(colliders[kb]!, x, y, 1)
      expect(overlap(a, b)).toBeNull()
      expect(overlap(b, a)).toBeNull()
    }
  })
})

describe('polygon, line and ellipse colliders', () => {
  it('pushes a triangle off a box by the shallower way out', () => {
    const tri = place({ poly: [[-1, 0], [1, 0], [0, 1]] }, 0, 0.8)
    const floor = place({ box: [10, 2] }, 0, 0)
    expect(overlap(tri, floor)).toEqual({ x: 0, y: expect.closeTo(0.2) })
  })

  it('turns a polygon with the entity, and a diamond tip touching a box is apart', () => {
    const square: Collider = { poly: [[-1, -1], [1, -1], [1, 1], [-1, 1]] }
    const diamond = place(square, 0, Math.SQRT2 + 1, Math.PI / 4)
    const b = boundsOf(diamond)
    expect(b.minY).toBeCloseTo(1)
    expect(b.maxX).toBeCloseTo(Math.SQRT2)
    const floor = place({ box: [10, 2] }, 0, 0)
    expect(overlap(diamond, floor)).toBeNull()
    expect(overlap(moved(diamond, 0, -0.1), floor)).toEqual({ x: 0, y: expect.closeTo(0.1) })
  })

  it('turns the offset with a turning collider, but not with a box', () => {
    const tri = place({ poly: [[0, 0], [1, 0], [0, 1]], offset: [2, 0] }, 0, 0, Math.PI / 2)
    expect(tri.kind === 'poly' && tri.points[0]).toEqual({ x: expect.closeTo(0), y: expect.closeTo(2) })
    expect(place({ box: [1, 1], offset: [2, 0] }, 0, 0, Math.PI / 2)).toMatchObject({ x: 2, y: 0 })
  })

  it('refuses a concave, self-crossing or degenerate polygon', () => {
    const concave = [[0, 0], [2, 0], [1, 0.5], [2, 2], [0, 2]] as const
    const star = [0, 2, 4, 1, 3].map((i) => [Math.cos((i * 2 * Math.PI) / 5), Math.sin((i * 2 * Math.PI) / 5)] as const)
    expect(() => place({ poly: concave }, 0, 0)).toThrow(/convex/)
    expect(() => place({ poly: star }, 0, 0)).toThrow(/convex/)
    expect(() => place({ poly: [[0, 0], [1, 1]] }, 0, 0)).toThrow(/3 points/)
    expect(() => place({ poly: [[0, 0], [1, 1], [2, 2]] }, 0, 0)).toThrow(/area/)
    // Clockwise and counter-clockwise both work.
    expect(() => place({ poly: [[0, 0], [0, 1], [1, 0]] }, 0, 0)).not.toThrow()
  })

  it('lands a box on a line from above, and crossing lines overlap', () => {
    const ground = place({ line: [[-5, 0], [5, 0]] }, 0, 0)
    expect(overlap(place({ box: [1, 1] }, 0, 0.3), ground)).toEqual({ x: 0, y: expect.closeTo(0.2) })
    expect(overlap(place({ box: [1, 1] }, 0, 0.5), ground)).toBeNull()
    const cross = overlap(place({ line: [[0, -1], [0, 1]] }, 0.2, 0), ground)
    expect(cross).not.toBeNull()
    expect(overlap(place({ line: [[0, -1], [0, 1]] }, 6, 0), ground)).toBeNull()
  })

  it('separates ellipses exactly at touching, turned or not', () => {
    const e: Collider = { ellipse: [2, 1] }
    expect(overlap(place(e, 0, 0), place(e, 4, 0))).toBeNull()
    expect(overlap(place(e, 0, 0), place(e, 3.9, 0))).toEqual({ x: expect.closeTo(-0.1), y: expect.closeTo(0) })
    expect(overlap(place(e, 0, 0), place(e, 0, 1.9))).toEqual({ x: expect.closeTo(0), y: expect.closeTo(-0.1) })
    // Upright, the first is 1 wide and 2 tall.
    expect(overlap(place(e, 0, 0, Math.PI / 2), place({ circle: 0.5 }, 1.5, 0))).toBeNull()
    expect(overlap(place(e, 0, 0, Math.PI / 2), place({ circle: 0.5 }, 0, 2.4))).toEqual({ x: expect.closeTo(0), y: expect.closeTo(-0.1) })
    expect(boundsOf(place(e, 0, 0, Math.PI / 2))).toEqual({ minX: expect.closeTo(-1), maxX: expect.closeTo(1), minY: expect.closeTo(-2), maxY: expect.closeTo(2) })
  })

  it('finds a diagonal gap between ellipses that their bounds miss', () => {
    // Bounding boxes overlap, but the ellipses' edges pass each other.
    const a = place({ ellipse: [1, 1] }, 0, 0)
    const b = place({ ellipse: [1, 1] }, 1.5, 1.5)
    expect(overlap(a, b)).toBeNull()
    expect(overlap(place({ ellipse: [2, 0.5] }, 0, 0, Math.PI / 4), place({ ellipse: [2, 0.5] }, 1.2, -1.2, Math.PI / 4))).toBeNull()
  })

  it('pushes an ellipse resting on a box straight up', () => {
    expect(overlap(place({ ellipse: [2, 1] }, 0, 1.5), place({ box: [10, 2] }, 0, 0))).toEqual({ x: 0, y: expect.closeTo(0.5) })
  })
})

describe('containsPoint', () => {
  it('tests each kind of shape, edges included', () => {
    expect(containsPoint(place({ box: [2, 1] }, 0, 0), at(1, 0.5))).toBe(true)
    expect(containsPoint(place({ box: [2, 1] }, 0, 0), at(1.01, 0))).toBe(false)
    expect(containsPoint(place({ circle: 1 }, 0, 0), at(0.7, 0.7))).toBe(true)
    expect(containsPoint(place({ ellipse: [2, 1] }, 0, 0), at(1.9, 0))).toBe(true)
    expect(containsPoint(place({ ellipse: [2, 1] }, 0, 0), at(0, 1.1))).toBe(false)
    expect(containsPoint(place({ ellipse: [2, 1] }, 0, 0, Math.PI / 2), at(0, 1.9))).toBe(true)
    const tri = place({ poly: [[0, 0], [2, 0], [0, 2]] }, 0, 0)
    expect(containsPoint(tri, at(0.5, 0.5))).toBe(true)
    expect(containsPoint(tri, at(1, 1))).toBe(true)
    expect(containsPoint(tri, at(1.2, 1.2))).toBe(false)
    const seg = place({ line: [[0, 0], [2, 2]] }, 0, 0)
    expect(containsPoint(seg, at(1, 1))).toBe(true)
    expect(containsPoint(seg, at(1, 1.01))).toBe(false)
  })
})

describe('Entity.contains', () => {
  it('uses the collider, turned with the entity', () => {
    const e = new Entity({ pos: [5, 5], collider: { poly: [[0, -0.1], [3, -0.1], [3, 0.1], [0, 0.1]] }, rotation: Math.PI / 2 })
    expect(e.contains(at(5, 7))).toBe(true)
    expect(e.contains(at(7, 5))).toBe(false)
  })

  it('falls back to the sprite: upright shapes centred on pos, flat shapes as they lie', () => {
    const square = new Entity({ pos: [1, 1], sprite: rect([2, 2], 'red'), scale: 2 })
    expect(square.contains(at(2.9, 2.9))).toBe(true)
    expect(square.contains(at(3.1, 1))).toBe(false)
    const tri = [[0, 0], [2, 0], [0, 2]] as const
    const upright = new Entity({ pos: [0, 0], sprite: poly(tri, 'red') })
    expect(upright.contains(at(-0.9, -0.9))).toBe(true)
    expect(upright.contains(at(0.5, 0.5))).toBe(false)
    const flat = new Entity({ pos: [0, 0], sprite: poly(tri, 'red', { flat: true }) })
    expect(flat.contains(at(0.5, 0.5))).toBe(true)
    expect(flat.contains(at(-0.5, -0.5))).toBe(false)
    expect(new Entity({ sprite: circle(1, 'red') }).contains(at(0.9, 0))).toBe(true)
    expect(new Entity({ sprite: text('hi') }).contains(at(0, 0))).toBe(false)
    expect(new Entity({}).contains(at(0, 0))).toBe(false)
  })

  it('places a fixed sprite by its anchor in pixels, top-left by default', () => {
    const button = new Entity({ pos: [10, 10], sprite: rect([50, 20], 'red'), fixed: true })
    expect(button.contains(at(55, 25))).toBe(true)
    expect(button.contains(at(5, 5))).toBe(false)
    const centred = new Entity({ pos: [10, 10], sprite: rect([50, 20], 'red'), fixed: true, anchor: [0.5, 0.5] })
    expect(centred.contains(at(-10, 5))).toBe(true)
  })

  it('covers an ellipse sprite, turned with the entity', () => {
    const e = new Entity({ pos: [0, 0], sprite: ellipse([2, 0.5], 'red'), rotation: Math.PI / 2 })
    expect(e.contains(at(0, 1.9))).toBe(true)
    expect(e.contains(at(1.9, 0))).toBe(false)
    const button = new Entity({ pos: [0, 0], sprite: ellipse([20, 10], 'red'), fixed: true })
    expect(button.contains(at(20, 10))).toBe(true)
    expect(button.contains(at(0, 0))).toBe(false)
  })

  it('turns the sprite footprint about the pivot, as drawn, but not the collider', () => {
    // A 2 × 1 bar turned a quarter about its left end swings to stand on that end.
    const bar = new Entity({ pos: [0, 0], sprite: rect([2, 1], 'red', { flat: true }), pivot: [-1, 0], rotation: Math.PI / 2 })
    expect(bar.contains(at(-1, 0.9))).toBe(true)
    expect(bar.contains(at(0, 0.9))).toBe(false)
    bar.collider = { box: [2, 1] }
    expect(bar.contains(at(0.9, 0))).toBe(true)
  })

  it('never moves a fixed entity’s collider by its anchor', () => {
    const button = new Entity({ pos: [10, 10], sprite: rect([50, 20], 'red'), collider: { box: [50, 20], offset: [25, 10] }, fixed: true })
    expect(button.contains(at(55, 25))).toBe(true)
    const centred = new Entity({ pos: [10, 10], collider: { box: [50, 20] }, fixed: true })
    expect(centred.contains(at(-10, 5))).toBe(true)
  })

  it('uses a child entity’s world position', () => {
    const parent = new Entity({ pos: [10, 0] })
    const child = parent.add({ pos: [1, 0], collider: { circle: 0.5 } })
    expect(child.contains(at(11, 0))).toBe(true)
  })
})

describe('Scene collisions with turning colliders', () => {
  it('files a long turned line under every cell it crosses', () => {
    const scene = new Scene({ cellSize: 1 })
    scene.add({ pos: [0, 0], collider: { line: [[-10, 0], [10, 0]] }, rotation: Math.PI / 2, tags: ['beam'] })
    scene.add({ pos: [0, 9], collider: { circle: 0.5 }, tags: ['ship'] })
    scene.add({ pos: [9, 0], collider: { circle: 0.5 }, tags: ['ship'] })
    const hit: number[] = []
    scene.collide('ship', 'beam', (s) => hit.push(s.pos.y))
    scene.step(0)
    expect(hit).toEqual([9])
  })

  it('files again an entity whose collider a handler resized', () => {
    const scene = new Scene({ cellSize: 1 })
    scene.add({ pos: [0, 0], collider: { circle: 0.5 }, tags: ['blast'] })
    scene.add({ pos: [0, 0.2], collider: { circle: 0.1 }, tags: ['fuse'] })
    scene.add({ pos: [0, 2], collider: { circle: 0.5 }, tags: ['crate'] })
    const hits: string[] = []
    scene.collide('blast', 'fuse', (b) => {
      b.collider = { circle: 2 }
    })
    scene.collide('crate', 'blast', () => hits.push('hit'))
    scene.step(0)
    expect(hits).toEqual(['hit'])
  })

  it('stands on a gentle polygon ramp and slides off a steep one', () => {
    const scene = new Scene()
    // A 30° ramp rising to the right, and a 60° one.
    const t30 = Math.tan(Math.PI / 6)
    const t60 = Math.tan(Math.PI / 3)
    scene.add({ pos: [0, 0], collider: { poly: [[0, 0], [10, 0], [10, 10 * t30]] }, tags: ['solid'] })
    scene.add({ pos: [20, 0], collider: { poly: [[0, 0], [10, 0], [10, 10 * t60]] }, tags: ['solid'] })
    const gentle = scene.add({ pos: [5, 5 * t30 + 0.4], collider: { circle: 0.5 }, tags: ['body'] })
    const steep = scene.add({ pos: [25, 5 * t60 + 0.4], collider: { circle: 0.5 }, tags: ['body'] })
    gentle.vel.set(0, -1)
    steep.vel.set(0, -1)
    scene.collide('body', 'solid', undefined, { response: 'block', ground: { up: [0, 1] } })
    scene.step(0)
    expect(gentle.contacts[0]!.x).toBeCloseTo(-Math.sin(Math.PI / 6))
    expect(gentle.contacts[0]!.y).toBeCloseTo(Math.cos(Math.PI / 6))
    expect(gentle.pos.x).toBeLessThan(5)
    // The steep ramp pushes sideways only, so it is not climbed; the contact is still its own normal.
    expect(steep.contacts[0]!.y).toBeCloseTo(Math.cos(Math.PI / 3))
    expect(steep.pos.y).toBeCloseTo(5 * t60 + 0.4)
    expect(steep.pos.x).toBeLessThan(25)
  })

  it('files again an entity a handler only turned, so later rules find it where it now reaches', () => {
    const scene = new Scene({ cellSize: 1 })
    const bar = scene.add({ pos: [0, 0], collider: { poly: [[-3, -0.1], [3, -0.1], [3, 0.1], [-3, 0.1]] }, tags: ['bar'] })
    scene.add({ pos: [0, 2], collider: { circle: 0.5 }, tags: ['ball'] })
    scene.add({ pos: [1, 0], collider: { circle: 0.1 }, tags: ['pivot'] })
    const hits: string[] = []
    scene.collide('bar', 'pivot', (b) => {
      b.rotation = Math.PI / 2
    })
    scene.collide('ball', 'bar', () => hits.push('ball'))
    scene.step(0)
    expect(bar.rotation).toBe(Math.PI / 2)
    expect(hits).toEqual(['ball'])
  })
})
