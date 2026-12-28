import * as iio from 'iioengine'
import type { PlatformerAnimation, PlatformerImage, PlatformerRole } from './manifest.js'

/** Height of the player's sprite in world units. */
export const PLAYER_HEIGHT = 1.2
/** Height of an enemy's sprite in world units. */
export const ENEMY_HEIGHT = 1
/** Height of a coin's sprite in world units. */
const PICKUP_HEIGHT = 0.6
/** Drawn size of a 1-unit tile image: a little over, so no gap shows between neighbours at fractional pixels. */
const TILE_SIZE = 1.02
/** Seconds a picture with no frames shows for when it stands in for an animation that plays once. */
const STILL_SECONDS = 0.5

/** A character's animations, facing right. `die` is null unless the manifest has one. */
export interface CharacterArt {
  readonly idle: iio.Animation
  readonly run: iio.Animation
  readonly jump: iio.Animation
  readonly die: iio.Animation | null
}

/** The sprites made from a manifest's images. Null means there is no usable image: draw a shape. */
export interface PlatformerArt {
  readonly player: CharacterArt | null
  readonly enemy: CharacterArt | null
  readonly ground: iio.Sprite | null
  /** The lower half of the ground image, for ground with ground above it. */
  readonly buried: iio.Sprite | null
  readonly platform: iio.Sprite | null
  readonly pickup: iio.Sprite | null
  /** One picture per background layer, farthest first. */
  readonly backgrounds: readonly iio.Frame[]
}

interface LoadedImage {
  readonly image: PlatformerImage
  readonly frames: readonly [iio.Frame, ...iio.Frame[]]
}

/**
 * The frames of a loaded image: the sheet's single row, or the whole image as one frame. A sheet
 * narrower than its `count` says gives the frames it has room for; null when not even one fits.
 */
function framesOf(image: PlatformerImage, source: iio.ImageSource): LoadedImage['frames'] | null {
  const { width, height } = source
  if (!(width > 0 && height > 0)) return null
  const { frame } = image
  if (!frame) return [{ image: source, x: 0, y: 0, w: width, h: height, duration: STILL_SECONDS }]
  const { w, h, fps } = frame
  // The small allowance is for frame widths that are fractions of the sheet's (1000 / 6).
  const count = Math.min(frame.count, Math.floor(width / w + 1e-3))
  if (count < 1 || h > height + 1e-3) return null
  const cut = (i: number): iio.Frame => ({ image: source, x: i * w, y: 0, w, h, duration: 1 / fps })
  return [cut(0), ...Array.from({ length: count - 1 }, (_, i) => cut(i + 1))]
}

/** An animation `height` world units tall, as wide as its frames' shape makes it. */
function standing(frames: LoadedImage['frames'], height: number): iio.Animation {
  return iio.animation(frames, { size: [(height * frames[0].w) / frames[0].h, height] })
}

/** Loads the manifest's images and makes sprites of them. Images that fail to load are left out. */
export async function loadArt(assets: iio.Assets, images: readonly PlatformerImage[]): Promise<PlatformerArt> {
  const results = await Promise.all(
    images.map(async (image): Promise<LoadedImage | null> => {
      try {
        const { picture } = await assets.load({ picture: image.url })
        const frames = framesOf(image, picture.frame.image)
        return frames && { image, frames }
      } catch {
        // A broken image leaves its role to the shapes; the rest of the game still shows.
        return null
      }
    }),
  )
  const loaded = results.filter((r) => r !== null)
  const first = (role: PlatformerRole) => loaded.find((l) => l.image.role === role)

  const character = (role: 'player' | 'enemy', height: number): CharacterArt | null => {
    const own = loaded.filter((l) => l.image.role === role)
    /** The first of the named animations there is, then a still, then whatever there is. */
    const pick = (...names: PlatformerAnimation[]): iio.Animation | null => {
      const found =
        names.map((name) => own.find((l) => l.image.animation === name)).find((l) => l !== undefined) ??
        own.find((l) => l.image.animation === undefined) ??
        own.find((l) => l.image.animation !== 'die')
      return found ? standing(found.frames, height) : null
    }
    // An enemy walks where the player runs, so each prefers its own of the two.
    const moving: PlatformerAnimation[] = role === 'enemy' ? ['walk', 'run'] : ['run', 'walk']
    const idle = pick('idle')
    const run = pick(...moving, 'idle')
    const jump = pick('jump', 'idle')
    if (!idle || !run || !jump) return null
    const die = own.find((l) => l.image.animation === 'die')
    return { idle, run, jump, die: die ? standing(die.frames, height) : null }
  }

  const tile = (frame: iio.Frame): iio.Sprite => iio.image(frame.image, { frame, size: [TILE_SIZE, TILE_SIZE] })
  const ground = first('ground')?.frames[0]
  const platform = first('platform')?.frames[0]
  const pickup = first('pickup')
  return {
    player: character('player', PLAYER_HEIGHT),
    enemy: character('enemy', ENEMY_HEIGHT),
    ground: ground ? tile(ground) : null,
    buried: ground ? tile({ ...ground, y: ground.y + ground.h / 2, h: ground.h / 2 }) : null,
    platform: platform ? tile(platform) : null,
    pickup: pickup ? standing(pickup.frames, PICKUP_HEIGHT) : null,
    backgrounds: loaded
      .filter((l) => l.image.role === 'background')
      .sort((a, b) => (a.image.order ?? 0) - (b.image.order ?? 0))
      .map((l) => l.frames[0]),
  }
}
