// Commands: every change to the game that comes from outside the simulation. A command is plain
// data, and `applyCommand` is the only way one takes effect.
import type { GameEvent } from './events'
import { MAX_LEVEL, type GameState } from './state'

export type Command = { kind: 'raise'; tile: number } | { kind: 'lower'; tile: number }

export type CommandResult = { ok: true } | { ok: false; reason: string }

/**
 * Queues a command. It takes effect at the start of the next tick, and events say what came of it.
 * The state keeps its own copy, in which a tile of `-0` is `0`, since a save cannot hold `-0`.
 */
export function issue(state: GameState, command: Command): void {
  state.pending.push({ kind: command.kind, tile: command.tile + 0 })
}

/** Applies one command now, adding what happened to `events`, or says why not. Called by `step` only. */
export function applyCommand(state: GameState, command: Command, events: GameEvent[]): CommandResult {
  const current = state.level[command.tile]
  if (!Number.isInteger(command.tile) || current === undefined) return { ok: false, reason: 'there is no such tile' }
  const next = current + (command.kind === 'raise' ? 1 : -1)
  if (next > MAX_LEVEL) return { ok: false, reason: 'the tile is as high as it goes' }
  if (next < 0) return { ok: false, reason: 'the tile is already sea' }
  state.level[command.tile] = next
  events.push({ kind: 'levelChanged', tile: command.tile, level: next })
  return { ok: true }
}
