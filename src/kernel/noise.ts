import type { Rng } from './random.js'

/** A noise function over the plane: the same point always gives the same value. */
export type Noise2D = (x: number, y: number) => number

const F2 = 0.5 * (Math.sqrt(3) - 1)
const G2 = (3 - Math.sqrt(3)) / 6
const GRADIENTS = [1, 1, -1, 1, 1, -1, -1, -1, 1, 0, -1, 0, 0, 1, 0, -1]

/**
 * 2D simplex noise in roughly [-1, 1], smooth over distances of about 1. The numbers `rng` gives
 * decide the pattern, so the same seed gives the same noise. Making one allocates two small
 * tables and draws 255 numbers; calling it allocates nothing.
 */
export function makeNoise(rng: Rng): Noise2D {
  const perm = new Uint8Array(512)
  const source = new Uint8Array(256)
  for (let i = 0; i < 256; i++) source[i] = i
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const a = source[i] ?? 0
    source[i] = source[j] ?? 0
    source[j] = a
  }
  for (let i = 0; i < 512; i++) perm[i] = source[i & 255] ?? 0

  const corner = (gi: number, x: number, y: number): number => {
    const t = 0.5 - x * x - y * y
    if (t < 0) return 0
    const g = (gi & 7) * 2
    const t2 = t * t
    return t2 * t2 * ((GRADIENTS[g] ?? 0) * x + (GRADIENTS[g + 1] ?? 0) * y)
  }

  return (xin, yin) => {
    const s = (xin + yin) * F2
    const i = Math.floor(xin + s)
    const j = Math.floor(yin + s)
    const t = (i + j) * G2
    const x0 = xin - (i - t)
    const y0 = yin - (j - t)
    const i1 = x0 > y0 ? 1 : 0
    const j1 = x0 > y0 ? 0 : 1
    const ii = i & 255
    const jj = j & 255
    const n0 = corner(perm[ii + (perm[jj] ?? 0)] ?? 0, x0, y0)
    const n1 = corner(perm[ii + i1 + (perm[jj + j1] ?? 0)] ?? 0, x0 - i1 + G2, y0 - j1 + G2)
    const n2 = corner(perm[ii + 1 + (perm[jj + 1] ?? 0)] ?? 0, x0 - 1 + 2 * G2, y0 - 1 + 2 * G2)
    return 70 * (n0 + n1 + n2)
  }
}

/** The most layers `fbm` adds up: past about this many, a layer is too faint to change the sum. */
const MAX_OCTAVES = 50

/**
 * The sum of `octaves` layers of `noise`, each at twice the frequency and half the strength of the
 * one before, in roughly [-1, 1]. Throws a `RangeError` unless `octaves` is a whole number from 1
 * to 50. Keep `x` and `y` to the size of a world: far beyond 2^53 the noise is flat, and once a
 * layer's own coordinates overflow the result is `NaN`.
 */
export function fbm(noise: Noise2D, x: number, y: number, octaves: number): number {
  if (!Number.isInteger(octaves) || octaves < 1 || octaves > MAX_OCTAVES) {
    throw new RangeError(`iio: octaves must be a whole number from 1 to ${MAX_OCTAVES}, got ${octaves}`)
  }
  let sum = 0
  let amplitude = 1
  let frequency = 1
  let total = 0
  for (let o = 0; o < octaves; o++) {
    sum += amplitude * noise(x * frequency + o * 19.1, y * frequency - o * 7.3)
    total += amplitude
    amplitude *= 0.5
    frequency *= 2
  }
  return sum / total
}
