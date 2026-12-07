// A gallery of drawing features: gradients, shadows, dashed lines, ellipses, clipping and image
// options. Space switches between the top-down and isometric views, which changes only the flat
// shapes on the ground. As a preview, the view zooms out to show it all and switches on its own.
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
const PREVIEW_VIEW = [17, 12] as const

/** Starts the drawing demo in `el`. */
export function start(el: HTMLElement, options: DemoOptions = {}): DemoHandle {
  const preview = options.preview === true
  const views = [iio.topDown({ unit: UNIT }), iio.isometric({ tile: [80, 40] })]
  let view = 0
  const game = iio.start(el, { projection: views[0]!, background: '#14161c', label: 'Drawing demo' })
  if (options.describedBy) game.canvas.setAttribute('aria-describedby', options.describedBy)
  if (preview) game.canvas.tabIndex = -1
  else game.canvas.focus()
  const switchView = () => {
    view = (view + 1) % views.length
    game.projection = views[view]!
    options.onStatus?.(`${game.projection.name} view`)
  }
  game.input.map({ switch: ['space'] })
  game.input.on('press', 'switch', switchView)

  // The labels are help text of a sort, too small to read in a preview.
  const label = (pos: [number, number], value: string) => {
    if (!preview) game.add({ pos: [pos[0], pos[1] + 1.8], sprite: iio.text(value, { size: 0.35, color: '#d8dee9' }), layer: 2 })
  }

  // Gradients: a linear fill and outline on a rectangle, and a radial "sun".
  label([-6, -3], 'linear gradient')
  game.add({
    pos: [-6, -3],
    sprite: iio.rect([3, 2], iio.linearGradient([-1.5, 0], [1.5, 0], ['#5e81ac', '#88c0d0', '#a3be8c']), {
      outline: iio.linearGradient([0, -1], [0, 1], ['white', '#bf616a']),
      lineWidth: 4,
    }),
    behaviors: [iio.spin(0.4)],
  })
  label([-2, -3], 'radial gradient')
  game.add({
    pos: [-2, -3],
    sprite: iio.circle(1.2, iio.radialGradient([0, 0], 1.2, ['#fff7c2', '#ebcb8b', [1, 'rgba(208,135,112,0)']], { inner: [-0.4, -0.4] })),
  })

  // Shadows on a shape and on text.
  label([2, -3], 'shadow')
  game.add({
    pos: [2, -3],
    sprite: iio.poly([[0, -1.2], [1.1, 0.8], [-1.1, 0.8]], '#b48ead', { shadow: { color: 'rgba(0,0,0,0.7)', blur: 8, offset: [6, 6] } }),
    behaviors: [iio.spin(-0.6)],
  })

  // Dashed outlines and lines with caps and joins.
  label([6, -3], 'dashes, caps, joins')
  const ants = iio.rect(2, undefined, { outline: '#ebcb8b', lineWidth: 3, dash: [10, 6], lineJoin: 'round' })
  let antsOffset = 0
  game.add({
    pos: [6, -3],
    sprite: ants,
    // Sprites are data, so marching the dashes means giving the entity a new one each update.
    onUpdate: (e, dt) => {
      antsOffset = (antsOffset - dt * 30) % 16
      e.sprite = { ...ants, dashOffset: antsOffset }
    },
  })
  game.add({ pos: [6, -3], sprite: iio.line([-1.4, 1.4], [1.4, 1.4], '#a3be8c', { lineWidth: 8, lineCap: 'round', dash: [0, 14] }) })

  // Ellipses: upright, and flat on the ground under a hovering ball.
  label([-6, 2], 'ellipse')
  game.add({ pos: [-6, 2], sprite: iio.ellipse([1.5, 0.8], '#d08770', { outline: 'white', lineWidth: 2 }), behaviors: [iio.spin(0.5)] })
  label([-2, 2], 'flat ellipse')
  game.add({ pos: [-2, 2], sprite: iio.ellipse([1.2, 0.6], iio.radialGradient([0, 0], 1.2, ['rgba(0,0,0,0.8)', 'rgba(0,0,0,0)']), { flat: true }), layer: -1 })
  game.add({ pos: [-2, 2, 1], sprite: iio.circle(0.5, iio.radialGradient([-0.15, -0.15], 0.5, ['white', '#5e81ac'])) })

  // Clipping: stripes moving across a round window only show inside it.
  label([2, 2], 'clip')
  const window = game.add({ pos: [2, 2], sprite: iio.circle(1.3, '#2e3440', { outline: '#88c0d0', lineWidth: 3 }), clip: true })
  for (let i = -3; i <= 3; i++) {
    window.add({
      pos: [i * 0.8, 0],
      sprite: iio.rect([0.4, 3], i % 2 ? '#bf616a' : '#ebcb8b'),
      rotation: 0.5,
      onUpdate: (e, dt) => {
        e.pos.x += dt
        if (e.pos.x > 2.8) e.pos.x -= 5.6
      },
    })
  }

  // Image options: a small generated picture, plain, flipped, rounded with a shadow, and unsmoothed.
  const art = document.createElement('canvas')
  art.width = 8
  art.height = 8
  const g = art.getContext('2d')!
  g.fillStyle = '#5e81ac'
  g.fillRect(0, 0, 8, 8)
  g.fillStyle = '#ebcb8b'
  g.fillRect(0, 0, 4, 4)
  g.fillStyle = '#bf616a'
  g.fillRect(5, 5, 2, 2)
  const imageRow: [string, iio.ImageOptions][] = [
    ['image', {}],
    ['flipX + flipY', { flipX: true, flipY: true }],
    ['rounded + shadow', { cornerRadius: 0.4, smooth: false, shadow: { color: 'black', blur: 10, offset: [4, 4] } }],
    ['smooth: false', { smooth: false }],
  ]
  imageRow.forEach(([name, imageOptions], i) => {
    const x = -6 + i * 4
    label([x, 6], name)
    game.add({ pos: [x, 6], sprite: iio.image(art, { size: [2, 2], ...imageOptions }) })
  })

  if (preview) {
    game.every(4, switchView)
    // The gallery runs from y = -4.5 to 7, so the preview looks a little below the origin.
    game.camera.moveTo([0, 1.2])
    const fit = (width: number, height: number) => {
      game.camera.zoom = Math.min(1, width / (PREVIEW_VIEW[0] * UNIT), height / (PREVIEW_VIEW[1] * UNIT))
    }
    game.onResize(fit)
    fit(game.width, game.height)
  }

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
