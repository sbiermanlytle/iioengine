// Every collider shape, blocking a ball you steer, and lighting up when clicked. Press V to switch
// between top-down and isometric: collisions and clicks work the same in both. As a preview, the
// ball wanders on its own, shapes light up in turn, and the view switches every few seconds.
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

const OFF = '#4c566a'
const ON = '#ebcb8b'
const SPEED = 5
const UNIT = 48
/** The area a preview zooms out to show, in world units. */
const PREVIEW_VIEW = [13, 10] as const

type Point = readonly [number, number]

/** An ellipse drawn as a flat polygon, to match an ellipse collider. */
function ellipsePoints(rx: number, ry: number, segments = 32): Point[] {
  return Array.from({ length: segments }, (_, i) => {
    const a = (i / segments) * Math.PI * 2
    return [Math.cos(a) * rx, Math.sin(a) * ry] as const
  })
}

interface ShapeDef {
  readonly name: string
  readonly pos: Point
  readonly collider: iio.Collider
  readonly sprite: (color: string) => iio.Sprite
  readonly rotation?: number
  readonly spin?: number
}

const rectPoints: Point[] = [[-1.5, -0.4], [1.5, -0.4], [1.5, 0.4], [-1.5, 0.4]]
const triangle: Point[] = [[-1, 0.8], [1, 0.8], [0, -1]]

const SHAPES: ShapeDef[] = [
  { name: 'box', pos: [-4, -2], collider: { box: [2, 1.5] }, sprite: (c) => iio.rect([2, 1.5], c, { flat: true }) },
  { name: 'circle', pos: [0, -3], collider: { circle: 1 }, sprite: (c) => iio.circle(1, c, { flat: true }) },
  { name: 'ellipse', pos: [4, -2], rotation: 0.5, collider: { ellipse: [1.6, 0.8] }, sprite: (c) => iio.poly(ellipsePoints(1.6, 0.8), c, { flat: true }) },
  { name: 'turning bar', pos: [-4, 2.5], spin: 0.6, collider: { poly: rectPoints }, sprite: (c) => iio.poly(rectPoints, c, { flat: true }) },
  { name: 'triangle', pos: [4, 2.5], spin: -0.4, collider: { poly: triangle }, sprite: (c) => iio.poly(triangle, c, { flat: true }) },
  { name: 'line', pos: [0, 3.5], rotation: -0.3, collider: { line: [[-2, 0], [2, 0]] }, sprite: (c) => iio.line([-2, 0], [2, 0], c, { flat: true, lineWidth: 4 }) },
]

/** Starts the collision shapes demo in `el`. */
export function start(el: HTMLElement, options: DemoOptions = {}): DemoHandle {
  const preview = options.preview === true
  const views = [iio.topDown({ unit: UNIT }), iio.isometric({ tile: [96, 48] })]
  let view = 0
  const game = iio.start(el, { projection: views[view]!, background: '#14161c', label: 'Collision shapes demo' })
  if (options.describedBy) game.canvas.setAttribute('aria-describedby', options.describedBy)
  if (preview) game.canvas.tabIndex = -1
  else game.canvas.focus()
  const say = (message: string) => options.onStatus?.(message)

  /** Lights a shape up, or dims it, as clicking it does. */
  const toggles: (() => void)[] = []
  for (const def of SHAPES) {
    let lit = false
    const e = game.add({
      pos: def.pos,
      rotation: def.rotation ?? 0,
      collider: def.collider,
      sprite: def.sprite(OFF),
      tags: ['solid'],
    })
    e.spin = def.spin ?? 0
    const toggle = () => {
      lit = !lit
      e.sprite = def.sprite(lit ? ON : OFF)
      say(`${def.name} ${lit ? 'lit' : 'dimmed'}`)
    }
    toggles.push(toggle)
    game.onClick(e, toggle)
  }

  game.input.map({
    left: ['arrowleft', 'a', 'pad:left'],
    right: ['arrowright', 'd', 'pad:right'],
    up: ['arrowup', 'w', 'pad:up'],
    down: ['arrowdown', 's', 'pad:down'],
  })

  game.add({
    pos: [0, 0],
    collider: { circle: 0.4 },
    sprite: iio.circle(0.4, '#88c0d0', { flat: true }),
    tags: ['ball'],
    layer: 1,
    onUpdate(e) {
      if (preview) {
        // Wander: a heading that turns slowly, so the ball sweeps round and runs into the shapes,
        // turning back towards the middle when it strays too far.
        const far = Math.hypot(e.pos.x, e.pos.y) > 5
        const heading = far
          ? Math.atan2(-e.pos.y, -e.pos.x)
          : game.scene.time * 0.9 + Math.sin(game.scene.time * 0.37) * 3
        e.vel.set(Math.cos(heading) * SPEED, Math.sin(heading) * SPEED)
        return
      }
      const x = Number(game.input.isDown('right')) - Number(game.input.isDown('left'))
      const y = Number(game.input.isDown('down')) - Number(game.input.isDown('up'))
      const len = Math.hypot(x, y) || 1
      e.vel.set((x / len) * SPEED, (y / len) * SPEED)
    },
  })
  game.collide('ball', 'solid', undefined, { response: 'block' })

  const switchView = () => {
    view = 1 - view
    game.projection = views[view]!
    say(view === 0 ? 'top-down view' : 'isometric view')
  }
  game.input.on('press', 'v', switchView)

  if (preview) {
    let next = 0
    game.every(1, () => toggles[next++ % toggles.length]!())
    game.every(5, switchView)
    const fit = (width: number, height: number) => {
      game.camera.zoom = Math.min(1, width / (PREVIEW_VIEW[0] * UNIT), height / (PREVIEW_VIEW[1] * UNIT))
    }
    game.onResize(fit)
    fit(game.width, game.height)
  }

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
