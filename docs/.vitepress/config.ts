// docs.iioengine.com: the guide pages in docs/ and the API reference TypeDoc writes into docs/api/
// (`npm run docs:build` runs TypeDoc first). The contributor docs beside them (dated records
// and the dev guides) stay out of the site.
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type DefaultTheme } from 'vitepress'
import llmstxt from 'vitepress-plugin-llms'
import { externalizeScripts, inlineCode } from './externalScripts'
import { deadMarkdownLinks, fixIndexPages } from './markdownPages'

const root = fileURLToPath(new URL('../../', import.meta.url))
const { version, description } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as {
  version: string
  description: string
}
const apiSidebar = JSON.parse(
  await readFile(fileURLToPath(new URL('../api/typedoc-sidebar.json', import.meta.url)), 'utf8'),
) as DefaultTheme.SidebarItem[]

const REPO = 'https://github.com/sbiermanlytle/iioengine'
/** Where the site is served. */
const DOMAIN = 'https://docs.iioengine.com'
const KIT = 'https://cdn.iioinc.com/iio-sites'

const guide: DefaultTheme.SidebarItem[] = [
  {
    text: 'Introduction',
    items: [
      { text: 'Getting started', link: '/' },
      { text: 'Concepts', link: '/guide/concepts' },
    ],
  },
  {
    text: 'Tutorials',
    items: [
      { text: 'All tutorials', link: '/tutorials/' },
      { text: 'Quick start', link: '/tutorials/quick-start' },
      { text: 'Tic-tac-toe', link: '/tutorials/tic-tac-toe' },
      { text: 'Snake', link: '/tutorials/snake' },
      { text: 'Platformer', link: '/tutorials/platformer' },
      { text: 'Isometric explorer', link: '/tutorials/isometric-explorer' },
    ],
  },
  {
    text: 'Views',
    items: [
      { text: 'Top-down', link: '/guide/top-down' },
      { text: 'Three-quarter', link: '/guide/three-quarter' },
      { text: 'Isometric', link: '/guide/isometric' },
      { text: 'Side-scroller', link: '/guide/side-scroller' },
      { text: 'Racer', link: '/guide/racer' },
    ],
  },
  {
    text: 'Building a game',
    items: [
      { text: 'Entities and drawing', link: '/guide/entities' },
      { text: 'Behaviours', link: '/guide/behaviours' },
      { text: 'Collisions', link: '/guide/collisions' },
      { text: 'Input', link: '/guide/input' },
      { text: 'Assets and sound', link: '/guide/assets' },
      { text: 'Camera', link: '/guide/camera' },
      { text: 'Physics with Box2D', link: '/guide/physics' },
    ],
  },
  {
    text: 'Architecture',
    items: [
      { text: 'Overview', link: '/architecture/' },
      { text: 'Choosing a game state model', link: '/architecture/game-state-model' },
      { text: 'A custom game state model', link: '/architecture/custom-game-state-model' },
      { text: 'Drawing', link: '/architecture/drawing' },
      { text: 'The kernel', link: '/architecture/kernel' },
      { text: 'The linter', link: '/architecture/linter' },
      { text: 'Agent docs', link: '/architecture/agent-docs' },
      { text: 'The test kit', link: '/architecture/test-kit' },
      { text: 'Formats and MCP', link: '/architecture/formats-and-mcp' },
      { text: 'Private layers', link: '/architecture/private-layers' },
    ],
  },
  {
    text: 'More',
    items: [
      { text: 'Coding agents', link: '/guide/coding-agents' },
      { text: 'Coming from iio Engine 1', link: '/guide/iio1' },
      { text: 'Changelog', link: '/changelog' },
      { text: 'API reference', link: '/api/' },
    ],
  },
]

// VitePress checks links in pages but not in the sidebar, so check those here: a guide page that
// is renamed or removed fails the build.
for (const { link } of guide.flatMap((group) => group.items ?? [])) {
  if (!link || link.startsWith('/api/')) continue
  const page = link.endsWith('/') ? `${link.slice(1)}index.md` : `${link.slice(1)}.md`
  if (!existsSync(join(root, 'docs', page))) throw new Error(`iio docs: the sidebar links to ${link}, which has no ${page}`)
}

export default defineConfig({
  title: 'iio Engine Docs',
  description,
  lang: 'en',
  cleanUrls: true,
  // The site data and page hash map go in one script file rather than inline in every page, where
  // they would change with every build. transformHtml below moves the rest out of the pages.
  metaChunk: true,
  appearance: 'dark',
  lastUpdated: false,
  srcExclude: ['dev-logs/**', '*-plan.md', 'dev-guides.md', 'dev-guides/**', 'package.json'],
  sitemap: { hostname: DOMAIN },
  head: [
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${KIT}/favicon.svg` }],
    [
      'link',
      { rel: 'preload', href: `${KIT}/fonts/agency-fb-regular.woff2`, as: 'font', type: 'font/woff2', crossorigin: '' },
    ],
    // Google Analytics, only on docs.iioengine.com (see public/analytics.js).
    ['script', { src: '/analytics.js', defer: '' }],
  ],
  themeConfig: {
    nav: [
      { text: 'Guide', link: '/', activeMatch: '^/($|guide/|architecture/|changelog)' },
      { text: 'Tutorials', link: '/tutorials/', activeMatch: '^/tutorials/' },
      { text: 'API', link: '/api/', activeMatch: '^/api/' },
      {
        text: `v${version}`,
        items: [
          { text: 'Changelog', link: '/changelog' },
          { text: 'npm', link: 'https://www.npmjs.com/package/iioengine' },
          { text: 'iio Engine 1 docs', link: 'https://v14.iioengine.com' },
        ],
      },
      { text: 'iioengine.com', link: 'https://iioengine.com' },
    ],
    // The guide first: llms.txt lists the pages in this order.
    sidebar: {
      '/': guide,
      '/api/': [{ text: 'API reference', link: '/api/', items: apiSidebar }],
    },
    socialLinks: [{ icon: 'github', link: REPO }],
    search: { provider: 'local' },
    outline: { level: [2, 3] },
    footer: {
      message: 'Released under the MIT license.',
      copyright: `Copyright © 2013–${new Date().getFullYear()} Sebastian Bierman-Lytle`,
    },
  },
  vite: {
    // The local search index is one chunk of about 600 KB, loaded only when search opens.
    build: { chunkSizeWarningLimit: 1000 },
    plugins: [
      llmstxt({
        domain: DOMAIN,
        // index.md is Getting started, not an empty home page.
        excludeIndexPage: false,
        description: 'A 2D game engine for browser games, in TypeScript.',
        details: `Version ${version}. The guide that ships in the npm package, written for coding agents, is at https://docs.iioengine.com/GUIDE.md.`,
      }),
    ],
    resolve: {
      alias: [
        // Tutorial steps and demos import the package by name, as a game would (LiveDemo.vue runs
        // them); this points it at the working tree, as the root's vite.config.ts does.
        { find: /^iioengine$/, replacement: join(root, 'src/index.ts') },
        // The header's title is the iio block, as on iioengine.com (theme/NavBarTitle.vue), in
        // place of the default theme's.
        {
          find: /^.*\/VPNavBarTitle\.vue$/,
          replacement: fileURLToPath(new URL('./theme/NavBarTitle.vue', import.meta.url)),
        },
      ],
    },
  },
  // The docs' Content-Security-Policy allows no inline scripts, so each one VitePress writes into a
  // page (the dark-mode check, among others) is moved into a file and loaded from the same place
  // (externalScripts.ts).
  async transformHtml(html, _page, { siteConfig }) {
    const { html: out, files } = externalizeScripts(html, siteConfig.site.base)
    for (const file of files) {
      const path = join(siteConfig.outDir, file.path)
      await mkdir(dirname(path), { recursive: true })
      await writeFile(path, file.code, 'utf8')
    }
    return out
  },
  async buildEnd(site) {
    // The agents' guide that ships in the package, served at /GUIDE.md from the one copy at the root.
    await copyFile(join(root, 'GUIDE.md'), join(site.outDir, 'GUIDE.md'))

    // The Markdown copy of a folder's index page is written beside the folder; make its links,
    // the links to it, and the links in the combined llms-full.txt work (markdownPages.ts).
    await fixIndexPages(site.outDir, DOMAIN)
    const dead = await deadMarkdownLinks(site.outDir, DOMAIN)
    if (dead.length) throw new Error(`iio docs: links in the published Markdown that lead nowhere:\n${dead.join('\n')}`)

    // No page may be left with inline code: the CSP would block it.
    const pages = (await readdir(site.outDir, { recursive: true })).filter((f) => f.endsWith('.html'))
    const left = []
    for (const page of pages) {
      for (const code of inlineCode(await readFile(join(site.outDir, page), 'utf8'))) left.push(`${page}: ${code}`)
    }
    if (left.length) throw new Error(`iio docs: inline scripts the CSP would block:\n${left.join('\n')}`)
  },
})
