import { defineConfig } from 'vitest/config'

/**
 * ES build of both entry points. Code they share goes in a common chunk, so `box2d.js` does not
 * carry a second copy of the engine. `box2d3-wasm` stays external: games install it themselves.
 * The UMD build of the core entry is `vite.umd.config.ts`.
 */
export default defineConfig({
  build: {
    lib: {
      entry: { iio: 'src/index.ts', box2d: 'src/box2d/index.ts' },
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
  },
})
