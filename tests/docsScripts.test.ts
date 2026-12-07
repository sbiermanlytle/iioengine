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

  it('leaves scripts with a src, empty scripts and data blocks alone', () => {
    const html = [
      '<script src="/a.js"></script>',
      '<script></script>',
      '<script type="application/json">{}</script>',
      '<script type="text/x-template"><button>Hi</button></script>',
      '<script type="text/javascript; charset=utf-8">go()</script>', // not a JavaScript type: a data block
      '<script language="vbscript">go()</script>',
    ].join('')
    expect(externalizeScripts(html, '/')).toEqual({ html, files: [] })
  })

  it('moves classic scripts of every JavaScript type, and keeps the rest of the page as it was', () => {
    const page = '<p>a &amp; b</p><script type=" TEXT/JavaScript ">go()</script><br/><script language="JavaScript">go()</script>'
    const { html, files } = externalizeScripts(page, '/')
    expect(files.map((f) => f.code)).toEqual(['go()', 'go()'])
    expect(html).toBe(
      `<p>a &amp; b</p><script type=" TEXT/JavaScript " src="/${files[0]!.path}"></script><br/><script language="JavaScript" src="/${files[0]!.path}"></script>`,
    )
  })

  it('leaves out the attributes an inline script ignores, so the moved one runs as it did', () => {
    const { html, files } = externalizeScripts(
      '<script id="x" defer async blocking="render" crossorigin="anonymous" referrerpolicy="no-referrer" fetchpriority="high" integrity="sha256-x" charset="iso-8859-1" nomodule data-x="a&quot;b">go()</script>',
      '/',
    )
    expect(html).toBe(`<script id="x" nomodule data-x="a&quot;b" src="/${files[0]!.path}"></script>`)
  })

  it('writes the code as it was, for the page to decode as UTF-8 with no charset of its own', () => {
    const { html, files } = externalizeScripts('<script charset="iso-8859-1">const word = "café"</script>', '/')
    expect(files[0]!.code).toBe('const word = "café"')
    expect(html).toBe(`<script src="/${files[0]!.path}"></script>`)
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
    // Character references and the tabs and newlines the URL parser drops don't hide the scheme.
    expect(inlineCode('<a href=java&#x09;script:alert(1)>x</a>')).toHaveLength(1)
    expect(inlineCode('<a href="java&Tab;script&colon;go()">x</a>')).toHaveLength(1)
    expect(inlineCode('<a href="&#106;avascript:go()">x</a>')).toHaveLength(1)
    expect(inlineCode('<a href=" \njavascript:go()">x</a>')).toHaveLength(1)
    expect(inlineCode('<form action="javascript:go()"></form>')).toHaveLength(1)
    expect(inlineCode('<script type="module">import "/a.js"</script>')).toHaveLength(1)
    expect(inlineCode('<script type="speculationrules">{}</script>')).toHaveLength(1)
    expect(inlineCode('<template><img src=x onerror=go()></template>')).toHaveLength(1)
    expect(inlineCode('<iframe srcdoc="<script>go()</script>"></iframe>')).toHaveLength(1)
    expect(inlineCode('<svg><script>go()</script></svg>')).toHaveLength(1)
    expect(inlineCode('<svg><a xlink:href="javascript:go()"><text>x</text></a></svg>')).toHaveLength(1)
  })

  it('does not mistake text or attribute values for handlers', () => {
    expect(inlineCode('<p>Set onclick=go() on the button.</p>')).toEqual([])
    expect(inlineCode('<code>&lt;button onclick="go()"&gt;</code>')).toEqual([])
    expect(inlineCode('<a title="say onclick=go()" href="/one">x</a>')).toEqual([])
    expect(inlineCode('<div data-online="yes" class="online"></div>')).toEqual([])
    expect(inlineCode('<span title="javascript: the language">x</span>')).toEqual([])
    expect(inlineCode('<a href="/guide/javascript">x</a>')).toEqual([])
  })

  it('does not read script, style or comment contents as markup', () => {
    expect(inlineCode('<script type="application/json">{"example":"<img onerror=go()>"}</script>')).toEqual([])
    expect(inlineCode('<script src="/a.js">"<img onerror=go()>"</script>')).toEqual([])
    expect(inlineCode('<style>a[title="<img onerror=go()>"]{}</style>')).toEqual([])
    expect(inlineCode('<!-- <button onclick=go()> -->')).toEqual([])
    expect(inlineCode('<textarea><img onerror=go()></textarea>')).toEqual([])
    expect(inlineCode('<title><a href=javascript:go()>Example</a></title>')).toEqual([])
    expect(inlineCode('<script type="text/x-template"><button onclick=go()>Hi</button></script>')).toEqual([])
    expect(inlineCode('<svg><script href="/a.js"></script></svg>')).toEqual([])
    // An executable inline script is still reported, once.
    expect(inlineCode('<script>"<img onerror=go()>"</script>')).toHaveLength(1)
  })

  it('reads type and src as attributes, not as parts of other names', () => {
    expect(externalizeScripts('<script data-type="application/json">go()</script>', '/').files).toHaveLength(1)
    expect(externalizeScripts('<script data-src="/a.js">go()</script>', '/').files).toHaveLength(1)
    expect(externalizeScripts('<script type=" Application/JSON ">{}</script>', '/').files).toEqual([])
  })

  it('refuses a script whose relative imports would resolve from assets/', () => {
    expect(() => externalizeScripts('<script type="module">import "./feature.js"</script>', '/')).toThrow(/module script/)
    expect(() => externalizeScripts('<script type=module>go()</script>', '/')).toThrow(/module script/)
    expect(() => externalizeScripts('<script>import("./feature.js")</script>', '/')).toThrow(/may import/)
    expect(() => externalizeScripts('<script>import/*comment*/("./feature.js")</script>', '/')).toThrow(/may import/)
    expect(() => externalizeScripts('<script>import\n("./feature.js")</script>', '/')).toThrow(/may import/)
    // Telling a call from a mention would take a JavaScript parser, so a mention is refused too.
    expect(() => externalizeScripts('<script>log("import(")</script>', '/')).toThrow(/may import/)
  })

  it('refuses scripts that cannot load from a file', () => {
    expect(() => externalizeScripts('<script type="importmap">{"imports":{}}</script>', '/')).toThrow(/importmap script/)
    expect(() => externalizeScripts('<script type="speculationrules">{}</script>', '/')).toThrow(/speculationrules script/)
    expect(() => externalizeScripts('<svg><script>go()</script></svg>', '/')).toThrow(/SVG script/)
  })
})
