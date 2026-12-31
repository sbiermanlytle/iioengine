/** Maps progress 0–1 to eased progress 0–1. */
export type Ease = (t: number) => number

/** No easing: steady progress. */
export const linear: Ease = (t) => t
/** Starts slow and speeds up (quadratic). */
export const easeIn: Ease = (t) => t * t
/** Starts fast and slows down (quadratic). */
export const easeOut: Ease = (t) => t * (2 - t)
/** Starts slow, speeds up, then slows down (quadratic). */
export const easeInOut: Ease = (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t)
