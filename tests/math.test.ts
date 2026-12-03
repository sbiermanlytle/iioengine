import { describe, expect, it } from 'vitest'
import { Color, Vec2, Vec3, easeInOut, easeOut } from '../src'

describe('Vec2', () => {
  it('accepts tuples and objects', () => {
    expect(Vec2.from([1, 2])).toEqual(new Vec2(1, 2))
    expect(Vec2.from({ x: 3, y: 4 })).toEqual(new Vec2(3, 4))
  })

  it('chains mutating operations', () => {
    const v = new Vec2(1, 0).add([2, 3]).scale(2).sub({ x: 1, y: 1 })
    expect(v).toEqual(new Vec2(5, 5))
  })

  it('normalizes, leaving a zero vector at zero', () => {
    expect(new Vec2(3, 4).normalize().length()).toBeCloseTo(1)
    expect(new Vec2().normalize()).toEqual(new Vec2())
  })

  it('rotates counter-clockwise in maths terms', () => {
    expect(new Vec2(1, 0).rotate(Math.PI / 2).equals({ x: 0, y: 1 }, 1e-12)).toBe(true)
  })
})

describe('Vec3', () => {
  it('defaults z to 0 for 2D input', () => {
    expect(Vec3.from([1, 2])).toEqual(new Vec3(1, 2, 0))
    expect(Vec3.from({ x: 1, y: 2 })).toEqual(new Vec3(1, 2, 0))
    expect(Vec3.from([1, 2, 3])).toEqual(new Vec3(1, 2, 3))
  })
})

describe('Color', () => {
  it('parses hex, rgb() and names', () => {
    expect(Color.parse('#f00')).toEqual(new Color(255, 0, 0, 1))
    expect(Color.parse('#00ff0080').a).toBeCloseTo(128 / 255)
    expect(Color.parse('rgba(1, 2, 3, 0.5)')).toEqual(new Color(1, 2, 3, 0.5))
    expect(Color.parse('white')).toEqual(new Color(255, 255, 255, 1))
  })

  it('reads percentages in rgb()', () => {
    expect(Color.parse('rgb(100%, 0%, 0%)')).toEqual(new Color(255, 0, 0, 1))
    expect(Color.parse('rgb(50% 0% 100% / 25%)')).toEqual(new Color(127.5, 0, 255, 0.25))
  })

  it('throws on colours it cannot read', () => {
    expect(() => Color.parse('hsl(0 100% 50%)')).toThrow(/cannot parse/)
  })

  it('writes CSS and inverts', () => {
    expect(new Color(10, 20, 30, 0.5).toCss()).toBe('rgba(10,20,30,0.5)')
    expect(new Color(0, 255, 100).invert()).toEqual(new Color(255, 0, 155, 1))
  })
})

describe('easing', () => {
  it('starts at 0 and ends at 1', () => {
    for (const ease of [easeOut, easeInOut]) {
      expect(ease(0)).toBe(0)
      expect(ease(1)).toBe(1)
    }
  })
})
