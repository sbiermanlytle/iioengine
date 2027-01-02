import { hashState } from '../kernel/hash.js'
import { checkCommand, copyCommand } from './copyCommand.js'

/** One command of a script: issued just before tick number `tick` runs, counting from 0. */
export interface ScriptedCommand<C> {
  readonly tick: number
  readonly command: C
}

/** Options for `runHeadless()`. */
export interface HeadlessOptions<S, C = never> {
  /** The game's state at tick 0. It is changed in place. */
  readonly state: S
  /** Advances the state by one tick: the game's own step function, not an async one. */
  readonly step: (state: S) => void
  /** How many ticks to run. */
  readonly ticks: number
  /**
   * Commands to issue on the way, in any order; those for the same tick keep their order here. They
   * are plain data, as `hashState` reads it: the game is handed a copy of each, so nothing it does to
   * one changes the script.
   */
  readonly script?: readonly ScriptedCommand<C>[]
  /** Hands a command to the game, as the page would; required when there is a `script`. */
  readonly issue?: (state: S, command: C) => void
  /** What of the state to hash. Defaults to the whole state; leave out what is not part of the rules. */
  readonly select?: (state: S) => unknown
  /** Also record the hash every this many ticks, to find the tick two runs part at. A whole number, 1 or more. */
  readonly hashEvery?: number
}

/** What a headless run ended with. */
export interface HeadlessResult {
  /** Ticks run. */
  readonly ticks: number
  /** `hashState` of the state after the last tick. */
  readonly hash: string
  /** With `hashEvery`: the hash after each of those ticks, as `[tick, hash]`. */
  readonly checkpoints: readonly (readonly [number, string])[]
}

/**
 * Steps a game with no browser: `ticks` ticks from `state`, issuing each scripted command just
 * before its tick, and returns a hash of where it ended. Two runs from the same state and script
 * give the same hash exactly when the game's rules are deterministic and unchanged.
 *
 * Throws, before the first tick, a `RangeError` for a script entry whose tick is not a whole number
 * from 0 up to `ticks` (it would never be issued) and for a `hashEvery` that is not a whole number
 * from 1, a `TypeError` for a command that is not plain data, and an `Error` for a script with no
 * `issue`. Throws an `Error` for a `step` or `issue` that returns a promise: what it does after its
 * first `await` would come too late to be hashed.
 */
export function runHeadless<S, C = never>(options: HeadlessOptions<S, C>): HeadlessResult {
  const { state, step, ticks } = options
  const script = options.script ?? []
  const issue = options.issue
  if (script.length > 0 && !issue) throw new Error('iio: a script needs `issue` to hand its commands to the game')
  if (!Number.isInteger(ticks) || ticks < 0) throw new RangeError('iio: ticks must be a whole number, 0 or more')
  const every = options.hashEvery
  if (every !== undefined && (!Number.isInteger(every) || every < 1)) throw new RangeError('iio: hashEvery must be a whole number, 1 or more')
  const byTick = new Map<number, C[]>()
  for (const entry of script) {
    if (!Number.isInteger(entry.tick) || entry.tick < 0 || entry.tick >= ticks) {
      throw new RangeError(`iio: a scripted command is for tick ${entry.tick}, outside the run of ${ticks} tick(s)`)
    }
    checkCommand(entry.command, entry.tick)
    const list = byTick.get(entry.tick)
    if (list) list.push(entry.command)
    else byTick.set(entry.tick, [entry.command])
  }
  const select = options.select ?? ((s: S): unknown => s)
  const checkpoints: [number, string][] = []
  for (let tick = 0; tick < ticks; tick++) {
    const due = byTick.get(tick)
    if (due && issue) for (const command of due) refusePromise(issue(state, copyCommand(command)), 'issue')
    refusePromise(step(state), 'step')
    if (every !== undefined && (tick + 1) % every === 0) checkpoints.push([tick + 1, hashState(select(state))])
  }
  return { ticks, hash: hashState(select(state)), checkpoints }
}

/** Throws if `result` is a promise, which TypeScript lets a function typed to return `void` give back. */
function refusePromise(result: unknown, name: string): void {
  if (typeof result === 'object' && result !== null && 'then' in result && typeof result.then === 'function') {
    // Nobody will wait for it: if it fails later, that must not end the process that caught the error below.
    void Promise.resolve(result).catch(() => undefined)
    throw new Error(`iio: \`${name}\` returned a promise; the rules of a game run to the end of each tick at once`)
  }
}

/** A run that was recorded, to be played again later: how it started, what was issued, and how it ended. */
export interface Recording<C, I = number> {
  /**
   * Everything the game's state at tick 0 is made from: the seed alone if that is all there is,
   * else the seed with the map, difficulty, settings and their versions, or the whole first state.
   * `create` must not change it.
   */
  readonly start: I
  /** How many ticks the session ran, which may be past its last command. */
  readonly ticks: number
  /** Every command issued, the refused ones too. */
  readonly script: readonly ScriptedCommand<C>[]
  /** The hash the run ended with when it was recorded. */
  readonly hash: string
}

/** The result of `replay()`. */
export interface ReplayResult {
  /** Whether the run ended in the state the recording did. */
  readonly ok: boolean
  /** The hash this run ended with. */
  readonly hash: string
  /** The hash the recording ended with. */
  readonly expected: string
}

/**
 * Plays a recording again on the game as it is now, and says whether it ends in the same state. A
 * difference means the rules changed since it was recorded: say in the pull request whether that
 * was meant, and record it again if so.
 */
export function replay<S, C, I = number>(
  recording: Recording<C, I>,
  game: Pick<HeadlessOptions<S, C>, 'step' | 'issue' | 'select'> & { readonly create: (start: I) => S },
): ReplayResult {
  const { hash } = runHeadless({ ...game, state: game.create(recording.start), ticks: recording.ticks, script: recording.script })
  return { ok: hash === recording.hash, hash, expected: recording.hash }
}

/** The result of `checkDeterminism()`. */
export interface DeterminismResult {
  /** Whether every run ended with the same hash and, with `hashEvery`, had the same hash at every checkpoint. */
  readonly ok: boolean
  /** The hash of each run, in order. */
  readonly hashes: readonly string[]
  /** With `hashEvery`: the first checkpoint tick at which a run differed from the first run, else null. */
  readonly divergedAt: number | null
}

/**
 * Runs the same game from scratch several times and compares where each ends and, with
 * `hashEvery`, each checkpoint on the way: pass 1 to compare every tick, since runs can part and
 * come together again. `create` must build a new state every time, from a fixed seed. A game that
 * reads the clock, unseeded chance or the order of an unordered collection in its rules fails this.
 *
 * `runs` defaults to 2. Throws a `RangeError` if it is not a whole number from 2, since fewer runs
 * compare nothing.
 */
export function checkDeterminism<S, C = never>(
  game: Omit<HeadlessOptions<S, C>, 'state'> & { readonly create: () => S; readonly runs?: number },
): DeterminismResult {
  const runs = game.runs ?? 2
  if (!Number.isInteger(runs) || runs < 2) throw new RangeError('iio: runs must be a whole number, 2 or more')
  const results: HeadlessResult[] = []
  for (let i = 0; i < runs; i++) results.push(runHeadless({ ...game, state: game.create() }))
  const first = results[0]
  const hashes = results.map((result) => result.hash)
  let divergedAt: number | null = null
  if (first) {
    for (const result of results) {
      for (let i = 0; i < first.checkpoints.length; i++) {
        const mine = result.checkpoints[i]
        const theirs = first.checkpoints[i]
        if (mine && theirs && mine[1] !== theirs[1] && (divergedAt === null || mine[0] < divergedAt)) divergedAt = mine[0]
      }
    }
  }
  return { ok: divergedAt === null && hashes.every((hash) => hash === hashes[0]), hashes, divergedAt }
}
