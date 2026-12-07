// Quick start, step 4: a bigger world, and a camera that follows the player.
import * as iio from 'iioengine'

export function start(el: HTMLElement) {
  const game = iio.start(el, {
    projection: iio.topDown({ unit: 40 }),
    background: '#14161c',
    label: 'Quick start',
  })
  game.canvas.focus()

  game.input.map({
    left: ['arrowleft', 'a', 'pad:left'],
    right: ['arrowright', 'd', 'pad:right'],
    up: ['arrowup', 'w', 'pad:up'],
    down: ['arrowdown', 's', 'pad:down'],
  })

  // Markers on the ground every 2 units, so you can see the world move past.
  for (let x = -20; x <= 20; x += 2) {
    for (let y = -20; y <= 20; y += 2) {
      game.add({ pos: [x, y], sprite: iio.circle(0.08, '#4c566a'), layer: -1 })
    }
  }

  // Coins scattered over the world.
  for (let i = 0; i < 30; i++) {
    const x = Math.round(Math.random() * 36 - 18)
    const y = Math.round(Math.random() * 36 - 18)
    game.add({ pos: [x, y], sprite: iio.rect(0.4, '#ebcb8b'), behaviors: [iio.spin(2)] })
  }

  const player = game.add({
    pos: [0, 0],
    sprite: iio.rect(1, '#88c0d0'),
    onUpdate(e) {
      const dx = Number(game.input.isDown('right')) - Number(game.input.isDown('left'))
      const dy = Number(game.input.isDown('down')) - Number(game.input.isDown('up'))
      e.vel.set(dx, dy).normalize().scale(5)
    },
  })

  // The camera eases after the player: 0.1 of the way each update.
  game.camera.follow(player, { lerp: 0.1 })

  return { game, ready: Promise.resolve(), destroy: () => game.destroy() }
}
