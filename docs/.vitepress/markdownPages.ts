// The site publishes each page as Markdown too, for agents (vitepress-plugin-llms), and writes a
// folder's index page beside the folder: architecture/index.md comes out as /architecture.md. A
// relative link is resolved from where the page is served, so from there `iio-game-state-model.md` would be
// /iio-game-state-model.md, and a link to `index.md` from a page in the folder would find nothing. These
// functions put that right after the build: the page is also written at <folder>/index.md, as
// its source is, and the copy beside the folder has its relative links pointed into the folder.
// /llms-full.txt joins every page into one file, where a relative link has nothing to be relative
// to, so its links are made whole addresses on the site.
import { existsSync } from 'node:fs'
import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join, posix } from 'node:path'

/** A Markdown link or image target: `](target)` or `](target "title")`. */
const LINK = /(\]\()([^)\s]+)((?:\s+"[^"]*")?\))/g
/** A target that names a place by itself: a scheme, `//host`, a path from the site root, or `#heading`. */
const ABSOLUTE = /^(?:[a-z][a-z0-9+.-]*:|\/|#)/i

/** `markdown` with every link target outside a code block passed through `change`. */
function mapLinks(markdown: string, change: (target: string) => string): string {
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
      return line.replace(LINK, (_whole: string, open: string, target: string, close: string) => `${open}${change(target)}${close}`)
    })
    .join('\n')
}

/**
 * `markdown`, written for a page inside `folder`, as it must read when served from beside the
 * folder: every relative link is resolved from the folder. Code blocks are left as they are.
 */
export function linksFromBeside(markdown: string, folder: string): string {
  return mapLinks(markdown, (target) => (ABSOLUTE.test(target) ? target : posix.normalize(posix.join(folder, target))))
}

/** The line that starts a page in the combined file, giving the address of its Markdown copy. */
const PAGE_URL = /^url: (\S+)$/

/**
 * The combined file (`/llms-full.txt`) with every link a whole address on `domain`, since the
 * file has no folder for a relative link to start from. Each page is resolved from where its
 * source is: a page whose address is `<folder>.md`, for a folder in `indexFolders` (paths from
 * the site root), is that folder's index page. Links within a page (`#heading`) and to other
 * sites are left as they are.
 */
export function wholeLinks(combined: string, domain: string, indexFolders: readonly string[]): string {
  const root = `${domain.replace(/\/+$/, '')}/`
  // Pages are divided by a block of `---`, `url: …`, `---`.
  const lines = combined.split('\n')
  const out: string[] = []
  let page: string[] = []
  let base = root
  const flush = (): void => {
    const from = base
    out.push(mapLinks(page.join('\n'), (target) => (/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(target) ? target : new URL(target, from).href)))
    page = []
  }
  for (let i = 0; i < lines.length; i++) {
    const url = lines[i - 1] === '---' && lines[i + 1] === '---' ? PAGE_URL.exec(lines[i] ?? '')?.[1] : undefined
    if (url?.startsWith(root)) {
      flush()
      const path = url.slice(root.length)
      const folder = path.replace(/\.md$/, '')
      base = indexFolders.includes(folder) ? `${root}${folder}/` : url
    }
    page.push(lines[i] ?? '')
  }
  flush()
  return out.join('\n')
}

/**
 * Puts right every index page under `outDir` that was written beside its folder, and the links
 * of the combined file, on the site at `domain`. Returns the folders whose index page it put
 * right, as paths from `outDir`.
 */
export async function fixIndexPages(outDir: string, domain: string): Promise<string[]> {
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
  const combined = join(outDir, 'llms-full.txt')
  if (existsSync(combined)) await writeFile(combined, wholeLinks(await readFile(combined, 'utf8'), domain, fixed), 'utf8')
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
 * The links in the Markdown pages under `outDir`, and in the lists for agents (`llms.txt`,
 * `llms-full.txt`), that lead nowhere on the site, one line each. A link to `domain` is followed
 * as a link to the site; links to other sites are not followed, and code blocks are not read.
 */
export async function deadMarkdownLinks(outDir: string, domain: string): Promise<string[]> {
  const root = domain.replace(/\/+$/, '')
  const dead: string[] = []
  for (const file of (await readdir(outDir, { recursive: true })).sort()) {
    if (!file.endsWith('.md') && file !== 'llms.txt' && file !== 'llms-full.txt') continue
    const page = file.split('\\').join('/')
    mapLinks(await readFile(join(outDir, file), 'utf8'), (target) => {
      const local = target === root || target.startsWith(`${root}/`) ? target.slice(root.length) || '/' : target
      if (!/^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(local) && !served(outDir, page, local)) dead.push(`${page}: ${target}`)
      return target
    })
  }
  return dead
}
