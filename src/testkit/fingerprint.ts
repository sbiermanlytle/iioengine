/**
 * A hash of the pixels of a canvas, as `WIDTHxHEIGHT:hash`. Two builds that give the same
 * fingerprint for the same scene, browser and window size draw the same picture.
 *
 * Draw the frame at a fixed time with anything random switched off first. The first frames of a
 * scene fill caches, so draw and read until two readings in a row agree. Reading a canvas can
 * slow later drawing, so take timings before fingerprints.
 */
export function frameFingerprint(canvas: HTMLCanvasElement | OffscreenCanvas): string {
  const context = canvas.getContext('2d')
  if (!context || !('getImageData' in context)) throw new Error('iio: the canvas has no 2D context to read')
  return `${canvas.width}x${canvas.height}:${pixelHash(context.getImageData(0, 0, canvas.width, canvas.height).data)}`
}

/** An FNV-1a hash of a run of bytes, as 8 hex digits. */
export function pixelHash(pixels: ArrayLike<number>): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < pixels.length; i++) hash = Math.imul(hash ^ (pixels[i] ?? 0), 0x01000193)
  return (hash >>> 0).toString(16).padStart(8, '0')
}
