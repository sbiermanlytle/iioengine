// Saves: a whole game as text, and back. `load` trusts nothing it reads: it checks every field and
// returns either a game or what is wrong with the text.
import type { Command } from './commands'
import { MAX_LEVEL, type GameState } from './state'

/** The version `save` writes. Raise it when the state changes shape, and have `load` migrate the old one. */
export const SAVE_VERSION = 1

export type LoadResult = { ok: true; state: GameState } | { ok: false; errors: string[] }

/**
 * The whole game as text. JSON writes `-0` as `0`, so the rules never store a `-0`: levels are
 * counted up and down from 0, and `issue` turns a tile of `-0` into `0`.
 */
export function save(state: GameState): string {
  return JSON.stringify({ version: SAVE_VERSION, state })
}

/** Reads what `save` wrote. Never throws: text that is not a sound save gives a list of errors. */
export function load(text: string): LoadResult {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return { ok: false, errors: ['the save is not JSON'] }
  }
  if (!isRecord(data) || !isRecord(data['state'])) return { ok: false, errors: ['the save holds no game'] }
  if (data['version'] !== SAVE_VERSION) return { ok: false, errors: [`the save is version ${String(data['version'])}; this game reads version ${SAVE_VERSION}`] }

  const { tick, random, cols, rows, level, pending } = data['state']
  const errors: string[] = []
  const tiles = isWhole(cols, 1) && isWhole(rows, 1) ? cols * rows : -1
  if (tiles < 0) errors.push('cols and rows must be whole numbers, 1 or more')
  if (!isWhole(tick, 0)) errors.push('tick must be a whole number, 0 or more')
  const seed = isRecord(random) ? random['state'] : undefined
  if (!isWhole(seed, 0, 0xffffffff)) errors.push('random.state must be a 32-bit whole number')
  const levels = listOf(level, (item) => (isWhole(item, 0, MAX_LEVEL) ? item : undefined))
  if (!levels || levels.length !== tiles) errors.push(`level must hold a whole number from 0 to ${MAX_LEVEL} for each tile`)
  const commands = listOf(pending, readCommand)
  if (!commands) errors.push('pending must be a list of commands')

  if (errors.length > 0 || !isWhole(tick, 0) || !isWhole(seed, 0) || !isWhole(cols, 1) || !isWhole(rows, 1) || !levels || !commands) return { ok: false, errors }
  return { ok: true, state: { tick, random: { state: seed }, cols, rows, level: levels, pending: commands } }
}

/** A command as it was saved, or undefined. Whether it can be done is for the tick to say. */
function readCommand(item: unknown): Command | undefined {
  if (!isRecord(item)) return undefined
  const { kind, tile } = item
  if ((kind !== 'raise' && kind !== 'lower') || typeof tile !== 'number') return undefined
  return { kind, tile }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isWhole(value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

/** The list with every item read by `read`, or undefined if it is not a list or one cannot be read. */
function listOf<T>(value: unknown, read: (item: unknown) => T | undefined): T[] | undefined {
  if (!Array.isArray(value)) return undefined
  const items: T[] = []
  for (const entry of value) {
    const item = read(entry)
    if (item === undefined) return undefined
    items.push(item)
  }
  return items
}
