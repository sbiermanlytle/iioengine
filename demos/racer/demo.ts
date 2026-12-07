// Three laps of a pseudo-3D track, as in classic arcade racers. The road projection draws the
// track from behind the car; carHandling drives it. World x is across the road, y is along it. As
// a preview, the car drives itself, changing lanes round the traffic.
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

const LAPS = 3

/** Starts the Racer in `el`. */
export function start(el: HTMLElement, options: DemoOptions = {}): DemoHandle {
  const preview = options.preview === true
  // Bends and hills; the hills add up to zero so the lap joins up.
  const projection = iio.road({
    track: [
      { length: 200 },
      { length: 300, curve: 0.006, hill: 20 },
      { length: 150 },
      { length: 250, curve: -0.01, hill: -10 },
      { length: 200, hill: 15 },
      { length: 300, curve: 0.004 },
      { length: 200, curve: -0.008, hill: -25 },
      { length: 300 },
      { length: 200, curve: 0.012 },
      { length: 200 },
    ],
    halfWidth: 6,
    height: 2.6,
    behind: 7,
    drawDistance: 280,
  })
  const LENGTH = projection.length
  const W = projection.halfWidth

  const game = iio.start(el, { projection, background: '#2b3a55', label: 'Racer demo' })
  if (options.describedBy) game.canvas.setAttribute('aria-describedby', options.describedBy)
  // Keys go to the focused game canvas.
  if (preview) game.canvas.tabIndex = -1
  else game.canvas.focus()

  game.input.map({
    throttle: ['arrowup', 'w', 'pad:a', 'pad:rt'],
    brake: ['arrowdown', 's', 'pad:b', 'pad:lt'],
    left: ['arrowleft', 'a', 'pad:left'],
    right: ['arrowright', 'd', 'pad:right'],
    restart: ['r', 'pad:start'],
  })

  game.add(iio.roadSurface(projection, { segment: 3, stripe: 3, lanes: 3 }))

  // Roadside trees and posts, placed the same way every time.
  let seed = 7
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  for (let y = 10; y < LENGTH; y += 18) {
    const side = Math.floor(y / 18) % 2 ? 1 : -1
    game.add({
      pos: [side * (W + 3 + random() * 10), y],
      sprite: iio.rect([0.6, 2.4], '#6b4f3a'),
      children: [{ pos: [0, 0, 1.8], sprite: iio.circle(1.8, random() > 0.5 ? '#5e8c4f' : '#4f7a42') }],
    })
  }
  for (let y = 0; y < LENGTH; y += 30) {
    for (const side of [-1, 1]) game.add({ pos: [side * (W + 1.2), y], sprite: iio.rect([0.3, 1.2], '#eceff4') })
  }

  /** A car seen from behind: wheels, body, tail lights and roof, in world units. */
  function car(color: string, roof: string): iio.EntityOptions[] {
    return [
      { pos: [-0.75, 0], sprite: iio.rect([0.45, 0.45], '#1d2128') },
      { pos: [0.75, 0], sprite: iio.rect([0.45, 0.45], '#1d2128') },
      { pos: [0, 0, 0.2], sprite: iio.rect([2, 0.75], color, { outline: '#00000055' }) },
      { pos: [-0.65, 0, 0.55], sprite: iio.rect([0.35, 0.18], '#ff6b6b') },
      { pos: [0.65, 0, 0.55], sprite: iio.rect([0.35, 0.18], '#ff6b6b') },
      { pos: [0, 0, 0.95], sprite: iio.rect([1.3, 0.5], roof) },
    ]
  }

  const traffic: iio.Entity[] = []
  const TRAFFIC = [
    { lane: -1, y: 120, speed: 34, color: '#a3be8c', roof: '#8fae79' },
    { lane: 0, y: 260, speed: 40, color: '#ebcb8b', roof: '#d4b06a' },
    { lane: 1, y: 420, speed: 30, color: '#b48ead', roof: '#9c7896' },
    { lane: 0, y: 700, speed: 44, color: '#d08770', roof: '#b8735e' },
    { lane: -1, y: 1000, speed: 38, color: '#88c0d0', roof: '#6fa8b9' },
    { lane: 1, y: 1500, speed: 32, color: '#eceff4', roof: '#c9ced8' },
  ]
  function addTraffic(): void {
    for (const t of TRAFFIC) {
      traffic.push(
        game.add({
          pos: [(t.lane * 2 * W) / 3, t.y],
          collider: { box: [2, 3.5] },
          tags: ['traffic'],
          behaviors: [iio.velocity([0, t.speed])],
          children: car(t.color, t.roof),
        }),
      )
    }
  }
  addTraffic()

  let finished = false
  const drive = iio.carHandling({
    road: projection,
    maxSpeed: 70,
    accel: 22,
    controls: () => ({
      throttle: !finished && (preview || game.input.isDown('throttle')) ? 1 : 0,
      brake: finished ? 1 : !preview && game.input.isDown('brake') ? 1 : 0,
      steer: finished ? 0 : preview ? steer() : Number(game.input.isDown('right')) - Number(game.input.isDown('left')),
    }),
  })
  const player: iio.Entity = game.add({
    pos: [0, 0],
    collider: { box: [2, 3.5] },
    tags: ['player'],
    behaviors: [drive],
    children: car('#bf616a', '#a5525a'),
  })
  game.collide('player', 'traffic', undefined, { response: 'block' })

  let lap = 1
  let lapTime = 0
  let total = 0
  let best = Infinity

  /** Seconds as m:ss.s. */
  const time = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`
  const hud = game.add({ fixed: true, pos: [16, 24] })

  /** Updates the HUD. The live region is only told about laps, not every speed change. */
  function showHud(): void {
    if (preview) return
    const speed = Math.round(drive.speed * 3.6)
    const line = finished
      ? `Finished in ${time(total)}, best lap ${time(best)}. Press R to race again.`
      : `Lap ${lap}/${LAPS}   ·   ${time(lapTime)}   ·   ${speed} km/h${drive.offRoad ? ' (off the road)' : ''}   ·   best ${best < Infinity ? time(best) : '–'}`
    hud.sprite = iio.text(line, { size: 16, color: '#eceff4', align: 'left' })
  }
  showHud()
  const announce = (message: string) => options.onStatus?.(message)
  announce(`Lap 1 of ${LAPS}.`)

  /** Brings an entity back to the start of the track once it passes the end, without a visible jump. */
  function wrap(e: iio.Entity): boolean {
    if (e.pos.y < LENGTH) return false
    e.pos.y -= LENGTH
    e.savePrev()
    return true
  }

  game.onUpdate((dt) => {
    for (const t of traffic) wrap(t)
    if (wrap(player)) {
      game.camera.moveTo([game.camera.pos.x, game.camera.pos.y - LENGTH])
      if (!finished) {
        best = Math.min(best, lapTime)
        if (lap === LAPS) {
          finished = true
          announce(`Finished in ${time(total)}. Best lap ${time(best)}.`)
        } else {
          lap++
          lapTime = 0
          announce(`Lap ${lap} of ${LAPS}. Last lap ${time(best)}.`)
        }
      }
    }
    if (!finished) {
      lapTime += dt
      total += dt
    }
    showHud()
  })

  function restart(): void {
    for (const t of traffic) t.remove()
    traffic.length = 0
    addTraffic()
    player.pos.set(0, 0, 0)
    player.vel.set(0, 0)
    player.savePrev()
    drive.stop()
    lap = 1
    lapTime = 0
    total = 0
    best = Infinity
    finished = false
    game.camera.moveTo([0, 0])
    announce(`Lap 1 of ${LAPS}.`)
  }
  game.input.on('press', 'restart', restart)

  /**
   * The preview's driver: steers for the lane with the most room before the next car ahead, keeping
   * to its own lane unless another is clearly better.
   */
  const LANES = [-1, 0, 1].map((lane) => (lane * 2 * W) / 3)
  let lane = 1
  function steer(): number {
    const room = LANES.map((x) => {
      let gap = Infinity
      for (const t of traffic) {
        const ahead = (t.pos.y - player.pos.y + LENGTH) % LENGTH
        if (Math.abs(t.pos.x - x) < 2.5) gap = Math.min(gap, ahead)
      }
      return gap
    })
    const best = room.indexOf(Math.max(...room))
    if (room[lane]! < 45 && room[best]! > room[lane]! + 10) lane = best
    return Math.max(-1, Math.min(1, (LANES[lane]! - player.pos.x) * 0.6))
  }
  // A preview races again a little after it finishes.
  if (preview) {
    let waited = 0
    game.every(1, () => {
      if (!finished) return
      if (++waited >= 4) {
        waited = 0
        restart()
      }
    })
  }

  game.camera.follow(player)
  game.camera.moveTo([0, 0])

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
