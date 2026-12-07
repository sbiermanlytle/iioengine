// @vitest-environment happy-dom
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Assets, image, type Game } from '../src'
import catalog from '../demos/catalog.json'

/** What every demo's `demo.ts` exports, whatever its own option types add. */
interface DemoModule {
  start(
    el: HTMLElement,
    options?: { preview?: boolean; onStatus?: (message: string) => void; describedBy?: string },
  ): { readonly game: Game; readonly ready: Promise<void>; destroy(): void }
}

// Read from the repository root, where vitest runs; happy-dom's `import.meta.url` is not a file URL.
const DEMOS = join(process.cwd(), 'demos')
const read = (path: string) => readFileSync(join(DEMOS, path), 'utf8')
const folders = readdirSync(DEMOS, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort()
const load = (folder: string) => import(`../demos/${folder}/demo.ts`) as Promise<DemoModule>

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

/** A canvas that draws nothing (happy-dom does not draw) and measures `size`, as a laid-out page would. */
function stubCanvas(size: readonly [number, number]): void {
  const ctx = new Proxy({}, { get: (_, key) => (key === 'canvas' ? undefined : () => {}), set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: size[0],
    height: size[1],
  } as DOMRect)
}

/**
 * The Scroll Shooter's images and sounds, without fetching: blank pictures and silent sounds.
 * Resolves when `gate` does, so a test can destroy the game while they "load".
 */
function stubAssets(gate: Promise<void> = Promise.resolve()): void {
  vi.spyOn(Assets.prototype, 'load').mockImplementation(async (sources: Record<string, unknown>) => {
    await gate
    const picture = document.createElement('canvas')
    picture.width = picture.height = 16
    const silent = { play: () => {} }
    return Object.fromEntries(Object.keys(sources).map((key) => [key, key.endsWith('Sound') ? silent : image(picture)])) as never
  })
}

function mountPoint(): HTMLElement {
  const el = document.createElement('div')
  document.body.appendChild(el)
  return el
}

describe('demos/catalog.json', () => {
  const entries = catalog.demos

  it('lists every demo folder once', () => {
    expect(entries.map((d) => d.folder).sort()).toEqual(folders)
    expect(new Set(entries.map((d) => d.slug)).size).toBe(entries.length)
  })

  it.each(entries)('$folder: matches its demo', (entry) => {
    const source = read(`${entry.folder}/demo.ts`)
    const escaped = entry.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    expect(source).toMatch(new RegExp(`label: ['"]${escaped}['"]`))
    expect(source.includes("from 'iioengine/box2d'")).toBe(entry.box2d)
    expect(entry.summary.length).toBeGreaterThan(0)
    for (const control of entry.controls) {
      expect(control.input.length).toBeGreaterThan(0)
      expect(control.action.length).toBeGreaterThan(0)
    }
  })
})

describe.each(folders)('demos/%s', (folder) => {
  const entry = catalog.demos.find((d) => d.folder === folder)

  it('has a page with hidden controls and a live status paragraph', () => {
    const html = read(`${folder}/index.html`)
    expect(html).toMatch(/<p id="controls" class="visually-hidden">/)
    expect(html).toMatch(/<p id="status" class="visually-hidden" aria-live="polite">/)
    expect(existsSync(join(DEMOS, folder, 'main.ts'))).toBe(true)
  })

  it('imports the engine by its package name', () => {
    const source = read(`${folder}/demo.ts`)
    expect(source).not.toMatch(/from '\.\.\//)
    expect(source).toMatch(/from 'iioengine'/)
  })

  for (const preview of [false, true]) {
    it(`starts, runs and is destroyed cleanly ${preview ? 'as a preview' : 'in full'}`, async () => {
      stubCanvas(preview ? [200, 200] : [800, 600])
      stubAssets()
      const el = mountPoint()
      const messages: string[] = []
      const { start } = await load(folder)
      const handle = start(el, { preview, describedBy: 'controls', onStatus: (m) => messages.push(m) })
      const { game } = handle
      game.pause()
      await handle.ready
      const canvas = game.canvas
      expect(el.contains(canvas)).toBe(true)
      expect(canvas.getAttribute('aria-describedby')).toBe('controls')
      expect(canvas.getAttribute('aria-label')).toBe(entry?.label)
      if (preview) {
        expect(document.activeElement).not.toBe(canvas)
        expect(canvas.tabIndex).toBe(-1)
        // No help text: no fixed (screen-space) text at all.
        const text = game.scene.entities.filter((e) => e.fixed && e.sprite && 'text' in e.sprite)
        expect(text).toEqual([])
      }

      // Ten seconds of play.
      for (let i = 0; i < 600; i++) game.step(1 / 60)

      handle.destroy()
      expect(game.destroyed).toBe(true)
      expect(el.childElementCount).toBe(0)
      handle.destroy()
    })
  }

  it('is destroyed cleanly before it has finished starting', async () => {
    stubCanvas([200, 200])
    let open = () => {}
    stubAssets(new Promise<void>((resolve) => (open = resolve)))
    const el = mountPoint()
    const { start } = await load(folder)
    const handle = start(el, { preview: true })
    const before = handle.game.scene.entities.length
    handle.destroy()
    open()
    // Resolves quietly: being unmounted while loading is not a failure.
    await expect(handle.ready).resolves.toBeUndefined()
    expect(el.childElementCount).toBe(0)
    // Nothing was built after the game was destroyed.
    expect(handle.game.scene.entities.length).toBe(before)
  })
})
