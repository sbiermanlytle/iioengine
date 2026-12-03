/** Maps progress 0–1 to eased progress 0–1. */
export type Ease = (t: number) => number

export const linear: Ease = (t) => t
export const easeIn: Ease = (t) => t * t
export const easeOut: Ease = (t) => t * (2 - t)
export const easeInOut: Ease = (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t)
