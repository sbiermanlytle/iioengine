# Snake

Build the classic: steer the snake to the food and grow, without running into the walls or
yourself. The game moves in whole cells, a step at a time, so it runs on a timer rather than on
velocities.

The finished game is the [Snake demo](https://iioengine.com/snake). It is drawn
[top-down](../guide/top-down).

## 1. The grid

One world unit is one cell, and `iio.topDown({ unit: CELL })` makes a cell 24 pixels. `fit` works
out how many columns and rows fit on the canvas, draws the wall round them as one outlined
rectangle, and centres the camera on the grid. It runs again whenever the canvas changes size.

The wall's entity is added with no sprite, then given one in `fit`: an entity's sprite can change at
any time.

<<< ./snake/step-1.ts

<LiveDemo src="tutorials/snake/step-1" />

## 2. A snake on a timer

The snake is a list of entities, head first. `game.every(1 / 8, step)` calls `step` eight times a
second, in game time: it stops when the game is paused.

Each step moves the snake one cell without moving every segment: the tail becomes the new head,
one cell ahead of the old one. `savePrev()` tells iio Engine this is a jump, not a slide, so it doesn't
draw the tail gliding across the board. Running into the wall starts again.

<<< ./snake/step-2.ts

<LiveDemo src="tutorials/snake/step-2" />

## 3. Steering

Four input actions, named after the directions in `DIRS`. A press doesn't turn the snake straight
away: it adds a turn to `turns`, and each step takes one. Two quick presses make two turns, on two
steps, as they do in a game of snake. Turning straight back into yourself is ignored.

`input.on('press', ...)` runs once per press, which is what a turn is. For something held down,
such as walking, `input.isDown` reads it each update instead.

<<< ./snake/step-3.ts

<LiveDemo src="tutorials/snake/step-3" controls="Arrow keys or W A S D: steer." />

## 4. Food, growing and speed

`placeFood` puts the food on a random free cell. When the head reaches it, the snake grows: a new
head is added and the tail stays. Moving into a segment is now a crash, except the tail's cell,
which the tail leaves on the same step.

`game.every` returns its timer. Setting the timer's `seconds` changes how often it fires, so each
bite makes the snake one cell a second faster.

<<< ./snake/step-4.ts

<LiveDemo src="tutorials/snake/step-4" controls="Arrow keys or W A S D: steer." />

## 5. The score: the finished demo

The last step is the demo itself. It adds:

- **The score.** A `fixed` entity is drawn in screen pixels over the world, whatever the camera
  does: a HUD. `showScore` gives it new text after every bite, with the best length so far.
- **The status.** The `onStatus` option says "Game over at length 12." in words. This page shows
  it under the game, and the demo's page reads it out to screen readers.
- **A preview.** With `preview`, a pilot steers towards the food by itself, for the small previews
  on iioengine.com.

<<< ../../demos/snake/demo.ts

<LiveDemo src="demos/snake/demo" controls="Arrow keys or W A S D: steer the snake." />

Play it full screen at [iioengine.com/snake](https://iioengine.com/snake).
