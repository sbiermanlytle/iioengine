/** A level's rows read as a grid. Columns and rows count from the top-left, as the level is written. */
export interface Level {
  /** Columns in the longest row. */
  readonly width: number
  /** Number of rows. */
  readonly height: number
  /** World position of the centre of a cell. y goes up, so row 0 has the highest y. */
  cell(col: number, row: number): [number, number]
  /** Every cell holding `ch`, as [column, row], top row first. */
  cells(ch: string): [number, number][]
  /** Whether a cell is ground or platform. Cells outside the level are not. */
  solid(col: number, row: number): boolean
  /** The rows for a tilemap: `G` for ground with no ground directly above it, `#` for other ground, `=` for platforms. */
  tiles(): string[]
  /**
   * Where a walker starting in a cell can go: `y` is the top of the first solid cell below it (or
   * the cell's own bottom, when there is none), and `minX` to `maxX` the stretch at that height
   * with floor under it and no wall in it. A walker over a gap gets just its own cell.
   */
  walk(col: number, row: number): { minX: number; maxX: number; y: number }
}

/** Reads the rows of a level. Rows may differ in length: missing cells are empty. */
export function parseLevel(rows: readonly string[]): Level {
  const grid = rows.map((row) => [...row])
  const height = grid.length
  const width = Math.max(0, ...grid.map((row) => row.length))
  const at = (col: number, row: number): string => grid[row]?.[col] ?? '.'
  const solid = (col: number, row: number): boolean => at(col, row) === '#' || at(col, row) === '='

  return {
    width,
    height,
    solid,
    cell: (col, row) => [col + 0.5, height - 1 - row + 0.5],
    cells: (ch) => grid.flatMap((row, r) => row.flatMap((c, col): [number, number][] => (c === ch ? [[col, r]] : []))),
    tiles: () =>
      grid.map((row, r) =>
        row.map((ch, c) => (ch === '#' ? (at(c, r - 1) === '#' ? '#' : 'G') : ch === '=' ? '=' : '.')).join(''),
      ),
    walk(col, row) {
      let r = row
      while (r < height && !solid(col, r + 1)) r++
      // Nothing below: it stays in its own cell.
      if (r >= height) return { minX: col, maxX: col + 1, y: height - 1 - row }
      const open = (c: number) => !solid(c, r) && solid(c, r + 1)
      let min = col
      let max = col
      while (open(min - 1)) min--
      while (open(max + 1)) max++
      return { minX: min, maxX: max + 1, y: height - 1 - r }
    },
  }
}
