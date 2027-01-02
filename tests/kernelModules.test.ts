// The kernel's seeded random numbers, noise, hex grid and state hash.
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import {
  axialToOffset,
  fbm,
  hashState,
  HEX_DIRECTIONS,
  hexAt,
  hexCenterX,
  hexCenterY,
  hexCorners,
  hexDistance,
  hexHalfHeight,
  hexNeighbor,
  makeNoise,
  makeRng,
  nextRandom,
  offsetToAxial,
  randomInt,
  seededRandom,
  smoothstep,
} from 'iioengine/kernel'

describe('seeded random numbers', () => {
  it('gives the same sequence for the same seed, and a known one', () => {
    const a = makeRng(7)
    const b = makeRng(7)
    const first = [a(), a(), a()]
    expect([b(), b(), b()]).toEqual(first)
    // mulberry32 from seed 1: fixed numbers, so a change to the generator cannot pass unseen.
    const one = makeRng(1)
    expect([one(), one()].map((n) => Math.floor(n * 2 ** 32))).toEqual([2693262067, 11749833])
  })

  it('gives different sequences for different seeds, all in [0, 1)', () => {
    const a = makeRng(1)
    const b = makeRng(2)
    let same = 0
    for (let i = 0; i < 1000; i++) {
      const x = a()
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThan(1)
      if (x === b()) same++
    }
    expect(same).toBe(0)
  })

  it('keeps its place in plain data, so a saved copy carries on the same', () => {
    const random = seededRandom(42)
    nextRandom(random)
    const saved = JSON.parse(JSON.stringify(random)) as typeof random
    expect(nextRandom(saved)).toBe(nextRandom(random))
  })

  it('reads the seed as an unsigned 32-bit whole number', () => {
    expect(seededRandom(-1).state).toBe(0xffffffff)
    expect(seededRandom(2 ** 32 + 5).state).toBe(5)
    expect(seededRandom(5.9).state).toBe(5)
  })

  it('draws whole numbers from min up to but not including max', () => {
    const random = seededRandom(3)
    const seen = new Set<number>()
    for (let i = 0; i < 500; i++) seen.add(randomInt(random, 2, 6))
    expect([...seen].sort()).toEqual([2, 3, 4, 5])
  })

  it('refuses a range with no whole number to give, and draws nothing', () => {
    const random = seededRandom(3)
    for (const [min, max] of [[2.5, 6], [0, 2.5], [5, 5], [5, 2], [NaN, 2], [0, Infinity]] as const) {
      expect(() => randomInt(random, min, max), `${min} to ${max}`).toThrow(RangeError)
    }
    expect(random).toEqual(seededRandom(3))
    expect(randomInt(random, -1, 0)).toBe(-1)
  })

  it('draws odd and even numbers over the widest range, and refuses a wider one', () => {
    const random = seededRandom(1)
    let odd = 0
    for (let i = 0; i < 1000; i++) odd += randomInt(random, 0, 2 ** 32) % 2
    expect(odd).toBeGreaterThan(400)
    expect(odd).toBeLessThan(600)
    const before = { ...random }
    for (const [min, max] of [[0, 2 ** 32 + 1], [0, 2 ** 33], [-(2 ** 32), 1]] as const) {
      expect(() => randomInt(random, min, max), `${min} to ${max}`).toThrow(RangeError)
    }
    expect(random).toEqual(before)
  })
})

describe('noise', () => {
  it('is the same for the same seed and point, and differs between seeds', () => {
    const a = makeNoise(makeRng(5))
    const b = makeNoise(makeRng(5))
    const c = makeNoise(makeRng(6))
    expect(a(1.3, 2.7)).toBe(b(1.3, 2.7))
    expect(a(1.3, 2.7)).not.toBe(c(1.3, 2.7))
  })

  it('stays within [-1, 1] and changes smoothly', () => {
    const noise = makeNoise(makeRng(9))
    for (let i = 0; i < 400; i++) {
      const x = i * 0.37
      const y = i * 0.11
      const n = noise(x, y)
      expect(Math.abs(n)).toBeLessThanOrEqual(1)
      expect(Math.abs(noise(x + 0.001, y) - n)).toBeLessThan(0.02)
      expect(Math.abs(fbm(noise, x, y, 4))).toBeLessThanOrEqual(1)
    }
  })

  it('with one octave is the noise itself', () => {
    const noise = makeNoise(makeRng(2))
    expect(fbm(noise, 0.4, 0.9, 1)).toBe(noise(0.4, 0.9))
  })

  it('refuses a number of octaves it cannot add up', () => {
    const noise = makeNoise(makeRng(2))
    for (const octaves of [0, -1, 2.5, 51, 1025, NaN, Infinity]) expect(() => fbm(noise, 0.4, 0.9, octaves), `${octaves}`).toThrow(RangeError)
    expect(fbm(noise, 0.4, 0.9, 50)).toBeCloseTo(fbm(noise, 0.4, 0.9, 30), 6)
  })
})

describe('smoothstep', () => {
  it('is 0 below, 1 above and a half in the middle', () => {
    expect(smoothstep(2, 4, 1)).toBe(0)
    expect(smoothstep(2, 4, 5)).toBe(1)
    expect(smoothstep(2, 4, 3)).toBe(0.5)
    expect(smoothstep(2, 4, 2.5)).toBeLessThan(0.25)
  })
})

describe('hex grid', () => {
  const R = 48

  it('converts offset to axial and back', () => {
    for (let col = -3; col <= 6; col++) {
      for (let row = -3; row <= 6; row++) {
        const [q, r] = offsetToAxial(col, row)
        expect(axialToOffset(q, r)).toEqual([col, row])
      }
    }
  })

  it('steps to a neighbour and back with the opposite direction', () => {
    for (const [col, row] of [[4, 4], [5, 4], [0, 0], [1, 7]] as const) {
      for (let dir = 0; dir < 6; dir++) {
        const [c, r] = hexNeighbor(col, row, dir)
        expect(hexNeighbor(c, r, (dir + 3) % 6)).toEqual([col, row])
      }
    }
  })

  it('puts every neighbour one tile away, in the direction named', () => {
    for (const [col, row] of [[4, 4], [5, 4]] as const) {
      for (let dir = 0; dir < 6; dir++) {
        const [c, r] = hexNeighbor(col, row, dir)
        const dx = hexCenterX(c, R) - hexCenterX(col, R)
        const dy = hexCenterY(c, r, R) - hexCenterY(col, row, R)
        expect(Math.hypot(dx, dy)).toBeCloseTo(2 * hexHalfHeight(R), 6)
        expect(hexDistance(col, row, c, r)).toBe(1)
      }
      const [, south] = hexNeighbor(col, row, HEX_DIRECTIONS.S)
      expect(south).toBe(row + 1)
      expect(hexNeighbor(col, row, HEX_DIRECTIONS.NE)[0]).toBe(col + 1)
    }
  })

  it('gives a direction the same axial step on odd and even columns', () => {
    for (let dir = 0; dir < 6; dir++) {
      const steps = ([[4, 4], [5, 4]] as const).map(([col, row]) => {
        const [q0, r0] = offsetToAxial(col, row)
        const [q1, r1] = offsetToAxial(...hexNeighbor(col, row, dir))
        return [q1 - q0, r1 - r0]
      })
      expect(steps[0]).toEqual(steps[1])
    }
  })

  it('keeps its directions, which the neighbours are worked out from, fixed', () => {
    expect(() => Object.assign(HEX_DIRECTIONS, { SE: 1 })).toThrow(TypeError)
    expect(hexNeighbor(0, 0, 0)).toEqual([1, 0])
  })

  it('spaces columns three quarters of a tile width apart, with the first row against y = 0', () => {
    expect(hexCenterX(1, R) - hexCenterX(0, R)).toBeCloseTo(1.5 * R, 6)
    expect(hexCenterY(0, 0, R)).toBeCloseTo(hexHalfHeight(R), 6)
    expect(hexCenterY(1, 0, R)).toBeCloseTo(2 * hexHalfHeight(R), 6)
  })

  it('lists corners clockwise from the east, with edge i facing direction i', () => {
    const corners = hexCorners(R)
    expect(corners).toHaveLength(6)
    expect(corners[0]).toEqual([R, 0])
    for (let dir = 0; dir < 6; dir++) {
      const [ax, ay] = corners[dir]!
      const [bx, by] = corners[(dir + 1) % 6]!
      const [c, r] = hexNeighbor(4, 4, dir)
      // The middle of the edge is halfway to the neighbour's centre.
      expect((ax + bx) / 2).toBeCloseTo((hexCenterX(c, R) - hexCenterX(4, R)) / 2, 6)
      expect((ay + by) / 2).toBeCloseTo((hexCenterY(c, r, R) - hexCenterY(4, 4, R)) / 2, 6)
    }
  })

  it('counts steps between tiles', () => {
    expect(hexDistance(2, 2, 2, 2)).toBe(0)
    expect(hexDistance(0, 0, 0, 5)).toBe(5)
    expect(hexDistance(0, 0, 4, 0)).toBe(4)
    expect(hexDistance(0, 0, 4, 2)).toBe(4)
    expect(hexDistance(1, 1, 5, 6)).toBe(hexDistance(5, 6, 1, 1))
  })

  it('finds the tile that holds a point', () => {
    for (let col = -2; col <= 5; col++) {
      for (let row = -2; row <= 5; row++) {
        const x = hexCenterX(col, R)
        const y = hexCenterY(col, row, R)
        expect(hexAt(x, y, R)).toEqual([col, row])
        // Points most of the way to each corner are still inside.
        for (const [cx, cy] of hexCorners(R)) expect(hexAt(x + cx * 0.9, y + cy * 0.9, R)).toEqual([col, row])
      }
    }
  })

  it('counts the same far from the origin, past 32 bits', () => {
    for (const col of [2 ** 31 - 2, 2 ** 31 - 1, 2 ** 31, 2 ** 40 + 1, -(2 ** 31) - 1]) {
      expect(axialToOffset(...offsetToAxial(col, 3))).toEqual([col, 3])
      for (let dir = 0; dir < 6; dir++) expect(hexDistance(col, 3, ...hexNeighbor(col, 3, dir)), `${col}, direction ${dir}`).toBe(1)
    }
  })

  it('keeps every step at 1 where halves no longer fit in a number', () => {
    const col = -(2 ** 52)
    const row = 2 ** 53 - 11
    for (let dir = 0; dir < 6; dir++) expect(hexDistance(col, row, ...hexNeighbor(col, row, dir)), `direction ${dir}`).toBe(1)
  })

  it('is exact wherever a number can hold the distance', () => {
    // The same steps counted in BigInt, which never rounds.
    const size = (n: bigint): bigint => (n < 0n ? -n : n)
    const half = (col: number): bigint => (BigInt(col) - (BigInt(col) & 1n)) / 2n
    const exact = (colA: number, rowA: number, colB: number, rowB: number): bigint => {
      const dq = BigInt(colB) - BigInt(colA)
      const dr = BigInt(rowB) - BigInt(rowA) - (half(colB) - half(colA))
      return (size(dq) + size(dr) + size(dq + dr)) / 2n
    }
    const rng = makeRng(3)
    for (const reach of [2 ** 8, 2 ** 31, 2 ** 51 - 1]) {
      const pick = (): number => Math.floor((rng() * 2 - 1) * reach)
      const wrong: number[][] = []
      for (let i = 0; i < 5000; i++) {
        const tiles = [pick(), pick(), pick(), pick()] as const
        if (BigInt(hexDistance(...tiles)) !== exact(...tiles)) wrong.push([...tiles])
      }
      expect(wrong, `within ${reach}`).toEqual([])
    }
    expect(hexDistance(0, 0, 0, 2 ** 53 - 1)).toBe(2 ** 53 - 1)
    expect(hexDistance(-(2 ** 52), 0, 2 ** 52 - 1, 0)).toBe(2 ** 53 - 1)
  })

  it('refuses a radius that is not a scale', () => {
    for (const radius of [0, -1, NaN, Infinity]) {
      for (const use of [() => hexAt(10, 10, radius), () => hexCorners(radius), () => hexHalfHeight(radius), () => hexCenterX(1, radius), () => hexCenterY(1, 1, radius)]) {
        expect(use, `${radius}`).toThrow(RangeError)
      }
    }
  })

  it('finds the tile that holds a point far from the origin', () => {
    const far = 2 ** 45
    for (const [col, row] of [[far, 0], [far - 1, far], [-far, far - 1], [1 - far, -far]] as const) {
      const x = hexCenterX(col, R)
      const y = hexCenterY(col, row, R)
      for (const [cx, cy] of hexCorners(R)) expect(hexAt(x + cx * 0.9, y + cy * 0.9, R)).toEqual([col, row])
    }
  })

  it('writes into the pair it is given', () => {
    const out: [number, number] = [0, 0]
    expect(hexNeighbor(3, 3, HEX_DIRECTIONS.N, out)).toBe(out)
    expect(out).toEqual([3, 2])
    expect(offsetToAxial(3, 3, out)).toBe(out)
    expect(axialToOffset(out[0], out[1], out)).toEqual([3, 3])
    expect(hexAt(0, 0, R, out)).toBe(out)
  })
})

describe('hashState', () => {
  it('is the same for the same state, whatever order its keys were set in', () => {
    expect(hashState({ tick: 3, pos: [1, 2], name: 'a' })).toBe(hashState({ name: 'a', pos: [1, 2], tick: 3 }))
    expect(hashState({ a: 1 })).toMatch(/^[0-9a-f]{16}$/)
    // A fixed value, so a change to the hash cannot pass unseen: saved hashes would stop matching.
    expect(hashState({ tick: 0 })).toBe('11e09d08c7fbca71')
  })

  it('differs when anything differs', () => {
    const base = hashState({ tick: 3, grid: new Uint8Array([1, 2, 3]), tags: ['a', 'b'] })
    const variants: unknown[] = [
      { tick: 4, grid: new Uint8Array([1, 2, 3]), tags: ['a', 'b'] },
      { tick: 3, grid: new Uint8Array([1, 2, 4]), tags: ['a', 'b'] },
      { tick: 3, grid: new Uint8Array([1, 2, 3]), tags: ['b', 'a'] },
      { tick: 3, grid: new Uint8Array([1, 2, 3]), tags: ['ab'] },
      { tick: 3, grid: new Uint16Array([1, 2, 3]), tags: ['a', 'b'] },
      { tick: '3', grid: new Uint8Array([1, 2, 3]), tags: ['a', 'b'] },
      { tick: 3, grid: [1, 2, 3], tags: ['a', 'b'] },
    ]
    for (const variant of variants) expect(hashState(variant)).not.toBe(base)
    expect(hashState(0)).not.toBe(hashState(-0))
    expect(hashState(null)).not.toBe(hashState(undefined))
    expect(hashState([])).not.toBe(hashState({}))
    expect(hashState(['a', 'bc'])).not.toBe(hashState(['ab', 'c']))
    expect(hashState(1n)).not.toBe(hashState(1))
    expect(hashState(true)).not.toBe(hashState(false))
  })

  it('tells strings apart whatever characters they hold', () => {
    // U+FFFF once marked the end of a string, which let one string pass for two.
    expect(hashState(['a', 'b\uffffs\uffffc'])).not.toBe(hashState(['a\uffffs\uffffb', 'c']))
    expect(hashState({ a: 'x\uffffb\uffffs\uffffy' })).not.toBe(hashState({ a: 'x', b: 'y' }))
  })

  it('hashes plain data made in another realm as its own', () => {
    const made: unknown = runInNewContext("({ list: [1, 2], map: new Map([[1, 'a']]), set: new Set([3]), bytes: new Uint8Array([4]), bare: Object.create(null) })")
    expect(hashState(made)).toBe(hashState({ list: [1, 2], map: new Map([[1, 'a']]), set: new Set([3]), bytes: new Uint8Array([4]), bare: {} }))
    expect(() => hashState(runInNewContext('({ when: new Date(0) })'))).toThrow('an instance of a class at when')
  })

  it('refuses what it would otherwise pass over in silence', () => {
    class Bag extends Map<string, number> {
      gold = 10
    }
    class Row extends Array<number> {}
    class Grid extends Uint8Array {}
    for (const inventory of [new Bag(), new Row(), new Grid(2), new (class extends Set {})(), Object.create({ gold: 1 }) as object]) {
      expect(() => hashState({ inventory })).toThrow('an instance of a class at inventory')
    }
    expect(() => hashState({ a: { [Symbol('x')]: 1 } })).toThrow('a symbol key at a')
    expect(() => hashState({ a: Object.assign([1, 2], { gold: 1 }) })).toThrow('the field "gold" of an array at a')
    expect(() => hashState({ a: Object.assign([1, 2], { '1.5': 1 }) })).toThrow('the field "1.5" of an array at a')
    expect(() => hashState({ a: Object.assign(new Map(), { gold: 1 }) })).toThrow('the field "gold" of a Map at a')
    expect(() => hashState({ a: Object.assign(new Set(), { gold: 1 }) })).toThrow('the field "gold" of a Set at a')
    expect(hashState(new DataView(new ArrayBuffer(2)))).toMatch(/^[0-9a-f]{16}$/)
  })

  it('refuses a getter without running it, and a non-enumerable field', () => {
    let runs = 0
    const live = { get gold() { return ++runs } }
    expect(() => hashState({ a: live })).toThrow('a getter or setter at a.gold')
    expect(() => hashState({ a: { set gold(_: number) {} } })).toThrow('a getter or setter at a.gold')
    expect(() => hashState({ a: Object.defineProperty([1], 0, { get: () => ++runs, enumerable: true }) })).toThrow('a getter or setter at a[0]')
    expect(runs).toBe(0)
    const hidden = { value: 10, enumerable: false }
    expect(() => hashState({ a: Object.defineProperty({}, 'gold', hidden) })).toThrow('a non-enumerable field at a.gold')
    expect(() => hashState({ a: Object.defineProperty([1], 0, hidden) })).toThrow('a non-enumerable field at a[0]')
    expect(() => hashState({ a: Object.defineProperty([1], 'gold', hidden) })).toThrow('the field "gold" of an array at a')
    expect(() => hashState({ a: Object.defineProperty(new Map(), 'gold', hidden) })).toThrow('the field "gold" of a Map at a')
    expect(hashState(Object.freeze({ a: Object.freeze([1]) }))).toBe(hashState({ a: [1] }))
  })

  it('refuses a class that says it is a Map, without asking it', () => {
    let asked = 0
    class Registry {
      #items = new Map([[1, 'a']])
      get size() { return this.#items.size }
      [Symbol.iterator]() { return this.#items[Symbol.iterator]() }
      get [Symbol.toStringTag]() { asked++; return 'Map' }
    }
    class Broken { get [Symbol.toStringTag](): string { throw new Error(`asked ${++asked}`) } }
    // TypeScript has no plain class type for `DataView` to extend.
    const Base = DataView as unknown as new (buffer: ArrayBuffer) => object
    class View extends Base { get [Symbol.toStringTag]() { asked++; return 'DataView' } }
    for (const actor of [new Registry(), new Broken(), new View(new ArrayBuffer(1)), new (class extends Base {})(new ArrayBuffer(1))]) {
      expect(() => hashState({ actor })).toThrow('an instance of a class at actor')
    }
    expect(asked).toBe(0)
  })

  it('refuses state that holds itself or is nested too deep, saying where', () => {
    const parent: Record<string, unknown> = {}
    parent.child = { parent }
    expect(() => hashState({ root: parent })).toThrow(/nested more than 1000 deep, or that holds itself, at root\.child\.parent\.child/)
    const nest = (levels: number): unknown => {
      let state: unknown = 0
      for (let i = 0; i < levels; i++) state = i % 2 ? [state] : { state }
      return state
    }
    // The outermost is not inside anything.
    expect(hashState(nest(1001))).toMatch(/^[0-9a-f]{16}$/)
    expect(() => hashState(nest(1002))).toThrow(TypeError)
    expect(() => hashState(nest(10000))).toThrow('nested more than 1000 deep')
    // The same object in two places is not inside itself.
    const shared = { hp: 1 }
    expect(hashState([shared, shared])).toBe(hashState([{ hp: 1 }, { hp: 1 }]))
  })

  it('tells a hole in an array from an item set to undefined', () => {
    expect(hashState(new Array(1))).not.toBe(hashState([undefined]))
    expect(hashState(new Array(2))).toBe(hashState(new Array(2)))
    expect(hashState(new Array(2))).not.toBe(hashState(new Array(1)))
  })

  it('reads a typed array by its own bytes, not its whole buffer', () => {
    const whole = new Uint8Array([9, 1, 2, 9])
    expect(hashState(whole.subarray(1, 3))).toBe(hashState(new Uint8Array([1, 2])))
  })

  it('refuses a field that hides what a typed array says of itself', () => {
    const hides: [string, unknown][] = [['length', 1], ['byteLength', 1], ['byteOffset', 1], ['buffer', new ArrayBuffer(3)], ['constructor', 5]]
    for (const [name, value] of hides) {
      for (const enumerable of [true, false]) {
        const grid = Object.defineProperty(new Uint8Array([1, 2, 3]), name, { value, enumerable })
        expect(() => hashState({ grid })).toThrow(`the field "${name}" of a typed array at grid`)
      }
    }
    const view = Object.defineProperty(new DataView(new ArrayBuffer(3)), 'byteLength', { value: 1 })
    expect(() => hashState({ view })).toThrow('the field "byteLength" of a typed array at view')
    // Any other is not looked for.
    expect(hashState(Object.assign(new Uint8Array([1, 2]), { owner: 5 }))).toBe(hashState(new Uint8Array([1, 2])))
  })

  it('counts a property set to undefined as missing', () => {
    expect(hashState({ a: 1, b: undefined })).toBe(hashState({ a: 1 }))
  })

  it('hashes maps and sets in their own order', () => {
    expect(hashState(new Map([[1, 'a'], [2, 'b']]))).toBe(hashState(new Map([[1, 'a'], [2, 'b']])))
    expect(hashState(new Map([[1, 'a'], [2, 'b']]))).not.toBe(hashState(new Map([[2, 'b'], [1, 'a']])))
    expect(hashState(new Set([1, 2]))).not.toBe(hashState(new Set([2, 1])))
    expect(hashState(new Set([1, 2]))).not.toBe(hashState([1, 2]))
  })

  it('refuses what is not plain data, saying where it is', () => {
    expect(() => hashState({ a: { run: () => 1 } })).toThrow('cannot hash a function at a.run')
    expect(() => hashState([Symbol('x')])).toThrow('cannot hash a symbol at [0]')
    expect(() => hashState({ when: new Date(0) })).toThrow('an instance of a class at when')
    expect(() => hashState(new (class Thing {})())).toThrow('at the top')
    expect(() => hashState(new Map([['k', () => 1]]))).toThrow('<value 0>')
    expect(() => hashState(new Set([() => 1]))).toThrow('<item 0>')
    expect(hashState(Object.create(null))).toBe(hashState({}))
  })
})
