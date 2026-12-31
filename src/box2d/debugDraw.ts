/**
 * Box2D's debug drawing through iio's own overlay, so it lines up with the game in every view.
 * Box2D writes draw commands into a buffer in wasm memory; this reads them and draws each as world
 * points on the ground, which the game projects like its entities.
 */
import type { Box2DModule, DebugDrawCommandBuffer, b2WorldId } from 'box2d3-wasm'
import type { Overlay } from '../entity/game.js'
import type { XY } from '../kernel/math/vec.js'

/** What `physics.debugDraw` draws. `true` draws shapes and joints. */
export interface DebugDrawOptions {
  /** Every shape, coloured by body type and state. Defaults to true. */
  readonly shapes?: boolean
  /** Joints and their anchors. Defaults to true. */
  readonly joints?: boolean
  /** Contact points and normals. Defaults to false. */
  readonly contacts?: boolean
  /** Each shape's bounding box. Defaults to false. */
  readonly bounds?: boolean
  /** Each body's centre of mass. Defaults to false. */
  readonly mass?: boolean
}

/** Commands' byte layout: type at 0 (uint8), colour at 4 (uint32), vertex count at 8 (uint16), floats from 12. */
const COLOR = 4
const COUNT = 8
const DATA = 12
/** Points used to draw a circle. */
const CIRCLE_POINTS = 24

/** Draws one world's debug view; `dispose()` frees its buffer. */
export class DebugDrawer {
  private readonly module: Box2DModule
  private readonly buffer: DebugDrawCommandBuffer

  constructor(module: Box2DModule, options: DebugDrawOptions) {
    this.module = module
    this.buffer = new module.DebugDrawCommandBuffer()
    const draw = this.buffer.GetDebugDraw()!
    draw.drawShapes = options.shapes ?? true
    draw.drawJoints = options.joints ?? true
    draw.drawContacts = options.contacts ?? false
    draw.drawContactNormals = options.contacts ?? false
    draw.drawBounds = options.bounds ?? false
    draw.drawMass = options.mass ?? false
    this.buffer.SetOrigin(0, 0)
  }

  draw(worldId: b2WorldId, overlay: Overlay): void {
    const m = this.module
    m.b2World_Draw(worldId, this.buffer.GetDebugDraw())
    const ptr = this.buffer.GetCommandsData()
    const size = this.buffer.GetCommandsSize()
    const stride = this.buffer.GetCommandStride()
    // Read after drawing: wasm memory may have grown, replacing the buffer.
    const view = new DataView(m.HEAPU8.buffer)
    const types = m.DebugDrawCommandType
    for (let i = 0; i < size; i++) {
      const base = ptr + i * stride
      const type = view.getUint8(base)
      const color = view.getUint32(base + COLOR, true)
      const count = view.getUint16(base + COUNT, true)
      const f = (k: number) => view.getFloat32(base + DATA + k * 4, true)
      const line = css(color, 1)
      const fill = css(color, 0.3)
      switch (type) {
        case types.e_polygon.value:
          overlay.path(points(count, (k) => ({ x: f(k * 2), y: f(k * 2 + 1) })), { closed: true, outline: line })
          break
        case types.e_solidPolygon.value: {
          // A transform (position, then sine and cosine), a rounding radius, then local vertices.
          const x = f(0)
          const y = f(1)
          const s = f(2)
          const c = f(3)
          const local = points(count, (k) => ({ x: f(5 + k * 2), y: f(6 + k * 2) }))
          overlay.path(
            local.map((p) => ({ x: x + p.x * c - p.y * s, y: y + p.x * s + p.y * c })),
            { closed: true, outline: line, color: fill },
          )
          break
        }
        case types.e_circle.value:
          overlay.path(circle(f(0), f(1), f(2)), { closed: true, outline: line })
          break
        case types.e_solidCircle.value: {
          const x = f(0)
          const y = f(1)
          const r = f(4)
          overlay.path(circle(x, y, r), { closed: true, outline: line, color: fill })
          // A spoke shows how the circle has turned.
          overlay.path([{ x, y }, { x: x + r * f(3), y: y + r * f(2) }], { outline: line })
          break
        }
        case types.e_solidCapsule.value:
          overlay.path(capsule(f(0), f(1), f(2), f(3), f(4)), { closed: true, outline: line, color: fill })
          break
        case types.e_line.value:
          overlay.path([{ x: f(0), y: f(1) }, { x: f(2), y: f(3) }], { outline: line })
          break
        case types.e_transform.value: {
          const x = f(0)
          const y = f(1)
          const s = f(2)
          const c = f(3)
          overlay.path([{ x, y }, { x: x + 0.2 * c, y: y + 0.2 * s }], { outline: '#ff0000' })
          overlay.path([{ x, y }, { x: x - 0.2 * s, y: y + 0.2 * c }], { outline: '#00ff00' })
          break
        }
        case types.e_point.value:
          overlay.path(circle(f(0), f(1), 0.05), { closed: true, color: line })
          break
      }
    }
    this.buffer.ClearCommands()
  }

  dispose(): void {
    this.buffer.delete()
  }
}

function points(count: number, at: (k: number) => XY): XY[] {
  const out: XY[] = []
  for (let k = 0; k < count; k++) out.push(at(k))
  return out
}

function circle(x: number, y: number, r: number): XY[] {
  return points(CIRCLE_POINTS, (k) => {
    const t = (k / CIRCLE_POINTS) * Math.PI * 2
    return { x: x + r * Math.cos(t), y: y + r * Math.sin(t) }
  })
}

function capsule(x1: number, y1: number, x2: number, y2: number, r: number): XY[] {
  const angle = Math.atan2(y2 - y1, x2 - x1)
  const half = CIRCLE_POINTS / 2
  const arc = (x: number, y: number, from: number) =>
    points(half + 1, (k) => {
      const t = from + (k / half) * Math.PI
      return { x: x + r * Math.cos(t), y: y + r * Math.sin(t) }
    })
  return [...arc(x2, y2, angle - Math.PI / 2), ...arc(x1, y1, angle + Math.PI / 2)]
}

function css(color: number, alpha: number): string {
  return `rgba(${(color >> 16) & 255}, ${(color >> 8) & 255}, ${color & 255}, ${alpha})`
}
