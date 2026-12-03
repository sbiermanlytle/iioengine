import type { Bounds } from './collider.js'

/** Buckets items by the grid cells their bounds cover, so a query only returns nearby items. */
export class SpatialHash<T> {
  private readonly cells = new Map<string, T[]>()

  constructor(readonly cellSize = 4) {
    // NaN would match no cells and silently turn collisions off.
    if (!(cellSize > 0) || !Number.isFinite(cellSize)) throw new RangeError(`iio: cellSize must be a positive number, got ${cellSize}`)
  }

  clear(): void {
    this.cells.clear()
  }

  insert(item: T, b: Bounds): void {
    this.forCells(b, (key) => {
      const cell = this.cells.get(key)
      if (cell) cell.push(item)
      else this.cells.set(key, [item])
    })
  }

  query(b: Bounds): Set<T> {
    const out = new Set<T>()
    this.forCells(b, (key) => {
      const cell = this.cells.get(key)
      if (cell) for (const item of cell) out.add(item)
    })
    return out
  }

  private forCells(b: Bounds, fn: (key: string) => void): void {
    const s = this.cellSize
    const x0 = Math.floor(b.minX / s)
    const x1 = Math.floor(b.maxX / s)
    const y0 = Math.floor(b.minY / s)
    const y1 = Math.floor(b.maxY / s)
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) fn(`${x},${y}`)
  }
}
