# Assets and sound

`game.assets.load` loads images, sprite sheets and sounds, and resolves with the same keys, typed:

```ts
game.assets.basePath = '/assets/'
const art = await game.assets.load({
  coin: 'coin.png', // an image sprite
  idle: { sheet: 'hero-idle.png', grid: { w: 32, h: 32, fps: 6 } }, // an animation from a grid
  run: { sheet: 'hero-run.png', frames: 'hero-run.json' }, // an animation from Aseprite or TexturePacker JSON
  jump: 'jump.ogg', // a sound
})
```

- Paths ending in `.ogg`, `.mp3`, `.wav`, `.m4a`, `.aac` or `.flac` are sounds; other paths are
  images.
- Everything loads in parallel, and the promise rejects if anything fails.
- `{ onProgress: (loaded, total, key) => ... }` as a second argument reports progress, for a loading
  bar.
- A grid sheet takes the frame size in pixels, and optionally `count`, `row` and `fps`. Frames from
  JSON keep their own durations. Animations loop unless `loop: false`.

Load assets before using them: `await` the load, then use what it returns.

## Images

Give images a `size` in world units so they scale with the view:

```ts
game.add({ pos: [3, 0], sprite: { ...art.coin, size: [0.5, 0.5] } })
```

Without a `size`, an image draws at its own pixel size times the camera's zoom, which suits pixel
art at a fixed scale; pass `pixelArt: true` to `iio.start` to keep it sharp. In the
[racer](./racer), images need a `size` so they shrink with distance.

## Animations

A complete example: a hero with idle and walking animations, mirrored when walking left, and a
sound when jumping.

```ts
import * as iio from 'iioengine'

const game = iio.start('#game', { projection: iio.sideScroller({ unit: 48 }), pixelArt: true })
game.canvas.focus()
game.input.map({ left: ['arrowleft'], right: ['arrowright'], jump: ['space'] })

game.assets.basePath = '/assets/'
const art = await game.assets.load({
  idle: { sheet: 'hero-idle.png', grid: { w: 32, h: 32, fps: 6 } },
  walk: { sheet: 'hero-walk.png', grid: { w: 32, h: 32, fps: 12 } },
  coin: 'coin.png',
  jump: 'jump.ogg',
})

// Sizes in world units: the 32-pixel frames fill one unit.
const idle = { ...art.idle, size: [1, 1] as const }
const walk = { ...art.walk, size: [1, 1] as const }
const walkLeft = { ...walk, flipX: true } // mirrored, for walking left
const anim = iio.animator({ idle, walk, walkLeft }, 'idle')

const hero = game.add({ pos: [0, 0], collider: { box: [0.6, 1] }, behaviors: [anim] })
game.add({ pos: [3, 0], sprite: { ...art.coin, size: [0.5, 0.5] } })

game.onUpdate(() => {
  const move = Number(game.input.isDown('right')) - Number(game.input.isDown('left'))
  hero.vel.x = move * 4
  anim.play(move > 0 ? 'walk' : move < 0 ? 'walkLeft' : 'idle') // replaying the current one changes nothing
})
game.input.on('press', 'jump', () => art.jump.play({ volume: 0.5 }))
```

`iio.sheet`, `iio.animation` and `iio.image` build the same sprites from images you load yourself.

## Sound

`sound.play({ volume, loop, rate })` starts a new voice of the sound and returns a handle with
`stop()`. `volume` is a gain (default 1), `loop` repeats it until stopped, and `rate` is the playback
rate, which also changes the pitch.

```ts
const { theme } = await game.assets.load({ theme: 'theme.mp3' })
const music = theme.play({ loop: true, volume: 0.4 })
music.stop()
```

Browsers keep audio silent until the player presses a key or clicks. iio Engine resumes it on the first
key or pointer press on the game, and `play()` tries again if it is still suspended, so a Play
button outside the canvas works too.

## Where media lives

Images, audio and fonts belong in your game's own assets folder (Vite's `public/`, for example), or
on a CDN, not in code.
