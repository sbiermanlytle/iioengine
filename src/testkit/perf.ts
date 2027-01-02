/** Options for `new Perf()`. */
export interface PerfOptions<S extends string> {
  /** The parts of a frame that are timed, in the order the frame finishes them. */
  readonly spans: readonly S[]
  /** How many recent frames the figures cover. Defaults to 120. */
  readonly window?: number
  /** Milliseconds; defaults to `performance.now`. Tests pass their own. */
  readonly now?: () => number
}

/** Figures for the frames a `Perf` has recorded. All times are milliseconds per frame. */
export interface PerfSnapshot<S extends string = string> {
  /** Frames the figures cover. */
  readonly frames: number
  readonly mean: number
  /** The middle frame; of an even number of frames, the mean of the middle two. */
  readonly median: number
  /** The shortest recorded time that at least 95 of every 100 frames took no longer than. */
  readonly p95: number
  readonly worst: number
  /** Mean time in each span. */
  readonly spans: Readonly<Record<S, number>>
}

/**
 * Frame timing. A frame is split into a few coarse spans: call `begin()` at its start, `lap(i)` as
 * span number `i` finishes, and `end()` at its end.
 *
 * Time nothing per tile or per entity: reading the clock thousands of times a frame costs more
 * than most of what it measures. To find what a part of a loop costs, switch it off and time the
 * frame again (`perfAblate`).
 *
 * A frame counts only if timing was on when it began: switched on part-way through one, or reset
 * there, it records from the next `begin()`.
 *
 * While `enabled` is false every call returns at once. Recording a frame allocates nothing;
 * `snapshot()` allocates and sorts.
 */
export class Perf<S extends string = string> {
  /** Timing costs a few clock reads a frame, so it is off until asked for. */
  enabled = false
  /** The span names, as given. */
  readonly spans: readonly S[]
  private readonly now: () => number
  private readonly defaultWindow: number
  private window: number
  private totals: Float64Array
  private spanTimes: Float64Array
  private count = 0
  private cursor = 0
  private frameStart = 0
  private lapStart = 0
  /** Whether `begin()` has been called for a frame that has not ended: timing may be switched on part-way through one. */
  private begun = false
  /** Calls of `begin()` and `end()` that had no partner. */
  private strays = 0

  /** Creates a timer that is not enabled. Throws if a span name is repeated or `window` is under 1. */
  constructor(options: PerfOptions<S>) {
    if (new Set(options.spans).size !== options.spans.length) throw new Error('iio: perf span names must differ')
    this.spans = [...options.spans]
    this.now = options.now ?? (() => performance.now())
    this.defaultWindow = this.window = wholeFrames(options.window ?? 120)
    this.totals = new Float64Array(this.window)
    this.spanTimes = new Float64Array(this.window * this.spans.length)
  }

  /**
   * Forgets every recorded frame, and keeps the last `window` frames from now on (the constructor's
   * window when left out). A measurement of a set number of frames asks for that many, so none is
   * dropped.
   */
  reset(window: number = this.defaultWindow): void {
    const frames = wholeFrames(window)
    if (frames !== this.window) {
      this.window = frames
      this.totals = new Float64Array(frames)
      this.spanTimes = new Float64Array(frames * this.spans.length)
    }
    this.count = 0
    this.cursor = 0
    this.begun = false
    this.strays = 0
  }

  /** Call at the start of a frame. */
  begin(): void {
    if (this.enabled && this.begun) this.strays++
    this.begun = this.enabled
    if (!this.enabled) return
    this.frameStart = this.lapStart = this.now()
    this.spanTimes.fill(0, this.cursor * this.spans.length, (this.cursor + 1) * this.spans.length)
  }

  /** Call when span number `span` (an index into `spans`) has finished. A span never lapped counts as 0. */
  lap(span: number): void {
    if (!this.enabled || !this.begun) return
    const time = this.now()
    this.spanTimes[this.cursor * this.spans.length + span] = time - this.lapStart
    this.lapStart = time
  }

  /** Call at the end of a frame. */
  end(): void {
    if (!this.enabled) return
    if (!this.begun) {
      this.strays++
      return
    }
    this.begun = false
    this.totals[this.cursor] = this.now() - this.frameStart
    this.cursor = (this.cursor + 1) % this.window
    if (this.count < this.window) this.count++
  }

  /** How many frames are recorded since the last reset, at most the window. */
  get frames(): number {
    return this.count
  }

  /**
   * How many calls since the last reset had no partner: a `begin()` whose frame has not ended, or
   * that another followed, and an `end()` with no frame begun. What was drawn there was not timed. A
   * game whose drawing threw part-way has one, and its next frame is timed as usual.
   */
  get unpaired(): number {
    return this.strays + (this.begun ? 1 : 0)
  }

  /** Figures for the frames recorded since the last reset, at most the window. */
  snapshot(): PerfSnapshot<S> {
    const frames = this.count
    const sorted = Array.from(this.totals.subarray(0, frames)).sort((a, b) => a - b)
    const middle = Math.floor(frames / 2)
    const upper = sorted[middle] ?? 0
    const width = this.spans.length
    const means = this.spans.map((name, span): [S, number] => {
      let sum = 0
      for (let frame = 0; frame < frames; frame++) sum += this.spanTimes[frame * width + span] ?? 0
      return [name, frames ? sum / frames : 0]
    })
    return {
      frames,
      mean: frames ? sorted.reduce((sum, value) => sum + value, 0) / frames : 0,
      median: frames % 2 === 1 ? upper : (upper + (sorted[middle - 1] ?? 0)) / 2,
      p95: sorted[Math.ceil((95 * frames) / 100) - 1] ?? 0,
      worst: sorted[frames - 1] ?? 0,
      // Every span name is a key: `means` has one entry for each.
      spans: Object.fromEntries(means) as Record<S, number>,
    }
  }
}

function wholeFrames(window: number): number {
  if (!(window >= 1)) throw new RangeError('iio: perf window must be at least 1 frame')
  return Math.floor(window)
}
