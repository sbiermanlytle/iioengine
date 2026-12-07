# Isometric explorer

Build one game and draw it two ways: walk a walled map collecting coins, and press P to switch
between the top-down and isometric views while it runs. Only the projection changes; the game code
is the same in both.

The finished game is the [Explore demo](https://iioengine.com/explore). The
[isometric guide](../guide/isometric) has more on the view.

## 1. The map, top-down

The map is text, a character per tile, and `iio.tilemap` makes it into entities: one tile per
character, tile (column, row) covering x from `column` to `column + 1` and y from `row` to `row + 1`.
Walls are `solid`, and a `block` rule stops the player at them.

Every tile's rectangle is `flat: true`. That doesn't matter yet, drawn from above, but it will:
a flat shape lies on the ground.

The player walks by setting its velocity from the input actions, and the camera follows it.

<<< ./isometric-explorer/step-1.ts

<LiveDemo src="tutorials/isometric-explorer/step-1" controls="Arrow keys or W A S D: walk." />

## 2. Coins

Coins spin, and the player picks them up by touching them, as in the [platformer](./platformer):
a handler for `'player'` and `'coin'`, a HUD, and the score in words for `onStatus`. A coin that is
picked up rises with `z`, its height above the ground, as it fades. From above, height changes
nothing; it will in the next step.

The coins are not flat: they stand up.

<<< ./isometric-explorer/step-2.ts

<LiveDemo src="tutorials/isometric-explorer/step-2" controls="Arrow keys or W A S D: walk." />

## 3. Two views

`views` holds two projections: `iio.topDown({ unit: 40 })`, and `iio.isometric({ tile: [64, 32] })`,
whose tiles are diamonds 64 pixels wide and 32 high. The P action sets `game.projection` to the
other one. The world doesn't change, only how it's drawn: positions, collisions and the camera
carry on as they were.

Now `flat` shows. Flat shapes, the floor and walls here, are laid on the ground and drawn as
diamonds. The coins aren't flat, so they stand upright facing you, and a picked-up coin's `z`
lifts it up the screen. Things nearer the viewer draw in front.

<<< ./isometric-explorer/step-3.ts

<LiveDemo src="tutorials/isometric-explorer/step-3" controls="Arrow keys or W A S D: walk. P: switch between the top-down and isometric views." />

## 4. Clicking the ground: the finished demo

The last step is the demo itself. It adds:

- **A ping where you click.** `game.input.pointer.world` is the point on the ground under the
  pointer, worked out through the projection, so it is the right tile in either view.
- **A preview** that walks to the nearest coin by itself and switches views every few seconds.

<<< ../../demos/explore/demo.ts

<LiveDemo src="demos/explore/demo" controls="Arrow keys or W A S D: walk. P: switch views. Click: ping a tile." />

Play it full screen at [iioengine.com/explore](https://iioengine.com/explore).
