# Top-down

The view from straight above: x runs right and y runs **down** the screen, as on a map. It suits
maze games, twin-stick shooters, board games and anything drawn on a grid.

```ts
iio.topDown({ unit: 32 }) // 32 pixels per world unit (the default)
```

Within a layer, things lower on the screen (higher `y`) draw in front. Sprites are centred on their
`pos`. `z` doesn't move anything here, so the same game can switch to the
[three-quarter](./three-quarter) or [isometric](./isometric) view, which share these axes.

## A complete game

Walk around a walled map collecting coins. This is the pattern for most 2D games: a tile map for
the level, a player moved by setting `vel`, a `block` rule against the walls, a handler for pickups,
a camera that follows and a HUD.

```ts
import * as iio from 'iioengine'

const MAP = [
  '############',
  '#@...o.....#',
  '#.####..o..#',
  '#....#.....#',
  '#.o..#..####',
  '#..........#',
  '############',
]

const game = iio.start('#game', { projection: iio.topDown({ unit: 40 }), background: '#14161c' })
game.canvas.focus() // keys only reach a focused canvas
game.input.map({
  left: ['arrowleft', 'a', 'pad:left'],
  right: ['arrowright', 'd', 'pad:right'],
  up: ['arrowup', 'w', 'pad:up'],
  down: ['arrowdown', 's', 'pad:down'],
})

// One child entity per tile, tile (col, row) covering x col..col+1 and y row..row+1.
game.add(
  iio.tilemap({
    rows: MAP.map((row) => row.replace(/[@o]/g, '.')),
    tiles: {
      '#': { sprite: iio.rect(1, '#4c566a', { flat: true }), solid: true },
      '.': { sprite: iio.rect(1, '#232733', { flat: true }) },
    },
  }),
)

/** Calls fn with the centre of every cell holding ch. */
const each = (ch: string, fn: (x: number, y: number) => void) =>
  MAP.forEach((row, y) => [...row].forEach((c, x) => c === ch && fn(x + 0.5, y + 0.5)))

each('o', (x, y) => {
  game.add({ pos: [x, y], sprite: iio.circle(0.25, '#ebcb8b'), collider: { circle: 0.25 }, tags: ['coin'] })
})

let start: [number, number] = [1.5, 1.5]
each('@', (x, y) => (start = [x, y]))
const player = game.add({
  pos: start,
  sprite: iio.rect(0.6, '#88c0d0'),
  collider: { box: [0.6, 0.6] },
  tags: ['player'],
  onUpdate(e) {
    const dx = Number(game.input.isDown('right')) - Number(game.input.isDown('left'))
    const dy = Number(game.input.isDown('down')) - Number(game.input.isDown('up'))
    e.vel.set(dx, dy).normalize().scale(5) // 5 world units per second
  },
})

let score = 0
const hud = game.add({ fixed: true, pos: [16, 24], sprite: iio.text('Coins 0', { size: 16, align: 'left' }) })

game.collide('player', 'solid', undefined, { response: 'block' }) // the player stops at walls
game.collide('player', 'coin', (_player, coin) => {
  coin.untag('coin') // so the rule does not fire again while it fades
  coin.collider = null
  coin.addBehavior(iio.fade(0.3)) // removes the coin when it has faded
  score++
  hud.sprite = iio.text(`Coins ${score}`, { size: 16, align: 'left' })
})

game.camera.follow(player, { lerp: 0.15 })
game.camera.moveTo(start)
```

Swap the projection for `iio.isometric({ tile: [64, 32] })` and the same code is an isometric game.

## Board games

A board game is a top-down game where one world unit is one square, and the board is fitted to the
screen by changing the projection's `unit` when the canvas is resized. `iio.cellAt` turns the
pointer into a square. Keep the game's state in plain arrays; entities are only how it looks.

```ts
import * as iio from 'iioengine'

const COLS = 8
const ROWS = 8
const game = iio.start('#game', { projection: iio.topDown(), background: 'black', label: 'Board' })

// The board: squares are entities; the state is a plain array.
const pieces: (iio.Entity | null)[] = Array(COLS * ROWS).fill(null)
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    game.add({ pos: [c + 0.5, r + 0.5], sprite: iio.rect(1, (c + r) % 2 ? '#4c566a' : '#d8dee9') })
  }
}

// Click a square to place or remove a piece.
game.input.on('press', 'pointer', () => {
  const [c, r] = iio.cellAt(game.input.pointer.world)
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return
  const i = r * COLS + c
  const piece = pieces[i]
  if (piece) {
    piece.remove()
    pieces[i] = null
  } else {
    pieces[i] = game.add({
      pos: [c + 0.5, r + 0.5],
      layer: 1, // over the squares
      scale: 0.4,
      sprite: iio.circle(0.4, '#bf616a'),
      behaviors: [iio.tween({ scale: 1 }, 0.15, iio.easeOut)],
    })
  }
})

/** Fits the board to the canvas, centred. */
function fit(width: number, height: number): void {
  game.projection = iio.topDown({ unit: Math.max(1, Math.min(width / COLS, height / ROWS) * 0.9) })
  game.camera.moveTo([COLS / 2, ROWS / 2])
}
game.onResize(fit)
fit(game.width, game.height)
```

Turn-based games don't need `onUpdate` at all: change the state in input handlers and update the
sprites there. For a game that steps on a grid (snake, falling blocks), use
`game.every(seconds, tick)`, and set the timer's `seconds` to speed it up.

## Tutorials

- [Quick start](../tutorials/quick-start): a player walking among spinning coins, with a camera.
- [Tic-tac-toe](../tutorials/tic-tac-toe): a board game played with clicks, step by step.
- [Snake](../tutorials/snake): a game stepped by a timer, step by step.

## Demos

- [`explore`](https://github.com/sbiermanlytle/iioengine/tree/main/demos/explore): one game drawn
  top-down and isometric, switching while it runs.
- [`snake`](https://github.com/sbiermanlytle/iioengine/tree/main/demos/snake),
  [`minesweeper`](https://github.com/sbiermanlytle/iioengine/tree/main/demos/minesweeper),
  [`tictactoe`](https://github.com/sbiermanlytle/iioengine/tree/main/demos/tictactoe) and
  [`life`](https://github.com/sbiermanlytle/iioengine/tree/main/demos/life): grid games.
- [`scrollshooter`](https://github.com/sbiermanlytle/iioengine/tree/main/demos/scrollshooter): iio Engine
  1's scroll shooter, rebuilt.
- [`billiards`](https://github.com/sbiermanlytle/iioengine/tree/main/demos/billiards): Box2D
  physics seen from above.
