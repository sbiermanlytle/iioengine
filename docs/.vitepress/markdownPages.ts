// The site publishes each page as Markdown too, for agents (vitepress-plugin-llms), and writes a
// folder's index page beside the folder: architecture/index.md comes out as /architecture.md. A
// relative link is resolved from where the page is served, so from there `tops.md` would be
// /tops.md, and a link to `index.md` from a page in the folder would find nothing. These
// functions put that right after the build: the page is also written at <folder>/index.md, as
// its source is, and the copy beside the folder has its relative links pointed into the folder.
import { existsSync } from 'node:fs'
import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join, posix } from 'node:path'

/** A Markdown link or image target: `](target)` or `](target "title")`. */
const LINK = /(\]\()([^)\s]+)((?:\s+"[^"]*")?\))/g
/** A target that names a place by itself: a scheme, `//host`, a path from the site root, or `#heading`. */
const ABSOLUTE = /^(?:[a-z][a-z0-9+.-]*:|\/|#)/i

/**
 * `markdown`, written for a page inside `folder`, as it must read when served from beside the
 * folder: every relative link is resolved from the folder. Code blocks are left as they are.
 */
export function linksFromBeside(markdown: string, folder: string): string {
  let fence: string | null = null
  return markdown
    .split('\n')
    .map((line) => {
      const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1]
      if (mark) {
        if (fence === null) fence = mark
        else if (mark.startsWith(fence)) fence = null
        return line
      }
      if (fence !== null) return line
      return line.replace(LINK, (whole: string, open: string, target: string, close: string) =>
        ABSOLUTE.test(target) ? whole : `${open}${posix.normalize(posix.join(folder, target))}${close}`,
      )
    })
    .join('\n')
}

/**
 * Puts right every index page under `outDir` that was written beside its folder. Returns the
 * folders it did this for, as paths from `outDir`.
 */
export async function fixIndexPages(outDir: string): Promise<string[]> {
  const fixed: string[] = []
  for (const file of (await readdir(outDir, { recursive: true })).sort()) {
    if (!file.endsWith('.md')) continue
    const folder = file.slice(0, -'.md'.length)
    const inside = join(outDir, folder)
    if (!existsSync(inside) || !(await stat(inside)).isDirectory() || existsSync(join(inside, 'index.md'))) continue
    const markdown = await readFile(join(outDir, file), 'utf8')
    await writeFile(join(inside, 'index.md'), markdown, 'utf8')
    await writeFile(join(outDir, file), linksFromBeside(markdown, posix.basename(folder.split('\\').join('/'))), 'utf8')
    fixed.push(folder.split('\\').join('/'))
  }
  return fixed
}

/** Whether a link target from the page at `page` names something the site serves. */
function served(outDir: string, page: string, target: string): boolean {
  const path = decodeURI(target.split(/[?#]/)[0] ?? '')
  if (path === '') return true
  const at = path.startsWith('/') ? join(outDir, path) : join(outDir, posix.dirname(page), path)
  // With clean URLs a page is served with or without its ending, and a folder serves its index.
  return [at, `${at}.html`, `${at}.md`, join(at, 'index.html')].some((file) => existsSync(file))
}

/**
 * The links in the Markdown pages under `outDir` that lead nowhere on the site, one line each.
 * Links to other sites are not followed, and code blocks are not read.
 */
export async function deadMarkdownLinks(outDir: string): Promise<string[]> {
  const dead: string[] = []
  for (const file of (await readdir(outDir, { recursive: true })).sort()) {
    if (!file.endsWith('.md')) continue
    const page = file.split('\\').join('/')
    let fence: string | null = null
    for (const line of (await readFile(join(outDir, file), 'utf8')).split('\n')) {
      const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1]
      if (mark) {
        if (fence === null) fence = mark
        else if (mark.startsWith(fence)) fence = null
        continue
      }
      if (fence !== null) continue
      for (const [, , target = ''] of line.matchAll(LINK)) {
        if (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(target)) continue
        if (!served(outDir, page, target)) dead.push(`${page}: ${target}`)
      }
    }
  }
  return dead
}
