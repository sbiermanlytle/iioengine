import { defineConfig } from 'vite'

/** UMD build of the core entry only (the `iio` global). Runs after `vite.config.ts`, into the same `dist`. */
export default defineConfig({
  build: {
    lib: {
      entry: 'src/index.ts',
      name: 'iio',
      fileName: 'iio',
      formats: ['umd'],
    },
    emptyOutDir: false,
    sourcemap: true,
  },
})
