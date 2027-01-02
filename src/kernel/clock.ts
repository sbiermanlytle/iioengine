/** Options for `new Clock()`. */
export interface ClockOptions {
  /** Seconds per tick. */
  readonly step: number
  /** Most ticks to run for one frame, so a long pause does not freeze the game catching up. Defaults to 8. */
  readonly maxSteps?: number
  /** Most seconds one frame may add, however long it took. Defaults to 0.25. */
  readonly maxFrame?: number
}

/**
 * Turns the times of frames into fixed ticks. It reads no clock itself: pass it the time of each
 * frame in milliseconds, from any source. Allocates nothing after construction.
 *
 *   if (clock.frame(nowMs)) {
 *     while (clock.owed()) {
 *       update(clock.step)
 *       clock.take()
 *     }
 *   }
 *   render(clock.alpha())
 */
export class Clock {
  /** Seconds per tick. */
  readonly step: number
  private readonly maxSteps: number
  private readonly maxFrame: number
  private accumulator = 0
  private last: number | null = null
  private taken = 0

  /** Creates a clock that has seen no frame. Throws if `step` is not positive. */
  constructor(options: ClockOptions) {
    if (!(options.step > 0)) throw new Error('iio: step must be positive')
    this.step = options.step
    this.maxSteps = options.maxSteps ?? 8
    this.maxFrame = options.maxFrame ?? 0.25
  }

  /**
   * Starts a frame at `nowMs` milliseconds, adding the time since the last one. Returns false for
   * the first frame after construction or `reset()`, which has no earlier frame to measure from and
   * so owes no ticks. A time earlier than the last frame's counts as no time passed, and the next
   * frame is measured from it.
   */
  frame(nowMs: number): boolean {
    this.taken = 0
    if (this.last === null) {
      this.last = nowMs
      return false
    }
    this.accumulator += Math.max(0, Math.min((nowMs - this.last) / 1000, this.maxFrame))
    this.last = nowMs
    return true
  }

  /** Whether this frame still owes a tick, under the cap of `maxSteps`. */
  owed(): boolean {
    return this.accumulator >= this.step && this.taken < this.maxSteps
  }

  /** Counts one tick as run. */
  take(): void {
    this.accumulator -= this.step
    this.taken++
  }

  /**
   * How far the time is between the last tick and the next one, 0 to 1, for interpolating what is
   * drawn. Call it once the frame's ticks have run: when the cap was reached, it drops the ticks
   * still owed beyond one.
   */
  alpha(): number {
    if (this.last === null) return 1
    if (this.taken === this.maxSteps) this.accumulator = Math.min(this.accumulator, this.step)
    // Capped at 1 for when the ticks stopped with some still owed.
    return Math.min(this.accumulator / this.step, 1)
  }

  /** Forgets the last frame and any time owed, as after construction. */
  reset(): void {
    this.accumulator = 0
    this.last = null
    this.taken = 0
  }
}
