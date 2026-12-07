// docs.iioengine.com's Content-Security-Policy allows scripts from the site itself and no inline
// ones (script-src 'self', no hashes), so the built pages carry none. VitePress writes a few small
// inline scripts into every page (the dark-mode check that runs before paint, a macOS check, and
// without metaChunk its page hash map). These functions move each into a file named by its
// content and load it from the same place in the page, so it still runs in the same order and
// before paint, and check that no page is left with one.
import { createHash } from 'node:crypto'

/** A `<script>` element: its attributes and its content. */
const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi

/** `type`s whose content is data, not code; the CSP doesn't apply to them. */
const DATA_TYPES = new Set(['application/json', 'application/ld+json', 'text/plain', 'text/template'])

/** A script file to write into the site, at `path` relative to the output folder. */
export interface ScriptFile {
  readonly path: string
  readonly code: string
}

/** Whether a script with these attributes and content runs inline (a CSP without hashes blocks it). */
function runsInline(attributes: string, content: string): boolean {
  if (/\ssrc\s*=/i.test(` ${attributes}`)) return false
  if (content.trim() === '') return false
  const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attributes)?.[1]?.toLowerCase()
  return type === undefined || !DATA_TYPES.has(type)
}

/**
 * Replaces every inline script in `html` with one that loads the same code from
 * `<base>assets/inline.<hash>.js`, keeping its other attributes, and returns the files to write.
 * The same code always gets the same file, so pages share them and browsers cache them.
 */
export function externalizeScripts(html: string, base: string): { html: string; files: ScriptFile[] } {
  const files: ScriptFile[] = []
  const out = html.replace(SCRIPT, (element, attributes: string, content: string) => {
    if (!runsInline(attributes, content)) return element
    if (/\btype\s*=\s*["']?importmap/i.test(attributes)) {
      throw new Error('iio docs: an inline import map cannot be moved to a file')
    }
    const hash = createHash('sha256').update(content).digest('hex').slice(0, 16)
    const path = `assets/inline.${hash}.js`
    files.push({ path, code: content })
    return `<script${attributes} src="${base}${path}"></script>`
  })
  return { html: out, files }
}

/** A start tag, with its attributes; attribute values may be quoted, unquoted or left out. */
const START_TAG = /<[a-zA-Z][^\s/>]*((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?|\s*\/)*)\s*>/g

/** One attribute of a start tag: its name and its value, without quotes. */
const ATTRIBUTE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g

/**
 * The inline code left in `html` that a CSP without 'unsafe-inline' blocks, for the check: inline
 * scripts, event handler attributes (`onclick="..."`, `onclick=go()`) and `javascript:` URLs.
 */
export function inlineCode(html: string): string[] {
  const found: string[] = []
  for (const [element, attributes = '', content = ''] of html.matchAll(SCRIPT)) {
    if (runsInline(attributes, content)) found.push(element.slice(0, 80))
  }
  for (const [tag, attributes = ''] of html.matchAll(START_TAG)) {
    for (const [, name = '', ...values] of attributes.matchAll(ATTRIBUTE)) {
      const value = values.find((v) => v !== undefined) ?? ''
      if (/^on/i.test(name) || /^\s*javascript:/i.test(value)) found.push(tag.slice(0, 80))
    }
  }
  return found
}
