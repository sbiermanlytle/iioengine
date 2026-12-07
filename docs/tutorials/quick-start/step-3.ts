// Quick start, step 3: a player moved by input actions.
import * as iio from 'iioengine'

export function start(el: HTMLElement) {
  const game = iio.start(el, {
    projection: iio.topDown({ unit: 40 }),
    background: '#14161c',
    label: 'Quick start',
  })
  game.canvas.focus() // keys go to the focused canvas

  // Actions, each named once and bound to keys and gamepad buttons.
  game.input.map({
    left: ['arrowleft', 'a', 'pad:left'],
    right: ['arrowright', 'd', 'pad:right'],
    up: ['arrowup', 'w', 'pad:up'],
    down: ['arrowdown', 's', 'pad:down'],
  })

  for (const [x, y] of [[-4, -2], [4, -2], [-4, 2], [4, 2]] as const) {
    game.add({ pos: [x, y], sprite: iio.rect(0.4, '#ebcb8b'), behaviors: [iio.spin(2)] })
  }

  game.add({
    pos: [0, 0],
    sprite: iio.rect(1, '#88c0d0'),
    // Runs every update: set the velocity from the actions held down.
    onUpdate(e) {
      const dx = Number(game.input.isDown('right')) - Number(game.input.isDown('left'))
      const dy = Number(game.input.isDown('down')) - Number(game.input.isDown('up'))
      e.vel.set(dx, dy).normalize().scale(5) // 5 world units a second
    },
  })

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
