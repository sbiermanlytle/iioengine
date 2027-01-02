# Input and assets

Part of [Dev guides](../dev-guides.md). If a rule here and the code disagree, say so
instead of picking one.

`src/browser/input/input.ts`, clicking in `Game` (`onClick`, `entitiesAt`),
`src/browser/assets/assets.ts`.

## Listen on the game's element, not the page

Input listeners go on the game's canvas (focusable, `tabindex` 0 unless the page set one), so
typing elsewhere on the page and other games on it are left alone. Only blur is heard on `window`,
to release held keys. Everything is added through `Input.listen` so `destroy()` removes it, and
`destroy()` gives the element back the `touch-action` it had. A
window-level `keydown` with `preventDefault` blocked typing in the host page (#46 review).

```ts
// Don't
window.addEventListener('keydown', (e) => { e.preventDefault(); this.press(keyName(e)) })
// Do
this.listen(element, 'keydown', (e) => { if (this.isBound(key)) e.preventDefault(); ... })
```

## Input is read once per update, in order

Changes are queued as they happen and replayed at the start of the next update, so press handlers
run once per press, in the order presses happened (#58). `isDown` reads the state as of that
update. Don't run game logic straight from DOM events.

`Input` (and `Camera`, with `savePrev()` and `update()`) is also used with no `Game`, by a game with a loop of its own (`iioengine/browser`), so
`update()` and `endStep()` are public API: whoever owns the `Input` calls them around each tick.
Anything a step needs goes in one of those two, never in a third method only `Game` knows to call.

## Keys, buttons and pointers

- Keys are named by `KeyboardEvent.key`, lower-cased (`keyName`). A key is released by the name it
  was pressed under, remembered by `e.code`: releasing Shift first changes the other key's `key`,
  which left it stuck down (#46). Two physical keys with one name (left and right Shift) stay down
  until both are up (#52).
- Pointer events cover mouse, touch and pen; only the primary pointer presses, and once it has,
  other pointers are ignored until it is released. Chorded
  buttons, `pointercancel` and blur each release what they should (#52, #57). Right and middle are
  `pointer:right` and `pointer:middle`; the context menu is suppressed only once one is used.
- Gamepads are polled in `update()` and named `pad:*`.
- `input.map({ action: [...keys] })` binds names; a handler takes an action or a raw name.

A change here gets a test for the edge it touches: blur while held, a modifier changing `key`,
chorded buttons, a second pointer, a repeat within one update.

## Clicking goes to the topmost entity, as drawn

`onClick` and `entitiesAt` live on `Game`, because they need the scene, the projection and the
draw order. The hit test is on the ground at the entity's height, against its collider or sprite
footprint; see [world-and-projections.md](world-and-projections.md#draw-and-click-order-are-one-order).

## Audio unlocks on a gesture

One `AudioContext` per game, created when first needed. Browsers keep it suspended until a user
gesture, so the first key or pointer press on the game resumes it, and `Sound.play()` resumes it
again if it is still suspended (a Play button outside the canvas, #46). Loading that finishes after
`destroy()` rejects rather than opening a context (#52).

## Assets are loaded, then used

`game.assets.load({...})` returns a promise of typed sprites, animations and sounds. Engine code
never assumes an image has loaded; demos `await` their assets before adding entities.

## No media in git

Don't commit images, audio or fonts. Demo media is hosted (on `cdn.iioinc.com`) and loaded by
URL. The exception is the README's own image, `.github/assets/views.gif`: it lives in the repository
so the README doesn't depend on a private CDN, is linked by its `raw.githubusercontent.com` URL so
it shows on npm too, and is kept out of the npm package by `files`. Keep anything added there small.
Demos may reuse files already in `archived-v1/`, as Scroll Shooter does on the repo's demo page
(elsewhere it loads iio Engine 1's copies from `cdn.iioinc.com`, where iioengine.com may fetch them), and can
draw what they need with shapes or a canvas they paint (`demos/drawing/demo.ts`). Only use media
the project may publish: #56 removed iio 1's Mario demo for using another company's sprites.
