# Choosing a game state model

Part of [Architecture](index.md).

A game state model is what holds a game's world, changes it each tick and draws it. There are two. In **the iio Engine game state model** (the iio game state model, for short) the world is a `Scene` of entities, and iio Engine steps and draws them. In **a custom game state model** there is no `Scene`: the game keeps its own state and writes its own rules and drawing, on iio's kernel. Decide which a game has before writing anything, because changing later means
rewriting the game.

## The choices

| Game state model | What owns the game | Use it for |
|---|---|---|
| **The iio Engine game state model** (`iioengine`) | iio Engine. A `Scene` holds `Entity` objects; behaviours and collision handlers change them; `Game` projects, sorts and draws every entity each frame | a small game, a demo, a tutorial, a preview: rules that fit behaviours and handlers, and as many things as it draws within the frame budget (measured, not guessed) |
| **A template** (`iioengine/templates/*`, to come) | iio Engine. A whole game is started from a manifest of images and settings | showing art in a playable scene with no game code |
| **A custom game state model** | the game. Its state, tick and render loop are written for it, on the kernel | a game whose rules need a state of their own: a simulation that must replay exactly, a map of thousands of tiles, drawing the entity renderer cannot organize |

## How to pick

Start from the iio game state model. It is less code, its recipes are in `GUIDE.md`, and it carries a game a
long way: opponents, waves, scores, levels and a saved high score all fit it. A custom game state model costs a tick, a draw loop, input handling and tests that the iio game state model gives for nothing, so
it needs a reason. Pick it when one of these is true of the game:

- **The state must stand apart from what is drawn.** The rules need one authoritative state that
  is plain data, changed only by commands, and the things on screen are only a picture of it. In the iio game state model the entities are the state.
- **The game must replay exactly, or its saves are more than a few values.** A recorded session
  that must end the same way, a save that must keep playing as if never saved, a simulation a
  test steps for thousands of ticks. That is [the determinism contract](custom-game-state-model.md#determinism),
  and it needs state in one place.
- **The entity model is the measured limit.** One object per thing, all sorted every frame, costs
  more than the frame budget on the game's real scene, and the measurement says so. A guess that
  it will does not count: most of a game's things are fewer than they feel.
- **Drawing needs an organization the entity renderer cannot give**: a map walked in grid order,
  layers cached as images, passes that share work across thousands of tiles.

A game's size, its length of development or its having opponents is not a reason by itself. When
none of the four holds, the iio game state model is the right choice, and a game that outgrows it will know
which of the four it hit.

Do not keep the state twice. A large game with a custom game state model does not also keep a `Scene` of
entities mirroring its state: every thing would be stored twice and copied each tick. It uses
kernel modules directly.

One mix is sound, for a small game that needs the first two reasons and not the last two: **its
own pure state and tick, with iio Engine's scene as the picture.** The rules live in the game's
state and are changed only by commands; entities are made from that state to show it, and
`Game` supplies input, the camera and drawing. The rule that keeps it sound: no game rule ever
reads an entity. The game's tick runs inside the scene's update, once per fixed step, and moves
the entities there, so drawing shows them between ticks as it does for any entity. The cost is the
copying, which is why it stops at a small game.

## What each gives up

- **The iio game state model** gives up control of state and of the frame. Its cost grows with the number of
  entities, whatever they are.
- **A template** gives up everything but the art and the settings.
- **A custom game state model** gives up iio Engine's ready-made behaviours, collision rules and draw
  order. The game writes its own, and they fit it exactly.

## Status

True today: the iio game state model. To come: templates, and the kernel entries a custom game state model builds on
(see [The kernel](kernel.md) for what to import until then).
