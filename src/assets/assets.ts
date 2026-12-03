import { animation, image, sheet, type Animation, type Frame, type ImageSprite } from '../sprite.js'

/** A sprite sheet described by an Aseprite or TexturePacker JSON file. */
export interface JsonSheetSource {
  readonly sheet: string
  readonly frames: string
  readonly loop?: boolean
}

/** A sprite sheet cut into equal frames. */
export interface GridSheetSource {
  readonly sheet: string
  readonly grid: { readonly w: number; readonly h: number; readonly count?: number; readonly row?: number; readonly fps?: number }
  readonly loop?: boolean
}

/** An image or sound path, or a sprite sheet. */
export type AssetSource = string | JsonSheetSource | GridSheetSource

type AudioExtension = 'ogg' | 'mp3' | 'wav' | 'm4a' | 'aac' | 'flac'

/** A path `load` reads as a sound: an audio extension in any case, optionally followed by a query. */
type AudioPath = `${string}.${AudioExtension}` | `${string}.${AudioExtension}?${string}`

/** What `load` returns for each kind of source. */
export type AssetOf<S> = S extends string ? (Lowercase<S> extends AudioPath ? Sound : ImageSprite) : Animation

export interface LoadOptions {
  readonly onProgress?: (loaded: number, total: number, key: string) => void
}

const AUDIO = /\.(ogg|mp3|wav|m4a|aac|flac)(\?.*)?$/i
const DEFAULT_FRAME_MS = 100

interface FrameRect {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

interface SheetFrame {
  readonly frame: FrameRect
  readonly duration?: number
}

/** Aseprite and TexturePacker both write `frames` as either an array or an object keyed by name. */
interface SheetJson {
  readonly frames: readonly SheetFrame[] | Readonly<Record<string, SheetFrame>>
}

/** A decoded sound. `play()` can be called any number of times; each call is a new voice. */
export class Sound {
  constructor(
    readonly buffer: AudioBuffer,
    private readonly ctx: AudioContext,
  ) {}

  play(options: { volume?: number; loop?: boolean; rate?: number } = {}): { stop(): void } {
    // Playing from a click outside the canvas is a user gesture too, so it can unlock audio.
    if (this.ctx.state === 'suspended') void this.ctx.resume()
    const source = this.ctx.createBufferSource()
    source.buffer = this.buffer
    source.loop = options.loop ?? false
    source.playbackRate.value = options.rate ?? 1
    const gain = this.ctx.createGain()
    gain.gain.value = options.volume ?? 1
    source.connect(gain).connect(this.ctx.destination)
    source.start()
    return { stop: () => source.stop() }
  }
}

/** Loads images, sprite sheets and sounds. */
export class Assets {
  /** Prefixed to every path. */
  basePath = ''
  private ctx: AudioContext | null = null
  private unlocked = false
  private destroyed = false

  /**
   * Loads every entry of `manifest` and resolves with the same keys:
   * image paths become sprites, sheets become animations and audio paths become sounds.
   */
  async load<const M extends Readonly<Record<string, AssetSource>>>(
    manifest: M,
    options: LoadOptions = {},
  ): Promise<{ [K in keyof M]: AssetOf<M[K]> }> {
    const entries = Object.entries(manifest)
    let loaded = 0
    const results = await Promise.all(
      entries.map(async ([key, source]) => {
        const value = await this.loadOne(source)
        loaded++
        options.onProgress?.(loaded, entries.length, key)
        return [key, value] as const
      }),
    )
    return Object.fromEntries(results) as { [K in keyof M]: AssetOf<M[K]> }
  }

  /** The audio context, created on first use and resumed at once if a gesture has already happened. */
  audioContext(): AudioContext {
    if (this.destroyed) throw new Error('iio: these assets were destroyed')
    if (!this.ctx) {
      this.ctx = new AudioContext()
      if (this.unlocked) this.unlockAudio()
    }
    return this.ctx
  }

  /** Resumes audio after a user gesture. `Game` calls this on the first key or pointer press. */
  unlockAudio(): void {
    this.unlocked = true
    if (this.ctx?.state === 'suspended') void this.ctx.resume()
  }

  /** Closes the audio context. A sound still loading rejects instead of opening a new one. */
  destroy(): void {
    this.destroyed = true
    void this.ctx?.close()
    this.ctx = null
  }

  private async loadOne(source: AssetSource): Promise<ImageSprite | Animation | Sound> {
    if (typeof source === 'string') {
      return AUDIO.test(source) ? this.loadSound(source) : image(await this.loadImage(source))
    }
    const img = await this.loadImage(source.sheet)
    const loop = source.loop ?? true
    if ('grid' in source) return sheet(img, { ...source.grid, loop })
    const json = (await (await this.fetch(source.frames)).json()) as SheetJson
    const list = Array.isArray(json.frames) ? json.frames : Object.values(json.frames)
    const frames: Frame[] = list.map((f: SheetFrame) => ({
      image: img,
      ...f.frame,
      duration: (f.duration ?? DEFAULT_FRAME_MS) / 1000,
    }))
    return animation(frames, { loop })
  }

  private loadImage(path: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error(`iio: could not load image ${this.url(path)}`))
      img.src = this.url(path)
    })
  }

  private async loadSound(path: string): Promise<Sound> {
    const data = await (await this.fetch(path)).arrayBuffer()
    const ctx = this.audioContext()
    return new Sound(await ctx.decodeAudioData(data), ctx)
  }

  private async fetch(path: string): Promise<Response> {
    const res = await fetch(this.url(path))
    if (!res.ok) throw new Error(`iio: could not load ${this.url(path)} (${res.status})`)
    return res
  }

  private url(path: string): string {
    return this.basePath + path
  }
}
