// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CanvasRenderer,
  Game,
  circle,
  ellipse,
  image,
  isometric,
  line,
  linearGradient,
  poly,
  radialGradient,
  rect,
  sheet,
  sideScroller,
  text,
  topDown,
  type ClipRegion,
  type DrawParams,
  type Frame,
  type ImageStyle,
  type LinearGradient,
  type Shape,
  type ShapeStyle,
  type XY,
} from '../src'

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

type Call = [string, ...unknown[]]

/** A 2D context that records every method call and property set, in order. */
function recorder() {
  const calls: Call[] = []
  const gradient = (kind: string, args: unknown[]) => {
    const stops: [number, string][] = []
    const g = { kind, args, stops, addColorStop: (o: number, c: string) => void stops.push([o, c]) }
    return g
  }
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (_, key: string) => {
      if (key === 'createLinearGradient' || key === 'createRadialGradient') {
        return (...args: unknown[]) => {
          const g = gradient(key === 'createLinearGradient' ? 'linear' : 'radial', args)
          calls.push([key, ...args])
          return g
        }
      }
      return (...args: unknown[]) => void calls.push([key, ...args])
    },
    set: (_, key: string, value) => {
      calls.push([`${key}=`, value])
      return true
    },
  })
  const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement
  const renderer = new CanvasRenderer(canvas)
  const find = (name: string) => calls.filter((c) => c[0] === name)
  const value = (prop: string) => find(`${prop}=`).map((c) => c[1])
  return { renderer, calls, find, value }
}

const params = (over: Partial<DrawParams> = {}): DrawParams => ({
  x: 100,
  y: 100,
  scale: 10,
  rotation: 0,
  alpha: 1,
  anchor: [0.5, 0.5],
  ...over,
})

/** Where on a linear canvas gradient the point (x, y) falls: 0 at its start, 1 at its end. */
function gradientT(args: unknown[], x: number, y: number): number {
  const [x0, y0, x1, y1] = args as number[]
  const dx = x1! - x0!
  const dy = y1! - y0!
  return ((x - x0!) * dx + (y - y0!) * dy) / (dx * dx + dy * dy)
}

describe('gradients', () => {
  it('spreads plain colours evenly and keeps explicit stops', () => {
    expect(linearGradient([0, 0], [1, 0], ['red', 'lime', 'blue']).stops).toEqual([
      [0, 'red'],
      [0.5, 'lime'],
      [1, 'blue'],
    ])
    expect(radialGradient([0, 0], 2, [[0.2, 'red'], [0.9, 'blue']])).toMatchObject({
      center: [0, 0],
      radius: 2,
      inner: [0, 0],
      innerRadius: 0,
      stops: [[0.2, 'red'], [0.9, 'blue']],
    })
    expect(() => linearGradient([0, 0], [1, 0], [])).toThrow()
  })

  it('places a linear fill in the shape units of a rectangle, from its centre', () => {
    const { renderer, find } = recorder()
    const fill = linearGradient([-1, 0], [1, 0], ['black', 'white'])
    renderer.drawShape(rect([2, 2], fill), params({ anchor: [0, 0] }))
    // A 20 px square from (0, 0) relative to the entity, so its centre is at (10, 10).
    expect(find('createLinearGradient')).toEqual([['createLinearGradient', 0, 10, 20, 10]])
    expect(find('fill')).toHaveLength(1)
  })

  it('clamps stop offsets to 0–1', () => {
    const { renderer, value } = recorder()
    renderer.drawShape(rect(1, linearGradient([0, 0], [1, 0], [[-0.5, 'red'], [2, 'blue']])), params())
    expect(value('fillStyle')[0]).toMatchObject({ stops: [[0, 'red'], [1, 'blue']] })
  })

  it('places a radial fill at a circle centre and scales its radius', () => {
    const { renderer, find } = recorder()
    renderer.drawShape(circle(1, radialGradient([0, 0], 1, ['white', 'black'])), params())
    expect(find('createRadialGradient')).toEqual([['createRadialGradient', 0, 0, 0, 0, 0, 10]])
  })

  it('uses a gradient for outlines and text too', () => {
    const { renderer, find, value } = recorder()
    const g = linearGradient([0, 0], [1, 0], ['red', 'blue'])
    renderer.drawShape(line([0, 0], [1, 0], g), params({ anchor: [0, 0] }))
    renderer.drawShape(text('hi', { color: g }), params())
    expect(find('createLinearGradient')).toEqual([
      ['createLinearGradient', 0, 0, 10, 0],
      ['createLinearGradient', 0, 0, 10, 0],
    ])
    expect(value('strokeStyle')[0]).toMatchObject({ kind: 'linear' })
    expect(value('fillStyle')[0]).toMatchObject({ kind: 'linear' })
  })

  it('keeps a linear gradient exact on a flat shape stretched by the projection', () => {
    const { renderer, find } = recorder()
    const pts: XY[] = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 1 },
    ]
    // Shape units to screen: x stretched by 2, then moved to (5, 5).
    renderer.drawPath(pts, true, { color: linearGradient([0, 0], [1, 1], ['red', 'blue']) }, 1, affine([2, 0, 0, 1, 5, 5]))
    const args = find('createLinearGradient')[0]!.slice(1)
    // Local (1, 1) is at the end; local (1, -1) is on the start line (perpendicular in shape units).
    expect(gradientT(args, 2 + 5, 1 + 5)).toBeCloseTo(1)
    expect(gradientT(args, 2 + 5, -1 + 5)).toBeCloseTo(0)
    expect(gradientT(args, 5, 5)).toBeCloseTo(0)
  })

  it('puts a linear gradient\'s ends where a perspective projection puts them', () => {
    const { renderer, find } = recorder()
    // Farther points (larger y) shrink towards the horizon, as in the road view.
    const perspective = (x: number, y: number): XY => ({ x: 200 + (x * 100) / (1 + y), y: 300 - (y * 100) / (1 + y) })
    const g = linearGradient([-1, 1], [1, 4], ['red', 'blue'])
    renderer.drawPath([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }], true, { color: g, outline: g }, 1, perspective)
    for (const call of find('createLinearGradient')) {
      const start = perspective(-1, 1)
      const end = perspective(1, 4)
      expect(gradientT(call.slice(1), start.x, start.y)).toBeCloseTo(0, 9)
      expect(gradientT(call.slice(1), end.x, end.y)).toBeCloseTo(1, 9)
    }
    expect(find('createLinearGradient')).toHaveLength(2)
  })

  it('puts a radial gradient\'s centre and rim where a perspective projection puts them', () => {
    const { renderer, find } = recorder()
    const perspective = (x: number, y: number): XY => ({ x: 200 + (x * 100) / (1 + y), y: 300 - (y * 100) / (1 + y) })
    renderer.drawPath([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }], true, { outline: radialGradient([0, 2], 1, ['red', 'blue']) }, 1, perspective)
    const [, cx, cy] = find('createRadialGradient')[0] as number[]
    const centre = perspective(0, 2)
    expect(cx).toBeCloseTo(centre.x, 9)
    expect(cy).toBeCloseTo(centre.y, 9)
  })

  it('fills a radial gradient on a squashed flat shape under the shape transform', () => {
    const { renderer, calls } = recorder()
    const local = [2, 1, -2, 1, 50, 60] as const
    renderer.drawPath([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }], true, { color: radialGradient([0, 0], 1, ['red', 'blue']) }, 1, affine(local))
    const names = calls.map((c) => c[0])
    const t = names.indexOf('transform')
    expect(calls[t]).toEqual(['transform', ...local])
    expect(names.indexOf('createRadialGradient')).toBeGreaterThan(t)
    expect(names.lastIndexOf('fill')).toBeGreaterThan(t)
    expect(calls.find((c) => c[0] === 'createRadialGradient')).toEqual(['createRadialGradient', 0, 0, 0, 0, 0, 1])
  })

  it('mirrors gradients in a y-up view', () => {
    stubCanvasContext()
    const drawn: Shape[] = []
    vi.spyOn(CanvasRenderer.prototype, 'drawShape').mockImplementation((shape) => void drawn.push(shape))
    const g = linearGradient([0, -1], [0, 1], ['red', 'blue'])
    const game = new Game(document.body, { projection: sideScroller(), paused: true })
    game.add({ sprite: rect(1, g) })
    game.render()
    game.destroy()
    expect((drawn[0] as { color: LinearGradient }).color).toMatchObject({ from: [0, 1], to: [0, -1] })
  })
})

describe('shadows', () => {
  it('sets colour, blur and offset in CSS pixels on shapes', () => {
    const { renderer, value } = recorder()
    renderer.resize(100, 100, 2)
    renderer.drawShape(rect(1, 'red', { shadow: { color: 'black', blur: 4, offset: [3, -2] } }), params())
    expect(value('shadowColor')).toEqual(['black'])
    expect(value('shadowBlur')).toEqual([8])
    expect(value('shadowOffsetX')).toEqual([6])
    expect(value('shadowOffsetY')).toEqual([-4])
  })

  it('sets shadows on flat shapes, text and images', () => {
    const { renderer, value } = recorder()
    const shadow = { color: 'black', blur: 1 }
    renderer.drawPath([{ x: 0, y: 0 }, { x: 1, y: 1 }], false, { outline: 'red', shadow }, 1)
    renderer.drawShape(text('a', { shadow }), params())
    renderer.drawFrame(frame(), 10, 10, params(), { shadow })
    expect(value('shadowBlur')).toEqual([1, 1, 1])
  })

  it('casts a rounded image shadow from a shape moved off the canvas', () => {
    const { renderer, find, value } = recorder()
    renderer.drawFrame(frame(), 20, 20, params(), { cornerRadius: 4, shadow: { color: 'black', offset: [5, 5] } })
    const [throwX] = value('shadowOffsetX') as number[]
    expect(throwX).toBeLessThan(-1000)
    // The shape moves right by as much as the shadow moves back, plus the offset.
    expect(find('translate').some((c) => c[1] === 5 - throwX!)).toBe(true)
    expect(find('clip')).toHaveLength(1)
  })
})

describe('lines', () => {
  it('sets dash, dash offset, cap and join on outlines', () => {
    const { renderer, find, value } = recorder()
    renderer.drawShape(line([0, 0], [1, 0], 'white', { dash: [4, 2], dashOffset: 3, lineCap: 'round', lineJoin: 'bevel' }), params())
    expect(find('setLineDash')).toEqual([['setLineDash', [4, 2]]])
    expect(value('lineDashOffset')).toEqual([3])
    expect(value('lineCap')).toEqual(['round'])
    expect(value('lineJoin')).toEqual(['bevel'])
  })

  it('dashes flat outlines too', () => {
    const { renderer, find } = recorder()
    renderer.drawPath([{ x: 0, y: 0 }, { x: 1, y: 1 }], true, { outline: 'red', dash: [1, 1] }, 1)
    expect(find('setLineDash')).toHaveLength(1)
  })
})

describe('ellipses', () => {
  it('builds an ellipse with x and y radii', () => {
    expect(ellipse([2, 1], 'red')).toEqual({ kind: 'ellipse', radius: [2, 1], color: 'red' })
    expect(ellipse(3).radius).toEqual([3, 3])
  })

  it('draws around its centre as the anchor places its bounding box', () => {
    const { renderer, find } = recorder()
    renderer.drawShape(ellipse([2, 1], 'red'), params({ anchor: [0, 0] }))
    expect(find('ellipse')).toEqual([['ellipse', 20, 10, 20, 10, 0, 0, Math.PI * 2]])
  })

  it('projects a flat ellipse point by point onto the ground', () => {
    stubCanvasContext()
    const paths: XY[][] = []
    vi.spyOn(CanvasRenderer.prototype, 'drawPath').mockImplementation((pts) => void paths.push(pts.map((p) => ({ x: p.x, y: p.y }))))
    for (const projection of [topDown({ unit: 10 }), isometric({ tile: [64, 32] })]) {
      const game = new Game(document.body, { projection, paused: true })
      game.add({ sprite: ellipse([2, 1], 'green', { flat: true }) })
      game.render()
      game.destroy()
    }
    const [top, iso] = paths
    const span = (pts: XY[]) => [Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y))]
    expect(top).toHaveLength(24)
    expect(span(top!)[0]).toBeCloseTo(40)
    expect(span(top!)[1]).toBeCloseTo(20)
    // Isometric turns the ground, so the ellipse is no longer lined up with the screen axes.
    expect(iso).toHaveLength(24)
    const centreX = iso!.reduce((sum, p) => sum + p.x, 0) / iso!.length
    const topX = iso!.reduce((best, p) => (p.y < best.y ? p : best)).x
    expect(Math.abs(topX - centreX)).toBeGreaterThan(5)
  })
})

describe('clipping', () => {
  it('clips with save, clip and restore around the region', () => {
    const { renderer, calls } = recorder()
    renderer.resize(100, 100, 2)
    renderer.pushClip({ shape: circle(1), p: params() })
    renderer.popClip()
    const names = calls.map((c) => c[0])
    expect(names.indexOf('save')).toBeLessThan(names.indexOf('arc'))
    expect(names.indexOf('arc')).toBeLessThan(names.indexOf('clip'))
    expect(calls.find((c) => c[0] === 'setTransform' && names.indexOf('clip') < calls.indexOf(c))).toEqual(['setTransform', 2, 0, 0, 2, 0, 0])
    expect(names[names.length - 1]).toBe('restore')
  })

  it('draws children, and theirs, inside every clipping ancestor', () => {
    stubCanvasContext()
    const log: string[] = []
    const regions: ClipRegion[] = []
    vi.spyOn(CanvasRenderer.prototype, 'pushClip').mockImplementation((r) => {
      regions.push(r)
      log.push('push')
    })
    vi.spyOn(CanvasRenderer.prototype, 'popClip').mockImplementation(() => void log.push('pop'))
    vi.spyOn(CanvasRenderer.prototype, 'drawShape').mockImplementation((s) => void log.push(`draw ${s.kind}`))
    vi.spyOn(CanvasRenderer.prototype, 'drawPath').mockImplementation(() => void log.push('draw flat'))
    const game = new Game(document.body, { projection: topDown(), paused: true })
    const window = circle(2, 'navy')
    game.add({
      sprite: window,
      clip: true,
      children: [{ sprite: rect(1, 'red'), clip: true, children: [{ sprite: ellipse([1, 2], 'blue') }] }],
    })
    game.add({ sprite: rect(5, 'green', { flat: true }), clip: true, children: [{ sprite: rect(1, 'white') }] })
    game.render()
    game.destroy()
    expect(log).toEqual([
      'draw circle',
      'push',
      'draw rect',
      'pop',
      'push',
      'push',
      'draw ellipse',
      'pop',
      'pop',
      'draw flat',
      'push',
      'draw rect',
      'pop',
    ])
    expect(regions[0]).toMatchObject({ shape: window })
    // The grandchild is clipped by the outermost ancestor first.
    expect(regions[1]).toMatchObject({ shape: window })
    expect(regions[2]).toMatchObject({ shape: { kind: 'rect' } })
    expect((regions[3] as { points: XY[] }).points).toHaveLength(4)
  })

  it('clips to an image sprite as a rectangle of its drawn size', () => {
    stubCanvasContext()
    const regions: ClipRegion[] = []
    vi.spyOn(CanvasRenderer.prototype, 'pushClip').mockImplementation((r) => void regions.push(r))
    const game = new Game(document.body, { projection: topDown({ unit: 10 }), paused: true })
    game.add({ sprite: image(source(64, 32)), clip: true, children: [{ sprite: rect(1, 'red') }] })
    game.add({ sprite: image(source(64, 32), { size: [3, 2] }), clip: true, children: [{ sprite: rect(1, 'red') }] })
    game.render()
    game.destroy()
    expect(regions.map((r) => ('shape' in r ? r.shape : null))).toEqual([
      { kind: 'rect', size: [6.4, 3.2] },
      { kind: 'rect', size: [3, 2] },
    ])
  })
})

describe('clipping to a shrunken image', () => {
  it('clips to nothing when the image has scale 0, as a rectangle does', () => {
    stubCanvasContext()
    const regions: ClipRegion[] = []
    vi.spyOn(CanvasRenderer.prototype, 'pushClip').mockImplementation((r) => void regions.push(r))
    const game = new Game(document.body, { projection: topDown({ unit: 10 }), paused: true })
    game.add({ sprite: image(source(64, 32)), scale: 0, clip: true, children: [{ sprite: rect(1, 'red') }] })
    game.add({ sprite: rect(2, 'black'), scale: 0, clip: true, children: [{ sprite: rect(1, 'red') }] })
    game.render()
    game.destroy()
    expect(regions).toHaveLength(2)
    expect(regions[0]).toMatchObject({ shape: { kind: 'rect', size: [0, 0] }, p: { scale: 0 } })
    expect(regions[1]).toMatchObject({ p: { scale: 0 } })
  })
})

describe('image options', () => {
  it('carries flip, corner radius, smoothing and shadow on images and animations', () => {
    const style = { flipX: true, flipY: true, cornerRadius: 2, smooth: false, shadow: { color: 'black' } }
    expect(image(source(8, 8), style)).toMatchObject(style)
    expect(sheet(source(16, 8), { w: 8, h: 8, ...style })).toMatchObject(style)
    expect(Object.keys(image(source(8, 8)))).toEqual(['kind', 'frame'])
  })

  it('mirrors a flipped image about its centre', () => {
    const { renderer, calls } = recorder()
    renderer.drawFrame(frame(), 20, 10, params({ anchor: [0, 0] }), { flipX: true })
    const names = calls.map((c) => c[0])
    expect(calls.filter((c) => c[0] === 'translate')).toEqual([
      ['translate', 100, 100],
      ['translate', 10, 5],
    ])
    expect(calls.find((c) => c[0] === 'scale')).toEqual(['scale', -1, 1])
    expect(names.indexOf('scale')).toBeLessThan(names.indexOf('drawImage'))
    expect(calls.find((c) => c[0] === 'drawImage')!.slice(6)).toEqual([-10, -5, 20, 10])
  })

  it('sets image smoothing per sprite', () => {
    const { renderer, value } = recorder()
    renderer.drawFrame(frame(), 10, 10, params(), { smooth: false })
    renderer.drawFrame(frame(), 10, 10, params())
    expect(value('imageSmoothingEnabled')).toEqual([false])
  })

  it('rounds corners by clipping to a rounded rectangle', () => {
    const { renderer, find } = recorder()
    renderer.drawFrame(frame(), 20, 10, params(), { cornerRadius: 3 })
    expect(find('arcTo')).toHaveLength(4)
    expect(find('arcTo').every((c) => c[5] === 3)).toBe(true)
    expect(find('clip')).toHaveLength(1)
  })

  it('gives the renderer the corner radius in screen pixels', () => {
    stubCanvasContext()
    const styles: (ImageStyle | undefined)[] = []
    vi.spyOn(CanvasRenderer.prototype, 'drawFrame').mockImplementation((_f, _w, _h, _p, s) => void styles.push(s))
    const game = new Game(document.body, { projection: topDown({ unit: 10 }), paused: true })
    game.add({ sprite: image(source(64, 32), { size: [4, 2], cornerRadius: 0.5 }) })
    game.add({ sprite: image(source(64, 32), { cornerRadius: 4 }), scale: 2 })
    game.render()
    game.destroy()
    expect(styles.map((s) => s?.cornerRadius)).toEqual([5, 8])
  })
})

describe('paint on every shape', () => {
  it('accepts gradients on rect, circle, ellipse, poly and line', () => {
    const g = linearGradient([0, 0], [1, 0], ['red', 'blue'])
    const shapes: { color?: unknown; outline?: unknown }[] = [rect(1, g), circle(1, g), ellipse(1, g), poly([[0, 0], [1, 0], [0, 1]], g), line([0, 0], [1, 1], g)]
    expect(shapes.every((s) => s.color === g || s.outline === g)).toBe(true)
    const style: ShapeStyle = { outline: g }
    expect(rect(1, 'red', style).outline).toBe(g)
  })
})

function stubCanvasContext(): void {
  const ctx = new Proxy({}, { get: (_, key) => (key === 'canvas' ? undefined : () => ({ addColorStop() {} })), set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as CanvasRenderingContext2D)
}

function affine(m: readonly number[]): (x: number, y: number) => XY {
  return (x, y) => ({ x: m[0]! * x + m[2]! * y + m[4]!, y: m[1]! * x + m[3]! * y + m[5]! })
}

function source(width: number, height: number): HTMLCanvasElement {
  return { width, height } as HTMLCanvasElement
}

function frame(): Frame {
  return { image: source(8, 8), x: 0, y: 0, w: 8, h: 8, duration: 0.1 }
}
