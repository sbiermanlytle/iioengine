// docs.iioengine.com's CSP allows no inline scripts, so the docs build moves VitePress's inline
// scripts into files (docs/.vitepress/externalScripts.ts) and fails if a page keeps one.
import { describe, expect, it } from 'vitest'
import { externalizeScripts, inlineCode } from '../docs/.vitepress/externalScripts.js'

const PAGE = `<!DOCTYPE html><html><head>
<script type="module" src="/assets/app.js"></script>
<script id="check-dark-mode">(()=>{document.documentElement.classList.add("dark")})()</script>
<script type="application/ld+json">{"@type":"WebSite"}</script>
<script id="check-mac-os">document.documentElement.classList.toggle("mac",true);</script>
</head><body><div id="app"></div></body></html>`

describe('docs scripts', () => {
  it('moves each inline script to a file named by its content, in the same place', () => {
    const { html, files } = externalizeScripts(PAGE, '/')
    expect(files).toHaveLength(2)
    expect(files[0]!.code).toBe('(()=>{document.documentElement.classList.add("dark")})()')
    expect(files[0]!.path).toMatch(/^assets\/inline\.[0-9a-f]{16}\.js$/)
    expect(html).toContain(`<script id="check-dark-mode" src="/${files[0]!.path}"></script>`)
    expect(html).toContain(`<script id="check-mac-os" src="/${files[1]!.path}"></script>`)
    // Order is kept: the dark-mode check still comes before the macOS check.
    expect(html.indexOf(files[0]!.path)).toBeLessThan(html.indexOf(files[1]!.path))
    expect(inlineCode(html)).toEqual([])
  })

  it('gives the same code the same file, under the site base', () => {
    const a = externalizeScripts('<script>x()</script>', '/docs/')
    const b = externalizeScripts('<p></p><script>x()</script>', '/docs/')
    expect(a.files[0]!.path).toBe(b.files[0]!.path)
    expect(a.html).toBe(`<script src="/docs/${a.files[0]!.path}"></script>`)
  })

  it('leaves scripts with a src, empty scripts and data scripts alone', () => {
    const html = '<script src="/a.js"></script><script> </script><script type="application/json">{}</script>'
    expect(externalizeScripts(html, '/')).toEqual({ html, files: [] })
  })

  it('finds inline scripts and event handlers a page has left', () => {
    expect(inlineCode(PAGE)).toHaveLength(2)
    expect(inlineCode('<button onclick="go()">Go</button>')).toHaveLength(1)
    expect(inlineCode("<button onclick='go()'>Go</button>")).toHaveLength(1)
    expect(inlineCode('<button onclick=go()>Go</button>')).toHaveLength(1)
    expect(inlineCode('<img src=x.png ONERROR=go()>')).toHaveLength(1)
    expect(inlineCode('<a title="a > b" href=/x onmouseover=go()>x</a>')).toHaveLength(1)
    expect(inlineCode('<a href="javascript:go()">x</a>')).toHaveLength(1)
    expect(inlineCode('<a href=JavaScript:go()>x</a>')).toHaveLength(1)
    expect(inlineCode('<script type="module">import "/a.js"</script>')).toHaveLength(1)
  })

  it('does not mistake text or attribute values for handlers', () => {
    expect(inlineCode('<p>Set onclick=go() on the button.</p>')).toEqual([])
    expect(inlineCode('<code>&lt;button onclick="go()"&gt;</code>')).toEqual([])
    expect(inlineCode('<a title="say onclick=go()" href="/one">x</a>')).toEqual([])
    expect(inlineCode('<div data-online="yes" class="online"></div>')).toEqual([])
  })

  it('refuses an inline import map, which cannot load from a file', () => {
    expect(() => externalizeScripts('<script type="importmap">{"imports":{}}</script>', '/')).toThrow(/import map/)
  })
})
