# Camera

The camera lives in the world: `game.camera.pos` is the world point at the centre of the screen,
and the projection draws everything around it. Following, zoom and limits work the same in every
view. The camera starts at `[0, 0]`.

```ts
game.camera.follow(player, { lerp: 0.15, deadzone: [2, 1] })
game.camera.moveTo([10, 5])
game.camera.zoom = 2
game.camera.bounds = { min: [0, 0], max: [100, 60] }
```

## Following

`follow(entity, { lerp, deadzone })` keeps an entity in view. The camera moves after each update.

- `lerp` is the share of the distance it covers each update: 1 snaps to the entity, 0.1 eases
  towards it.
- `deadzone` is how far, in world units across and up or down, the entity can move from the centre
  before the camera moves. Platformers use one so small hops don't shake the screen.

`unfollow()` stops following.

## Moving

`moveTo([x, y])` jumps the camera to a point without easing or drawing the move. Use it at the
start of a level, and after a teleport, so a following camera doesn't swoop across the map:

```ts
player.pos.set(...start)
player.savePrev() // don't draw the player sliding there
game.camera.moveTo(start) // nor the camera
```

`game.camera.pos.set(x, y)` moves it too, drawn as a move.

## Zoom and limits

`zoom` scales the view: 2 shows things twice as large. `bounds` keeps the camera's centre inside an
area, in world units, so it stops at the edges of a level; `null` removes the limits.

## Screen size

`game.width` and `game.height` are the canvas size in CSS pixels, and `game.onResize((w, h) => ...)`
hears changes. To fit a board to the screen, change the projection's `unit` on resize (see
[board games](./top-down#board-games)).

## The HUD

Entities with `fixed: true` ignore the camera: they are drawn in screen pixels over the world. See
[the HUD](./entities#the-hud).
