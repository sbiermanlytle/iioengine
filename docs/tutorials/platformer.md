# Platformer

Build a level to run and jump through, collecting coins on the way to the flag. It uses the
side-scroller view, a tile map for the level, the `platformer()` behaviour for the running and
jumping, and a camera that follows the player without leaving the level.

The finished game is the [Platformer demo](https://iioengine.com/platformer). The
[side-scroller guide](../guide/side-scroller) has more on the view.

## 1. The level

`iio.sideScroller` looks at the world from the side, and it is **y-up**: y grows up the screen.
Its `gravity` is how hard things fall, in world units a second squared.

The level is written as text, a character per tile: `#` is ground, `=` a platform. `iio.tilemap`
turns the rows into one entity per tile, and the tiles marked `solid` get the `'solid'` tag. Text is
written top row first, but in a y-up world the first row would come out at the bottom; `yUp: true`
puts it at the top. `cell` does the same for anything else placed from the text: row 0 is the
highest.

<<< ./platformer/step-1.ts

<LiveDemo src="tutorials/platformer/step-1" />

## 2. Running and jumping

`iio.platformer()` is a behaviour that runs and jumps. It reads its `controls` function each update,
so the same behaviour can be driven by keys, a gamepad or the computer. `jump` is how high a jump
goes, in world units, and its `gravity` is the world's, so jumps land where they should.

It needs ground to stand on. `game.collide('player', 'solid', ...)` with `response: 'block'` stops
the player at solid tiles, and `ground: { up: [0, 1] }` says surfaces facing up (+y here) are
floors. Fall into a gap and `onUpdate` puts the player back at the start.

The camera stays put for now, so you can run off the screen.

<<< ./platformer/step-2.ts

<LiveDemo src="tutorials/platformer/step-2" controls="Arrow keys or A and D: run. Space, W or the up arrow: jump." />

## 3. The camera

`game.camera.follow(player)` keeps the player on screen. `lerp: 0.12` eases the camera after it, and
the `deadzone` lets the player move a little before the camera does, which keeps it still while you
hop on the spot.

`game.camera.bounds` keeps the camera from showing what is past the level's edges. Bounds limit the
camera's centre, so they are half a screen in from each edge, and depend on the canvas's size:
`fitCamera` works them out again each update.

<<< ./platformer/step-3.ts

<LiveDemo src="tutorials/platformer/step-3" controls="Arrow keys or A and D: run. Space, W or the up arrow: jump." />

## 4. Coins, the flag and the score

Coins are entities with a circle collider and the tag `'coin'`. Touching one runs the
`'player', 'coin'` handler, which counts it and lets it float up and fade. It untags the coin
first, so the handler doesn't run again while the coin fades. `iio.fade` removes the coin when it
has gone.

The flag has a collider of its own, tagged `'goal'`, and reaching it finishes the level: the
controls stop. A `fixed` entity shows the score in screen pixels, and the `onStatus` option says it
in words for the page. R starts again.

<<< ./platformer/step-4.ts

<LiveDemo src="tutorials/platformer/step-4" controls="Arrow keys or A and D: run. Space, W or the up arrow: jump. R: restart." />

## 5. Scenery: the finished demo

The last step is the demo itself. It adds:

- **Grass** on any ground tile with nothing above it, by changing those tiles' character to `G`
  before making the tile map.
- **Hills and clouds** behind the level, on low layers. Each update moves them by a fraction of
  the camera's movement, so they scroll slower than the level and look far away.
- **An eye** on the player, a child entity that moves with it, turned the way it runs.
- **A preview** that runs right and jumps at walls and gaps by itself.

<<< ../../demos/platformer/demo.ts

<LiveDemo src="demos/platformer/demo" controls="Arrow keys or A and D: run. Space, W or the up arrow: jump. R: restart." />

Play it full screen at [iioengine.com/platformer](https://iioengine.com/platformer).
