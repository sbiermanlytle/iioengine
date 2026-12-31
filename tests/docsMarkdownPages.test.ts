// The docs site also publishes each page as Markdown, for agents. A folder's index page is
// written beside the folder (architecture/index.md at /architecture.md), so the build repairs its
// links and the links to it, and fails on any link that leads nowhere (docs/.vitepress/markdownPages.ts).
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { deadMarkdownLinks, fixIndexPages, linksFromBeside, wholeLinks } from '../docs/.vitepress/markdownPages.js'

const SITE = 'https://docs.iioengine.com'
let out: string
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(out, path)), { recursive: true })
  writeFileSync(join(out, path), text)
}
const read = (path: string) => readFileSync(join(out, path), 'utf8')

beforeEach(() => {
  out = mkdtempSync(join(tmpdir(), 'iioengine-docs-md-'))
})
afterEach(() => rmSync(out, { recursive: true, force: true }))

describe('linksFromBeside', () => {
  it('points relative links into the folder', () => {
    expect(linksFromBeside('[Tops](tops.md), [k](./kernel.md#status) and ![d](img/a.png "A title")', 'architecture')).toBe(
      '[Tops](architecture/tops.md), [k](architecture/kernel.md#status) and ![d](architecture/img/a.png "A title")',
    )
  })

  it('resolves links that leave the folder', () => {
    expect(linksFromBeside('[Concepts](../guide/concepts.md) [home](../)', 'architecture')).toBe('[Concepts](guide/concepts.md) [home](./)')
  })

  it('leaves links that name a place by themselves', () => {
    const text = '[a](/api/) [b](#status) [c](https://iioengine.com) [d](mailto:a@b.c) [e](//cdn.iioinc.com/x.png)'
    expect(linksFromBeside(text, 'architecture')).toBe(text)
  })

  it('leaves code blocks as they are', () => {
    const text = ['```md', '[Tops](tops.md)', '```', '~~~~', '[Tops](tops.md)', '```', '[still code](x.md)', '~~~~'].join('\n')
    expect(linksFromBeside(`${text}\n[Tops](tops.md)`, 'a')).toBe(`${text}\n[Tops](a/tops.md)`)
  })
})

describe('fixIndexPages', () => {
  it('serves an index page from inside its folder too, and repairs the copy beside it', async () => {
    write('architecture.md', '# Architecture\n\n[Tops](tops.md)\n')
    write('architecture/tops.md', 'Part of [Architecture](index.md).\n')
    write('architecture/tops.html', '')
    write('guide/concepts.md', '[Architecture](../architecture/index.md)\n')
    write('index.md', '[Concepts](./guide/concepts)\n')
    expect(await deadMarkdownLinks(out, SITE)).toEqual(['architecture.md: tops.md', 'architecture/tops.md: index.md', 'guide/concepts.md: ../architecture/index.md'])

    expect(await fixIndexPages(out, SITE)).toEqual(['architecture'])
    expect(read('architecture/index.md')).toBe('# Architecture\n\n[Tops](tops.md)\n')
    expect(read('architecture.md')).toBe('# Architecture\n\n[Tops](architecture/tops.md)\n')
    expect(read('index.md')).toBe('[Concepts](./guide/concepts)\n')
    expect(await deadMarkdownLinks(out, SITE)).toEqual([])
  })

  it('repairs an index page in a nested folder, and leaves a folder that has its index', async () => {
    write('api/iioengine.md', '[Game](classes/Game.md)\n')
    write('api/iioengine/classes/Game.md', '[iioengine](../index.md)\n')
    write('done.md', '[x](y.md)\n')
    write('done/index.md', 'kept\n')
    expect(await fixIndexPages(out, SITE)).toEqual(['api/iioengine'])
    expect(read('api/iioengine.md')).toBe('[Game](iioengine/classes/Game.md)\n')
    expect(read('done.md')).toBe('[x](y.md)\n')
    expect(read('done/index.md')).toBe('kept\n')
    expect(existsSync(join(out, 'api/index.md'))).toBe(false)
  })
})

describe('deadMarkdownLinks', () => {
  it('follows links as the site serves them', async () => {
    write('guide/a.md', ['[page](b)', '[md](b.md)', '[html](b.html#x)', '[folder](../api/)', '[root](/guide/b?x=1)', '[self](#top)', '[out](https://example.com/nothing)'].join('\n'))
    write('guide/b.md', '')
    write('guide/b.html', '')
    write('api/index.html', '')
    expect(await deadMarkdownLinks(out, SITE)).toEqual([])
  })

  it('names the page and the link that leads nowhere, and reads no code blocks', async () => {
    write('guide/a.md', '[gone](missing.md) [up](../nothing)\n```\n[code](not-a-link.md)\n```\n[root](/nope/)\n')
    expect(await deadMarkdownLinks(out, SITE)).toEqual(['guide/a.md: missing.md', 'guide/a.md: ../nothing', 'guide/a.md: /nope/'])
  })
})

const COMBINED = [
  '---',
  'url: https://docs.iioengine.com/index.md',
  '---',
  '[Concepts](./guide/concepts) [API](/api/)',
  '',
  '---',
  '',
  '---',
  'url: https://docs.iioengine.com/architecture.md',
  '---',
  '# Architecture',
  '[Tops](tops.md) [Concepts](../guide/concepts.md) [Status](#status) [iio](https://iioengine.com)',
  '```md',
  '[Tops](tops.md)',
  '```',
  '',
  '---',
  'url: https://docs.iioengine.com/architecture/tops.md',
  '---',
  'Part of [Architecture](index.md). See [kernel](kernel.md#status).',
].join('\n')

describe('wholeLinks', () => {
  it('makes every link a whole address, resolved from where its page is', () => {
    const fixed = wholeLinks(COMBINED, SITE, ['architecture'])
    expect(fixed).toContain('[Concepts](https://docs.iioengine.com/guide/concepts) [API](https://docs.iioengine.com/api/)')
    // An index page's links start from inside its folder, though its address is beside it.
    expect(fixed).toContain('[Tops](https://docs.iioengine.com/architecture/tops.md) [Concepts](https://docs.iioengine.com/guide/concepts.md) [Status](#status) [iio](https://iioengine.com)')
    expect(fixed).toContain('Part of [Architecture](https://docs.iioengine.com/architecture/index.md). See [kernel](https://docs.iioengine.com/architecture/kernel.md#status).')
    // Code and the page headers are as they were.
    expect(fixed).toContain('```md\n[Tops](tops.md)\n```')
    expect(fixed.split('\n').filter((line) => line.startsWith('url: '))).toEqual(COMBINED.split('\n').filter((line) => line.startsWith('url: ')))
    expect(fixed.split('\n')).toHaveLength(COMBINED.split('\n').length)
  })

  it('resolves a page that is not an index from its own folder', () => {
    expect(wholeLinks(COMBINED, `${SITE}/`, [])).toContain('[Tops](https://docs.iioengine.com/tops.md)')
  })
})

describe('the combined file', () => {
  it('is repaired with the index pages, and its links are followed', async () => {
    write('llms-full.txt', COMBINED)
    write('llms.txt', '- [Architecture](https://docs.iioengine.com/architecture.md)\n- [Gone](https://docs.iioengine.com/gone.md)\n')
    write('index.md', '')
    write('api/index.html', '')
    write('guide/concepts.md', '')
    write('architecture.md', '[Tops](tops.md)\n')
    write('architecture/tops.md', '')
    write('architecture/kernel.md', '')
    expect(await deadMarkdownLinks(out, SITE)).toContain('llms-full.txt: tops.md')
    await fixIndexPages(out, SITE)
    expect(read('llms-full.txt')).toBe(wholeLinks(COMBINED, SITE, ['architecture']))
    expect(await deadMarkdownLinks(out, SITE)).toEqual(['llms.txt: https://docs.iioengine.com/gone.md'])
  })
})
