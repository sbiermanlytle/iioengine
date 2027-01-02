// @ts-check
// Names the API reference's modules by their import paths ('iioengine', 'iioengine/box2d',
// 'iioengine/kernel', 'iioengine/browser', 'iioengine/testkit') instead of their file names ('index', 'box2d', …), so
// the pages and sidebar say what a game imports.
import { Converter } from 'typedoc'

/** @type {Record<string, string>} */
const NAMES = { index: 'iioengine', box2d: 'iioengine/box2d', kernel: 'iioengine/kernel', browser: 'iioengine/browser', testkit: 'iioengine/testkit' }

/** @param {import('typedoc').Application} app */
export function load(app) {
  app.converter.on(Converter.EVENT_RESOLVE_BEGIN, (context) => {
    for (const module of context.project.children ?? []) {
      const name = NAMES[module.name]
      if (!name) throw new Error(`iio docs: no import path for the module "${module.name}"`)
      module.name = name
    }
  })
}
