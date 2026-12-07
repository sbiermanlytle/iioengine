// The docs site's guide pages (docs/index.md and docs/guide/) show whole programs, as GUIDE.md
// does: every ```ts block that starts by importing iio must compile against the real API. Blocks
// that don't are fragments of a page's explanation, and aren't compiled. `npm run docs:build`
// checks the pages' links; this checks their code.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '..')
const guideDir = join(root, 'docs/guide')
const guidePages = existsSync(guideDir) ? readdirSync(guideDir).filter((f) => f.endsWith('.md')).map((f) => `guide/${f}`) : []
const pages = ['index.md', ...guidePages]

/** Every ```ts block on a page that starts with an import of iio, with the line it starts on. */
function programs(markdown: string): { line: number; code: string }[] {
  const out: { line: number; code: string }[] = []
  const lines = markdown.split('\n')
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] !== '```ts') continue
    const start = i + 1
    while (i + 1 < lines.length && lines[i + 1] !== '```') i++
    const code = lines.slice(start, i + 1).join('\n')
    if (code.startsWith("import * as iio from 'iioengine'")) out.push({ line: start + 1, code })
    i++
  }
  return out
}

describe('docs site', () => {
  const blocks = pages.flatMap((page) =>
    programs(readFileSync(join(root, 'docs', page), 'utf8')).map((b) => ({ ...b, page })),
  )

  it('has a whole program on each view page', () => {
    for (const view of ['top-down', 'three-quarter', 'isometric', 'side-scroller', 'racer', 'physics']) {
      expect(blocks.some((b) => b.page === `guide/${view}.md`)).toBe(true)
    }
  })

  it('every whole program typechecks against the API', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iioengine-docs-'))
    try {
      const files = blocks.map(({ page, line, code }) => {
        const name = `${page.replace(/[/.]/g, '-')}-line-${line}.ts`
        // `export {}` keeps each block a module, so top-level await and names stay local to it.
        writeFileSync(join(dir, name), `${code}\nexport {}\n`)
        return name
      })
      writeFileSync(
        join(dir, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: {
            target: 'ES2022',
            module: 'ESNext',
            moduleResolution: 'bundler',
            lib: ['ES2022', 'DOM', 'DOM.Iterable'],
            strict: true,
            noUncheckedIndexedAccess: true,
            noEmit: true,
            skipLibCheck: true,
            types: [],
            paths: {
              iioengine: [join(root, 'src/index.ts')],
              'iioengine/box2d': [join(root, 'src/box2d/index.ts')],
            },
          },
          files,
        }),
      )
      let output = ''
      try {
        execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', dir], { encoding: 'utf8' })
      } catch (e) {
        output = String((e as { stdout?: string }).stdout || e)
      }
      // Errors name the file, and so the page and the line where the block starts.
      expect(output).toBe('')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }, 60_000)
})
