// Marks dist/cjs-types/ as CommonJS, so TypeScript reads the declarations tsconfig.build.cjs.json
// emits there as the types of dist/iio.umd.cjs. Runs as the last step of `npm run build`.
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = resolve(fileURLToPath(import.meta.url), '../../dist/cjs-types')
writeFileSync(resolve(dir, 'package.json'), `${JSON.stringify({ type: 'commonjs' })}\n`)
