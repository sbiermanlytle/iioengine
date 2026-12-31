// The four entry points: what each exports, and that they share one copy of everything.
import { describe, expect, it } from 'vitest'
import * as iio from 'iioengine'
import * as browser from 'iioengine/browser'
import * as harness from 'iioengine/harness'
import * as kernel from 'iioengine/kernel'

describe('the entry points', () => {
  it('iioengine/kernel exports the modules that need no page', () => {
    expect(Object.keys(kernel).sort()).toEqual(
      [
        'Camera', 'Clock', 'Color', 'MAX_SCALE', 'MIN_SCALE', 'SpatialHash', 'Vec2', 'Vec3', 'boundsOf', 'clamp', 'containsPoint', 'css', 'easeIn', 'easeInOut', 'easeOut', 'isometric', 'lerp', 'linear', 'overlap', 'resolveCollider', 'road', 'sideScroller', 'threeQuarter', 'topDown',
        'smoothstep', 'seededRandom', 'nextRandom', 'makeRng', 'randomInt', 'makeNoise', 'fbm', 'hashState',
        'HEX_DIRECTIONS', 'hexHalfHeight', 'hexCenterX', 'hexCenterY', 'hexCorners', 'hexNeighbor', 'hexDistance', 'hexAt', 'offsetToAxial', 'axialToOffset',
      ].sort(),
    )
  })

  it('iioengine/browser exports sprites, the renderer, input, assets and the loop', () => {
    for (const name of ['Loop', 'Input', 'Assets', 'Sound', 'CanvasRenderer', 'rect', 'image', 'sheet', 'text', 'keyName', 'linearGradient'] as const) {
      expect(browser[name], name).toBeTypeOf('function')
    }
    expect(Object.keys(browser).filter((name) => name in kernel)).toEqual([])
  })

  it('iioengine exports everything in both, as the same objects', () => {
    const all: Record<string, unknown> = iio
    for (const [name, value] of [...Object.entries(kernel), ...Object.entries(browser)]) expect(all[name], name).toBe(value)
    for (const name of ['Game', 'Scene', 'Entity', 'start', 'CollisionSystem', 'tilemap', 'roadSurface', 'velocity', 'version']) {
      expect(all[name], name).toBeDefined()
      expect(name in kernel || name in browser, name).toBe(false)
    }
  })

  it('iioengine/harness is apart from iioengine, sharing only the state hash with the kernel', () => {
    const all: Record<string, unknown> = iio
    expect(Object.keys(harness).sort()).toEqual(
      ['Perf', 'checkDeterminism', 'createPerfOverlay', 'frameFingerprint', 'hashState', 'perfAblate', 'perfGate', 'perfLive', 'perfRun', 'pixelHash', 'replay', 'runHeadless'].sort(),
    )
    expect(harness.hashState).toBe(kernel.hashState)
    for (const name of Object.keys(harness)) if (name !== 'hashState') expect(all[name], name).toBeUndefined()
  })

  it('the kernel does its work with no page', () => {
    const clock = new kernel.Clock({ step: 0.1 })
    clock.frame(0)
    clock.frame(100)
    expect(clock.owed()).toBe(true)
    const camera = new kernel.Camera()
    camera.follow({ removed: false, worldPos: (out) => out.set(4, 5, 0) })
    camera.update()
    expect([camera.pos.x, camera.pos.y]).toEqual([4, 5])
  })
})
