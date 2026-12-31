# Choosing a top

Part of [Architecture](index.md).

A game's top is the part that owns the game: what its state is, how a tick changes it, and how a
frame is drawn. Decide which top a game has before writing anything, because changing later means
rewriting the game.

## The three tops

| Top | What owns the game | Use it for |
|---|---|---|
| **The entity top** (`iioengine`) | iio. A `Scene` holds `Entity` objects; behaviours and collision handlers change them; `Game` projects, sorts and draws every entity each frame | a small game, a demo, a tutorial, a preview: tens to hundreds of things on screen, rules that fit behaviours and handlers |
| **A template** (`iioengine/templates/*`, to come) | iio. A whole game is started from a manifest of images and settings | showing art in a playable scene with no game code |
| **A top of the game's own** | the game. Its state, tick and render loop are written for it, on the kernel | anything large or long-lived: a simulation, a strategy game, thousands of tiles, saves, opponents |

## How to pick

Pick the game's own top when any of these is true:

- **There are thousands of things**, most of them tiles or other things that do not each need an
  object. The entity top makes one object per thing and sorts them all every frame.
- **The game is saved and loaded**, or must give the same result from the same inputs. That needs
  state in one place, changed only by commands.
- **Something other than the player changes the world**: opponents, waves, an economy. Those are
  easiest as code that issues the same commands a player does.
- **The game will live for months** and be changed by many sessions. Layers a machine checks are
  what keeps that work sound.

Otherwise use the entity top. It is less code, and its recipes are in `GUIDE.md`.

Do not mix them. A game with its own top does not also keep a `Scene` of entities mirroring its
state: every thing would be stored twice and copied each tick. It uses kernel modules directly.

## What each top gives up

- **The entity top** gives up control of state and of the frame. Its cost grows with the number of
  entities, whatever they are.
- **A template** gives up everything but the art and the settings.
- **A top of the game's own** gives up iio's ready-made behaviours, collision rules and draw
  order. The game writes its own, and they fit it exactly.

## Status

True today: the entity top. To come: templates, and the kernel entries a game's own top builds on
(see [The kernel](kernel.md) for what to import until then).
