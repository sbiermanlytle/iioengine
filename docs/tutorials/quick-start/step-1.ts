// Quick start, step 1: a game with one entity in it.
import * as iio from 'iioengine'

export function start(el: HTMLElement) {
  // A canvas in `el`, drawn from straight above, 40 pixels to a world unit.
  const game = iio.start(el, {
    projection: iio.topDown({ unit: 40 }),
    background: '#14161c',
    label: 'Quick start',
  })

  // An entity: a position in world units and a sprite to draw there.
  game.add({ pos: [0, 0], sprite: iio.rect(1, '#88c0d0') })

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
