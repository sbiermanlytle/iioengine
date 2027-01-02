import { checkScale } from '../math/scaleRange.js'

/**
 * Hex grid geometry, for flat-top hexagons in an "odd-q" offset layout: columns are `col`, rows
 * are `row`, and odd columns sit half a tile lower. `radius` is a tile's centre-to-corner distance
 * in world units, a scale like any other: one outside `MIN_SCALE` to `MAX_SCALE` throws a
 * `RangeError`. The plane is the undistorted top-down one, y down; a view squashes it.
 *
 * Tile (0, 0) has its centre at (0, half a tile's height), so its top edge is on y = 0.
 *
 * Every function here is plain arithmetic. The ones that return a pair take an optional `out` to
 * write into, and allocate a new pair only without it.
 */

/** A column and row, or an axial q and r. */
export type HexPair = [number, number]

/** The six directions to a neighbour, numbered clockwise on screen from the south-east. */
export const HEX_DIRECTIONS = Object.freeze({ SE: 0, S: 1, SW: 2, NW: 3, N: 4, NE: 5 } as const)

const ROOT3 = Math.sqrt(3)

/** A tile's centre-to-edge distance, half its height, for a centre-to-corner `radius`. */
export function hexHalfHeight(radius: number): number {
  return (ROOT3 / 2) * checkScale('hex radius', radius)
}

/** World x of the centre of every tile in column `col`. */
export function hexCenterX(col: number, radius: number): number {
  return col * 1.5 * checkScale('hex radius', radius)
}

/** World y of the centre of the tile at `col`, `row`. */
export function hexCenterY(col: number, row: number, radius: number): number {
  return (row * 2 + (col & 1) + 1) * hexHalfHeight(radius)
}

/**
 * Corner offsets from a tile's centre, clockwise on screen starting at the east corner. The edge
 * between corner `i` and corner `i + 1` faces direction `i` of `HEX_DIRECTIONS`. Allocates the
 * list: call it once and keep the result.
 */
export function hexCorners(radius: number): ReadonlyArray<readonly [number, number]> {
  const h = hexHalfHeight(radius)
  return [
    [radius, 0],
    [radius / 2, h],
    [-radius / 2, h],
    [-radius, 0],
    [-radius / 2, -h],
    [radius / 2, -h],
  ]
}

/** Column and row of the neighbour of `col`, `row` in direction `dir` (0 to 5, see `HEX_DIRECTIONS`). */
export function hexNeighbor(col: number, row: number, dir: number, out: HexPair = [0, 0]): HexPair {
  const odd = col & 1
  switch (dir) {
    case HEX_DIRECTIONS.SE:
      out[0] = col + 1
      out[1] = row + odd
      break
    case HEX_DIRECTIONS.S:
      out[0] = col
      out[1] = row + 1
      break
    case HEX_DIRECTIONS.SW:
      out[0] = col - 1
      out[1] = row + odd
      break
    case HEX_DIRECTIONS.NW:
      out[0] = col - 1
      out[1] = row - 1 + odd
      break
    case HEX_DIRECTIONS.N:
      out[0] = col
      out[1] = row - 1
      break
    default:
      out[0] = col + 1
      out[1] = row - 1 + odd
  }
  return out
}

/**
 * Axial coordinates (q, r) of an offset tile. Unlike offset coordinates, a step in a given
 * direction is the same (dq, dr) on every tile, which is what footprints and distances need.
 */
export function offsetToAxial(col: number, row: number, out: HexPair = [0, 0]): HexPair {
  out[0] = col
  out[1] = row - (col - (col & 1)) / 2
  return out
}

/** Column and row of the tile at axial (q, r). */
export function axialToOffset(q: number, r: number, out: HexPair = [0, 0]): HexPair {
  out[0] = q
  out[1] = r + (q - (q & 1)) / 2
  return out
}

/**
 * How many steps between neighbours it takes to get from one tile to another. Exact for any tiles
 * whose distance is at most 2^53, past which a number cannot hold every whole number.
 */
export function hexDistance(colA: number, rowA: number, colB: number, rowB: number): number {
  const dq = colB - colA
  // Rows from rows and columns from columns first, so the two differences are not rounded.
  const dr = rowB - rowA - (colB - (colB & 1) - (colA - (colA & 1))) / 2
  // The largest of the three is half their sum, which could be too large to be exact.
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(dq + dr))
}

/**
 * Column and row of the tile whose hexagon holds the world point (`x`, `y`). Rounding can give a
 * point very near an edge to the tile on the other side: one within about a millionth of the radius
 * at 2^30 tiles from the origin, and a few hundredths at 2^45. Much further out, `x` and `y` are
 * themselves rounded by part of a tile.
 */
export function hexAt(x: number, y: number, radius: number, out: HexPair = [0, 0]): HexPair {
  // Fractional axial coordinates, measured from the centre of tile (0, 0).
  const py = y - hexHalfHeight(radius)
  const q = ((2 / 3) * x) / radius
  const r = ((-1 / 3) * x + (ROOT3 / 3) * py) / radius
  // Round in cube coordinates, then fix the one that moved furthest so the three still sum to 0.
  let rq = Math.round(q)
  let rr = Math.round(r)
  const rs = Math.round(-q - r)
  const dq = Math.abs(rq - q)
  const dr = Math.abs(rr - r)
  const ds = Math.abs(rs + q + r)
  if (dq > dr && dq > ds) rq = -rr - rs
  else if (dr > ds) rr = -rq - rs
  // Adding 0 turns a -0 from the rounding into 0.
  return axialToOffset(rq + 0, rr + 0, out)
}
