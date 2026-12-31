// Everything about a game that two players loading the same save would have to agree on. Plain
// data only, so it can be saved, hashed and copied.
import { fbm, makeNoise, makeRng, seededRandom, type RandomState } from 'iioengine/kernel'
import type { Command } from './commands'
import type { GameEvent } from './events'

/** The highest a tile can be raised. Level 0 is sea. */
export const MAX_LEVEL = 5

export interface GameState {
  /** How many ticks have been simulated. */
  tick: number
  /** The generator every random choice in the rules draws from. */
  random: RandomState
  /** Tiles across and down. Tile `index` is at column `index % cols`, row `Math.floor(index / cols)`. */
  readonly cols: number
  readonly rows: number
  /** The height of each tile, 0 to `MAX_LEVEL`. */
  level: number[]
  /** Commands waiting for the next tick, in the order they were issued. */
  pending: Command[]
  /** What has happened since whoever reads events last emptied the list. */
  events: GameEvent[]
}

/** A new game: islands made from `seed`. The same seed and commands always play out the same. */
export function createGame(seed: number, cols = 24, rows = 14): GameState {
  const noise = makeNoise(makeRng(seed))
  const level: number[] = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      // Lower towards the edges, so the map is islands in a sea.
      const edge = Math.min(col, cols - 1 - col, row, rows - 1 - row) / 4
      const height = fbm(noise, col / 7, row / 7, 3) * 0.5 + 0.5
      level.push(Math.max(0, Math.min(MAX_LEVEL, Math.round(height * Math.min(1, edge) * (MAX_LEVEL + 1) - 1))))
    }
  }
  return { tick: 0, random: seededRandom(seed), cols, rows, level, pending: [], events: [] }
}
