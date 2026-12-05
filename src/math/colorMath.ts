/** Anywhere iio takes a colour it accepts a CSS colour string or a `Color`. */
export type ColorLike = string | Color

const NAMED: Record<string, readonly [number, number, number, number]> = {
  transparent: [0, 0, 0, 0],
  black: [0, 0, 0, 1],
  white: [255, 255, 255, 1],
  red: [255, 0, 0, 1],
  green: [0, 128, 0, 1],
  lime: [0, 255, 0, 1],
  blue: [0, 0, 255, 1],
  yellow: [255, 255, 0, 1],
  cyan: [0, 255, 255, 1],
  magenta: [255, 0, 255, 1],
  orange: [255, 165, 0, 1],
  purple: [128, 0, 128, 1],
  gray: [128, 128, 128, 1],
  grey: [128, 128, 128, 1],
}

/** An RGBA colour with channels 0–255 and alpha 0–1. */
export class Color {
  /** Creates a colour; defaults to opaque black. */
  constructor(
    public r = 0,
    public g = 0,
    public b = 0,
    public a = 1,
  ) {}

  /**
   * Parses `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()` and a few common names.
   * Throws on anything else; canvas accepts more CSS forms, so pass those as strings instead.
   */
  static parse(value: ColorLike): Color {
    if (value instanceof Color) return value.clone()
    const s = value.trim().toLowerCase()
    const named = NAMED[s]
    if (named) return new Color(...named)
    if (s.startsWith('#')) {
      let hex = s.slice(1)
      if (hex.length === 3 || hex.length === 4) hex = [...hex].map((c) => c + c).join('')
      if (/^[0-9a-f]{6}([0-9a-f]{2})?$/.test(hex)) {
        const n = (i: number) => parseInt(hex.slice(i, i + 2), 16)
        return new Color(n(0), n(2), n(4), hex.length === 8 ? n(6) / 255 : 1)
      }
    }
    const fn = /^rgba?\(([^)]+)\)$/.exec(s)
    if (fn?.[1]) {
      // A channel may be 0–255 or a percentage of 255; alpha may be 0–1 or a percentage of 1.
      const parts = fn[1]
        .split(/[\s,/]+/)
        .filter(Boolean)
        .map((p, i) => (p.endsWith('%') ? (Number(p.slice(0, -1)) / 100) * (i < 3 ? 255 : 1) : Number(p)))
      if ((parts.length === 3 || parts.length === 4) && parts.every((p) => Number.isFinite(p))) {
        const [r = 0, g = 0, b = 0, a = 1] = parts
        return new Color(r, g, b, a)
      }
    }
    throw new Error(`iio: cannot parse colour "${value}"`)
  }

  /** A colour with random red, green and blue, and the given alpha (defaults to 1). */
  static random(alpha = 1): Color {
    const c = () => Math.floor(Math.random() * 256)
    return new Color(c(), c(), c(), alpha)
  }

  /** A new colour with the same channels. */
  clone(): Color {
    return new Color(this.r, this.g, this.b, this.a)
  }

  /** Inverts red, green and blue in place; alpha is unchanged. */
  invert(): this {
    this.r = 255 - this.r
    this.g = 255 - this.g
    this.b = 255 - this.b
    return this
  }

  /** Moves every channel, alpha included, `t` of the way to `to`, in place. */
  lerp(to: Color, t: number): this {
    this.r += (to.r - this.r) * t
    this.g += (to.g - this.g) * t
    this.b += (to.b - this.b) * t
    this.a += (to.a - this.a) * t
    return this
  }

  /** An `rgba()` string, with channels rounded and clamped to their ranges. */
  toCss(): string {
    const ch = (v: number) => Math.round(Math.min(255, Math.max(0, v)))
    return `rgba(${ch(this.r)},${ch(this.g)},${ch(this.b)},${Math.min(1, Math.max(0, this.a))})`
  }
}

/** A CSS colour string for a `ColorLike`: a string is returned as is. */
export function css(color: ColorLike): string {
  return typeof color === 'string' ? color : color.toCss()
}
