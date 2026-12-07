// @vitest-environment happy-dom
// <LiveDemo> on the docs site runs tutorial steps and demos in the page (docs/.vitepress/theme/).
// Its runner starts one game at a time, never starts a game whose load was overtaken by a
// Restart, Stop or another run, and describes the canvas by the controls text.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LiveDemoRunner, type Load, type StartOptions } from '../docs/.vitepress/theme/liveDemo'

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

/** A module whose `start()` adds a canvas to the element and ignores `describedBy`, as a tutorial step does. */
function fakeModule() {
  const calls: StartOptions[] = []
  const start = (el: HTMLElement, options: StartOptions) => {
    calls.push(options)
    const canvas = document.createElement('canvas')
    el.appendChild(canvas)
    return { game: { canvas }, ready: Promise.resolve(), destroy: () => canvas.remove() }
  }
  return { start, calls }
}

/** A load that finishes only when `finish()` is called. */
function gatedLoad(module: ReturnType<typeof fakeModule>): { load: Load; finish(): Promise<void> } {
  let open = () => {}
  const gate = new Promise<void>((resolve) => (open = resolve))
  return {
    load: async () => {
      await gate
      return { start: module.start }
    },
    finish: async () => {
      open()
      for (let i = 0; i < 5; i++) await Promise.resolve()
    },
  }
}

function newRunner() {
  const seen = { running: false, status: '', failed: false }
  const runner = new LiveDemoRunner({
    running: (value) => (seen.running = value),
    status: (message, failed) => Object.assign(seen, { status: message, failed }),
  })
  return { runner, seen }
}

function mountPoint(): HTMLElement {
  const el = document.createElement('div')
  document.body.appendChild(el)
  return el
}

describe('LiveDemoRunner', () => {
  it('starts one game when Restart comes before the module has loaded, and Stop removes it', async () => {
    const module = fakeModule()
    const { load, finish } = gatedLoad(module)
    const { runner, seen } = newRunner()
    const el = mountPoint()
    const first = runner.run(load, el)
    const second = runner.run(load, el) // Restart
    await finish()
    await Promise.all([first, second])
    expect(el.querySelectorAll('canvas')).toHaveLength(1)
    expect(module.calls).toHaveLength(1)
    runner.stop()
    expect(el.querySelectorAll('canvas')).toHaveLength(0)
    expect(seen.running).toBe(false)
  })

  it('starts nothing when stopped while the module loads', async () => {
    const module = fakeModule()
    const { load, finish } = gatedLoad(module)
    const { runner, seen } = newRunner()
    const el = mountPoint()
    const run = runner.run(load, el)
    expect(seen.running).toBe(true)
    runner.stop()
    await finish()
    await run
    expect(el.childElementCount).toBe(0)
    expect(seen.running).toBe(false)
  })

  it('runs one game at a time across runners', async () => {
    const module = fakeModule()
    const a = newRunner()
    const b = newRunner()
    const elA = mountPoint()
    const elB = mountPoint()
    await a.runner.run(async () => module, elA)
    expect(elA.childElementCount).toBe(1)
    await b.runner.run(async () => module, elB)
    expect(elA.childElementCount).toBe(0)
    expect(a.seen.running).toBe(false)
    expect(elB.childElementCount).toBe(1)
    b.runner.stop()
  })

  it('also stops another runner’s game that is still loading', async () => {
    const module = fakeModule()
    const { load, finish } = gatedLoad(module)
    const a = newRunner()
    const b = newRunner()
    const elA = mountPoint()
    const pending = a.runner.run(load, elA)
    await b.runner.run(async () => module, mountPoint())
    await finish()
    await pending
    expect(elA.childElementCount).toBe(0)
    b.runner.stop()
  })

  it('describes the canvas by the controls even when the module ignores describedBy', async () => {
    const module = fakeModule()
    const { runner } = newRunner()
    const el = mountPoint()
    await runner.run(async () => module, el, 'controls-1')
    expect(module.calls[0]?.describedBy).toBe('controls-1')
    expect(el.querySelector('canvas')?.getAttribute('aria-describedby')).toBe('controls-1')
    runner.stop()
  })

  it('passes the game’s status messages on, and says when a module fails to load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { runner, seen } = newRunner()
    const el = mountPoint()
    await runner.run(
      async () => ({
        start: (target: HTMLElement, options: StartOptions) => {
          options.onStatus?.('X to play.')
          return fakeModule().start(target, options)
        },
      }),
      el,
    )
    expect(seen).toEqual({ running: true, status: 'X to play.', failed: false })
    await runner.run(() => Promise.reject(new Error('offline')), el)
    expect(seen.status).toBe('This example did not load.')
    expect(seen.failed).toBe(true)
    runner.stop()
  })
})
