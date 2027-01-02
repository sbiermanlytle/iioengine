import { Clock } from '../kernel/clock.js'

/** Options for `new Loop()`. Defaults suit the browser; tests pass their own clock and scheduler. */
export interface LoopOptions {
  /** Seconds per update. Read once, when the loop is created. */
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
  private readonly clock: Clock
  private id: number | null = null
  private active = false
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
    options: LoopOptions,
  ) {
    this.clock = new Clock({ step: options.step, ...(options.maxSteps === undefined ? {} : { maxSteps: options.maxSteps }) })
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
    this.clock.reset()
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
    // A scheduled frame stops catching up once an update stops the loop; a manual tick on a
    // stopped loop runs all its updates.
    const wasActive = this.active
    if (!this.clock.frame(nowMs)) {
      this.render(1)
      return
    }
    while (this.clock.owed()) {
      if (wasActive && !this.active) break
      this.update(this.clock.step)
      this.clock.take()
    }
    this.render(this.clock.alpha())
  }

  private readonly frame = (): void => {
    this.id = null
    this.tick(this.now())
    if (this.active) this.id = this.request(this.frame)
  }
}
