import { defineConfig } from 'vitest/config'

export default defineConfig({
  build: {
    lib: {
      entry: 'src/index.ts',
      name: 'iio',
      fileName: 'iio',
      formats: ['es', 'umd'],
    },
    sourcemap: true,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
})
