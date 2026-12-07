// A grid of squares that shrink away and come back in new colours, each at its own pace. A rebuild
// of iio 1's Color Grid demo. One world unit is one square, and the grid refills the screen when
// it is resized. It plays itself, so a preview is the same.
import * as iio from 'iioengine'

/** Options for `start()`. */
export interface DemoOptions {
  /** Runs as a small preview: the canvas takes no focus, no help text is drawn, and the demo plays itself. */
  readonly preview?: boolean
  /** Called with what happens in the game (score, game over), for a live region. */
  readonly onStatus?: (message: string) => void
  /** Id of the element describing the controls, set as the canvas's `aria-describedby`. */
  readonly describedBy?: string
}

/** What `start()` returns, at once. */
export interface DemoHandle {
  /** The demo's game. */
  readonly game: iio.Game
  /** Resolves once the demo is running, or once it is destroyed before that. Rejects if it cannot load. */
  readonly ready: Promise<void>
  /** Stops the demo and removes its canvas. Safe at any point, and more than once. */
  destroy(): void
}

const SQUARE = 20

/** Starts Color Grid in `el`. */
export function start(el: HTMLElement, options: DemoOptions = {}): DemoHandle {
  const game = iio.start(el, { projection: iio.topDown({ unit: SQUARE }), background: 'black', label: 'Color Grid demo' })
  if (options.describedBy) game.canvas.setAttribute('aria-describedby', options.describedBy)
  if (options.preview) game.canvas.tabIndex = -1
  const random = (min: number, max: number) => min + Math.random() * (max - min)

  /** Shrinks the square away, then brings it back at full size in a random colour, and again. */
  function shrinkAgain(square: iio.Entity): void {
    square.addBehavior(
      iio.shrink(random(0.3, 2.5), (e) => {
        e.scale = 1
        e.sprite = iio.rect(1, iio.Color.random())
        shrinkAgain(e)
      }),
    )
  }

  function fill(width: number, height: number): void {
    game.scene.clear()
    const cols = Math.ceil(width / SQUARE)
    const rows = Math.ceil(height / SQUARE)
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) shrinkAgain(game.add({ pos: [c + 0.5, r + 0.5], sprite: iio.rect(1, 'white') }))
    }
    // Square (0, 0) in the top-left corner.
    game.camera.moveTo([width / 2 / SQUARE, height / 2 / SQUARE])
  }
  game.onResize(fill)
  fill(game.width, game.height)

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
