import type { Perf, PerfSnapshot } from './perf.js'
import { refusePromise } from './refusePromise.js'

const TIMED = 'what it does after its first `await` would not be timed'

/** Options for `perfRun()`. */
export interface PerfRunOptions<S extends string> {
  /** The timer the frame's drawing code calls `begin`, `lap` and `end` on. */
  readonly perf: Perf<S>
  /**
   * Draws one frame. `frame` counts from 0 through the warm-up and the timed frames. Draw a fixed,
   * seeded scene and move only what must move between frames, so two runs draw the same frames.
   * Not async.
   */
  readonly draw: (frame: number) => void
  /** Frames to time, a whole number from 1. Defaults to 120. */
  readonly frames?: number
  /** Frames drawn and thrown away first, so caches are warm: a whole number from 0. Defaults to 30. */
  readonly warmup?: number
}

/**
 * Draws frames back to back and returns their timing. It times the drawing calls: a browser that
 * rasterises on the GPU does part of the work after they return, so the figures compare one
 * version of the code with another. `perfLive` says what a player sees.
 *
 * Whether the frames draw or one throws, `perf` is left as it was found (enabled or not) with its
 * records cleared. Throws a `RangeError`, drawing nothing, for a `frames` or `warmup` it cannot run,
 * and an `Error` if `draw` did not time exactly one frame on `perf` each time it was called, or
 * returned a promise: the figures would leave work out. Work that `draw` does before `begin()` or
 * after `end()` is not timed, and nothing says so.
 */
export function perfRun<S extends string>(options: PerfRunOptions<S>): PerfSnapshot<S> {
  const { perf, draw } = options
  const frames = options.frames ?? 120
  const warmup = options.warmup ?? 30
  if (!Number.isInteger(frames) || frames < 1) throw new RangeError('iio: frames must be a whole number, 1 or more')
  if (!Number.isInteger(warmup) || warmup < 0) throw new RangeError('iio: warmup must be a whole number, 0 or more')
  const wasEnabled = perf.enabled
  perf.enabled = false
  try {
    for (let i = 0; i < warmup + frames; i++) {
      if (i === warmup) {
        perf.enabled = true
        // Room for one more than asked for, so that too many frames show as well as too few.
        perf.reset(frames + 1)
      }
      refusePromise(draw(i), '`draw`', TIMED)
      // Checked after each: a frame timed twice would make up for one not timed at all.
      const timed = perf.frames - (i - warmup)
      if (i >= warmup && (timed !== 1 || perf.unpaired > 0)) {
        const how = timed < 1 ? 'not timed' : timed > 1 ? 'timed more than once' : 'timed only in part'
        throw new Error(`iio: perfRun's frame ${i} was ${how}; \`draw\` must call begin() and end() once each time, on the \`perf\` it was given`)
      }
    }
    return perf.snapshot()
  } finally {
    perf.enabled = wasEnabled
    perf.reset()
  }
}

const SWITCHED = 'the part must be switched before the frame is timed'

/** One line of `perfAblate()`'s result. */
export interface AblationRow<P extends string = string> {
  /** The part that was switched off, or `'nothing'` for the whole frame. */
  readonly skipped: P | 'nothing'
  /** Mean milliseconds per frame with it off. */
  readonly meanMs: number
  /** How much less that is than the whole frame. */
  readonly savedMs: number
}

/** Options for `perfAblate()`. */
export interface PerfAblateOptions<P extends string> {
  /** The parts of the frame that can be switched off. */
  readonly parts: readonly P[]
  /** Switches a part off (`true`) or back on, at once: not async. */
  readonly skip: (part: P, off: boolean) => void
  /** Times the frame as it now stands, returning mean milliseconds; usually a `perfRun` and its `mean`. */
  readonly run: () => number
}

/**
 * Times the frame whole, then with each part switched off in turn, to show what each costs. Every
 * part is switched back on, even when a run throws. Throws an `Error` if `skip` returns a promise,
 * since the part would still be on while it was timed.
 *
 * The parts do not add up: switching one off takes with it whatever is drawn only as part of it,
 * and the browser batches work differently without it.
 */
export function perfAblate<P extends string>(options: PerfAblateOptions<P>): AblationRow<P>[] {
  const base = options.run()
  const rows: AblationRow<P>[] = [{ skipped: 'nothing', meanMs: base, savedMs: 0 }]
  for (const part of options.parts) {
    let mean: number
    try {
      refusePromise(options.skip(part, true), '`skip`', SWITCHED)
      mean = options.run()
    } finally {
      refusePromise(options.skip(part, false), '`skip`', SWITCHED)
    }
    rows.push({ skipped: part, meanMs: mean, savedMs: base - mean })
  }
  return rows
}

/** Options for `perfLive()`. */
export interface PerfLiveOptions {
  /** How long to count for. Defaults to 3. */
  readonly seconds?: number
  /** Checked every frame; return false to stop with an error, as when the scene measured was left. */
  readonly valid?: () => boolean
  /** Milliseconds; defaults to `performance.now`. */
  readonly now?: () => number
  /** Schedules the next frame; defaults to `requestAnimationFrame`. */
  readonly request?: (cb: () => void) => unknown
}

/**
 * Counts the frames the browser shows over a few seconds, with the game running normally. The page
 * must be visible and in front, or the browser throttles it. Frames are timed by the clock when
 * each arrives. Rejects if `valid` returns false on the way, or if it or another callback throws.
 */
export function perfLive(options: PerfLiveOptions = {}): Promise<{ fps: number; worstGapMs: number }> {
  const seconds = options.seconds ?? 3
  const now = options.now ?? (() => performance.now())
  const request = options.request ?? ((cb: () => void) => requestAnimationFrame(cb))
  return new Promise((resolve, reject) => {
    let started: number | null = null
    let last = 0
    let frames = 0
    let worst = 0
    /** Runs in a frame callback, where an error thrown would reach nobody waiting on the promise. */
    const frame = (): void => {
      try {
        count()
      } catch (error) {
        reject(error)
      }
    }
    const count = (): void => {
      const time = now()
      if (options.valid && !options.valid()) {
        reject(new Error('iio: what was being measured went away during the measurement'))
      } else if (started === null) {
        started = time
        last = time
        request(frame)
      } else {
        frames++
        worst = Math.max(worst, time - last)
        last = time
        if (time - started < seconds * 1000) request(frame)
        else resolve({ fps: (frames * 1000) / (time - started), worstGapMs: worst })
      }
    }
    request(frame)
  })
}

/** The result of `perfGate()`. */
export interface PerfGateResult {
  /** False when the figure is over the budget by more than the noise. */
  readonly ok: boolean
  /** Milliseconds over the budget; negative when under. */
  readonly overMs: number
  /** One line saying which it was, for a log or a failed check. */
  readonly message: string
}

/** Milliseconds allowed for rounding: 12.4 - 12 comes out a little over 0.4. */
const ROUNDING_MS = 1e-9

/**
 * Whether a measured frame time is within its budget. `noiseMs` is the gap between two runs of the
 * same build on this machine: a figure over the budget by no more than that is not a failure,
 * because it cannot be told from a figure under it.
 */
export function perfGate(meanMs: number, budget: { readonly budgetMs: number; readonly noiseMs?: number }): PerfGateResult {
  const noise = budget.noiseMs ?? 0
  const overMs = meanMs - budget.budgetMs
  const ok = overMs <= noise + ROUNDING_MS
  const figures = `${meanMs.toFixed(2)} ms against a budget of ${budget.budgetMs.toFixed(2)} ms (noise ${noise.toFixed(2)} ms)`
  return { ok, overMs, message: ok ? `within budget: ${figures}` : `over budget by ${overMs.toFixed(2)} ms: ${figures}` }
}
