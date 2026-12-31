/**
 * The range every scale must fall in: a projection's unit or tile size, and camera or view zoom.
 * Projections multiply two of them and divide by the product, so keeping each within 1e-6–1e6
 * keeps the product within 1e-12–1e12, where neither direction overflows to Infinity or NaN for
 * any reasonable position. Zero, negatives, NaN and Infinity fall outside it too.
 */
export const MIN_SCALE = 1e-6
/** The largest scale allowed. See `MIN_SCALE`. */
export const MAX_SCALE = 1e6

/** Returns `value`, or throws a RangeError naming `what` when it is outside the scale range. */
export function checkScale(what: string, value: number): number {
  if (!(value >= MIN_SCALE && value <= MAX_SCALE)) {
    throw new RangeError(`iio: ${what} must be a number from ${MIN_SCALE} to ${MAX_SCALE}, got ${value}`)
  }
  return value
}
