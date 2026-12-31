// Events: what the simulation reports happened during a tick. They carry tile numbers, never
// references into state.
import type { Command } from './commands'

export type GameEvent =
  | { kind: 'levelChanged'; tile: number; level: number }
  | { kind: 'commandRefused'; command: Command['kind']; reason: string }
