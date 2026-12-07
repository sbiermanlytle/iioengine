// Quick start, step 2: coins that spin, by a behaviour.
import * as iio from 'iioengine'

export function start(el: HTMLElement) {
  const game = iio.start(el, {
    projection: iio.topDown({ unit: 40 }),
    background: '#14161c',
    label: 'Quick start',
  })

  game.add({ pos: [0, 0], sprite: iio.rect(1, '#88c0d0') })

  // Each coin gets its own spin behaviour: two radians a second.
  for (const [x, y] of [[-4, -2], [4, -2], [-4, 2], [4, 2]] as const) {
    game.add({ pos: [x, y], sprite: iio.rect(0.4, '#ebcb8b'), behaviors: [iio.spin(2)] })
  }

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
