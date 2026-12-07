// Motion and animation: a ship flying a looping Bézier path, a lamp swinging about its hook (a
// pivot), a gear that keeps speeding up (spinAcceleration), and a beacon whose frames are played,
// stopped and stepped by an animator. One world unit is 40 pixels; (0, 0) is the middle of the
// screen. As a preview, the view zooms out to show it all and the beacon flashes on its own.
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

const UNIT = 40
/** The area a preview zooms out to show, in world units. */
const PREVIEW_VIEW = [15, 11] as const

/** Starts the Motion demo in `el`. */
export function start(el: HTMLElement, options: DemoOptions = {}): DemoHandle {
  const preview = options.preview === true
  const game = iio.start(el, { projection: iio.topDown({ unit: UNIT }), background: '#14161c', label: 'Motion demo' })
  if (options.describedBy) game.canvas.setAttribute('aria-describedby', options.describedBy)
  if (preview) game.canvas.tabIndex = -1
  else game.canvas.focus()
  const say = (message: string) => options.onStatus?.(message)

  // The ship flies an S-shaped cubic curve across the screen and back, facing the way it moves.
  const ship = game.add({ pos: [-6, 0], sprite: iio.poly([[0.6, 0], [-0.4, -0.35], [-0.2, 0], [-0.4, 0.35]], '#7fd1ff') })
  function fly(right: boolean): void {
    const s = right ? 1 : -1
    ship.addBehavior(
      iio.bezier(
        [
          [4 * s, -5],
          [8 * s, 5],
          [12 * s, 0],
        ],
        { speed: 5, relative: true, face: true, onDone: () => fly(!right) },
      ),
    )
  }
  fly(true)

  // The lamp hangs 2 units below its hook and swings about the hook, not its own middle.
  const lamp = game.add({ pos: [0, 1], sprite: iio.rect([0.8, 0.8], '#ffd166'), pivot: [0, -2] })
  game.add({ pos: [0, -1], sprite: iio.circle(0.12, '#888') })
  lamp.onUpdate = () => (lamp.rotation = Math.sin(game.scene.time * 2) * 0.8)

  // The gear spins faster and faster until it wraps back to slow.
  const gear = game.add({
    pos: [5, -3],
    sprite: iio.poly(
      Array.from({ length: 16 }, (_, i) => {
        const r = i % 2 ? 0.7 : 1
        const a = (i / 16) * Math.PI * 2
        return [Math.cos(a) * r, Math.sin(a) * r] as const
      }),
      '#9be29b',
    ),
    behaviors: [iio.spinAcceleration(1.5)],
    onUpdate: (e) => {
      if (e.spin > 12) e.spin = 0.5
    },
  })

  // The beacon's frames are drawn onto canvases: a light growing and fading.
  function beaconFrame(level: number): iio.Frame {
    const c = document.createElement('canvas')
    c.width = c.height = 32
    const ctx = c.getContext('2d')!
    ctx.fillStyle = `hsl(10 90% ${20 + level * 50}%)`
    ctx.beginPath()
    ctx.arc(16, 16, 6 + level * 10, 0, Math.PI * 2)
    ctx.fill()
    return { image: c, x: 0, y: 0, w: 32, h: 32, duration: 0.12 }
  }
  const levels = [0, 0.25, 0.5, 0.75, 1, 0.75, 0.5, 0.25]
  const pulse = iio.animation(levels.map(beaconFrame), { size: [1.5, 1.5] })
  const flash = iio.animation([0, 1, 0, 1].map(beaconFrame), { size: [1.5, 1.5], loop: false })
  const beacon = iio.animator({ pulse, flash }, 'pulse')
  game.add({ pos: [-5, -3], behaviors: [beacon] })

  const flashBackwards = () => beacon.play('flash', { speed: -1, restart: true, onComplete: () => beacon.play('pulse') })
  game.input.map({ flash: ['space'], next: ['arrowright'], prev: ['arrowleft'], stop: ['s'], hide: ['h'] })
  game.input.on('press', 'flash', flashBackwards)
  game.input.on('press', 'next', () => beacon.next())
  game.input.on('press', 'prev', () => beacon.prev())
  game.input.on('press', 'stop', () => {
    if (beacon.playing) beacon.stop()
    else beacon.resume()
    say(beacon.playing ? 'Beacon playing' : `Beacon stopped on frame ${beacon.frame + 1}`)
  })
  game.input.on('press', 'hide', () => {
    gear.visible = !gear.visible
    say(gear.visible ? 'Gear shown' : 'Gear hidden')
  })

  if (preview) {
    game.every(3, flashBackwards)
    const fit = (width: number, height: number) => {
      game.camera.zoom = Math.min(1, width / (PREVIEW_VIEW[0] * UNIT), height / (PREVIEW_VIEW[1] * UNIT))
    }
    game.onResize(fit)
    fit(game.width, game.height)
  }

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
