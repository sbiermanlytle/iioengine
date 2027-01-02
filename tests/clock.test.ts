import { describe, expect, it } from 'vitest'
import { Clock } from '../src'

/** Runs one frame at `nowMs`, returning how many ticks it ran. */
function run(clock: Clock, nowMs: number): number {
  let ticks = 0
  if (clock.frame(nowMs)) {
    while (clock.owed()) {
      ticks++
      clock.take()
    }
  }
  return ticks
}

describe('Clock', () => {
  it('owes nothing on the first frame, then one tick per step of time', () => {
    const clock = new Clock({ step: 0.1 })
    expect(clock.alpha()).toBe(1)
    expect(run(clock, 1000)).toBe(0)
    expect(run(clock, 1100)).toBe(1)
    expect(run(clock, 1150)).toBe(0)
    expect(clock.alpha()).toBeCloseTo(0.5)
    expect(run(clock, 1200)).toBe(1)
    expect(clock.alpha()).toBeCloseTo(0)
  })

  it('gives the same ticks for the same frame times', () => {
    const times = [0, 16, 33, 51, 70, 300, 316, 333]
    const ticks = () => {
      const clock = new Clock({ step: 1 / 60 })
      return times.map((t) => run(clock, t))
    }
    expect(ticks()).toEqual(ticks())
  })

  it('adds no more than maxFrame for one frame, however long it took', () => {
    const clock = new Clock({ step: 0.1, maxFrame: 0.25 })
    run(clock, 0)
    expect(run(clock, 60_000)).toBe(2)
    expect(clock.alpha()).toBeCloseTo(0.5)
  })

  it('runs at most maxSteps ticks for one frame and drops the rest beyond one', () => {
    const clock = new Clock({ step: 0.01, maxSteps: 3, maxFrame: 1 })
    run(clock, 0)
    expect(run(clock, 100)).toBe(3)
    expect(clock.alpha()).toBe(1)
    // One tick was kept, so the next frame owes it at once.
    expect(run(clock, 100)).toBe(1)
  })

  it('reports alpha no higher than 1 when ticks stop with some owed', () => {
    const clock = new Clock({ step: 0.1 })
    clock.frame(0)
    clock.frame(250)
    expect(clock.owed()).toBe(true)
    expect(clock.alpha()).toBe(1)
  })

  it('counts a time earlier than the last frame as no time, and measures on from it', () => {
    const clock = new Clock({ step: 0.125 })
    clock.frame(1000)
    expect(run(clock, 875)).toBe(0)
    expect(clock.alpha()).toBe(0)
    // 62.5 ms after the earlier time, half a tick: nothing is owed back for the step backwards.
    expect(run(clock, 937.5)).toBe(0)
    expect(clock.alpha()).toBe(0.5)
    expect(run(clock, 1000)).toBe(1)
  })

  it('forgets the last frame on reset', () => {
    const clock = new Clock({ step: 0.1 })
    run(clock, 0)
    clock.frame(150)
    clock.reset()
    expect(run(clock, 5000)).toBe(0)
    expect(run(clock, 5100)).toBe(1)
  })

  it('refuses a step that is not positive', () => {
    for (const step of [0, -1, Number.NaN]) expect(() => new Clock({ step })).toThrow('iio: step must be positive')
  })
})
