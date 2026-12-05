/** Options for `new Loop()`. Defaults suit the browser; tests pass their own clock and scheduler. */
export interface LoopOptions {
  /** Seconds per update. */
  readonly step: number
  /** Most updates to run for one frame, so a long pause does not freeze the page catching up. Defaults to 8. */
  readonly maxSteps?: number
  /** Milliseconds; defaults to `performance.now`. */
  readonly now?: () => number
  /** Schedules the next frame; defaults to `requestAnimationFrame`. */
  readonly request?: (cb: (time: number) => void) => number
  /** Cancels a scheduled frame; defaults to `cancelAnimationFrame`. */
  readonly cancel?: (id: number) => void
}

/**
 * Runs `update` at a fixed step and `render` once per animation frame. `render` receives how far
 * the time is between the last update and the next one (0–1), for interpolating positions.
 */
export class Loop {
  private accumulator = 0
  private last: number | null = null
  private id: number | null = null
  private active = false
  private readonly maxSteps: number
  private readonly now: () => number
  private readonly request: (cb: (time: number) => void) => number
  private readonly cancel: (id: number) => void

  /**
   * Creates a stopped loop calling `update(dt)` with `options.step` seconds and `render(alpha)`.
   * Throws if `step` is not positive.
   */
  constructor(
    private readonly update: (dt: number) => void,
    private readonly render: (alpha: number) => void,
    private readonly options: LoopOptions,
  ) {
    if (options.step <= 0) throw new Error('iio: step must be positive')
    this.maxSteps = options.maxSteps ?? 8
    this.now = options.now ?? (() => performance.now())
    this.request = options.request ?? ((cb) => requestAnimationFrame(cb))
    this.cancel = options.cancel ?? ((id) => cancelAnimationFrame(id))
  }

  /** Whether the loop is started and scheduling frames. */
  get running(): boolean {
    return this.active
  }

  /**
   * Starts scheduling frames. The first frame only renders; time spent stopped is not caught up.
   * Does nothing if already running.
   */
  start(): void {
    if (this.active) return
    this.active = true
    this.last = null
    this.accumulator = 0
    this.id = this.request(this.frame)
  }

  /** Stops scheduling frames and cancels the pending one. */
  stop(): void {
    this.active = false
    if (this.id !== null) this.cancel(this.id)
    this.id = null
  }

  /** Advances to `nowMs`, running as many fixed updates as fit, then renders. */
  tick(nowMs: number): void {
    const step = this.options.step
    // A scheduled frame stops catching up once an update stops the loop; a manual tick on a
    // stopped loop runs all its updates.
    const wasActive = this.active
    if (this.last === null) {
      this.last = nowMs
      this.render(1)
      return
    }
    this.accumulator += Math.min((nowMs - this.last) / 1000, 0.25)
    this.last = nowMs
    let steps = 0
    while (this.accumulator >= step && steps < this.maxSteps) {
      if (wasActive && !this.active) break
      this.update(step)
      this.accumulator -= step
      steps++
    }
    if (steps === this.maxSteps) this.accumulator = Math.min(this.accumulator, step)
    // Capped at 1 for when an update stopped the loop with steps left over.
    this.render(Math.min(this.accumulator / step, 1))
  }

  private readonly frame = (): void => {
    this.id = null
    this.tick(this.now())
    if (this.active) this.id = this.request(this.frame)
  }
}
