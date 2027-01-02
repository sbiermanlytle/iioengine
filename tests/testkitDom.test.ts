// @vitest-environment happy-dom
// The parts of `iioengine/testkit` that need a page: the overlay and the frame fingerprint.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPerfOverlay, frameFingerprint, Perf, pixelHash } from 'iioengine/testkit'

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('createPerfOverlay', () => {
  it('is hidden and leaves timing off until toggled', () => {
    const perf = new Perf({ spans: ['sim', 'draw'] })
    const overlay = createPerfOverlay(perf)
    const box = document.body.querySelector('pre')
    expect(box?.hidden).toBe(true)
    expect(box?.getAttribute('aria-hidden')).toBe('true')
    expect(overlay.visible).toBe(false)
    expect(perf.enabled).toBe(false)
  })

  it('shows the figures and each span while on, and stops timing when hidden', () => {
    vi.useFakeTimers()
    const perf = new Perf({ spans: ['sim', 'draw'], now: () => 0 })
    const host = document.createElement('div')
    document.body.append(host)
    const overlay = createPerfOverlay(perf, { parent: host, refreshMs: 100 })
    overlay.toggle()
    const box = host.querySelector('pre')
    expect(overlay.visible).toBe(true)
    expect(perf.enabled).toBe(true)
    expect(box?.textContent).toBe('measuring…')
    perf.begin()
    perf.lap(0)
    perf.lap(1)
    perf.end()
    vi.advanceTimersByTime(100)
    expect(box?.textContent).toContain('fps shown')
    expect(box?.textContent).toContain('draw 0.0 ms  (median 0.0, p95 0.0, worst 0.0)')
    expect(box?.textContent).toContain('  sim        0.0')
    overlay.hide()
    expect(overlay.visible).toBe(false)
    expect(perf.enabled).toBe(false)
    overlay.hide()
    expect(perf.enabled).toBe(false)
  })

  it('takes its element off the page when destroyed', () => {
    const perf = new Perf({ spans: ['sim'] })
    const overlay = createPerfOverlay(perf)
    overlay.toggle()
    overlay.destroy()
    expect(document.body.querySelector('pre')).toBe(null)
    expect(perf.enabled).toBe(false)
  })

  it('does not start again once destroyed', () => {
    vi.useFakeTimers()
    const perf = new Perf({ spans: ['sim'] })
    const overlay = createPerfOverlay(perf)
    overlay.destroy()
    overlay.toggle()
    expect(overlay.visible).toBe(false)
    expect(perf.enabled).toBe(false)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('frameFingerprint', () => {
  /** A canvas whose 2D context gives back `pixels`, since happy-dom draws nothing. */
  function canvasOf(pixels: number[] | null): HTMLCanvasElement {
    const canvas = document.createElement('canvas')
    canvas.width = 2
    canvas.height = 1
    canvas.getContext = (() => (pixels ? { getImageData: () => ({ data: new Uint8ClampedArray(pixels) }) } : null)) as unknown as HTMLCanvasElement['getContext']
    return canvas
  }

  it('names the size and hashes the pixels', () => {
    const pixels = [255, 0, 0, 255, 0, 0, 255, 255]
    expect(frameFingerprint(canvasOf(pixels))).toBe(`2x1:${pixelHash(pixels)}`)
    expect(frameFingerprint(canvasOf(pixels))).not.toBe(frameFingerprint(canvasOf([255, 0, 0, 255, 0, 0, 254, 255])))
  })

  it('refuses a canvas with no 2D context', () => {
    expect(() => frameFingerprint(canvasOf(null))).toThrow('no 2D context')
  })
})
