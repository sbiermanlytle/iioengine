import type { Perf } from './perf.js'

/**
 * What an overlay needs of the element it is added to; any `HTMLElement` will do. Written out so
 * that a test run with no browser types can import the test kit.
 */
export interface PerfOverlayParent {
  /** Adds a node as the last child. */
  append(node: unknown): void
}

/** Options for `createPerfOverlay()`. */
export interface PerfOverlayOptions {
  /** The element the readout is added to. Defaults to `document.body`. */
  readonly parent?: PerfOverlayParent
  /** Milliseconds between updates of the readout. Defaults to 250. */
  readonly refreshMs?: number
}

/** An on-screen frame timing readout. */
export interface PerfOverlay {
  /** Whether the readout is showing. */
  readonly visible: boolean
  /** Shows or hides the readout, turning timing on or off with it. */
  toggle(): void
  /** Hides the readout and stops timing, if it is showing. */
  hide(): void
  /** Hides the readout and takes its element off the page. `toggle()` does nothing from then on. */
  destroy(): void
}

/**
 * An on-screen readout of a `Perf`'s figures and of the frames the browser really shows, hidden
 * until `toggle()`. It writes to its own element a few times a second, straight to the DOM, so
 * showing it costs the frame almost nothing. Bind `toggle` to a key in development builds.
 */
export function createPerfOverlay<S extends string>(perf: Perf<S>, options: PerfOverlayOptions = {}): PerfOverlay {
  const refreshMs = options.refreshMs ?? 250
  const box = document.createElement('pre')
  box.hidden = true
  box.setAttribute('aria-hidden', 'true')
  Object.assign(box.style, {
    position: 'fixed',
    top: '8px',
    left: '8px',
    zIndex: '50',
    margin: '0',
    padding: '8px 10px',
    font: '12px/1.4 ui-monospace, Menlo, monospace',
    color: '#d8ffe9',
    background: 'rgba(6,10,14,0.82)',
    borderRadius: '6px',
    pointerEvents: 'none',
  })
  ;(options.parent ?? document.body).append(box)

  let timer: ReturnType<typeof setInterval> | undefined
  let frames = 0
  let countedFrom = 0
  let counting = 0
  let destroyed = false

  /** Counts the frames the browser actually shows, which the draw time alone does not tell. */
  function count(): void {
    frames++
    counting = requestAnimationFrame(count)
  }

  function refresh(): void {
    const now = performance.now()
    const fps = (frames * 1000) / Math.max(1, now - countedFrom)
    frames = 0
    countedFrom = now
    const s = perf.snapshot()
    const lines = [
      `${fps.toFixed(0)} fps shown`,
      `draw ${s.mean.toFixed(1)} ms  (median ${s.median.toFixed(1)}, p95 ${s.p95.toFixed(1)}, worst ${s.worst.toFixed(1)})`,
      ...perf.spans.map((name) => `  ${name.padEnd(10)} ${s.spans[name].toFixed(1)}`),
    ]
    box.textContent = lines.join('\n')
  }

  const overlay: PerfOverlay = {
    get visible() {
      return !box.hidden
    },
    hide() {
      if (!box.hidden) overlay.toggle()
    },
    toggle() {
      if (destroyed) return
      // `hidden` may also be "until-found", which this overlay never sets.
      const show = box.hidden !== false
      box.hidden = !show
      perf.enabled = show
      perf.reset()
      clearInterval(timer)
      cancelAnimationFrame(counting)
      if (show) {
        frames = 0
        countedFrom = performance.now()
        counting = requestAnimationFrame(count)
        timer = setInterval(refresh, refreshMs)
        box.textContent = 'measuring…'
      }
    },
    destroy() {
      overlay.hide()
      destroyed = true
      box.remove()
    },
  }
  return overlay
}
