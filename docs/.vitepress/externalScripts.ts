// docs.iioengine.com's Content-Security-Policy allows scripts from the site itself and no inline
// ones (script-src 'self', no hashes), so the built pages carry none. VitePress writes a few small
// inline scripts into every page (the dark-mode check that runs before paint, a macOS check, and
// without metaChunk its page hash map). These functions move each into a file named by its
// content and load it from the same place in the page, so it still runs in the same order and
// before paint, and check that no page is left with inline code.
import { createHash } from 'node:crypto'

/** A `<script>` element: its attributes and its content. */
const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi

/** What the browser never reads as markup: script and style contents, and comments. */
const NOT_MARKUP = /<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<!--[\s\S]*?-->/gi

/** A start tag, with its attributes; attribute values may be quoted, unquoted or left out. */
const START_TAG = /<[a-zA-Z][^\s/>]*((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?|\s*\/)*)\s*>/g

/** One attribute of a start tag: its name and its value, without quotes. */
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g

/** `type`s whose content is data, not code; the CSP doesn't apply to them. */
const DATA_TYPES = new Set(['application/json', 'application/ld+json', 'text/plain', 'text/template'])

/** Attributes that hold a URL a `javascript:` scheme would run from. */
const URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'xlink:href', 'data'])

/**
 * The named character references that stand for ASCII punctuation or whitespace, which could spell
 * out a `javascript:` scheme. No named reference stands for an ASCII letter.
 */
const NAMED: Record<string, string> = {
  tab: '\t', newline: '\n', colon: ':', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>',
  sol: '/', bsol: '\\', num: '#', excl: '!', lpar: '(', rpar: ')', semi: ';', period: '.', comma: ',',
}

/** A script file to write into the site, at `path` relative to the output folder. */
export interface ScriptFile {
  readonly path: string
  readonly code: string
}

/** Decodes the character references in an attribute value that matter to the checks here. */
function decode(value: string): string {
  return value.replace(/&(?:#x([0-9a-f]+)|#([0-9]+)|([a-z]+));?/gi, (ref, hex?: string, dec?: string, name?: string) => {
    if (hex !== undefined || dec !== undefined) {
      const code = hex !== undefined ? parseInt(hex, 16) : parseInt(dec!, 10)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '�'
    }
    return NAMED[name!.toLowerCase()] ?? ref
  })
}

/** A start tag's attributes, by lower-case name, with their values decoded. */
function attributesOf(attributes: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const [, name = '', ...values] of attributes.matchAll(ATTRIBUTE)) {
    const key = name.toLowerCase()
    if (!out.has(key)) out.set(key, decode(values.find((v) => v !== undefined) ?? ''))
  }
  return out
}

/** Whether a script with these attributes and content runs inline (a CSP without hashes blocks it). */
function runsInline(attributes: Map<string, string>, content: string): boolean {
  if (attributes.has('src') || content.trim() === '') return false
  const type = attributes.get('type')?.trim().toLowerCase()
  return !type || !DATA_TYPES.has(type)
}

/** Whether a URL attribute's value is a `javascript:` URL, as the browser's URL parser reads it. */
function isJavaScriptUrl(value: string): boolean {
  try {
    return new URL(value, 'https://docs.iioengine.com/').protocol === 'javascript:'
  } catch {
    return false
  }
}

/**
 * Replaces every inline script in `html` with one that loads the same code from
 * `<base>assets/inline.<hash>.js`, keeping its other attributes, and returns the files to write.
 * The same code always gets the same file, so pages share them and browsers cache them.
 *
 * A moved script's relative imports would resolve from `assets/` instead of the page, so an
 * inline module script, or a script that calls `import()`, is refused rather than moved: put it in
 * a file of its own in `docs/public/`. So is an import map, which can't load from a file.
 */
export function externalizeScripts(html: string, base: string): { html: string; files: ScriptFile[] } {
  const files: ScriptFile[] = []
  const out = html.replace(SCRIPT, (element, attributes: string, content: string) => {
    const attrs = attributesOf(attributes)
    if (!runsInline(attrs, content)) return element
    const type = attrs.get('type')?.trim().toLowerCase()
    if (type === 'importmap') throw new Error('iio docs: an inline import map cannot be moved to a file')
    if (type === 'module' || /\bimport\s*\(/.test(content)) {
      throw new Error(
        `iio docs: an inline script that imports cannot be moved to a file, since its relative imports would resolve from assets/ instead of the page: ${element.slice(0, 80)}`,
      )
    }
    const hash = createHash('sha256').update(content).digest('hex').slice(0, 16)
    const path = `assets/inline.${hash}.js`
    files.push({ path, code: content })
    return `<script${attributes} src="${base}${path}"></script>`
  })
  return { html: out, files }
}

/**
 * The inline code left in `html` that a CSP without 'unsafe-inline' blocks, for the check: inline
 * scripts, event handler attributes (`onclick="..."`, `onclick=go()`) and `javascript:` URLs.
 * Script and style contents and comments aren't markup, so text there that looks like a tag is
 * not checked.
 */
export function inlineCode(html: string): string[] {
  const found: string[] = []
  for (const [element, attributes = '', content = ''] of html.matchAll(SCRIPT)) {
    if (runsInline(attributesOf(attributes), content)) found.push(element.slice(0, 80))
  }
  for (const [tag, attributes = ''] of html.replace(NOT_MARKUP, '').matchAll(START_TAG)) {
    for (const [name, value] of attributesOf(attributes)) {
      if (name.startsWith('on') || (URL_ATTRIBUTES.has(name) && isJavaScriptUrl(value))) {
        found.push(tag.slice(0, 80))
        break
      }
    }
  }
  return found
}
