import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

/**
 * ES build of every entry point. Code they share goes in a common chunk, so `box2d.js` and
 * the templates do not carry a second copy of the engine. `box2d3-wasm` stays external: games install it themselves.
 * The UMD build of the core entry is `vite.umd.config.ts`.
 */
export default defineConfig({
  resolve: {
    // Demos import the package by name, as a game would, so a copy of one runs unchanged against the
    // published package; here the names point at the working tree (tsconfig.json's `paths` match).
    alias: [
      { find: /^iioengine$/, replacement: fileURLToPath(new URL('./src/index.ts', import.meta.url)) },
      { find: /^iioengine\/box2d$/, replacement: fileURLToPath(new URL('./src/box2d/index.ts', import.meta.url)) },
      {
        find: /^iioengine\/templates\/platformer$/,
        replacement: fileURLToPath(new URL('./templates/platformer/index.ts', import.meta.url)),
      },
    ],
  },
  build: {
    lib: {
      entry: {
        iio: 'src/index.ts',
        box2d: 'src/box2d/index.ts',
        'templates/platformer': 'templates/platformer/index.ts',
      },
      formats: ['es'],
      fileName: (_format, name) => `${name}.js`,
    },
    rolldownOptions: {
      external: [/^box2d3-wasm(\/.*)?$/],
    },
    sourcemap: true,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts', 'templates/**/*.ts'],
      reporter: ['text-summary', 'lcov'],
      reportsDirectory: 'coverage',
      // A floor a little under the current coverage: `npm run coverage` fails if it drops.
      thresholds: { lines: 93, functions: 87, branches: 85, statements: 90 },
    },
  },
})
