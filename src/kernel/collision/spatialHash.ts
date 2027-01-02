import type { Bounds } from './collider.js'

/** Most cells one item or query may cover before the hash stops walking cells for it. */
const MAX_CELLS = 256

interface CellRange {
  readonly x0: number
  readonly x1: number
  readonly y0: number
  readonly y1: number
}

/**
 * Buckets items by the grid cells their bounds cover, so a query only returns nearby items.
 *
 * Bounds that would cover more than `MAX_CELLS` cells (a huge collider, or a cell size tiny next to
 * the colliders), and bounds whose cell indices are too large to count in (past 2^53, or infinite),
 * are not walked cell by cell: such an item goes in a list every query returns, and such a query
 * returns every item. Results stay correct, only less filtered, and a step can never hang on the
 * cell loop.
 */
export class SpatialHash<T> {
  private readonly cells = new Map<string, T[]>()
  private readonly items = new Set<T>()
  private readonly large = new Set<T>()

  /**
   * Creates an empty hash with square cells `cellSize` wide (in the same units as the bounds; defaults
   * to 4). Throws if it is not a positive number.
   */
  constructor(readonly cellSize = 4) {
    // NaN would match no cells and silently turn collisions off.
    if (!(cellSize > 0) || !Number.isFinite(cellSize)) throw new RangeError(`iio: cellSize must be a positive number, got ${cellSize}`)
  }

  /** Removes every item. */
  clear(): void {
    this.cells.clear()
    this.items.clear()
    this.large.clear()
  }

  /**
   * Files `item` under every cell `b` covers. Inserting an item again adds it to the new cells too; the
   * old entries stay until `clear()`.
   */
  insert(item: T, b: Bounds): void {
    this.items.add(item)
    const range = this.rangeOf(b)
    if (!range) {
      this.large.add(item)
      return
    }
    for (let x = range.x0; x <= range.x1; x++) {
      for (let y = range.y0; y <= range.y1; y++) {
        const key = `${x},${y}`
        const cell = this.cells.get(key)
        if (cell) cell.push(item)
        else this.cells.set(key, [item])
      }
    }
  }

  /** Items filed in any cell `b` covers: every item that may overlap `b`, and perhaps some that do not. */
  query(b: Bounds): Set<T> {
    const range = this.rangeOf(b)
    if (!range) return new Set(this.items)
    const out = new Set(this.large)
    for (let x = range.x0; x <= range.x1; x++) {
      for (let y = range.y0; y <= range.y1; y++) {
        const cell = this.cells.get(`${x},${y}`)
        if (cell) for (const item of cell) out.add(item)
      }
    }
    return out
  }

  /**
   * The cells `b` covers, or null when that is more than `MAX_CELLS`, or when an index is not a safe
   * integer: past 2^53 adding 1 no longer changes a number, so the cell loop would never end.
   */
  private rangeOf(b: Bounds): CellRange | null {
    const s = this.cellSize
    const x0 = Math.floor(b.minX / s)
    const x1 = Math.floor(b.maxX / s)
    const y0 = Math.floor(b.minY / s)
    const y1 = Math.floor(b.maxY / s)
    if (![x0, x1, y0, y1].every(Number.isSafeInteger)) return null
    const count = (x1 - x0 + 1) * (y1 - y0 + 1)
    return count <= MAX_CELLS ? { x0, x1, y0, y1 } : null
  }
}
