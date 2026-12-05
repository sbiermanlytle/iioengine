# Update order and hooks

Part of [Architecture rules](../architecture.md). If a rule here and the code disagree, say so
instead of picking one. See also [iio2-design.md](../iio2-design.md#update-order-and-hooks).

`src/core/loop.ts`, `src/core/scene.ts` (`Scene.step`, timers, listeners) and `Game.step`.

## The order

`Loop` runs fixed updates of `fixedStep` seconds (1/60 by default) from an accumulator, at most
`maxSteps` per frame, then renders once with `alpha` = how far into the next step it is, capped at
1. One `Game.step(dt)` is:

1. `input.update()`: input changes since the last step are replayed in order, running press and
   click handlers;
2. `camera.savePrev()`, then in `Scene.step`: `savePrev()` on every entity;
3. `onUpdate` listeners;
4. timers that fell due, in order (a long step runs a repeating timer as many times as it fell due);
5. each entity's update: behaviours, `onUpdate`, then `vel`/`spin` unless `integrate` is false;
6. `onAfterUpdate` listeners (Box2D steps here);
7. collision rules;
8. removals, with `onRemove` for each entity leaving;
9. `camera.update()`, `input.endStep()`.

`game.onDestroy` listeners run once, first thing in `destroy()`. Optional systems plug in through
these hooks, never by editing `Scene.step` for one system.

## Move entities during the update, after `savePrev`

Drawing interpolates each entity from where `savePrev` recorded it to where it is now. So a move
made in steps 3 to 7 (a behaviour, `onUpdate`, a timer, `onAfterUpdate`, a collision handler) is
drawn smoothly. A move made in an input handler (step 1) lands before `savePrev` and is drawn as a
jump, which is right for a teleport and wrong for motion. Box2D writes positions in
`onAfterUpdate` for this reason.

```ts
// Don't: move a thing a little every press, from the input handler.
game.input.on('press', 'right', () => { player.pos.x += 1 })
// Do: let the update move it, reading input there.
player.onUpdate = (e, dt) => { e.vel.x = game.input.isDown('right') ? 4 : 0 }
```

Inside the engine, never call `savePrev()` anywhere but the start of a step: it erases the
interpolation for that step.

## Callbacks may change anything; re-read state after each

A collision handler, listener, timer or `onComplete` can move, resize, untag, remove or clear the
collider of any entity, add timers, or stop the loop. After every callback, re-read what you
depend on instead of using a value taken before it. This is the most repeated review finding:
#46 (shapes cached before callbacks; a block move not re-filed in the hash), #49 (a cleared
collider, an untagged entity, a moved second entity), #57 (a timer made by a timer is due from when
its parent fell due, not the step's start), #60 (an `onComplete` that played another animation),
#62 (a resized collider), and the loop: an update that pauses the game stops the remaining steps
(#46).

```ts
// Don't: one shape for the whole pass, taken before any handler ran.
const at = this.shapeOf(e)
for (const other of near) if (overlap(at, this.shapeOf(other))) rule.fn?.(e, other)
// Do: current shapes for each pair, and stop or re-queue when a handler changed `e`.
const push = overlap(this.shapeOf(e), this.shapeOf(other))
rule.fn?.(e, other)
if (!this.active(e)) return
if (this.refileIfMoved(pass, e, at) || !e.has(rule.a)) return
```

Iterate copies of listener sets (`for (const fn of [...this.listeners])`) so a listener can remove
itself, and drain queues until empty rather than from a snapshot (`Scene.flush`, #64).

## A throwing listener leaves nothing half done

When a listener throws, finish the work in hand (the move, the removal batch, the teardown), still
run every other listener, then rethrow the first error (#64, four findings). `Scene.report`,
`Scene.flush` and `Game.destroy` are the pattern.

```ts
// Don't (#64): once one batch failed, later batches were never reported.
failure ??= this.report(out)
// Do: report every batch; keep only the first error.
const batchFailure = this.report(out)
failure ??= batchFailure
```

## Timers run on game time

`game.every` and `game.after` belong to `Scene`, so they pause with the game and run in tests with
no browser. Don't use `setTimeout` or `setInterval` for anything game time should govern.
