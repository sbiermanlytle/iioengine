// Platformer, step 2: a player who runs and jumps, with the platformer() behaviour.
import * as iio from 'iioengine'

// # ground, = platform, o coin, @ home, F flag.
const LEVEL = [
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '................................................................................',
  '.........................ooo....................................................',
  '...............o........=====...............o.o.o...............................',
  '..............===.........................=========.....o.o...............F.....',
  '.......o..............o.o..............................=====..........##########',
  '......===............=====...........o.....o........................############',
  '.....................................==....==.......o.............##############',
  '.@...............................==...................==........################',
  '#############....###########..#########..........############.##################',
  '#############....###########..#########..........############.##################',
]
const WIDTH = LEVEL[0]!.length
const HEIGHT = LEVEL.length
const UNIT = 40

export function start(el: HTMLElement) {
  const projection = iio.sideScroller({ unit: UNIT, gravity: 32 })
  const game = iio.start(el, { projection, background: '#1d2433', label: 'Platformer' })
  game.canvas.focus()

  game.input.map({
    left: ['arrowleft', 'a', 'pad:left'],
    right: ['arrowright', 'd', 'pad:right'],
    jump: ['space', 'arrowup', 'w', 'pad:a'],
  })

  /** World position of the centre of the cell at (column, row), with row 0 at the top. */
  function cell(col: number, row: number): [number, number] {
    return [col + 0.5, HEIGHT - 1 - row + 0.5]
  }

  function find(ch: string): [number, number] {
    const row = LEVEL.findIndex((r) => r.includes(ch))
    return cell(LEVEL[row]!.indexOf(ch), row)
  }

  // The level is written top row first; yUp puts that row at the top of the y-up world.
  game.add(
    iio.tilemap({
      rows: LEVEL.map((row) => row.replace(/[o@F]/g, '.')),
      yUp: true,
      tiles: {
        '#': { sprite: iio.rect(1, '#5b4a3f', { outline: '#4c3e35' }), solid: true },
        '=': { sprite: iio.rect(1, '#d08770', { outline: '#b8735e' }), solid: true },
      },
    }),
  )

  const home = find('@')
  // Runs and jumps on solid tiles. controls is read every update.
  const run = iio.platformer({
    speed: 7,
    jump: 3.6, // world units high
    gravity: projection.gravity, // the same pull as the world's
    controls: () => ({
      move: Number(game.input.isDown('right')) - Number(game.input.isDown('left')),
      jump: game.input.isDown('jump'),
    }),
  })
  const player = game.add({
    pos: home,
    sprite: iio.rect([0.7, 0.9], '#88c0d0', { outline: '#eceff4', lineWidth: 2 }),
    collider: { box: [0.7, 0.9] },
    tags: ['player'],
    behaviors: [run],
  })

  // Solid tiles stop the player, and the ones under its feet (facing up, +y) are ground.
  game.collide('player', 'solid', undefined, { response: 'block', ground: { up: [0, 1] } })

  game.onUpdate(() => {
    // Fell into a gap: back to the start.
    if (player.pos.y < -3) {
      player.pos.set(...home)
      player.vel.set(0, 0)
    }
  })

  game.camera.moveTo(home)

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
