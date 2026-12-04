import { Assets } from '../assets/assets.js'
import type { CollideHandler, CollideOptions } from '../collision/collisionSystem.js'
import { Input } from '../input/input.js'
import type { ColorLike } from '../math/colorMath.js'
import { Vec2, Vec3, type XY } from '../math/vec.js'
import type { Projection } from '../projection/projection.js'
import { CanvasRenderer } from '../render/canvasRenderer.js'
import type { DrawParams, Renderer } from '../render/renderer.js'
import { frameAt, type Shape } from '../sprite.js'
import { Camera, type CameraView } from './camera.js'
import type { Entity, EntityOptions } from './entity.js'
import { Loop } from './loop.js'
import { Scene, type Timer } from './scene.js'

export interface GameOptions {
  /** Which view: `iio.topDown()`, `iio.sideScroller()` or `iio.isometric()`. */
  readonly projection: Projection
  readonly background?: ColorLike
  /** Canvas pixels per CSS pixel. Defaults to the screen's. */
  readonly pixelRatio?: number
  /** Seconds per update. Defaults to 1/60. */
  readonly fixedStep?: number
  /** Collision grid cell size in world units. */
  readonly cellSize?: number
  /** Keeps pixel art sharp when scaled. */
  readonly pixelArt?: boolean
  /** Create the game without starting its loop; call `resume()` to start. */
  readonly paused?: boolean
  /** Accessible name for the canvas. Defaults to "Game" unless the canvas already has one. */
  readonly label?: string
}

interface DrawItem {
  readonly entity: Entity
  readonly world: Vec3
  readonly depth: number
}

const CIRCLE_SEGMENTS = 24

/** Each shape's points mirrored top to bottom, made once per shape. */
const flipped = new WeakMap<Shape, Shape>()

/**
 * Renderers take shape points y-down, as screen pixels are, so a y-up view mirrors `poly` and
 * `line` points before drawing. Rectangles, circles and text look the same either way.
 */
function flipY(shape: Shape): Shape {
  if (shape.kind !== 'poly' && shape.kind !== 'line') return shape
  let out = flipped.get(shape)
  if (!out) {
    out =
      shape.kind === 'poly'
        ? { ...shape, points: shape.points.map(([x, y]) => [x, -y] as const) }
        : { ...shape, from: [shape.from[0], -shape.from[1]], to: [shape.to[0], -shape.to[1]] }
    flipped.set(shape, out)
  }
  return out
}

/** Whether the entity and all its ancestors are visible. */
function shown(entity: Entity): boolean {
  for (let e: Entity | null = entity; e; e = e.parent) if (!e.visible) return false
  return true
}

const CANVAS_ATTRIBUTES = ['width', 'height', 'style', 'tabindex', 'role', 'aria-label'] as const

/**
 * One running game: a scene, its loop, camera, input, assets and a canvas to draw on.
 * Several games can share a page; `destroy()` removes everything a game added.
 */
export class Game {
  readonly canvas: HTMLCanvasElement
  readonly scene: Scene
  readonly camera = new Camera()
  readonly input: Input
  readonly assets = new Assets()
  /** Can be swapped while the game runs to change the view. */
  projection: Projection
  background: ColorLike | undefined
  private readonly renderer: Renderer
  private readonly loop: Loop
  private readonly resizeObserver: ResizeObserver | null
  private readonly resizeListeners = new Set<(width: number, height: number) => void>()
  private readonly ownsCanvas: boolean
  /** A caller's canvas's attributes before iio changed them, restored by `destroy()`. */
  private readonly savedAttributes = new Map<string, string | null>()
  private readonly pixelRatio: number | undefined
  private destroyed = false

  constructor(target: HTMLCanvasElement | HTMLElement | string, options: GameOptions) {
    const el = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target
    if (!el) throw new Error(`iio: no element matches ${String(target)}`)
    if (el instanceof HTMLCanvasElement) {
      this.canvas = el
      this.ownsCanvas = false
      // Everything iio sets on a canvas it did not create: pixel size, CSS size, touch-action
      // (in `style`) and accessibility.
      for (const name of CANVAS_ATTRIBUTES) this.savedAttributes.set(name, el.getAttribute(name))
      // Fix the canvas's CSS size first, so changing its pixel size for the screen's pixel ratio
      // does not change its size on the page.
      const r = el.getBoundingClientRect()
      if (!el.style.width) el.style.width = `${r.width || el.width}px`
      if (!el.style.height) el.style.height = `${r.height || el.height}px`
    } else {
      this.canvas = document.createElement('canvas')
      this.canvas.style.display = 'block'
      this.canvas.style.width = '100%'
      this.canvas.style.height = '100%'
      el.appendChild(this.canvas)
      this.ownsCanvas = true
    }
    if (!this.canvas.hasAttribute('tabindex')) this.canvas.tabIndex = 0
    if (!this.canvas.hasAttribute('role')) this.canvas.setAttribute('role', 'application')
    if (options.label !== undefined || !this.canvas.hasAttribute('aria-label')) {
      this.canvas.setAttribute('aria-label', options.label ?? 'Game')
    }
    this.projection = options.projection
    this.background = options.background
    this.pixelRatio = options.pixelRatio
    this.scene = new Scene(options.cellSize !== undefined ? { cellSize: options.cellSize } : {})
    this.renderer = new CanvasRenderer(this.canvas, options.pixelArt !== undefined ? { pixelArt: options.pixelArt } : {})
    this.input = new Input(this.canvas, (s: XY, out: Vec3) => {
      this.projection.toWorld(s, this.camera.view(1), out)
    })
    this.input.onFirstGesture = () => this.assets.unlockAudio()
    this.loop = new Loop(
      (dt) => this.step(dt),
      (alpha) => this.render(alpha),
      { step: options.fixedStep ?? 1 / 60 },
    )
    this.resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.resize())
    this.resizeObserver?.observe(this.canvas)
    this.resize()
    if (!options.paused) this.loop.start()
  }

  /** Width of the drawing area in CSS pixels. */
  get width(): number {
    return this.camera.width
  }

  get height(): number {
    return this.camera.height
  }

  get paused(): boolean {
    return !this.loop.running
  }

  add(entity: EntityOptions | Entity): Entity {
    return this.scene.add(entity)
  }

  remove(entity: Entity): void {
    entity.remove()
  }

  find(tag: string): Entity[] {
    return this.scene.find(tag)
  }

  collide(a: string, b: string, fn?: CollideHandler, options?: CollideOptions): () => void {
    return this.scene.collide(a, b, fn, options)
  }

  onUpdate(fn: (dt: number) => void): () => void {
    return this.scene.onUpdate(fn)
  }

  /** Calls `fn` every `seconds` of game time. See `Scene.every`. */
  every(seconds: number, fn: () => void): Timer {
    return this.scene.every(seconds, fn)
  }

  /** Calls `fn` once, `seconds` of game time from now. */
  after(seconds: number, fn: () => void): Timer {
    return this.scene.after(seconds, fn)
  }

  /** Calls `fn` with the new size in CSS pixels whenever the canvas changes size. Returns a function that stops it. */
  onResize(fn: (width: number, height: number) => void): () => void {
    this.resizeListeners.add(fn)
    return () => this.resizeListeners.delete(fn)
  }

  pause(): void {
    this.loop.stop()
  }

  resume(): void {
    if (!this.destroyed) this.loop.start()
  }

  /**
   * Stops the game and removes its listeners. It removes a canvas iio created, and returns a
   * canvas the caller passed in to the attributes and styles it had.
   */
  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.loop.stop()
    this.input.destroy()
    this.resizeObserver?.disconnect()
    this.renderer.destroy()
    this.assets.destroy()
    if (this.ownsCanvas) this.canvas.remove()
    for (const [name, value] of this.savedAttributes) {
      if (value === null) this.canvas.removeAttribute(name)
      else this.canvas.setAttribute(name, value)
    }
  }

  /** Runs one fixed update. The loop calls this; call it yourself only on a paused game. */
  step(dt: number): void {
    this.input.update()
    this.camera.savePrev()
    this.scene.step(dt)
    this.camera.update()
    this.input.endStep()
  }

  /** Draws the scene, `alpha` of the way from the previous update to the latest one. */
  render(alpha = 1): void {
    const view = this.camera.view(alpha)
    const items: DrawItem[] = []
    this.scene.forEach((entity) => {
      if (!entity.sprite || entity.removed || !shown(entity)) return
      const world = entity.drawPos(alpha)
      if (!entity.fixed && this.projection.visible && !this.projection.visible(world, view)) return
      items.push({ entity, world, depth: entity.fixed ? 0 : this.projection.depth(world, view) })
    })
    items.sort(
      (a, b) =>
        Number(a.entity.fixed) - Number(b.entity.fixed) ||
        a.entity.layer - b.entity.layer ||
        a.depth - b.depth ||
        // Equal depth (say, things stacked on one tile): the higher one draws in front.
        a.world.z - b.world.z ||
        a.entity.id - b.entity.id,
    )
    this.renderer.begin(this.background)
    for (const item of items) this.draw(item, view, alpha)
    this.renderer.end()
  }

  private draw({ entity, world }: DrawItem, view: CameraView, alpha: number): void {
    const sprite = entity.sprite
    if (!sprite || entity.alpha <= 0) return
    const rotation = entity.drawRotation(alpha)
    const screen = entity.fixed ? new Vec2(world.x, world.y) : this.projection.toScreen(world, view)
    const scale = (entity.fixed ? 1 : this.projection.pixelsPerUnit(view, world)) * entity.scale
    const zoom = (entity.fixed ? 1 : view.zoom) * entity.scale
    const anchor = entity.anchor ?? (entity.fixed ? ([0, 0] as const) : this.projection.anchor)
    // Rotation is in world terms: positive turns from +x towards +y. Screen y points down, so in a
    // y-up view an upright sprite turns the other way on screen. Flat shapes rotate in the world.
    const yUp = !entity.fixed && this.projection.yUp === true
    const screenRotation = yUp ? -rotation : rotation
    // Turning about the pivot rather than `pos` moves the drawn position by pivot − R(pivot).
    const px = entity.pivot[0] * scale
    const py = (yUp ? -entity.pivot[1] : entity.pivot[1]) * scale
    if (screenRotation && (px || py)) {
      const c = Math.cos(screenRotation)
      const s = Math.sin(screenRotation)
      screen.x += px - (px * c - py * s)
      screen.y += py - (px * s + py * c)
    }
    const p: DrawParams = { x: screen.x, y: screen.y, scale, rotation: screenRotation, alpha: entity.alpha, anchor }

    if (sprite.kind === 'image' || sprite.kind === 'animation') {
      const frame = sprite.kind === 'image' ? sprite.frame : frameAt(sprite, entity.animTime)
      const w = sprite.size ? sprite.size[0] * scale : frame.w * zoom
      const h = sprite.size ? sprite.size[1] * scale : frame.h * zoom
      this.renderer.drawFrame(frame, w, h, p)
      return
    }
    if (sprite.kind !== 'text' && sprite.flat && !entity.fixed) {
      this.drawFlat(sprite, entity, world, rotation, view)
      return
    }
    this.renderer.drawShape(yUp ? flipY(sprite) : sprite, p)
  }

  /** Projects each point of a flat shape onto the ground so it takes the view's perspective. */
  private drawFlat(shape: Exclude<Shape, { kind: 'text' }>, entity: Entity, world: Vec3, rotation: number, view: CameraView): void {
    let local: (readonly [number, number])[]
    let closed = true
    switch (shape.kind) {
      case 'rect': {
        const [w, h] = shape.size
        local = [
          [-w / 2, -h / 2],
          [w / 2, -h / 2],
          [w / 2, h / 2],
          [-w / 2, h / 2],
        ]
        break
      }
      case 'circle':
        local = Array.from({ length: CIRCLE_SEGMENTS }, (_, i) => {
          const a = (i / CIRCLE_SEGMENTS) * Math.PI * 2
          return [Math.cos(a) * shape.radius, Math.sin(a) * shape.radius] as const
        })
        break
      case 'poly':
        local = [...shape.points]
        break
      case 'line':
        local = [shape.from, shape.to]
        closed = false
        break
    }
    const c = Math.cos(rotation)
    const s = Math.sin(rotation)
    const k = entity.scale
    const [ox, oy] = entity.pivot
    const point = new Vec3()
    const points = local.map(([x, y]) => {
      const dx = x - ox
      const dy = y - oy
      point.set(world.x + (ox + dx * c - dy * s) * k, world.y + (oy + dx * s + dy * c) * k, world.z)
      return this.projection.toScreen(point, view)
    })
    this.renderer.drawPath(points, closed, shape, entity.alpha)
  }

  private resize(): void {
    const r = this.canvas.getBoundingClientRect()
    const width = r.width || this.canvas.width
    const height = r.height || this.canvas.height
    const ratio = this.pixelRatio ?? (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1)
    this.renderer.resize(width, height, ratio)
    const changed = width !== this.camera.width || height !== this.camera.height
    this.camera.width = width
    this.camera.height = height
    if (this.destroyed) return
    if (changed) for (const fn of [...this.resizeListeners]) fn(width, height)
    this.render(1)
  }
}

/** Creates a game on a canvas, a container element (iio adds a canvas) or a CSS selector, and starts it. */
export function start(target: HTMLCanvasElement | HTMLElement | string, options: GameOptions): Game {
  return new Game(target, options)
}
