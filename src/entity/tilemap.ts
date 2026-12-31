import type { EntityOptions } from './entity.js'
import type { Vec3Like, XY } from '../kernel/math/vec.js'
import type { Sprite } from '../browser/sprite.js'

/** What one tile key in a `tilemap` makes. */
export interface TileDef {
  /** What the tile draws as. Each cell is 1 world unit square. */
  readonly sprite?: Sprite
  /** Gives the tile a 1×1 box collider and the `solid` tag. */
  readonly solid?: boolean
  /** Tags for every tile of this kind. */
  readonly tags?: readonly string[]
  /** Layer for tiles of this kind. Defaults to the map's `layer`. */
  readonly layer?: number
}

/** Options for `tilemap()`. `rows` and `tiles` are required. */
export interface TilemapOptions {
  /**
   * One row per entry, top to bottom. A string row uses each character as a tile key
   * (`'#..#'`); an array row uses each item, with null for no tile.
   */
  readonly rows: readonly (string | readonly (string | number | null)[])[]
  /** What each key makes. Keys that are not listed (and null) leave the cell empty. */
  readonly tiles: Readonly<Record<string, TileDef>>
  /** World position of the map's top-left corner, or its bottom-left corner when `yUp` is set. */
  readonly origin?: Vec3Like
  /**
   * Set for views where y goes up (the side-scroller), so the first row is still drawn at the top:
   * row r then covers y from (rows - 1 - r) to (rows - r).
   */
  readonly yUp?: boolean
  /** Layer for tiles that do not set their own. Defaults to -1, under other entities. */
  readonly layer?: number
}

/**
 * Builds a grid of tiles as one parent entity with a child per tile. Tile (col, row) covers
 * x from col to col + 1 and y from row to row + 1 (see `yUp` for y-up views). Add the result with
 * `game.add(...)`.
 */
export function tilemap(options: TilemapOptions): EntityOptions {
  const children: EntityOptions[] = []
  const last = options.rows.length - 1
  options.rows.forEach((row, r) => {
    const y = options.yUp ? last - r : r
    const cells = typeof row === 'string' ? [...row] : row
    cells.forEach((key, x) => {
      if (key === null) return
      const def = options.tiles[String(key)]
      if (!def) return
      const tags = [...(def.tags ?? []), ...(def.solid ? ['solid'] : [])]
      children.push({
        pos: [x + 0.5, y + 0.5],
        layer: def.layer ?? options.layer ?? -1,
        tags,
        ...(def.sprite ? { sprite: def.sprite } : {}),
        ...(def.solid ? { collider: { box: [1, 1] } } : {}),
      })
    })
  })
  return { pos: options.origin ?? [0, 0], tags: ['tilemap'], children }
}

/**
 * The [column, row] of the grid cell holding a world point, for cells `size` units square with
 * cell (0, 0) starting at `origin`. Use it with `game.input.pointer.world` to find the clicked tile.
 */
export function cellAt(p: XY, origin: XY = { x: 0, y: 0 }, size = 1): [number, number] {
  return [Math.floor((p.x - origin.x) / size), Math.floor((p.y - origin.y) / size)]
}
