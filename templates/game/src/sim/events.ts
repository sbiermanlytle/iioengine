// Events: what `step` returns to say what happened during a tick. They are not part of the state,
// and carry tile numbers, never references into it.
import type { Command } from './commands'

export type GameEvent =
  | { kind: 'levelChanged'; tile: number; level: number }
  | { kind: 'commandRefused'; command: Command['kind']; reason: string }
