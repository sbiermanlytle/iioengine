// The demo page: mounts the Scroll Shooter, with the images and sounds from archived-v1.
import { mount } from '../page'
import { start } from './demo'

mount((el, options) => start(el, { ...options, assetBase: '../../archived-v1/demos/scrollshooter/assets' }))
