# Quick start

Build a small scene: a player you walk with the keys among spinning coins, with a camera that
follows. Along the way you meet the five things nearly every iio Engine game uses: `iio.start`, a
projection, entities, behaviours and input actions.

The scene is drawn top-down; the [top-down guide](../guide/top-down) says more about that view.
To set up a project of your own first, see [Getting started](../).

## 1. A game with one entity

`iio.start` makes a canvas in the element you give it and starts the game loop. The
**projection** decides how the world is drawn: `iio.topDown` looks straight down, with x to the
right and y down the screen. `unit: 40` makes one world unit 40 pixels.

Everything in the game is an **entity**, added with `game.add`. This one has a position in world
units and a sprite: a square one unit across. The camera starts at `[0, 0]`, the middle of the
screen, so that is where the square is.

<<< ./quick-start/step-1.ts

<LiveDemo src="tutorials/quick-start/step-1" />

## 2. A behaviour

A **behaviour** is a reusable piece of an entity's logic, run as the game updates. `iio.spin(2)`
turns its entity two radians a second. Each coin gets a behaviour of its own: behaviours keep
state, so one is never shared.

<<< ./quick-start/step-2.ts

<LiveDemo src="tutorials/quick-start/step-2" />

## 3. Input actions

`game.input.map` names **actions** and binds each to keys and gamepad buttons. The game asks for
`'left'`, never for the arrow key, so changing the controls is one line.

The player's `onUpdate` runs every update. It reads the actions held down and sets the velocity:
`normalize()` keeps diagonals as fast as straight lines, and `scale(5)` makes it 5 units a second.
iio Engine moves the entity by its velocity. `game.canvas.focus()` sends the keys to this game.

<<< ./quick-start/step-3.ts

<LiveDemo src="tutorials/quick-start/step-3" controls="Arrow keys or W A S D: walk." />

## 4. A camera that follows

Now the world is bigger than the screen: markers on the ground every two units, on `layer: -1` so
they draw under everything else, and thirty coins. `game.camera.follow(player)` keeps the player
in the middle. `lerp: 0.1` moves the camera a tenth of the way each update, so it eases after the
player instead of snapping.

<<< ./quick-start/step-4.ts

<LiveDemo src="tutorials/quick-start/step-4" controls="Arrow keys or W A S D: walk." />

## Next

- Pick up the coins: a `collider` on the player and the coins, and `game.collide('player', 'coin', ...)`.
  The [top-down guide](../guide/top-down#a-complete-game) does it, with walls.
- [Tic-tac-toe](./tic-tac-toe) is a whole game played with the mouse.
- [Concepts](../guide/concepts) explains world units, projections and the update loop.
