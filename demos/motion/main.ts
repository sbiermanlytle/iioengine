// Motion and animation: a ship flying a looping Bézier path, a lamp swinging about its hook (a
// pivot), a gear that keeps speeding up (spinAcceleration), and a beacon whose frames are played,
// stopped and stepped by an animator. One world unit is 40 pixels; (0, 0) is the middle of the screen.
import * as iio from '../../src'

const game = iio.start('#game', { projection: iio.topDown({ unit: 40 }), background: '#14161c', label: 'Motion demo' })
const status = document.getElementById('status')!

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

game.input.map({ flash: ['space'], next: ['arrowright'], prev: ['arrowleft'], stop: ['s'], hide: ['h'] })
game.input.on('press', 'flash', () =>
  beacon.play('flash', { speed: -1, restart: true, onComplete: () => beacon.play('pulse') }),
)
game.input.on('press', 'next', () => beacon.next())
game.input.on('press', 'prev', () => beacon.prev())
game.input.on('press', 'stop', () => {
  if (beacon.playing) beacon.stop()
  else beacon.resume()
  status.textContent = beacon.playing ? 'Beacon playing' : `Beacon stopped on frame ${beacon.frame + 1}`
})
game.input.on('press', 'hide', () => {
  gear.visible = !gear.visible
  status.textContent = gear.visible ? 'Gear shown' : 'Gear hidden'
})
