// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Game } from '../src'
import catalog from '../demos/catalog.json'

// A page may unmount a demo while its Box2D or assets are still loading, and a load can stall (a
// fetch that never answers). `ready` must still settle, so the page is not left waiting.

afterEach(() => {
  vi.doUnmock('box2d3-wasm/compat')
  vi.restoreAllMocks()
  vi.resetModules()
  document.body.innerHTML = ''
})

describe.each(catalog.demos.map((d) => d.folder))('demos/%s', (folder) => {
  it('settles `ready` when destroyed while loading never finishes', async () => {
    const ctx = new Proxy({}, { get: (_, key) => (key === 'canvas' ? undefined : () => {}), set: () => true })
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as CanvasRenderingContext2D)
    // A Box2D factory and asset loads that never resolve. Fresh modules, so the engine the demo
    // imports sees both.
    vi.resetModules()
    vi.doMock('box2d3-wasm/compat', () => ({ default: () => new Promise(() => {}) }))
    vi.spyOn((await import('../src')).Assets.prototype, 'load').mockReturnValue(new Promise(() => {}))

    const { start } = (await import(`../demos/${folder}/demo.ts`)) as {
      start(el: HTMLElement, options?: { preview?: boolean }): { game: Game; ready: Promise<void>; destroy(): void }
    }
    const el = document.createElement('div')
    document.body.appendChild(el)
    const handle = start(el, { preview: true })
    // No frames: the stub canvas draws nothing, and gradients need a real one.
    handle.game.pause()
    // Let startup reach the stalled step (Box2D's factory is called once its import resolves).
    await new Promise((resolve) => setTimeout(resolve, 0))
    handle.destroy()
    const outcome = await Promise.race([
      handle.ready.then(() => 'resolved'),
      new Promise((resolve) => setTimeout(() => resolve('pending'), 50)),
    ])
    expect(outcome).toBe('resolved')
    expect(el.childElementCount).toBe(0)
  })
})
