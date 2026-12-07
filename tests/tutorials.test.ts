// @vitest-environment happy-dom
// The docs site's tutorials (docs/tutorials/): each step is a file the page imports and runs, and
// the last step of a tutorial that ends as a demo is that demo's demo.ts. `npm run typecheck`
// compiles the steps; this runs them and keeps the pages, the steps and the demos in step.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Vec3, type Game } from '../src'
import catalog from '../demos/catalog.json'

/** What a step exports: `start(el, options)`, as the demos do. */
interface StepModule {
  start(el: HTMLElement, options?: { onStatus?: (message: string) => void }): { readonly game: Game; readonly ready: Promise<void>; destroy(): void }
}

/** Each tutorial, the demo folder it ends as (if any) and the guide page for its view. */
const TUTORIALS = [
  { name: 'quick-start', demo: null, guide: 'top-down' },
  { name: 'tic-tac-toe', demo: 'tictactoe', guide: 'top-down' },
  { name: 'snake', demo: 'snake', guide: 'top-down' },
  { name: 'platformer', demo: 'platformer', guide: 'side-scroller' },
  { name: 'isometric-explorer', demo: 'explore', guide: 'isometric' },
] as const

const root = process.cwd()
const DIR = join(root, 'docs/tutorials')
const read = (path: string) => readFileSync(join(root, path), 'utf8')
const stepsOf = (name: string) =>
  readdirSync(join(DIR, name))
    .filter((f) => /^step-\d+\.ts$/.test(f))
    .sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)))

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

/** A canvas at the page's top left that draws nothing (happy-dom does not draw) and measures 800 × 600. */
function stubCanvas(): void {
  const ctx = new Proxy({}, { get: (_, key) => (key === 'canvas' ? undefined : () => {}), set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    x: 0,
    y: 0,
    width: 800,
    height: 600,
  } as DOMRect)
}

function mountPoint(): HTMLElement {
  const el = document.createElement('div')
  document.body.appendChild(el)
  return el
}

describe('docs/tutorials', () => {
  it('has a folder of steps for each tutorial, and nothing else', () => {
    const folders = readdirSync(DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)
    expect(folders.sort()).toEqual(TUTORIALS.map((t) => t.name).sort())
    for (const { name } of TUTORIALS) {
      const steps = stepsOf(name)
      expect(steps.length).toBeGreaterThanOrEqual(3)
      // Numbered from 1 with no gaps.
      expect(steps).toEqual(steps.map((_, i) => `step-${i + 1}.ts`))
    }
  })

  it('lists every tutorial on the index page', () => {
    const index = read('docs/tutorials/index.md')
    for (const { name } of TUTORIALS) expect(index).toContain(`(./${name})`)
  })

  it('names the module of every live example after a file that exists', () => {
    for (const { name } of TUTORIALS) {
      for (const [, src] of read(`docs/tutorials/${name}.md`).matchAll(/<LiveDemo src="([^"]+)"/g)) {
        expect(existsSync(join(root, src!.startsWith('demos/') ? '' : 'docs', `${src}.ts`)), src).toBe(true)
      }
    }
  })
})

describe.each(TUTORIALS)('docs/tutorials/$name', ({ name, demo, guide }) => {
  const page = read(`docs/tutorials/${name}.md`)
  const steps = stepsOf(name)

  it('shows each step and runs it below, in order, ending with the demo', () => {
    const shown = [...page.matchAll(/^<<< (\S+)$/gm)].map((m) => m[1])
    const run = [...page.matchAll(/<LiveDemo src="([^"]+)"/g)].map((m) => m[1])
    const expected = steps.map((s) => `./${name}/${s}`)
    if (demo) expected.push(`../../demos/${demo}/demo.ts`)
    expect(shown).toEqual(expected)
    expect(run).toEqual(expected.map((p) => (p.startsWith('../../') ? p.slice(6) : `tutorials/${p.slice(2)}`).replace(/\.ts$/, '')))
    // Each code block comes before its live example.
    for (let i = 0; i < expected.length; i++) {
      expect(page.indexOf(`<<< ${expected[i]}`)).toBeLessThan(page.indexOf(`<LiveDemo src="${run[i]}"`))
    }
  })

  it('links its view’s guide page, which links back', () => {
    expect(page).toMatch(new RegExp(`\\(\\.\\./guide/${guide}[)#]`))
    expect(read(`docs/guide/${guide}.md`)).toContain(`(../tutorials/${name})`)
  })

  if (demo) {
    it('links its finished demo on iioengine.com', () => {
      const slug = catalog.demos.find((d) => d.folder === demo)!.slug
      expect(page).toContain(`(https://iioengine.com/${slug})`)
    })
  }

  it.each(steps)('%s starts, runs and is destroyed cleanly', async (step) => {
    stubCanvas()
    const el = mountPoint()
    const { start } = (await import(`../docs/tutorials/${name}/${step}`)) as StepModule
    const messages: string[] = []
    const handle = start(el, { onStatus: (m) => messages.push(m) })
    const { game } = handle
    game.pause()
    await handle.ready
    expect(el.contains(game.canvas)).toBe(true)
    for (let i = 0; i < 600; i++) game.step(1 / 60)
    handle.destroy()
    expect(game.destroyed).toBe(true)
    expect(el.childElementCount).toBe(0)
  })
})

describe('demos/tictactoe', () => {
  /** Presses and releases the pointer over a square, then runs the update that handles it. */
  function click(game: Game, c: number, r: number): void {
    const at = game.projection.toScreen(new Vec3(c + 0.5, r + 0.5, 0), game.camera.view(1))
    const init = { isPrimary: true, pointerId: 1, clientX: at.x, clientY: at.y, button: 0 }
    game.canvas.dispatchEvent(new PointerEvent('pointerdown', { ...init, buttons: 1 }))
    game.canvas.dispatchEvent(new PointerEvent('pointerup', { ...init, buttons: 0 }))
    game.step(1 / 60)
  }

  it('plays the clicked square, wins on three in a row, and starts again on the next click', async () => {
    stubCanvas()
    const { start } = (await import('../demos/tictactoe/demo')) as StepModule
    const messages: string[] = []
    const { game, destroy } = start(mountPoint(), { onStatus: (m) => messages.push(m) })
    game.pause()
    const marks = () => game.find('mark').length
    click(game, 0, 0) // X
    click(game, 0, 0) // taken: nothing happens
    expect(marks()).toBe(1)
    expect(messages.at(-1)).toBe('O to play.')
    click(game, 0, 1) // O
    click(game, 1, 0) // X
    click(game, 1, 1) // O
    click(game, 2, 0) // X: the top row
    expect(messages.at(-1)).toBe('X wins. Click to play again.')
    expect(marks()).toBe(6) // five marks and the line through the row
    click(game, 2, 2)
    expect(marks()).toBe(0)
    expect(messages.at(-1)).toBe('X to play.')
    destroy()
  })
})
