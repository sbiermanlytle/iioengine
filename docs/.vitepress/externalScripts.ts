// docs.iioengine.com's Content-Security-Policy allows scripts from the site itself and no inline
// ones (script-src 'self', no hashes), so the built pages carry none. VitePress writes a few small
// inline scripts into every page (the dark-mode check that runs before paint, a macOS check, and
// without metaChunk its page hash map). These functions move each into a file named by its
// content and load it from the same place in the page, so it still runs in the same order and
// before paint, and check that no page is left with inline code.
//
// Pages are read with parse5, a parser that follows the HTML standard, so what counts as a tag, an
// attribute or a script is what a browser sees: character references are decoded, and the text in
// <textarea>, <title>, scripts and comments is not markup.
import { createHash } from 'node:crypto'
import { parse, type DefaultTreeAdapterTypes } from 'parse5'

type Element = DefaultTreeAdapterTypes.Element
type ParentNode = DefaultTreeAdapterTypes.ParentNode

/** A script file to write into the site, at `path` relative to the output folder. */
export interface ScriptFile {
  readonly path: string
  readonly code: string
}

/** The HTML standard's JavaScript MIME types: a script whose type is one of these is classic. */
const JAVASCRIPT_TYPES = new Set([
  'application/ecmascript', 'application/javascript', 'application/x-ecmascript', 'application/x-javascript',
  'text/ecmascript', 'text/javascript', 'text/javascript1.0', 'text/javascript1.1', 'text/javascript1.2',
  'text/javascript1.3', 'text/javascript1.4', 'text/javascript1.5', 'text/jscript', 'text/livescript',
  'text/x-ecmascript', 'text/x-javascript',
])

/** Attributes that hold a URL a `javascript:` scheme would run from. */
const URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'data'])

/**
 * The `<script>` attributes the HTML standard applies only to a script with a `src`: how and when
 * it is fetched (`async`, `defer`, `blocking`, `crossorigin`, `referrerpolicy`, `fetchpriority`),
 * checked (`integrity`) and decoded (the obsolete `charset`). An inline script ignores them all,
 * so a moved script leaves them out and runs as it did inline: in place, and decoded as UTF-8, the
 * encoding its file is written in and the page's own. `type`, `language` and `nomodule` mean the
 * same either way and are kept, as are attributes that aren't about the script, such as `id`.
 */
const INLINE_ONLY_IGNORED = new Set(['async', 'defer', 'blocking', 'crossorigin', 'referrerpolicy', 'fetchpriority', 'integrity', 'charset'])

const SVG = 'http://www.w3.org/2000/svg'

/** Every element under `node`, in document order, the contents of `<template>`s included. */
function* elements(node: ParentNode): Generator<Element> {
  for (const child of node.childNodes) {
    if (!('tagName' in child)) continue
    yield child
    if (child.tagName === 'template') yield* elements((child as DefaultTreeAdapterTypes.Template).content)
    yield* elements(child)
  }
}

const attribute = (el: Element, name: string): string | undefined => el.attrs.find((a) => a.name === name)?.value

const text = (el: Element): string => el.childNodes.map((n) => ('value' in n && n.nodeName === '#text' ? n.value : '')).join('')

/**
 * What a `<script>` does, by the HTML standard's rules ("prepare the script element"): nothing
 * inline (it has a `src`, or no text), run as a classic script or a module, import modules, give
 * speculation rules, or nothing at all, being a data block (JSON, a template).
 */
function scriptKind(el: Element): 'none' | 'classic' | 'module' | 'importmap' | 'speculationrules' | 'data' {
  // An SVG script loads from `href`; an HTML one only from `src`.
  const source = el.namespaceURI === SVG ? el.attrs.some((a) => a.name === 'href') : attribute(el, 'src') !== undefined
  if (source || text(el) === '') return 'none'
  const type = attribute(el, 'type')
  const language = attribute(el, 'language')
  let name: string
  if (type !== undefined) {
    if (type === '') return 'classic'
    name = type
  } else if (language !== undefined) {
    if (language === '') return 'classic'
    name = `text/${language}`
  } else {
    return 'classic'
  }
  name = name.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, '').toLowerCase()
  if (JAVASCRIPT_TYPES.has(name)) return 'classic'
  if (name === 'module' || name === 'importmap' || name === 'speculationrules') return name
  return 'data'
}

/** Whether a URL attribute's value is a `javascript:` URL, as the browser's URL parser reads it. */
function isJavaScriptUrl(value: string): boolean {
  try {
    return new URL(value, 'https://docs.iioengine.com/').protocol === 'javascript:'
  } catch {
    return false
  }
}

const escapeAttribute = (value: string): string => value.replaceAll('&', '&amp;').replaceAll('"', '&quot;')

/**
 * Replaces every inline classic script in `html` with one that loads the same code from
 * `<base>assets/inline.<hash>.js`, keeping its other attributes, and returns the files to write.
 * The same code always gets the same file, so pages share them and browsers cache them. The rest
 * of the page is left exactly as it was.
 *
 * Some inline scripts can't be moved without changing what they do, so they fail the build
 * instead: put them in a file of their own in `docs/public/`.
 * - A module, or a classic script that may call `import()`: its relative imports would resolve from
 *   `assets/` instead of the page. Any script that mentions `import` at all is refused, since
 *   telling a call from a comment or a string would take a JavaScript parser.
 * - An import map or speculation rules, which can't load from a file, and an SVG script.
 */
export function externalizeScripts(html: string, base: string): { html: string; files: ScriptFile[] } {
  const files: ScriptFile[] = []
  const edits: { start: number; end: number; replacement: string }[] = []
  for (const el of elements(parse(html, { sourceCodeLocationInfo: true }))) {
    if (el.tagName !== 'script') continue
    const kind = scriptKind(el)
    if (kind === 'none' || kind === 'data') continue
    const code = text(el)
    const where = html.slice(el.sourceCodeLocation!.startOffset, el.sourceCodeLocation!.startOffset + 80)
    if (el.namespaceURI === SVG) throw new Error(`iio docs: an inline SVG script cannot be moved to a file: ${where}`)
    if (kind !== 'classic') throw new Error(`iio docs: an inline ${kind} script cannot be moved to a file: ${where}`)
    if (/\bimport\b/.test(code)) {
      throw new Error(
        `iio docs: an inline script that may import cannot be moved to a file, since its relative imports would resolve from assets/ instead of the page: ${where}`,
      )
    }
    const path = `assets/inline.${createHash('sha256').update(code).digest('hex').slice(0, 16)}.js`
    files.push({ path, code })
    const attributes = el.attrs
      .filter((a) => !INLINE_ONLY_IGNORED.has(a.name))
      .map((a) => (a.value === '' ? ` ${a.name}` : ` ${a.name}="${escapeAttribute(a.value)}"`))
      .join('')
    const { startOffset, endOffset } = el.sourceCodeLocation!
    edits.push({ start: startOffset, end: endOffset, replacement: `<script${attributes} src="${base}${path}"></script>` })
  }
  let out = html
  for (const { start, end, replacement } of edits.reverse()) out = out.slice(0, start) + replacement + out.slice(end)
  return { html: out, files }
}

/**
 * The inline code left in `html` that a CSP without 'unsafe-inline' blocks, for the check: inline
 * scripts that would run, event handler attributes (`onclick`), `javascript:` URLs, and the same
 * in an iframe's `srcdoc`.
 */
export function inlineCode(html: string): string[] {
  const found: string[] = []
  for (const el of elements(parse(html))) {
    const tag = `<${el.tagName}${el.attrs.map((a) => ` ${a.prefix ? `${a.prefix}:` : ''}${a.name}="${a.value}"`).join('')}>`.slice(0, 80)
    if (el.tagName === 'script' && !['none', 'data'].includes(scriptKind(el))) found.push(tag)
    for (const { name, value } of el.attrs) {
      if (name.startsWith('on') || (URL_ATTRIBUTES.has(name) && isJavaScriptUrl(value))) {
        found.push(tag)
        break
      }
    }
    const srcdoc = el.tagName === 'iframe' ? attribute(el, 'srcdoc') : undefined
    if (srcdoc) found.push(...inlineCode(srcdoc).map((code) => `${tag} srcdoc: ${code}`))
  }
  return found
}
