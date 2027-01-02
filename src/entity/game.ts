import { Assets } from '../browser/assets/assets.js'
import type { CollideHandler, CollideOptions } from './collisionSystem.js'
import { Input } from '../browser/input/input.js'
import type { ColorLike } from '../kernel/math/colorMath.js'
import { Vec2, Vec3, type XY } from '../kernel/math/vec.js'
import type { Projection } from '../kernel/projection/projection.js'
import { CanvasRenderer } from '../browser/render/canvasRenderer.js'
import type { ClipRegion, DrawParams, Renderer } from '../browser/render/renderer.js'
import { frameAt, isGradient, type Gradient, type ImageStyle, type Paint, type Shape, type ShapeStyle } from '../browser/sprite.js'
import { Camera, type CameraView } from '../kernel/camera.js'
import type { Entity, EntityOptions } from './entity.js'
import { Loop } from '../browser/loop.js'
import { Scene, type Timer } from './scene.js'

/** Options for `start()` and `new Game()`. Only `projection` is required. */
export interface GameOptions {
  /** Which view: `iio.topDown()`, `iio.sideScroller()` or `iio.isometric()`. */
  readonly projection: Projection
  /** Colour the canvas is filled with before each frame. Without one the canvas is cleared to transparent. */
  readonly background?: ColorLike
  /** Canvas pixels per CSS pixel. Defaults to the screen's. */
  readonly pixelRatio?: number
  /** Seconds per update. Defaults to 1/60. */
  readonly fixedStep?: number
  /** Collision grid cell size in world units. Defaults to 4. */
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

/** Draw order: fixed entities on top, then by layer, depth, height and age. */
function drawOrder(a: DrawItem, b: DrawItem): number {
  return (
    Number(a.entity.fixed) - Number(b.entity.fixed) ||
    a.entity.layer - b.entity.layer ||
    a.depth - b.depth ||
    // Equal depth (say, things stacked on one tile): the higher one draws in front.
    a.world.z - b.world.z ||
    a.entity.id - b.entity.id
  )
}

/** Called with the entity clicked. */
export type ClickHandler = (entity: Entity) => void

/** Options for `Game.onClick`. */
export interface ClickOptions {
  /** The input that clicks: `pointer` (the default), `pointer:right`, `pointer:middle`, or an action name. */
  readonly button?: string
}

interface ClickEntry {
  readonly target: string | Entity
  readonly fn: ClickHandler
}

const CIRCLE_SEGMENTS = 24

/** Most guesses `groundUnder` makes, and how near in CSS pixels its answer must be drawn to the point. */
const GROUND_ROUNDS = 20
const GROUND_TOLERANCE = 1e-4

/** Points around an ellipse with radii `rx` and `ry`, for drawing it flat on the ground. */
function ellipsePoints(rx: number, ry: number): (readonly [number, number])[] {
  return Array.from({ length: CIRCLE_SEGMENTS }, (_, i) => {
    const a = (i / CIRCLE_SEGMENTS) * Math.PI * 2
    return [Math.cos(a) * rx, Math.sin(a) * ry] as const
  })
}

/** Each shape mirrored top to bottom, made once per shape. */
const flipped = new WeakMap<Shape, Shape>()

function mirrorGradient(g: Gradient): Gradient {
  return g.kind === 'linear'
    ? { ...g, from: [g.from[0], -g.from[1]], to: [g.to[0], -g.to[1]] }
    : { ...g, center: [g.center[0], -g.center[1]], inner: [g.inner[0], -g.inner[1]] }
}

function mirrorPaint(paint: Paint): Paint {
  return isGradient(paint) ? mirrorGradient(paint) : paint
}

const hasGradient = (paint: Paint | undefined): boolean => paint !== undefined && isGradient(paint)

/**
 * Renderers take shape points y-down, as screen pixels are, so a y-up view mirrors `poly` and
 * `line` points, and gradients, before drawing. Rectangles, circles, ellipses and text are the
 * same shape either way.
 */
function flipY(shape: Shape): Shape {
  const outline = shape.kind === 'text' ? undefined : shape.outline
  if (shape.kind !== 'poly' && shape.kind !== 'line' && !hasGradient(shape.color) && !hasGradient(outline)) return shape
  let out = flipped.get(shape)
  if (!out) {
    out =
      shape.kind === 'poly'
        ? { ...shape, points: shape.points.map(([x, y]) => [x, -y] as const) }
        : shape.kind === 'line'
          ? { ...shape, from: [shape.from[0], -shape.from[1]], to: [shape.to[0], -shape.to[1]] }
          : { ...shape }
    const color = shape.color
    if (color !== undefined && isGradient(color)) out = { ...out, color: mirrorPaint(color) } as Shape
    if (outline !== undefined && hasGradient(outline)) out = { ...out, outline: mirrorPaint(outline) } as Shape
    flipped.set(shape, out)
  }
  return out
}

/** Whether the entity and all its ancestors are visible. */
function shown(entity: Entity): boolean {
  for (let e: Entity | null = entity; e; e = e.parent) if (!e.visible) return false
  return true
}

/**
 * Draws over a game's entities, in world units on the ground (z = 0), projected like everything else.
 * `onDraw` listeners get one each frame. For overlays such as physics debug drawing.
 */
export interface Overlay {
  /**
   * A line through the points, closed into an outline (filled with `color`, if given) when
   * `closed` is set. `outline` is the line's paint; `lineWidth` is in screen pixels.
   */
  path(points: readonly XY[], style: ShapeStyle & { readonly closed?: boolean }): void
}

const CANVAS_ATTRIBUTES = ['width', 'height', 'style', 'tabindex', 'role', 'aria-label'] as const

/**
 * One running game: a scene, its loop, camera, input, assets and a canvas to draw on.
 * Several games can share a page; `destroy()` removes everything a game added.
 */
export class Game {
  /** The canvas the game draws on: the one passed in, or one iio created inside the given element. */
  readonly canvas: HTMLCanvasElement
  /** The game's entities, collision rules and timers. */
  readonly scene: Scene
  /** The game's camera. Its width and height follow the canvas's CSS size. */
  readonly camera = new Camera()
  /** Keyboard, pointer and action input on the canvas. */
  readonly input: Input
  /** Loads and holds images, sounds and other files. Audio unlocks on the first gesture on the canvas. */
  readonly assets = new Assets()
  /** Can be swapped while the game runs to change the view. */
  projection: Projection
  /** Colour the canvas is filled with before each frame; `undefined` clears it to transparent. */
  background: ColorLike | undefined
  private readonly renderer: Renderer
  private readonly loop: Loop
  private readonly resizeObserver: ResizeObserver | null
  private readonly destroyListeners = new Set<() => void>()
  private readonly resizeListeners = new Set<(width: number, height: number) => void>()
  private readonly drawListeners = new Set<(overlay: Overlay) => void>()
  private readonly ownsCanvas: boolean
  /** A caller's canvas's attributes before iio changed them, restored by `destroy()`. */
  private readonly savedAttributes = new Map<string, string | null>()
  private readonly pixelRatio: number | undefined
  /** Click handlers by input name, with the function that stops listening to that input. */
  private readonly clicks = new Map<string, { readonly entries: Set<ClickEntry>; readonly stop: () => void }>()
  private isDestroyed = false

  /**
   * Creates a game on a canvas, a container element (iio adds a canvas filling it) or a CSS selector,
   * and starts its loop unless `options.paused`. Throws if a selector matches no element. Same as `start()`.
   */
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

  /** Height of the drawing area in CSS pixels. */
  get height(): number {
    return this.camera.height
  }

  /** Whether the loop is stopped: by `pause()`, `options.paused`, or `destroy()`. */
  get paused(): boolean {
    return !this.loop.running
  }

  /**
   * Whether `destroy()` has run. Code that awaits something while starting a game (assets, Box2D)
   * checks it afterwards, since the page may have destroyed the game in the meantime.
   */
  get destroyed(): boolean {
    return this.isDestroyed
  }

  /** Adds an entity (or creates one from options) to the scene and returns it. See `Scene.add`. */
  add(entity: EntityOptions | Entity): Entity {
    return this.scene.add(entity)
  }

  /** Removes the entity and its descendants at the end of the update. Same as `entity.remove()`. */
  remove(entity: Entity): void {
    entity.remove()
  }

  /** Entities in the scene with the tag, children included, that are not removed. */
  find(tag: string): Entity[] {
    return this.scene.find(tag)
  }

  /**
   * Calls `fn(a, b)` each update an entity tagged `a` overlaps one tagged `b`; with `response: 'block'`
   * the first is also pushed out of the second. See `CollisionSystem.add`. Returns a function that
   * removes the rule.
   */
  collide(a: string, b: string, fn?: CollideHandler, options?: CollideOptions): () => void {
    return this.scene.collide(a, b, fn, options)
  }

  /** Calls `fn` with `dt` in seconds at the start of every update. Returns a function that stops it. */
  onUpdate(fn: (dt: number) => void): () => void {
    return this.scene.onUpdate(fn)
  }

  /** Calls `fn` after entity updates and before collision rules. See `Scene.onAfterUpdate`. */
  onAfterUpdate(fn: (dt: number) => void): () => void {
    return this.scene.onAfterUpdate(fn)
  }

  /** Calls `fn` for each entity as it leaves the scene. See `Scene.onRemove`. */
  onRemove(fn: (entity: Entity) => void): () => void {
    return this.scene.onRemove(fn)
  }

  /**
   * Calls `fn` once when the game is destroyed, before its canvas and listeners go. If one throws,
   * the rest still run and the game is still torn down; `destroy()` then rethrows the first error.
   * Returns a function that stops it.
   */
  onDestroy(fn: () => void): () => void {
    this.destroyListeners.add(fn)
    return () => this.destroyListeners.delete(fn)
  }

  /** Calls `fn` every `seconds` of game time. See `Scene.every`. */
  every(seconds: number, fn: () => void): Timer {
    return this.scene.every(seconds, fn)
  }

  /** Calls `fn` once, `seconds` of game time from now. */
  after(seconds: number, fn: () => void): Timer {
    return this.scene.after(seconds, fn)
  }

  /**
   * Calls `fn` when the pointer is pressed on an entity with the tag, or on that entity. A press
   * goes to the topmost entity under the pointer that has a click handler, and to every handler
   * for it; entities beneath do not get it. Topmost is what draws in front: fixed entities over the
   * world, then higher layers, then nearer depth. Runs at the start of the update after the press,
   * like `input.on`. Returns a function that stops it.
   *
   * "Under the pointer" is tested on the ground, with `Entity.contains`: the pointer's ground point
   * at the entity's height (`pos.z`) must be inside its collider, or without one its sprite's
   * footprint. In isometric and three-quarter views a tall sprite stands on its footprint, so
   * pressing its upper part finds the ground behind it, not the sprite; give it a collider as big
   * as its base. Fixed entities are tested against the pointer's pixel position: a sprite placed by
   * its anchor as drawn, a collider centred on the position plus its `offset` as always.
   */
  onClick(target: string | Entity, fn: ClickHandler, options: ClickOptions = {}): () => void {
    const button = options.button ?? 'pointer'
    let slot = this.clicks.get(button)
    if (!slot) {
      slot = { entries: new Set(), stop: this.input.on('press', button, () => this.dispatchClick(button)) }
      this.clicks.set(button, slot)
    }
    const entry: ClickEntry = { target, fn }
    slot.entries.add(entry)
    const { entries } = slot
    return () => {
      entries.delete(entry)
      const current = this.clicks.get(button)
      if (current && current.entries.size === 0) {
        current.stop()
        this.clicks.delete(button)
      }
    }
  }

  /**
   * The entities under a point on the canvas (CSS pixels; the pointer by default), topmost first,
   * by the same test as `onClick`. Entities with neither a collider nor a sprite footprint, hidden
   * ones (`visible: false`, or under a hidden parent) and any the projection hides are left out.
   */
  entitiesAt(screen: XY = this.input.pointer): Entity[] {
    const view = this.camera.view(1)
    const ground = this.projection.toWorld(screen, view)
    const at = new Vec3()
    const items: DrawItem[] = []
    this.scene.forEach((entity) => {
      if (entity.removed || !shown(entity)) return
      const world = entity.worldPos()
      if (entity.fixed) {
        if (!entity.contains(screen)) return
      } else {
        if (this.projection.visible && !this.projection.visible(world, view)) return
        if (!entity.contains(this.groundUnder(screen, ground, world.z, view, at))) return
      }
      items.push({ entity, world, depth: entity.fixed ? 0 : this.projection.depth(world, view) })
    })
    return items.sort(drawOrder).reverse().map((item) => item.entity)
  }

  /**
   * The ground point that, lifted to height `z`, is drawn at `screen`. `ground` is the point under
   * `screen` at z = 0. Searches by Newton's method over the screen point to unproject, measuring
   * how lifting moves nearby points: exact in one round where height moves things on screen by a
   * fixed amount (isometric, three-quarter), a few rounds with perspective (`road`), and none where
   * height does not move things (top-down, side views).
   */
  private groundUnder(screen: XY, ground: Vec3, z: number, view: CameraView, out: Vec3): Vec3 {
    out.set(ground.x, ground.y, 0)
    if (z === 0) return out
    const aim = { x: screen.x, y: screen.y }
    const probe = new Vec3()
    const at = new Vec2()
    /** Where the ground point under screen point (x, y), lifted by z, is drawn. */
    const lifted = (x: number, y: number, into: Vec2): Vec2 => {
      this.projection.toWorld({ x, y }, view, probe)
      probe.z = z
      return this.projection.toScreen(probe, view, into)
    }
    const dx = new Vec2()
    const dy = new Vec2()
    for (let i = 0; i < GROUND_ROUNDS; i++) {
      lifted(aim.x, aim.y, at)
      const ex = screen.x - at.x
      const ey = screen.y - at.y
      if (!Number.isFinite(ex) || !Number.isFinite(ey)) break
      if (Math.hypot(ex, ey) < GROUND_TOLERANCE) break
      // How the lifted point moves per pixel the aim moves, across and down.
      lifted(aim.x + 1, aim.y, dx)
      lifted(aim.x, aim.y + 1, dy)
      const a = dx.x - at.x
      const b = dy.x - at.x
      const c = dx.y - at.y
      const d = dy.y - at.y
      const det = a * d - b * c
      if (Math.abs(det) > 1e-12 && Number.isFinite(det)) {
        aim.x += (d * ex - b * ey) / det
        aim.y += (a * ey - c * ex) / det
      } else {
        aim.x += ex
        aim.y += ey
      }
    }
    return this.projection.toWorld(aim, view, out)
  }

  private dispatchClick(button: string): void {
    const entries = this.clicks.get(button)?.entries
    if (!entries) return
    for (const entity of this.entitiesAt()) {
      const fns = [...entries].filter(({ target }) => (typeof target === 'string' ? entity.has(target) : target === entity))
      if (fns.length === 0) continue
      for (const { fn } of fns) fn(entity)
      return
    }
  }

  /**
   * Calls `fn` each frame after the entities are drawn, with an overlay that draws in world units on
   * top of them. Returns a function that stops it.
   */
  onDraw(fn: (overlay: Overlay) => void): () => void {
    this.drawListeners.add(fn)
    return () => this.drawListeners.delete(fn)
  }

  /** Calls `fn` with the new size in CSS pixels whenever the canvas changes size. Returns a function that stops it. */
  onResize(fn: (width: number, height: number) => void): () => void {
    this.resizeListeners.add(fn)
    return () => this.resizeListeners.delete(fn)
  }

  /** Stops the loop: no updates run and game time stands still until `resume()`. */
  pause(): void {
    this.loop.stop()
  }

  /** Starts the loop again. Does nothing after `destroy()`. */
  resume(): void {
    if (!this.isDestroyed) this.loop.start()
  }

  /**
   * Stops the game and removes its listeners. It removes a canvas iio created, and returns a
   * canvas the caller passed in to the attributes and styles it had.
   */
  destroy(): void {
    if (this.isDestroyed) return
    this.isDestroyed = true
    // A listener that throws does not stop the others or the teardown; its error is rethrown after.
    let failure: { error: unknown } | null = null
    for (const fn of [...this.destroyListeners]) {
      try {
        fn()
      } catch (error) {
        failure ??= { error }
      }
    }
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
    if (failure) throw failure.error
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
    items.sort(drawOrder)
    this.renderer.begin(this.background)
    const regions = new Map<Entity, ClipRegion | null>()
    const clips: ClipRegion[] = []
    for (const item of items) {
      clips.length = 0
      for (let a = item.entity.parent; a; a = a.parent) {
        if (!a.clip) continue
        let region = regions.get(a)
        if (region === undefined) {
          region = this.clipRegion(a, alpha, view)
          regions.set(a, region)
        }
        if (region) clips.push(region)
      }
      for (let i = clips.length - 1; i >= 0; i--) this.renderer.pushClip(clips[i]!)
      this.draw(item, view, alpha)
      for (let i = 0; i < clips.length; i++) this.renderer.popClip()
    }
    if (this.drawListeners.size) {
      const probe = new Vec3()
      const overlay: Overlay = {
        path: (points, style) => {
          const screen = points.map((p) => this.projection.toScreen(probe.set(p.x, p.y, 0), view))
          this.renderer.drawPath(screen, style.closed ?? false, style, 1)
        },
      }
      for (const fn of [...this.drawListeners]) fn(overlay)
    }
    this.renderer.end()
  }

  /** Where an entity is drawn on screen, and how big. */
  private place(entity: Entity, world: Vec3, view: CameraView, alpha: number) {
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
    return { p, rotation, zoom, yUp }
  }

  /** The outline an entity with `clip` set draws its descendants inside, or null if it has none. */
  private clipRegion(entity: Entity, alpha: number, view: CameraView): ClipRegion | null {
    const sprite = entity.sprite
    if (!sprite || sprite.kind === 'text') return null
    const world = entity.drawPos(alpha)
    const { p, rotation, zoom, yUp } = this.place(entity, world, view, alpha)
    if (sprite.kind === 'image' || sprite.kind === 'animation') {
      const frame = sprite.kind === 'image' ? sprite.frame : frameAt(sprite, entity.animTime)
      // At scale 0 the image has shrunk to nothing, and so has the window it clips its children to.
      const w = sprite.size ? sprite.size[0] : p.scale === 0 ? 0 : (frame.w * zoom) / p.scale
      const h = sprite.size ? sprite.size[1] : p.scale === 0 ? 0 : (frame.h * zoom) / p.scale
      return { shape: { kind: 'rect', size: [w, h] }, p }
    }
    if (sprite.flat && !entity.fixed) {
      if (sprite.kind === 'line') return null
      return { points: this.flatPoints(sprite, entity, world, rotation, view).points }
    }
    return { shape: yUp ? flipY(sprite) : sprite, p }
  }

  private draw({ entity, world }: DrawItem, view: CameraView, alpha: number): void {
    const sprite = entity.sprite
    if (!sprite || entity.alpha <= 0) return
    const { p, rotation, zoom, yUp } = this.place(entity, world, view, alpha)

    if (sprite.kind === 'image' || sprite.kind === 'animation') {
      const frame = sprite.kind === 'image' ? sprite.frame : frameAt(sprite, entity.animTime)
      const w = sprite.size ? sprite.size[0] * p.scale : frame.w * zoom
      const h = sprite.size ? sprite.size[1] * p.scale : frame.h * zoom
      // The renderer takes the corner radius in screen pixels.
      const style: ImageStyle =
        sprite.cornerRadius === undefined
          ? sprite
          : { ...sprite, cornerRadius: sprite.cornerRadius * (sprite.size ? p.scale : zoom) }
      this.renderer.drawFrame(frame, w, h, p, style)
      return
    }
    if (sprite.kind !== 'text' && sprite.flat && !entity.fixed) {
      const { points, closed, project } = this.flatPoints(sprite, entity, world, rotation, view)
      this.renderer.drawPath(points, closed, sprite, entity.alpha, project)
      return
    }
    this.renderer.drawShape(yUp ? flipY(sprite) : sprite, p)
  }

  /**
   * Projects each point of a flat shape onto the ground so it takes the view's perspective.
   * `project` maps a point in the shape's own units to the screen, for gradients.
   */
  private flatPoints(
    shape: Exclude<Shape, { kind: 'text' }>,
    entity: Entity,
    world: Vec3,
    rotation: number,
    view: CameraView,
  ): { points: Vec2[]; closed: boolean; project: (x: number, y: number) => Vec2 } {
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
        local = ellipsePoints(shape.radius, shape.radius)
        break
      case 'ellipse':
        local = ellipsePoints(shape.radius[0], shape.radius[1])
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
    const project = (x: number, y: number): Vec2 => {
      const dx = x - ox
      const dy = y - oy
      point.set(world.x + (ox + dx * c - dy * s) * k, world.y + (oy + dx * s + dy * c) * k, world.z)
      return this.projection.toScreen(point, view)
    }
    return { points: local.map(([x, y]) => project(x, y)), closed, project }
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
    if (this.isDestroyed) return
    if (changed) for (const fn of [...this.resizeListeners]) fn(width, height)
    this.render(1)
  }
}

/** Creates a game on a canvas, a container element (iio adds a canvas) or a CSS selector, and starts it. */
export function start(target: HTMLCanvasElement | HTMLElement | string, options: GameOptions): Game {
  return new Game(target, options)
}
