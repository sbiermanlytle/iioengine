import type { EntityOptions } from './core/entity.js'
import type { Vec3Like, XY } from './math/vec.js'
import type { Sprite } from './sprite.js'

export interface TileDef {
  readonly sprite?: Sprite
  /** Gives the tile a 1×1 box collider and the `solid` tag. */
  readonly solid?: boolean
  readonly tags?: readonly string[]
  readonly layer?: number
}

export interface TilemapOptions {
  /**
   * One row per entry, top to bottom. A string row uses each character as a tile key
   * (`'#..#'`); an array row uses each item, with null for no tile.
   */
  readonly rows: readonly (string | readonly (string | number | null)[])[]
  readonly tiles: Readonly<Record<string, TileDef>>
  /** World position of the top-left corner of the map. */
  readonly origin?: Vec3Like
  /** Layer for tiles that do not set their own. Defaults to -1, under other entities. */
  readonly layer?: number
}

/**
 * Builds a grid of tiles as one parent entity with a child per tile. Tile (col, row) covers
 * x from col to col + 1 and y from row to row + 1. Add the result with `game.add(...)`.
 */
export function tilemap(options: TilemapOptions): EntityOptions {
  const children: EntityOptions[] = []
  options.rows.forEach((row, y) => {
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
