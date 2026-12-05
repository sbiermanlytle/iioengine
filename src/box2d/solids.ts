/**
 * Outlines of a union of axis-aligned rectangles, for `physics.solids()`: the loops Box2D chain
 * shapes follow, so bodies slide along rows of tiles without catching on the seams between them.
 */

type Point = readonly [number, number]

/** An axis-aligned rectangle in world units. */
export interface Rect {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
}

/** Coordinates closer than this are the same, so tiles placed with rounding error still join. */
const SNAP = 1e-6

function snap(v: number): number {
  return Math.round(v / SNAP) * SNAP
}

/**
 * The outline of the area the rectangles cover, as closed loops. Each loop goes anticlockwise round
 * solid ground (anticlockwise in world axes, x towards y), so the solid side is always on its left
 * and the open side on its right, where Box2D's one-sided chains collide. Holes come out as loops
 * of their own going the other way round. Straight runs are a single edge; corners where two solid
 * areas only touch diagonally split into separate loops.
 */
export function outline(rects: readonly Rect[]): Point[][] {
  const live = rects
    .map((r) => ({ minX: snap(r.minX), minY: snap(r.minY), maxX: snap(r.maxX), maxY: snap(r.maxY) }))
    .filter((r) => r.maxX > r.minX && r.maxY > r.minY)
  if (live.length === 0) return []
  const xs = unique(live.flatMap((r) => [r.minX, r.maxX]))
  const ys = unique(live.flatMap((r) => [r.minY, r.maxY]))
  const cols = xs.length - 1
  const rows = ys.length - 1
  const solid = new Uint8Array(cols * rows)
  for (const r of live) {
    const i0 = xs.indexOf(r.minX)
    const i1 = xs.indexOf(r.maxX)
    const j0 = ys.indexOf(r.minY)
    const j1 = ys.indexOf(r.maxY)
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) solid[j * cols + i] = 1
  }
  const at = (i: number, j: number) => i >= 0 && j >= 0 && i < cols && j < rows && solid[j * cols + i] === 1

  // Every cell side between solid and open, directed with the solid cell on its left. Vertices are
  // grid corners, keyed by index; each vertex has at most two edges leaving it.
  const width = cols + 1
  const key = (i: number, j: number) => j * width + i
  const out = new Map<number, number[]>()
  const addEdge = (i0: number, j0: number, i1: number, j1: number) => {
    const from = key(i0, j0)
    const list = out.get(from)
    if (list) list.push(key(i1, j1))
    else out.set(from, [key(i1, j1)])
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (!at(i, j)) continue
      if (!at(i, j - 1)) addEdge(i, j, i + 1, j)
      if (!at(i + 1, j)) addEdge(i + 1, j, i + 1, j + 1)
      if (!at(i, j + 1)) addEdge(i + 1, j + 1, i, j + 1)
      if (!at(i - 1, j)) addEdge(i, j + 1, i, j)
    }
  }

  const loops: Point[][] = []
  for (const [start, targets] of out) {
    while (targets.length) {
      const vertices: number[] = [start]
      let prev = start
      let at0 = targets.pop()!
      while (at0 !== start) {
        vertices.push(at0)
        const next = out.get(at0)!
        // Where two solid cells touch only at this corner, turn left, keeping to the cell just
        // followed, so each loop goes round one connected piece.
        const pick = next.length > 1 ? leftmost(prev, at0, next, width) : 0
        const to = next.splice(pick, 1)[0]!
        prev = at0
        at0 = to
      }
      loops.push(corners(vertices, width).map((v) => [xs[v % width]!, ys[Math.floor(v / width)]!] as const))
    }
  }
  return loops
}

function unique(values: number[]): number[] {
  return [...new Set(values)].sort((a, b) => a - b)
}

/** Of the edges leaving `at`, the index of the one turning furthest left after arriving from `prev`. */
function leftmost(prev: number, at: number, next: readonly number[], width: number): number {
  const dx = (at % width) - (prev % width)
  const dy = Math.floor(at / width) - Math.floor(prev / width)
  let best = 0
  let bestTurn = -Infinity
  next.forEach((to, k) => {
    const ex = (to % width) - (at % width)
    const ey = Math.floor(to / width) - Math.floor(at / width)
    const turn = Math.sign(dx * ey - dy * ex)
    if (turn > bestTurn) {
      bestTurn = turn
      best = k
    }
  })
  return best
}

/** The loop's vertices where it changes direction, dropping those in the middle of straight runs. */
function corners(vertices: readonly number[], width: number): number[] {
  const n = vertices.length
  const dir = (a: number, b: number) => [Math.sign((b % width) - (a % width)), Math.sign(Math.floor(b / width) - Math.floor(a / width))]
  return vertices.filter((v, k) => {
    const [ax, ay] = dir(vertices[(k + n - 1) % n]!, v)
    const [bx, by] = dir(v, vertices[(k + 1) % n]!)
    return ax !== bx || ay !== by
  })
}
