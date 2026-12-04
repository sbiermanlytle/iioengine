// A grid of squares that shrink away and come back in new colours, each at its own pace. A rebuild
// of iio 1's Color Grid demo. One world unit is one square, and the grid refills the screen when
// it is resized.
import * as iio from '../../src'

const SQUARE = 20

const game = iio.start('#game', { projection: iio.topDown({ unit: SQUARE }), background: 'black', label: 'Color Grid demo' })
const random = (min: number, max: number) => min + Math.random() * (max - min)

/** Shrinks the square away, then brings it back at full size in a random colour, and again. */
function shrinkAgain(square: iio.Entity): void {
  square.addBehavior(
    iio.shrink(random(0.3, 2.5), (e) => {
      e.scale = 1
      e.sprite = iio.rect(1, iio.Color.random())
      shrinkAgain(e)
    }),
  )
}

function fill(width: number, height: number): void {
  game.scene.clear()
  const cols = Math.ceil(width / SQUARE)
  const rows = Math.ceil(height / SQUARE)
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) shrinkAgain(game.add({ pos: [c + 0.5, r + 0.5], sprite: iio.rect(1, 'white') }))
  }
  // Square (0, 0) in the top-left corner.
  game.camera.moveTo([width / 2 / SQUARE, height / 2 / SQUARE])
}
game.onResize(fill)
fill(game.width, game.height)
