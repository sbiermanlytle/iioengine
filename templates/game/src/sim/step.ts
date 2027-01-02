// One tick of the simulation.
import { randomInt } from 'iioengine/kernel'
import { applyCommand } from './commands'
import type { GameEvent } from './events'
import type { GameState } from './state'

/** Ticks between two tides. */
export const TIDE_TICKS = 20

/**
 * Advances `state` by one tick and returns what happened in it. Systems run in this order:
 *
 * 1. apply the commands queued since the last tick, in the order issued;
 * 2. every `TIDE_TICKS` ticks, the tide takes one level off a tile chosen by chance, if it is
 *    low land beside the sea.
 */
export function step(state: GameState): readonly GameEvent[] {
  const events: GameEvent[] = []
  // A command may not queue another, so the list is taken whole.
  const commands = state.pending
  state.pending = []
  for (const command of commands) {
    const result = applyCommand(state, command, events)
    if (!result.ok) events.push({ kind: 'commandRefused', command: command.kind, reason: result.reason })
  }
  if (state.tick % TIDE_TICKS === TIDE_TICKS - 1) tide(state, events)
  state.tick++
  return events
}

function tide(state: GameState, events: GameEvent[]): void {
  const tile = randomInt(state.random, 0, state.level.length)
  if (state.level[tile] !== 1) return
  const col = tile % state.cols
  const beside = [tile - state.cols, tile + state.cols, col > 0 ? tile - 1 : -1, col < state.cols - 1 ? tile + 1 : -1]
  if (!beside.some((other) => state.level[other] === 0)) return
  state.level[tile] = 0
  events.push({ kind: 'levelChanged', tile, level: 0 })
}
