# Input

Keyboard, pointer (mouse, touch and pen) and gamepad, read through `game.input`. Name your actions
once, then ask about the names, so the same game works with any of them:

```ts
game.input.map({
  left: ['arrowleft', 'a', 'pad:left'],
  right: ['arrowright', 'd', 'pad:right'],
  jump: ['space', 'w', 'pad:a'],
})

game.onUpdate(() => {
  if (game.input.isDown('left')) player.vel.x = -5
})
game.input.on('press', 'jump', () => jump())
```

| Method | Answers |
|---|---|
| `isDown(name)` | whether the action (any of its inputs), key or button is held now |
| `wasPressed(name)` | true during the first update after it went down |
| `wasReleased(name)` | true during the first update after it came up |
| `on('press' \| 'release', name, fn)` | calls `fn` at the start of the update after it changes; returns a function that stops it |

## Names

- **Keys** are `KeyboardEvent.key` in lower case: `'arrowleft'`, `'a'`, `'enter'`, `'shift'`, with
  `'space'` for the space bar. Not `'ArrowLeft'` or `'left'`.
- **The pointer** is `'pointer'` (the main button, or a touch), `'pointer:right'` and
  `'pointer:middle'`. Once `pointer:right` is mapped or listened for, right clicks on the game don't
  open the browser's menu.
- **Gamepad buttons**, in the standard mapping: `'pad:a'`, `'pad:b'`, `'pad:x'`, `'pad:y'`,
  `'pad:lb'`, `'pad:rb'`, `'pad:lt'`, `'pad:rt'`, `'pad:select'`, `'pad:start'`, `'pad:ls'`,
  `'pad:rs'` and the d-pad, `'pad:up'`, `'pad:down'`, `'pad:left'` and `'pad:right'`. The left stick
  presses the d-pad names too.

## Focus

Input listens on the game's canvas, so keys reach a game only while its canvas has focus. A click
on the canvas focuses it; to take keys at once, call `game.canvas.focus()` after `start`. The
listeners go when the game is destroyed.

## The pointer

`game.input.pointer` has `x` and `y` (CSS pixels from the canvas's top-left corner), `down`, and
`world`, the point on the ground under the pointer in world units, through the projection. In
every view, `world` is where the pointer is in the game.

```ts
game.input.on('press', 'pointer', () => {
  const [col, row] = iio.cellAt(game.input.pointer.world) // the tile under the pointer
  game.add({ pos: [col + 0.5, row + 0.5], sprite: iio.circle(0.3, '#ebcb8b', { flat: true }) })
})
```

To act on the entity under the pointer, use `game.onClick` (see
[clicking entities](./entities#clicking-entities)).

## Order

Input is read at the start of each update: `press` and `release` handlers run first, then
`game.onClick` handlers, then the rest of the update. Presses that happen between two updates are
replayed in the order they happened, so a quick tap is never lost.
