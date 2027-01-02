// `Camera` from the kernel, stepped by a game with a loop of its own: no `Game`, no `Entity`.
import { describe, expect, it } from 'vitest'
import { Camera, Vec3 } from '../src/kernel'

/** One tick as a game with its own loop runs it: the camera's two methods around the rules. */
function tick(camera: Camera, rules: () => void): void {
  camera.savePrev()
  rules()
  camera.update()
}

describe('Camera with no Game', () => {
  it('draws between the last two ticks, and at rest once a tick passes without a move', () => {
    const camera = new Camera()
    tick(camera, () => camera.pos.set(10, 0))
    expect(camera.view(0).x).toBe(0)
    expect(camera.view(0.5).x).toBe(5)
    expect(camera.view(1).x).toBe(10)
    tick(camera, () => {})
    expect(camera.view(0.25).x).toBe(10)
  })

  it('follows anything that has a position, and stops when it is removed', () => {
    const thing = { removed: false, x: 0, worldPos: (out: Vec3) => out.set(thing.x, 0, 0) }
    const camera = new Camera().follow(thing)
    tick(camera, () => (thing.x = 8))
    expect(camera.pos.x).toBe(8)
    expect(camera.view(0.5).x).toBe(4)
    thing.removed = true
    tick(camera, () => (thing.x = 100))
    expect(camera.pos.x).toBe(8)
  })

  it('without savePrev, draws from wherever it was last saved', () => {
    const camera = new Camera()
    camera.pos.set(10, 0)
    camera.update()
    camera.pos.set(20, 0)
    camera.update()
    // Never saved, so the earlier position is still the origin: the doc comment's warning.
    expect(camera.view(0.5).x).toBe(10)
  })
})
