# Private layers

Part of [Architecture](index.md).

iio Engine is public and MIT-licensed. A game built on it does not have to be, and neither does a feature
built for that game. This page says how to keep work private while building on iio, and what may
move from a private game into iio.

## A private layer

A private layer is code that sits on iio Engine's public entries and is kept out of iio: an advanced
renderer, an editor, an opponent, a way of generating worlds. It lives in the game's repository or
in a package of its owner's.

- **It imports only what iio Engine's `package.json` exports.** It never reaches into iio's source.
- **iio Engine never imports it.** A private layer can be removed or changed without iio knowing.
- **When iio Engine's public entries are not enough, iio changes in the open.** The need is met by a new
  export or option in iio, written there, not by copying iio's code into the layer and editing it.

## What moves into iio Engine, and who decides

What is merged into iio Engine is published for good. So the default runs one way: private code stays
private.

- **Nothing from a private game is copied, ported or closely rewritten into iio Engine unless its owner
  approves that code.** Ask before you start, name the files, and wait for a yes. A yes covers the
  code it was given for, not the next module.
- **A pull request to iio Engine says where such code came from and that it was approved.**
- **Approval lets code in; it does not make it belong.** It still has to pass the test for moving
  into the kernel ([The kernel](kernel.md)).
- **An owner may release a private layer into iio Engine later**, a feature at a time. Each release is a
  decision of its own.

## What needs no asking

- Using iio Engine's public entries from a private game.
- Changing iio Engine so a private game can use it: a fix, a new export, a new option, written in iio
  from iio's own code and public knowledge.
- Describing an idea, a rule or a measurement. The code that embodies it is what may not be
  copied.

## Shipping a private game

How a game's build is protected when it ships (minified, obfuscated, wrapped for a store) is the
game's decision. iio Engine has to work under whatever the game chooses, and makes no choice for it.

## Status

True today: all of this page. iio Engine's exports are `iioengine`, `iioengine/kernel`, `iioengine/browser`,
`iioengine/testkit` and `iioengine/box2d`; a private layer builds on those.
