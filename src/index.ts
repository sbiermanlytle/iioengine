/**
 * iio Engine 2. Import everything as one namespace:
 *
 *   import * as iio from 'iioengine'
 */
export const version = '2.0.0-alpha.0'

export { Vec2, Vec3, lerp, clamp, type Vec2Like, type Vec3Like, type XY, type XYZ } from './math/vec.js'
export { Color, css, type ColorLike } from './math/colorMath.js'
export { linear, easeIn, easeOut, easeInOut, type Ease } from './math/ease.js'
