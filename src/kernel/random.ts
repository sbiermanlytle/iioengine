/** A function that returns the next number of a seeded sequence, in [0, 1). */
export type Rng = () => number

/** A generator's whole state, as plain data so it can be saved with a game and hashed. */
export interface RandomState {
  /** The generator's 32-bit state. */
  state: number
}

/**
 * A generator that starts from `seed`. The seed is read as an unsigned 32-bit whole number: a
 * fraction is dropped, and seeds that differ by a multiple of 2^32 are the same seed.
 */
export function seededRandom(seed: number): RandomState {
  return { state: seed >>> 0 }
}

/**
 * Advances `random` and returns a number in [0, 1). The same state always gives the same
 * sequence, on every machine (the algorithm is mulberry32, whole-number arithmetic only).
 * Allocates nothing.
 */
export function nextRandom(random: RandomState): number {
  random.state = (random.state + 0x6d2b79f5) >>> 0
  let t = random.state
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/**
 * The same generator as a function, for code that draws many numbers from one seed and does not
 * save its place. A game that saves keeps a `RandomState` in its state and calls `nextRandom`.
 */
export function makeRng(seed: number): Rng {
  const random = seededRandom(seed)
  return () => nextRandom(random)
}

/**
 * A whole number from `min` up to but not including `max`, drawn from `random`. Throws a
 * `RangeError`, drawing nothing, unless both are whole numbers and `max` is above `min` by at most
 * 2^32, the size of one draw. Every number of a range of up to 2^26 can come up; in a much wider one
 * some never do, as the generator gives fewer than half of the 2^32 values a draw could have.
 */
export function randomInt(random: RandomState, min: number, max: number): number {
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || max <= min) {
    throw new RangeError(`iio: randomInt needs whole numbers with max above min, got ${min} and ${max}`)
  }
  if (max - min > 2 ** 32) throw new RangeError(`iio: randomInt draws from at most 2^32 numbers, got ${min} to ${max}`)
  return min + Math.floor(nextRandom(random) * (max - min))
}
