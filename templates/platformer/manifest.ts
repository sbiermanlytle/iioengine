/** What an image in a manifest is for. */
export type PlatformerRole = 'player' | 'enemy' | 'npc' | 'background' | 'ground' | 'platform' | 'pickup'

/** Which of a character's animations an image is. */
export type PlatformerAnimation = 'idle' | 'walk' | 'run' | 'jump' | 'die'

/** One image of a manifest. */
export interface PlatformerImage {
  /**
   * What the image is for. `pickup` draws the coins. No level character places an `npc`, so those
   * images are accepted and not drawn.
   */
  role: PlatformerRole
  /**
   * For a character, drawn facing right. An image with no animation is a still. `die` plays once
   * where the character was; the others stand in for each other when one is missing.
   */
  animation?: PlatformerAnimation
  /** Where to load the image from. */
  url: string
  /**
   * For a sheet: a single row of even frames, `w` and `h` in the image's pixels, played at `fps`
   * frames per second. Omitted for a still image or a tile.
   */
  frame?: { w: number; h: number; count: number; fps: number }
  /** For a background: 0 is the farthest layer. Defaults to 0; equal ones keep the manifest's order. */
  order?: number
}

/** The level and how things move in it. */
export interface PlatformerSettings {
  /**
   * Level rows, top row first. '#' ground, '=' platform, 'o' coin, '@' start, 'F' flag, 'e' enemy,
   * '.' empty. Needs a start; any other character is empty.
   */
  level: string[]
  /** Run speed in world units per second. */
  speed: number
  /** Jump height in world units. */
  jump: number
  /** Downward acceleration in world units per second². */
  gravity: number
  /** Enemies' walking speed in world units per second. 0 keeps them still. */
  enemySpeed: number
}

/** The images and settings of one game. Plain data, so it can be stored as JSON. */
export interface PlatformerManifest {
  /** The manifest format's version. */
  version: 1
  /** The game's images. Anything without one is drawn with shapes. */
  images: PlatformerImage[]
  /** Settings to change; the rest come from `DEFAULT_SETTINGS`. */
  settings?: Partial<PlatformerSettings>
}

/** The settings used for whatever a manifest leaves out. */
export const DEFAULT_SETTINGS: PlatformerSettings = {
  level: [
    '................................................................................',
    '................................................................................',
    '................................................................................',
    '................................................................................',
    '.........................ooo....................................................',
    '...............o........=====...............o.o.oe..............................',
    '..............===.........................=========.....o.o...............F.....',
    '.......o..............o.o..............................=====..........##########',
    '......===............=====...........o.....o........................############',
    '.....................................==....==.......o.............##############',
    '.@.....................e.........==...................==..e.....################',
    '#############....###########..#########..........############.##################',
    '#############....###########..#########..........############.##################',
  ],
  speed: 7,
  jump: 3.6,
  gravity: 32,
  enemySpeed: 2,
}

function checkNumber(name: string, value: number, zeroAllowed = false): number {
  if (!(Number.isFinite(value) && (value > 0 || (zeroAllowed && value === 0)))) {
    throw new RangeError(`iio: platformer ${name} must be ${zeroAllowed ? '0 or more' : 'more than 0'}, got ${value}`)
  }
  return value
}

/** The manifest's settings over the defaults. Throws if the manifest has a value that cannot be played. */
export function resolveSettings(manifest: PlatformerManifest): PlatformerSettings {
  // Manifests are often parsed JSON, so the version is checked rather than trusted.
  if (manifest.version !== 1) throw new RangeError(`iio: platformer manifest version must be 1, got ${String(manifest.version)}`)
  for (const { url, frame } of manifest.images) {
    if (!frame) continue
    for (const key of ['w', 'h', 'fps'] as const) checkNumber(`frame.${key} of ${url}`, frame[key])
    if (!(Number.isInteger(frame.count) && frame.count > 0)) {
      throw new RangeError(`iio: platformer frame.count of ${url} must be a whole number more than 0, got ${frame.count}`)
    }
  }
  const s = manifest.settings ?? {}
  const level = s.level ?? DEFAULT_SETTINGS.level
  if (!level.some((row) => row.includes('@'))) throw new RangeError("iio: platformer level needs a start, '@'")
  return {
    level,
    speed: checkNumber('speed', s.speed ?? DEFAULT_SETTINGS.speed),
    jump: checkNumber('jump', s.jump ?? DEFAULT_SETTINGS.jump),
    gravity: checkNumber('gravity', s.gravity ?? DEFAULT_SETTINGS.gravity),
    enemySpeed: checkNumber('enemySpeed', s.enemySpeed ?? DEFAULT_SETTINGS.enemySpeed, true),
  }
}
