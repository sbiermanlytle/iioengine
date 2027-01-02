/**
 * What a fingerprint reads of a canvas; an `HTMLCanvasElement` or an `OffscreenCanvas` will do.
 * Written out so that a test run with no browser types can import the test kit.
 */
export interface FingerprintCanvas {
  /** Size in canvas pixels. */
  readonly width: number
  readonly height: number
  /** The canvas's 2D context, or null if it has none. */
  getContext(type: '2d'): {
    /** The pixels of a rectangle, four bytes each, in canvas pixels. */
    getImageData(x: number, y: number, width: number, height: number): { readonly data: ArrayLike<number> }
  } | null
}

/**
 * A hash of the pixels of a canvas, as `WIDTHxHEIGHT:hash`. Two builds that give the same
 * fingerprint for the same scene, browser and window size draw the same picture.
 *
 * Draw the frame at a fixed time with anything random switched off first. The first frames of a
 * scene fill caches, so draw and read until two readings in a row agree. Reading a canvas can
 * slow later drawing, so take timings before fingerprints.
 */
export function frameFingerprint(canvas: FingerprintCanvas): string {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('iio: the canvas has no 2D context to read')
  return `${canvas.width}x${canvas.height}:${pixelHash(context.getImageData(0, 0, canvas.width, canvas.height).data)}`
}

/** An FNV-1a hash of a run of bytes, as 8 hex digits. */
export function pixelHash(pixels: ArrayLike<number>): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < pixels.length; i++) hash = Math.imul(hash ^ (pixels[i] ?? 0), 0x01000193)
  return (hash >>> 0).toString(16).padStart(8, '0')
}
