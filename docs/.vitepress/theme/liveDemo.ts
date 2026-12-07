// Starting and stopping the game behind a <LiveDemo> (LiveDemo.vue), kept out of the component so
// tests can run it without Vue. One game runs at a time across the page: running one stops any
// other. A run waits for its module to load, and a Restart, Stop or another run in the meantime
// makes that load stale: its game is never started.

/** The part of a step's or demo's `start()` options this passes. */
export interface StartOptions {
  readonly onStatus?: (message: string) => void
  readonly describedBy?: string
}

/** The part of a step's or demo's `start()` handle this uses. */
export interface StartHandle {
  readonly game: { readonly canvas: HTMLCanvasElement }
  readonly ready: Promise<void>
  destroy(): void
}

/** A step's or demo's `start()`. */
export type Start = (el: HTMLElement, options: StartOptions) => StartHandle

/** Loads a module that exports `start`. */
export type Load = () => Promise<{ readonly start: Start }>

/** What a runner tells its component. */
export interface RunnerEvents {
  /** Whether a game is starting or running. */
  running(running: boolean): void
  /** A message to show under the game; `failed` when it is an error. */
  status(message: string, failed: boolean): void
}

/** The runner whose game is starting or running, so running another stops it. */
let current: LiveDemoRunner | null = null

/** Runs one module's game at a time in one element. */
export class LiveDemoRunner {
  private handle: StartHandle | null = null
  /** Counts runs and stops, so a load that finishes after either is known to be stale. */
  private generation = 0

  constructor(private readonly events: RunnerEvents) {}

  /**
   * Stops any game running here or in another runner, loads the module and starts its game in
   * `el`. `describedBy` is the id of the element describing the controls: the canvas gets it as
   * `aria-describedby`, whether or not the module applies it.
   */
  async run(load: Load, el: HTMLElement, describedBy?: string): Promise<void> {
    this.stop()
    if (current && current !== this) current.stop()
    current = this
    const generation = this.generation
    this.events.running(true)
    this.events.status('', false)
    try {
      const { start } = await load()
      if (generation !== this.generation) return
      const handle = start(el, {
        onStatus: (message) => this.events.status(message, false),
        ...(describedBy ? { describedBy } : {}),
      })
      this.handle = handle
      if (describedBy) handle.game.canvas.setAttribute('aria-describedby', describedBy)
      await handle.ready
    } catch (error) {
      if (generation !== this.generation) return
      this.events.status('This example did not load.', true)
      console.error(error)
    }
  }

  /** Stops the game, or the load of one. Safe at any time. */
  stop(): void {
    this.generation++
    this.handle?.destroy()
    this.handle = null
    this.events.running(false)
    if (current === this) current = null
  }
}
