/**
 * 0 at or below `edge0`, 1 at or above `edge1`, and a smooth S-curve between, with no slope at
 * either end. `edge0` and `edge1` must differ.
 */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}
