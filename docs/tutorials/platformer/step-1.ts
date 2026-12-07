// Platformer, step 1: the level, a tile map in the y-up side-scroller.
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

  game.camera.moveTo(find('@'))

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
