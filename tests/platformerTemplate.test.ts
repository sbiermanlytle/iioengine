// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_SETTINGS,
  start,
  type PlatformerHandle,
  type PlatformerImage,
  type PlatformerOptions,
  type PlatformerSettings,
} from 'iioengine/templates/platformer'
import type { Animation, Entity, Game, ImageSprite } from '../src'

const DT = 1 / 60

/** Sizes in pixels of the pictures `StubImage` loads, by URL. Any other URL fails to load. */
const PICTURES: Record<string, readonly [number, number]> = {
  'idle.png': [400, 100],
  'run.png': [600, 100],
  'jump.png': [100, 100],
  'die.png': [200, 100],
  'enemy.png': [400, 100],
  'far.png': [200, 100],
  'near.png': [400, 100],
  'ground.png': [64, 64],
  'platform.png': [64, 32],
  'coin.png': [32, 32],
}

/** An `Image` that loads the pictures above without a network. */
class StubImage {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  width = 0
  height = 0
  url = ''
  set src(url: string) {
    this.url = url
    // Never answers, as a stalled download would.
    if (url === 'stalled.png') return
    queueMicrotask(() => {
      const size = PICTURES[url]
      if (!size) return this.onerror?.()
      ;[this.width, this.height] = size
      this.onload?.()
    })
  }
}

const sheet = (url: string, count: number) => ({ url, frame: { w: 100, h: 100, count, fps: 8 } })
const FULL: PlatformerImage[] = [
  { role: 'player', animation: 'idle', ...sheet('idle.png', 4) },
  { role: 'player', animation: 'run', ...sheet('run.png', 6) },
  { role: 'player', animation: 'jump', url: 'jump.png' },
  { role: 'player', animation: 'die', ...sheet('die.png', 2) },
  { role: 'enemy', animation: 'walk', ...sheet('enemy.png', 4) },
  { role: 'background', url: 'near.png', order: 1 },
  { role: 'background', url: 'far.png', order: 0 },
  { role: 'ground', url: 'ground.png' },
  { role: 'platform', url: 'platform.png' },
  { role: 'pickup', url: 'coin.png' },
  { role: 'npc', url: 'jump.png' },
]

let handles: PlatformerHandle[] = []

beforeEach(() => {
  const ctx = new Proxy({}, { get: (_, key) => (key === 'canvas' ? undefined : () => {}), set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 800, height: 600 } as DOMRect)
  vi.stubGlobal('Image', StubImage)
})

afterEach(() => {
  for (const handle of handles) handle.destroy()
  handles = []
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

/** Starts a paused game and waits for its images. */
async function play(
  images: PlatformerImage[] = [],
  settings?: Partial<PlatformerSettings>,
  options?: PlatformerOptions,
): Promise<PlatformerHandle & { el: HTMLElement }> {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const handle = start(el, { version: 1, images, ...(settings ? { settings } : {}) }, options)
  handles.push(handle)
  handle.game.pause()
  await handle.ready
  return { ...handle, el }
}

function step(game: Game, seconds: number, each?: () => void): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    game.step(DT)
    each?.()
  }
}

function key(game: Game, type: 'keydown' | 'keyup', name: string): void {
  game.canvas.dispatchEvent(new KeyboardEvent(type, { key: name, bubbles: true }))
}

const one = (game: Game, tag: string): Entity => {
  const [found, ...rest] = game.find(tag)
  if (!found || rest.length) throw new Error(`expected one ${tag}, found ${found ? rest.length + 1 : 0}`)
  return found
}
/** The URL of the picture an image or animation is cut from. */
const urlOf = (sprite: Entity['sprite']): string | undefined => {
  const frame = sprite?.kind === 'image' ? sprite.frame : sprite?.kind === 'animation' ? sprite.frames[0] : undefined
  return (frame?.image as unknown as StubImage | undefined)?.url
}

const FLAT = ['..........', '.@........', '##########']

describe('platformer template with shapes', () => {
  it('plays with an empty manifest', async () => {
    const messages: string[] = []
    const { game, el } = await play([], undefined, { onStatus: (m) => messages.push(m), describedBy: 'help' })
    expect(el.contains(game.canvas)).toBe(true)
    expect(game.canvas.getAttribute('aria-describedby')).toBe('help')
    expect(one(game, 'player').sprite?.kind).toBe('rect')
    expect(game.find('enemy').length).toBeGreaterThan(1)
    for (const e of game.find('enemy')) expect(e.sprite?.kind).toBe('rect')
    expect(messages).toEqual([`Coins 0 of ${game.find('coin').length}.`])
    step(game, 1)
    game.render()
  })

  it('runs with the keys, and restarts on R', async () => {
    const { game } = await play([], { level: ['.@.o......', '##########'] })
    const player = one(game, 'player')
    key(game, 'keydown', 'd')
    step(game, 0.6)
    expect(player.pos.x).toBeGreaterThan(4)
    expect(game.find('coin')).toEqual([])
    key(game, 'keyup', 'd')
    key(game, 'keydown', 'r')
    step(game, DT)
    expect(player.pos.x).toBeCloseTo(1.5)
    expect(game.find('coin')).toHaveLength(1)
  })

  it('goes back to the start, keeping the coins, after falling in a gap', async () => {
    const messages: string[] = []
    const { game } = await play([], { level: ['.@o.......', '###.......'] }, { onStatus: (m) => messages.push(m) })
    key(game, 'keydown', 'd')
    const player = one(game, 'player')
    let lowest = 0
    step(game, 1.5, () => {
      lowest = Math.min(lowest, player.pos.y)
      if (lowest < -2 && player.pos.y > 0) key(game, 'keyup', 'd')
    })
    expect(lowest).toBeLessThan(-2)
    expect(messages).toEqual(['Coins 0 of 1.', 'Coins 1 of 1.', 'Back to the start.'])
  })

  it('ends at the flag', async () => {
    const messages: string[] = []
    const { game } = await play([], { level: ['.@...F....', '##########'] }, { onStatus: (m) => messages.push(m) })
    key(game, 'keydown', 'd')
    step(game, 1.5)
    expect(messages).toEqual(['Reach the flag.', 'You made it! Press R to play again.'])
    expect(one(game, 'player').vel.x).toBe(0)
  })

  it('plays itself to the flag of the default level as a preview', async () => {
    const messages: string[] = []
    const { game } = await play([], undefined, { preview: true, onStatus: (m) => messages.push(m) })
    expect(game.canvas.tabIndex).toBe(-1)
    step(game, 60)
    expect(messages.some((m) => m.startsWith('You made it'))).toBe(true)
    expect(game.scene.entities.filter((e) => e.fixed && e.sprite)).toEqual([])
  })
})

describe('platformer template settings', () => {
  it('override the defaults one by one', async () => {
    const { game } = await play([], { level: FLAT, speed: 3 })
    const player = one(game, 'player')
    key(game, 'keydown', 'd')
    step(game, 0.5)
    expect(player.vel.x).toBe(3)
    key(game, 'keyup', 'd')
    const floor = player.pos.y
    let top = floor
    key(game, 'keydown', ' ')
    step(game, 1, () => (top = Math.max(top, player.pos.y)))
    // The default jump, less what fixed steps lose.
    expect(top - floor).toBeGreaterThan(DEFAULT_SETTINGS.jump - 0.2)
    expect(top - floor).toBeLessThanOrEqual(DEFAULT_SETTINGS.jump)
  })

  it('that cannot be played throw before anything is added to the page', () => {
    const el = document.createElement('div')
    const run = (settings: Partial<PlatformerSettings>) => () => start(el, { version: 1, images: [], settings })
    expect(run({ level: ['....', '####'] })).toThrow(/needs a start/)
    expect(run({ speed: 0 })).toThrow(RangeError)
    expect(run({ gravity: NaN })).toThrow(/gravity must be more than 0, got NaN/)
    expect(run({ enemySpeed: -1 })).toThrow(/enemySpeed must be 0 or more, got -1/)
    const image: PlatformerImage = { role: 'player', url: 'idle.png', frame: { w: 0, h: 100, count: 4, fps: 8 } }
    expect(() => start(el, { version: 1, images: [image] })).toThrow(/frame.w of idle.png/)
    image.frame = { w: 100, h: 100, count: 1.5, fps: 8 }
    expect(() => start(el, { version: 1, images: [image] })).toThrow(/frame.count/)
    expect(() => start(el, { version: 2 as 1, images: [] })).toThrow(/version must be 1, got 2/)
    expect(el.childElementCount).toBe(0)
  })
})

describe('platformer template enemies', () => {
  /** The x positions an enemy reaches in ten seconds. */
  async function range(level: string[], enemySpeed = 4): Promise<[number, number]> {
    const { game } = await play([], { level, enemySpeed })
    const enemy = one(game, 'enemy')
    let min = enemy.pos.x
    let max = min
    step(game, 10, () => {
      min = Math.min(min, enemy.pos.x)
      max = Math.max(max, enemy.pos.x)
    })
    return [min, max]
  }

  it('turn around at walls', async () => {
    const [min, max] = await range(['@.#..e..#.', '##########'])
    expect(min).toBeCloseTo(3.4)
    expect(max).toBeCloseTo(7.6)
  })

  it('turn around at ledges and the ends of the level', async () => {
    expect((await range(['@....e....', '#..####...'])).map((x) => +x.toFixed(2))).toEqual([3.4, 6.6])
    expect((await range(['@.........', '......e...', '#...######'])).map((x) => +x.toFixed(2))).toEqual([4.4, 9.6])
  })

  it('stand still at no speed, in a space too small to walk, and over a gap', async () => {
    expect(await range(['@....e....', '##########'], 0)).toEqual([5.5, 5.5])
    expect(await range(['@...#e#...', '##########'])).toEqual([5.5, 5.5])
    expect(await range(['@....e....', '###.......'])).toEqual([5.5, 5.5])
  })

  it('send the player back to the start from the side', async () => {
    const messages: string[] = []
    const { game } = await play([], { level: ['.@...e....', '##########'], enemySpeed: 0 }, { onStatus: (m) => messages.push(m) })
    const player = one(game, 'player')
    key(game, 'keydown', 'd')
    let furthest = 0
    step(game, 0.6, () => (furthest = Math.max(furthest, player.pos.x)))
    expect(furthest).toBeLessThan(5)
    expect(messages).toContain('Back to the start.')
    expect(player.pos.x).toBeLessThan(3)
    expect(game.find('enemy')).toHaveLength(1)
  })

  it('are removed by landing on them, two at once included, with a bounce', async () => {
    const messages: string[] = []
    const { game } = await play([], { level: ['.@.......', '.........', '....ee...', '#########'], enemySpeed: 0 }, { onStatus: (m) => messages.push(m) })
    const player = one(game, 'player')
    player.pos.set(5, 4)
    let bounce = 0
    step(game, 1, () => {
      if (game.find('enemy').length === 0) bounce = Math.max(bounce, player.vel.y)
    })
    expect(game.find('enemy')).toEqual([])
    expect(bounce).toBeGreaterThan(5)
    expect(messages).not.toContain('Back to the start.')
    // Restarting brings them back.
    key(game, 'keydown', 'r')
    step(game, DT)
    expect(game.find('enemy')).toHaveLength(2)
  })
})

describe('platformer template with images', () => {
  const LEVEL = ['..........', '.@.o..==..', '######e###', '##########', '##########']

  it('draws every role from its image', async () => {
    const { game } = await play(FULL, { level: LEVEL })
    step(game, 0.5)
    const player = one(game, 'player')
    expect(urlOf(player.sprite)).toBe('idle.png')
    expect((player.sprite as Animation).size).toEqual([1.2, 1.2])
    expect((player.sprite as Animation).frames).toHaveLength(4)
    // The sprite's bottom edge is on the collider's.
    expect(1.2 * (1 - player.anchor![1])).toBeCloseTo(0.45)
    expect(player.children).toEqual([])
    expect(urlOf(one(game, 'enemy').sprite)).toBe('enemy.png')
    expect(urlOf(one(game, 'coin').sprite)).toBe('coin.png')
    game.render()
  })

  it('draws buried ground with the lower half of the ground image', async () => {
    const { game } = await play(FULL, { level: LEVEL })
    const tile = (x: number, y: number) => game.find('solid').find((e) => e.pos.x === x && e.pos.y === y)!.sprite as ImageSprite
    expect(tile(0.5, 2.5).frame).toMatchObject({ x: 0, y: 0, w: 64, h: 64 })
    expect(tile(0.5, 1.5).frame).toMatchObject({ x: 0, y: 32, w: 64, h: 32 })
    // Under the enemy's cell the ground is on the surface.
    expect(tile(6.5, 1.5).frame).toMatchObject({ x: 0, y: 0, w: 64, h: 64 })
    expect(urlOf(tile(6.5, 3.5))).toBe('platform.png')
  })

  it('animates the player by what it is doing, mirrored when facing left', async () => {
    const { game } = await play(FULL, { level: FLAT })
    const player = one(game, 'player')
    const shown = () => [urlOf(player.sprite), (player.sprite as Animation).flipX ?? false]
    key(game, 'keydown', 'd')
    step(game, 0.3)
    expect(shown()).toEqual(['run.png', false])
    key(game, 'keyup', 'd')
    key(game, 'keydown', 'a')
    step(game, 0.1)
    expect(shown()).toEqual(['run.png', true])
    key(game, 'keyup', 'a')
    key(game, 'keydown', ' ')
    step(game, 0.3)
    expect(shown()).toEqual(['jump.png', true])
    step(game, 1.5)
    expect(shown()).toEqual(['idle.png', true])
  })

  it('stands in for missing animations with one there is', async () => {
    const { game } = await play([{ role: 'player', animation: 'walk', ...sheet('run.png', 6) }], { level: FLAT })
    const player = one(game, 'player')
    step(game, 0.3)
    expect(urlOf(player.sprite)).toBe('run.png')
    key(game, 'keydown', ' ')
    step(game, 0.3)
    expect(urlOf(player.sprite)).toBe('run.png')
  })

  it('plays `die` once where the player was, and never as another animation', async () => {
    const level = ['.@...e....', '##########']
    const { game } = await play(FULL, { level, enemySpeed: 0 })
    key(game, 'keydown', 'd')
    const dying = () => game.scene.entities.filter((e) => urlOf(e.sprite) === 'die.png')
    step(game, 1, () => {
      if (dying().length) key(game, 'keyup', 'd')
    })
    expect(dying()).toEqual([])
    const only = await play([{ role: 'player', animation: 'die', ...sheet('die.png', 2) }], { level: FLAT })
    expect(one(only.game, 'player').sprite?.kind).toBe('rect')
  })

  it('mirrors enemies by the way they walk', async () => {
    const { game } = await play(FULL, { level: ['@.#.e.#...', '##########'] })
    const enemy = one(game, 'enemy')
    const seen = new Set<string>()
    let last = enemy.pos.x
    step(game, 4, () => {
      // Skips the updates it turns in, where it reaches the wall going one way and faces the other.
      const moved = enemy.pos.x - last
      last = enemy.pos.x
      if (Math.abs(moved) > 0.03) seen.add(`${Math.sign(moved)} ${(enemy.sprite as Animation).flipX ?? false}`)
    })
    expect([...seen].sort()).toEqual(['-1 true', '1 false'])
  })

  it('repeats backgrounds over the view wherever the camera is, the farthest slowest', async () => {
    const { game } = await play(FULL)
    const [far, near] = game.find('background').sort((a, b) => a.layer - b.layer) as [Entity, Entity]
    expect([urlOf(far.children[0]!.sprite), urlOf(near.children[0]!.sprite)]).toEqual(['far.png', 'near.png'])
    const tiles = game.find('solid')
    expect(tiles.every((t) => t.layer > near.layer)).toBe(true)
    const at: number[][] = []
    for (const x of [0, 40, 80]) {
      one(game, 'player').pos.set(x, 12)
      game.camera.moveTo([x, 6])
      step(game, DT)
      const cam = game.camera.pos
      for (const layer of [far, near]) {
        const size = (layer.children[0]!.sprite as ImageSprite).size!
        const edges = layer.children.map((c) => layer.pos.x + c.pos.x)
        expect(Math.min(...edges) - size[0] / 2).toBeLessThanOrEqual(cam.x - 10)
        expect(Math.max(...edges) + size[0] / 2).toBeGreaterThanOrEqual(cam.x + 10)
        expect(size[1]).toBeGreaterThanOrEqual(15)
      }
      at.push([far.pos.x - cam.x, near.pos.x - cam.x])
    }
    // On screen, the near layer moves further than the far one.
    expect(Math.abs(at[2]![1]! - at[0]![1]!)).toBeGreaterThan(Math.abs(at[2]![0]! - at[0]![0]!))
  })

  it('draws a shape for an image that fails to load or has no room for a frame, and still shows the others', async () => {
    const { game } = await play(
      [
        { role: 'player', animation: 'idle', url: 'missing.png' },
        { role: 'enemy', animation: 'walk', url: 'enemy.png', frame: { w: 900, h: 100, count: 2, fps: 8 } },
        { role: 'ground', url: 'missing.png' },
        { role: 'pickup', url: 'coin.png' },
      ],
      { level: LEVEL },
    )
    expect(one(game, 'player').sprite?.kind).toBe('rect')
    expect(one(game, 'enemy').sprite?.kind).toBe('rect')
    expect(game.find('solid').every((e) => e.sprite?.kind === 'rect')).toBe(true)
    expect(urlOf(one(game, 'coin').sprite)).toBe('coin.png')
  })

  it('takes the frames a sheet has room for', async () => {
    const { game } = await play([{ role: 'player', ...sheet('idle.png', 9) }], { level: FLAT })
    expect((one(game, 'player').sprite as Animation).frames).toHaveLength(4)
  })
})

describe('platformer template destroy()', () => {
  it('before the images have loaded settles `ready` and builds nothing', async () => {
    for (const url of ['idle.png', 'stalled.png']) {
      const el = document.createElement('div')
      const handle = start(el, { version: 1, images: [{ role: 'player', url }] })
      handle.game.pause()
      handle.destroy()
      handle.destroy()
      await expect(handle.ready).resolves.toBeUndefined()
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(handle.game.scene.entities).toEqual([])
      expect(el.childElementCount).toBe(0)
    }
  })

  it('while playing removes the canvas, more than once', async () => {
    const { game, el, destroy } = await play(FULL)
    step(game, 0.1)
    destroy()
    destroy()
    expect(el.childElementCount).toBe(0)
  })
})
