// GUIDE.md ships in the package for agents building games, so every TypeScript block in it must
// compile against the real API. Each ```ts block is written out as its own module, with
// `iioengine` and its other entry points pointing at the sources, and compiled with strict settings.
// `npm run test:package` compiles them again against the installed package.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '..')
const guide = readFileSync(join(root, 'GUIDE.md'), 'utf8')

/** Every ```ts block in the guide, with the line it starts on. */
function snippets(markdown: string): { line: number; code: string }[] {
  const out: { line: number; code: string }[] = []
  const lines = markdown.split('\n')
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] !== '```ts') continue
    const start = i + 1
    while (i + 1 < lines.length && lines[i + 1] !== '```') i++
    out.push({ line: start + 1, code: lines.slice(start, i + 1).join('\n') })
    i++
  }
  return out
}

describe('GUIDE.md', () => {
  const blocks = snippets(guide)

  it('has a TypeScript recipe for every kind of game it promises', () => {
    expect(blocks.length).toBeGreaterThanOrEqual(10)
    for (const heading of ['Top-down', 'Three-quarter', 'Platformer', 'Isometric', 'Racer', 'Grid or board game', 'Physics with Box2D']) {
      expect(guide).toContain(`### ${heading}`)
    }
  })

  it('every ```ts block typechecks against the API', () => {
    const dir = mkdtempSync(join(tmpdir(), 'iioengine-guide-'))
    try {
      const files = blocks.map(({ line, code }) => {
        const name = `guide-line-${line}.ts`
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
              'iioengine/templates/platformer': [join(root, 'templates/platformer/index.ts')],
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
      // Errors name the file, and so the line in GUIDE.md where the block starts.
      expect(output).toBe('')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }, 60_000)
})
