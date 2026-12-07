# Tic-tac-toe

Build noughts and crosses for two players on one screen. It is a top-down game where one world unit
is one square, played entirely with the mouse: no update loop of your own, only click handlers.

The finished game is the [Tic-Tac-Toe demo](https://iioengine.com/tic-tac-toe). The
[top-down guide](../guide/top-down#board-games) has more on board games.

## 1. The board

The board is three world units square, from `[0, 0]` to `[3, 3]`, so square (column, row) is the one
from `column` to `column + 1` across. Working in squares rather than pixels keeps the game's
numbers small and whole.

The grid is four `iio.line` sprites. Each entity's position is the middle of its line, and the
line's two ends are given from there.

To fit the board to the screen, `fit` sets the projection's `unit`, the pixels in one world unit,
from the smaller side of the canvas, and points the camera at the middle of the board.
`game.onResize(fit)` calls it again whenever the canvas changes size.

<<< ./tic-tac-toe/step-1.ts

<LiveDemo src="tutorials/tic-tac-toe/step-1" />

## 2. Clicking a square

Each square is an entity with a one-unit `collider` and the tag `'square'`. It has no sprite, so
nothing is drawn, but a collider is enough to be clicked. `game.onClick('square', fn)` calls `fn`
with the square under the pointer. Its position gives the column and the row.

`board` holds what is on each square, as plain data. The entities are only how it looks: the game's
rules read `board`, never the sprites.

<<< ./tic-tac-toe/step-2.ts

<LiveDemo src="tutorials/tic-tac-toe/step-2" controls="Click a square: put an X on it." />

## 3. Taking turns

`xTurn` says whose turn it is, and flips after every move. A square that is already taken is
skipped.

The canvas is only pixels, so the game also says what happens in words. `start` takes an
`onStatus` option and calls it with "X to play." and the like. This page shows those words under
the game; the demo's page reads them out to screen readers.

<<< ./tic-tac-toe/step-3.ts

<LiveDemo src="tutorials/tic-tac-toe/step-3" controls="Click a square: place X or O." />

## 4. Winning

`LINES` lists the eight ways to get three in a row, as square numbers. After each move, `winner`
looks for a line whose three squares hold the same mark. A win strikes the line through, from just
before the first mark to just past the last, and ends the game. A full board with no line is a
draw.

<<< ./tic-tac-toe/step-4.ts

<LiveDemo src="tutorials/tic-tac-toe/step-4" controls="Click a square: place X or O." />

## 5. Playing again: the finished demo

The last step is the demo itself:

- **Restarting.** `reset` removes every mark, tagged `'mark'` so `game.find('mark')` lists them,
  and clears the board. After a game ends, the next click starts a new one.
- **A pop.** Each mark starts at `scale: 0.4`, and `iio.tween({ scale: 1 }, 0.15, iio.easeOut)`
  grows it to full size.
- **The demo options.** `preview` plays random moves on a timer, for the small previews on
  iioengine.com, and `describedBy` points the canvas at a description of the controls.

<<< ../../demos/tictactoe/demo.ts

<LiveDemo src="demos/tictactoe/demo" controls="Click a square: place X or O. After a game, click to play again." />

Play it full screen at [iioengine.com/tic-tac-toe](https://iioengine.com/tic-tac-toe).
