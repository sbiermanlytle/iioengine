// @vitest-environment happy-dom
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import {
  Assets,
  CanvasRenderer,
  Game,
  Input,
  line,
  poly,
  sideScroller,
  topDown,
  type AssetOf,
  type ImageSprite,
  type Shape,
  type Sound,
} from '../src'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

/** A 2D context whose every method does nothing, since happy-dom does not draw. */
function stubCanvasContext(): void {
  const ctx = new Proxy({}, { get: (_, key) => (key === 'canvas' ? undefined : () => {}), set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as CanvasRenderingContext2D)
}

function newInput(): { input: Input; el: HTMLElement } {
  const el = document.createElement('div')
  document.body.appendChild(el)
  return { input: new Input(el, () => {}), el }
}

const key = (type: 'keydown' | 'keyup', code: string, k: string) => new KeyboardEvent(type, { code, key: k })
/**
 * A primary mouse event. As in browsers, `button` is -1 on a move that changes no button and 0
 * otherwise; `buttons` is the left button held for a down, and none otherwise.
 */
const pointer = (type: string, init: PointerEventInit = {}) =>
  new PointerEvent(type, {
    isPrimary: true,
    button: type === 'pointermove' ? -1 : 0,
    buttons: type === 'pointerdown' ? 1 : 0,
    pointerId: 1,
    ...init,
  })

describe('Input with no Game', () => {
  // A game with a loop of its own steps the input itself, as the class's doc comment says.
  function tick(input: Input, rules: () => void): void {
    input.update()
    rules()
    input.endStep()
  }

  it('runs press handlers and reads a press as new for one tick only', () => {
    const { input, el } = newInput()
    input.map({ jump: ['space'] })
    let jumps = 0
    input.on('press', 'jump', () => jumps++)
    const seen: boolean[] = []

    el.dispatchEvent(key('keydown', 'Space', ' '))
    tick(input, () => seen.push(input.wasPressed('jump')))
    tick(input, () => seen.push(input.wasPressed('jump')))
    expect(jumps).toBe(1)
    expect(seen).toEqual([true, false])
    expect(input.isDown('jump')).toBe(true)

    el.dispatchEvent(key('keyup', 'Space', ' '))
    tick(input, () => seen.push(input.wasReleased('jump')))
    tick(input, () => seen.push(input.wasReleased('jump')))
    expect(seen).toEqual([true, false, true, false])
    input.destroy()
  })

  it('gives a press to the first of several ticks run in one frame, and to no later one', () => {
    const { input, el } = newInput()
    el.dispatchEvent(key('keydown', 'KeyA', 'a'))
    const seen: boolean[] = []
    for (let i = 0; i < 3; i++) tick(input, () => seen.push(input.wasPressed('a')))
    expect(seen).toEqual([true, false, false])
    input.destroy()
  })

  it('leaves the element as it found it when destroyed', () => {
    const plain = document.createElement('div')
    const styled = document.createElement('div')
    styled.setAttribute('style', 'color: red; touch-action: pan-y;')
    for (const el of [plain, styled]) {
      const input = new Input(el, () => {})
      expect(el.style.touchAction).toBe('none')
      input.destroy()
      input.destroy()
    }
    expect(plain.hasAttribute('style')).toBe(false)
    expect([styled.style.touchAction, styled.style.color]).toEqual(['pan-y', 'red'])
  })

  it('keeps the styles the page set while the input was in use', () => {
    const el = document.createElement('div')
    const input = new Input(el, () => {})
    el.style.touchAction = 'pan-x'
    el.style.color = 'red'
    input.destroy()
    expect([el.style.touchAction, el.style.color]).toEqual(['pan-x', 'red'])
  })

  it('places the pointer in the world with the function it was given', () => {
    const el = document.createElement('div')
    document.body.appendChild(el)
    const input = new Input(el, (screen, out) => out.set(screen.x / 10, screen.y / 10, 0))
    el.dispatchEvent(pointer('pointermove', { clientX: 50, clientY: 20 }))
    tick(input, () => {})
    expect([input.pointer.world.x, input.pointer.world.y]).toEqual([5, 2])
    input.destroy()
  })
})

describe('Game', () => {
  it('returns a canvas it was given to the attributes and styles it had', () => {
    stubCanvasContext()
    const canvas = document.createElement('canvas')
    canvas.setAttribute('style', 'border: 1px solid red')
    canvas.width = 300
    document.body.appendChild(canvas)
    const before = { style: canvas.getAttribute('style'), width: canvas.getAttribute('width') }

    const game = new Game(canvas, { projection: topDown(), paused: true })
    expect(canvas.getAttribute('role')).toBe('application')
    expect(canvas.style.touchAction).toBe('none')
    game.destroy()

    expect(canvas.getAttribute('style')).toBe(before.style)
    expect(canvas.getAttribute('width')).toBe(before.width)
    expect(canvas.hasAttribute('height')).toBe(false)
    expect(canvas.hasAttribute('role')).toBe(false)
    expect(canvas.hasAttribute('aria-label')).toBe(false)
    expect(canvas.hasAttribute('tabindex')).toBe(false)
    expect(canvas.isConnected).toBe(true)
  })

  it('says whether it has been destroyed', () => {
    stubCanvasContext()
    const el = document.createElement('div')
    document.body.appendChild(el)
    const game = new Game(el, { projection: topDown(), paused: true })
    expect(game.destroyed).toBe(false)
    game.destroy()
    expect(game.destroyed).toBe(true)
    game.resume()
    expect(game.paused).toBe(true)
  })

  it('tells resize listeners the new size when the canvas changes size', () => {
    stubCanvasContext()
    let observed: (() => void) | null = null
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(fn: () => void) {
          observed = fn
        }
        observe() {}
        disconnect() {}
      },
    )
    const canvas = document.createElement('canvas')
    document.body.appendChild(canvas)
    let size = { width: 300, height: 200 }
    vi.spyOn(canvas, 'getBoundingClientRect').mockImplementation(() => ({ ...size }) as DOMRect)
    const game = new Game(canvas, { projection: topDown(), paused: true })
    const sizes: number[][] = []
    game.onResize((w, h) => sizes.push([w, h]))
    size = { width: 640, height: 480 }
    observed!()
    observed!()
    game.destroy()
    expect(sizes).toEqual([[640, 480]])
  })

  it('reads poly and line points y-up in a y-up view, and as given otherwise', () => {
    stubCanvasContext()
    const drawn: Shape[] = []
    vi.spyOn(CanvasRenderer.prototype, 'drawShape').mockImplementation((shape) => void drawn.push(shape))
    const peak = poly([[0, 0], [1, 2], [2, 0]], 'red')
    const slope = line([0, 0], [1, 1])
    for (const projection of [sideScroller(), topDown()]) {
      const game = new Game(document.body, { projection, paused: true })
      game.add({ sprite: peak })
      game.add({ sprite: slope })
      game.add({ sprite: peak, fixed: true })
      game.render()
      game.destroy()
    }
    expect(drawn.map((s) => (s.kind === 'poly' ? s.points : s.kind === 'line' ? [s.from, s.to] : null))).toEqual([
      [[0, -0], [1, -2], [2, -0]],
      [[0, -0], [1, -1]],
      [[0, 0], [1, 2], [2, 0]],
      [[0, 0], [1, 2], [2, 0]],
      [[0, 0], [1, 1]],
      [[0, 0], [1, 2], [2, 0]],
    ])
  })

  it('turns a positive rotation counter-clockwise on screen in a y-up view', () => {
    stubCanvasContext()
    const rotations: number[] = []
    vi.spyOn(CanvasRenderer.prototype, 'drawShape').mockImplementation((_shape, p) => void rotations.push(p.rotation))
    for (const projection of [sideScroller(), topDown()]) {
      const game = new Game(document.body, { projection, paused: true })
      game.add({ sprite: poly([[0, 0], [1, 0], [0, 1]], 'red'), rotation: 1 })
      game.add({ sprite: poly([[0, 0], [1, 0], [0, 1]], 'red'), rotation: 1, fixed: true })
      game.render()
      game.destroy()
    }
    // Canvas rotates clockwise for a positive angle, so y-up world entities get the opposite one.
    expect(rotations).toEqual([-1, 1, 1, 1])
  })

  it('tells destroy listeners once, before tearing down', () => {
    stubCanvasContext()
    const game = new Game(document.body, { projection: topDown(), paused: true })
    const seen: boolean[] = []
    game.onDestroy(() => seen.push(game.canvas.isConnected))
    const stopped = game.onDestroy(() => seen.push(false))
    stopped()
    game.destroy()
    game.destroy()
    expect(seen).toEqual([true])
  })

  it('still tears down when a destroy listener throws, then rethrows its error', () => {
    stubCanvasContext()
    const game = new Game(document.body, { projection: topDown(), paused: true })
    const ran: string[] = []
    game.onDestroy(() => {
      throw new Error('hook failed')
    })
    game.onDestroy(() => ran.push('second'))
    expect(() => game.destroy()).toThrow('hook failed')
    expect(ran).toEqual(['second'])
    expect(game.canvas.isConnected).toBe(false)
  })

  it('removes a canvas it created', () => {
    stubCanvasContext()
    const box = document.createElement('div')
    document.body.appendChild(box)
    const game = new Game(box, { projection: topDown(), paused: true })
    expect(box.querySelector('canvas')).not.toBeNull()
    game.destroy()
    expect(box.querySelector('canvas')).toBeNull()
  })
})

describe('Input', () => {
  it('keeps a name down while another key with that name is held', () => {
    const { input, el } = newInput()
    el.dispatchEvent(key('keydown', 'ShiftLeft', 'Shift'))
    el.dispatchEvent(key('keydown', 'ShiftRight', 'Shift'))
    el.dispatchEvent(key('keyup', 'ShiftLeft', 'Shift'))
    expect(input.isDown('shift')).toBe(true)
    el.dispatchEvent(key('keyup', 'ShiftRight', 'Shift'))
    expect(input.isDown('shift')).toBe(false)
    expect(input.wasReleased('shift')).toBe(true)
  })

  it('lets go of the pointer when the window loses focus', () => {
    const { input, el } = newInput()
    el.dispatchEvent(pointer('pointerdown'))
    expect(input.pointer.down).toBe(true)
    window.dispatchEvent(new Event('blur'))
    expect(input.isDown('pointer')).toBe(false)
    expect(input.pointer.down).toBe(false)
  })

  it('stays released after a blur until the button is pressed again', () => {
    const { input, el } = newInput()
    el.dispatchEvent(pointer('pointerdown'))
    window.dispatchEvent(new Event('blur'))
    // The same button, still held, moving after focus returns.
    el.dispatchEvent(pointer('pointermove', { buttons: 1 }))
    expect([input.isDown('pointer'), input.pointer.down]).toEqual([false, false])
    el.dispatchEvent(pointer('pointerup', { buttons: 0 }))
    el.dispatchEvent(pointer('pointerdown'))
    expect([input.isDown('pointer'), input.pointer.down]).toEqual([true, true])
  })

  it('presses for a new left click chorded onto a right button held through a blur', () => {
    const { input, el } = newInput()
    el.dispatchEvent(pointer('pointerdown', { button: 2, buttons: 2 }))
    window.dispatchEvent(new Event('blur'))
    el.dispatchEvent(pointer('pointermove', { button: 0, buttons: 3 }))
    expect([input.isDown('pointer'), input.pointer.down]).toEqual([true, true])
  })

  it('does not press when a left button held through a blur moves with the right one changing', () => {
    const { input, el } = newInput()
    el.dispatchEvent(pointer('pointerdown'))
    window.dispatchEvent(new Event('blur'))
    el.dispatchEvent(pointer('pointermove', { button: 2, buttons: 3 }))
    el.dispatchEvent(pointer('pointermove', { button: 2, buttons: 1 }))
    expect(input.pointer.down).toBe(false)
  })

  it('only presses the pointer for the primary button', () => {
    const { input, el } = newInput()
    el.dispatchEvent(pointer('pointerdown', { button: 2, buttons: 2 }))
    el.dispatchEvent(pointer('pointerup', { button: 2, buttons: 0 }))
    el.dispatchEvent(pointer('pointerdown', { isPrimary: false, pointerId: 2 }))
    expect(input.isDown('pointer')).toBe(false)
    expect(input.pointer.down).toBe(false)

    el.dispatchEvent(pointer('pointerdown'))
    expect(input.pointer.down).toBe(true)
    el.dispatchEvent(pointer('pointerup'))
    expect(input.isDown('pointer')).toBe(false)
  })

  // Browsers report a second mouse button pressed or released while another is held as pointermove.
  it('releases the pointer when the left button lifts while the right is held', () => {
    const { input, el } = newInput()
    el.dispatchEvent(pointer('pointerdown', { button: 0, buttons: 1 }))
    el.dispatchEvent(pointer('pointermove', { button: 2, buttons: 3 }))
    expect([input.isDown('pointer'), input.pointer.down]).toEqual([true, true])
    el.dispatchEvent(pointer('pointermove', { button: 0, buttons: 2 }))
    expect([input.isDown('pointer'), input.pointer.down]).toEqual([false, false])
    el.dispatchEvent(pointer('pointerup', { button: 2, buttons: 0 }))
    expect([input.isDown('pointer'), input.pointer.down]).toEqual([false, false])
  })

  // Mouse, pen and touch each have their own primary pointer (W3C Pointer Events, "primary pointer").
  it('keeps a touch press down while an idle mouse moves', () => {
    const { input, el } = newInput()
    const touch = { pointerId: 7, pointerType: 'touch' }
    el.dispatchEvent(pointer('pointerdown', { ...touch, clientX: 10, clientY: 10 }))
    el.dispatchEvent(pointer('pointermove', { pointerType: 'mouse', buttons: 0, clientX: 90, clientY: 90 }))
    expect([input.isDown('pointer'), input.pointer.down]).toEqual([true, true])
    expect([input.pointer.x, input.pointer.y]).toEqual([10, 10])
    el.dispatchEvent(pointer('pointerup', { ...touch, buttons: 0 }))
    expect([input.isDown('pointer'), input.pointer.down]).toEqual([false, false])
  })

  it('keeps a touch press down when a pen is cancelled, and ends it when the touch is', () => {
    const { input, el } = newInput()
    const touch = { pointerId: 7, pointerType: 'touch' }
    el.dispatchEvent(pointer('pointerdown', touch))
    el.dispatchEvent(pointer('pointercancel', { pointerId: 9, pointerType: 'pen', buttons: 0 }))
    expect([input.isDown('pointer'), input.pointer.down]).toEqual([true, true])
    el.dispatchEvent(pointer('pointercancel', { ...touch, buttons: 0 }))
    expect([input.isDown('pointer'), input.pointer.down]).toEqual([false, false])
    // A new press from another pointer works once the first has ended.
    el.dispatchEvent(pointer('pointerdown', { pointerType: 'mouse' }))
    expect(input.pointer.down).toBe(true)
  })

  it('keeps the pointer down when the right button lifts while the left is held', () => {
    const { input, el } = newInput()
    el.dispatchEvent(pointer('pointerdown', { button: 2, buttons: 2 }))
    el.dispatchEvent(pointer('pointermove', { button: 0, buttons: 3 }))
    expect(input.pointer.down).toBe(true)
    el.dispatchEvent(pointer('pointermove', { button: 2, buttons: 1 }))
    expect(input.pointer.down).toBe(true)
    el.dispatchEvent(pointer('pointerup', { button: 0, buttons: 0 }))
    expect([input.isDown('pointer'), input.pointer.down]).toEqual([false, false])
  })
})

describe('Assets', () => {
  it('does not open an audio context for a sound that finishes loading after destroy', async () => {
    let created = 0
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'running'
        constructor() {
          created++
        }
        close() {
          return Promise.resolve()
        }
        decodeAudioData() {
          return Promise.resolve({})
        }
      },
    )
    let respond!: (r: Response) => void
    vi.stubGlobal('fetch', () => new Promise<Response>((r) => (respond = r)))

    const assets = new Assets()
    const loading = assets.load({ jump: 'jump.ogg' })
    await Promise.resolve()
    assets.destroy()
    respond(new Response(new ArrayBuffer(4)))

    await expect(loading).rejects.toThrow(/destroyed/)
    expect(created).toBe(0)
  })

  it('types audio paths as sounds in any case and with a query', () => {
    expectTypeOf<AssetOf<'jump.ogg'>>().toEqualTypeOf<Sound>()
    expectTypeOf<AssetOf<'JUMP.OGG'>>().toEqualTypeOf<Sound>()
    expectTypeOf<AssetOf<'jump.ogg?v=1'>>().toEqualTypeOf<Sound>()
    expectTypeOf<AssetOf<'hero.png'>>().toEqualTypeOf<ImageSprite>()
    expectTypeOf<AssetOf<'hero.png?v=1'>>().toEqualTypeOf<ImageSprite>()
  })
})

describe('Input mouse buttons', () => {
  it('presses and releases the right and middle buttons by name', () => {
    const { input, el } = newInput()
    el.dispatchEvent(pointer('pointerdown', { button: 2, buttons: 2 }))
    expect(input.wasPressed('pointer:right')).toBe(true)
    expect(input.isDown('pointer')).toBe(false)
    // The middle button chorded onto the held right one.
    el.dispatchEvent(pointer('pointermove', { button: 1, buttons: 6 }))
    expect(input.isDown('pointer:middle')).toBe(true)
    el.dispatchEvent(pointer('pointerup', { button: 2, buttons: 4 }))
    expect(input.wasReleased('pointer:right')).toBe(true)
    expect(input.isDown('pointer:middle')).toBe(true)
    window.dispatchEvent(new Event('blur'))
    expect(input.isDown('pointer:middle')).toBe(false)
    input.destroy()
  })

  it('does not press a right button held through a blur when the mouse moves', () => {
    const { input, el } = newInput()
    el.dispatchEvent(pointer('pointerdown', { button: 2, buttons: 2 }))
    window.dispatchEvent(new Event('blur'))
    input.endStep()
    el.dispatchEvent(pointer('pointermove', { buttons: 2 }))
    expect(input.isDown('pointer:right')).toBe(false)
    input.destroy()
  })

  it('releases a right or middle button when its pointer is cancelled', () => {
    const { input, el } = newInput()
    el.dispatchEvent(pointer('pointerdown', { button: 2, buttons: 2 }))
    el.dispatchEvent(pointer('pointermove', { button: 1, buttons: 6 }))
    el.dispatchEvent(pointer('pointercancel', { button: -1, buttons: 0 }))
    expect(input.isDown('pointer:right')).toBe(false)
    expect(input.isDown('pointer:middle')).toBe(false)
    expect(input.wasReleased('pointer:right')).toBe(true)
    // Another pointer's cancel leaves a held right button alone.
    el.dispatchEvent(pointer('pointerdown', { button: 2, buttons: 2 }))
    el.dispatchEvent(pointer('pointercancel', { pointerId: 7, buttons: 0 }))
    expect(input.isDown('pointer:right')).toBe(true)
    input.destroy()
  })

  it('runs press handlers in the order the keys went down within one update', () => {
    const { input, el } = newInput()
    input.map({ up: ['arrowup', 'w'], left: ['arrowleft', 'a'] })
    const order: string[] = []
    input.on('press', 'up', () => order.push('up'))
    input.on('press', 'left', () => order.push('left'))
    input.on('press', 'arrowleft', () => order.push('arrowleft'))
    el.dispatchEvent(key('keydown', 'ArrowLeft', 'ArrowLeft'))
    el.dispatchEvent(key('keydown', 'KeyW', 'w'))
    el.dispatchEvent(key('keydown', 'ArrowUp', 'ArrowUp'))
    input.update()
    expect(order).toEqual(['left', 'arrowleft', 'up'])
    input.destroy()
  })

  it('runs press handlers once per press, even when one key is tapped twice in an update', () => {
    const { input, el } = newInput()
    input.map({ up: ['arrowup', 'w'], left: ['arrowleft'] })
    const order: string[] = []
    input.on('press', 'up', () => order.push('up'))
    input.on('press', 'left', () => order.push('left'))
    input.on('release', 'up', () => order.push('up released'))
    for (const [code, k] of [['ArrowUp', 'ArrowUp'], ['ArrowLeft', 'ArrowLeft'], ['ArrowUp', 'ArrowUp']]) {
      el.dispatchEvent(key('keydown', code!, k!))
      el.dispatchEvent(key('keyup', code!, k!))
    }
    input.update()
    expect(order).toEqual(['up', 'up released', 'left', 'up', 'up released'])
    input.destroy()
  })

  it('presses a name once when two of its keys go down, and releases it when the last comes up', () => {
    const { input, el } = newInput()
    input.map({ up: ['arrowup', 'w'] })
    const order: string[] = []
    input.on('press', 'up', () => order.push('press'))
    input.on('release', 'up', () => order.push('release'))
    el.dispatchEvent(key('keydown', 'ArrowUp', 'ArrowUp'))
    el.dispatchEvent(key('keydown', 'KeyW', 'w'))
    input.update()
    el.dispatchEvent(key('keyup', 'ArrowUp', 'ArrowUp'))
    input.update()
    expect(order).toEqual(['press'])
    el.dispatchEvent(key('keyup', 'KeyW', 'w'))
    input.update()
    expect(order).toEqual(['press', 'release'])
    input.destroy()
  })

  it('keeps the context menu until right clicks are used', () => {
    const { input, el } = newInput()
    const menu = () => {
      const e = new MouseEvent('contextmenu', { cancelable: true })
      el.dispatchEvent(e)
      return e.defaultPrevented
    }
    expect(menu()).toBe(false)
    input.map({ flag: ['pointer:right'] })
    expect(menu()).toBe(true)
    input.destroy()
  })
})
