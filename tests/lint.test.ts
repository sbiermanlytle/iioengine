// `npx iioengine lint` (lint/): the import reader, the layer, kind and size rules, the config
// parser, and the command run in a temporary project as a game would run it.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { assertionFindings } from '../lint/assertions.mjs'
import { parseConfig } from '../lint/config.mjs'
import { lint, formatFinding, type Config } from '../lint/index.mjs'
import { importFindings, kindFinding, layerFinding, layerOf, lineCount, sizeFinding } from '../lint/layers.mjs'
import { declareFindings, engineFindings, nameFindings, referenceFindings, uncheckedFindings } from '../lint/pure.mjs'
import { cssImportsOf, importsOf } from '../lint/scan.mjs'

const RAW = {
  layers: {
    core: { pure: true },
    world: { imports: ['core'], pure: true },
    sim: { imports: ['core', 'world'], pure: true },
    assets: { imports: ['core', 'world'] },
    render: { imports: ['core', 'world', 'sim', 'assets'] },
    game: { imports: ['core', 'world', 'sim'], files: ['src/render/pick', 'src/render/scene'] },
    ui: { imports: ['core', 'world', 'sim', 'game'] },
  },
}

function configOf(raw: unknown): Config {
  const parsed = parseConfig(raw)
  if (!parsed.config) throw new Error(parsed.errors.join('; '))
  return parsed.config
}
const config = configOf(RAW)

/** How many findings the layer rule has for `source` at `path`. */
const problems = (path: string, source: string) => importFindings(path, source, config).length
/** Specifiers of the imports of `source` that name one module. */
const exact = (source: string) =>
  importsOf(source)
    .filter((found) => found.kind === 'exact')
    .map((found) => found.specifier)

describe('reading imports', () => {
  it('reads import and re-export specifiers, with their lines', () => {
    const source = `import { a } from "./a";\nimport type { B } from "../world/b";\nexport { c } from "./c";\nimport "./side.css";\nexport * from './d'\nexport type { E } from './e'\nimport def, * as all from "./f"\n`
    expect(exact(source)).toEqual(['./a', '../world/b', './c', './side.css', './d', './e', './f'])
    expect(importsOf(source).map((found) => found.line)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('reads dynamic imports, import types, require, and imports with a comment inside', () => {
    expect(exact(`export const load = () => import("../render/x");`)).toEqual(['../render/x'])
    expect(exact('export const load = () => import(`../render/x`);')).toEqual(['../render/x'])
    expect(exact(`type T = import("../render/x").T;`)).toEqual(['../render/x'])
    expect(exact(`import { a } /* "why" */ from "../render/x";`)).toEqual(['../render/x'])
    expect(exact(`import {\n  a,\n  b,\n} from "../render/x";`)).toEqual(['../render/x'])
    expect(exact(`import x = require("../render/x");`)).toEqual(['../render/x'])
  })

  it('does not read an import out of a comment, a string, a template or a regular expression', () => {
    expect(importsOf(`// import { a } from "../render/x";\n/*\nimport { b } from "../ui/y";\n*/`)).toEqual([])
    expect(importsOf('const text = `\nimport { a } from "../render/x";\n`;')).toEqual([])
    expect(importsOf(`const text = 'import { a } from "../render/x"';`)).toEqual([])
    expect(importsOf(String.raw`export const pattern = /import "..\/ui\/hud"/;`)).toEqual([])
    expect(importsOf('const a = `${`import("../ui/x")`}`')).toEqual([])
    expect(importsOf(String.raw`if (found) /import "..\/ui\/hud"/.test(text)`)).toEqual([])
    expect(importsOf(String.raw`while (next()) /import "..\/ui\/hud"/.test(text)`)).toEqual([])
  })

  it('reads the code inside a template, on its own line', () => {
    expect(exact('const a = `${await import("../ui/x")} and ${`${import("../ui/y")}`}`')).toEqual(['../ui/x', '../ui/y'])
    expect(importsOf('const a = `\n${\nimport("../ui/x")}`')[0]?.line).toBe(3)
  })

  it('reads on after a division by what is in brackets', () => {
    expect(exact('const a = (b + c) / 2; const d = e / (f); void import("./a")')).toEqual(['./a'])
    expect(exact('const a = x.if(b) / 2; void import("./a"); const d = 1 / 2')).toEqual(['./a'])
  })

  it('reads the code in a template past a comment', () => {
    expect(exact('const a = `use ${ /* } */ import("../ui/x") }`')).toEqual(['../ui/x'])
    expect(exact("const a = `use ${\n  // don't wait }\n  import('../ui/x')\n}`")).toEqual(['../ui/x'])
  })

  it('reads on after a division it cannot tell from a regular expression', () => {
    expect(importsOf('const a = b as Score<number> / 2\nimport("./a")')).toEqual([{ kind: 'exact', specifier: './a', line: 2 }])
    expect(exact('const a = (b as Score<number>) / 2; import("./a")')).toEqual(['./a'])
    expect(importsOf(String.raw`const a = b > /[/]import "..\/ui\/hud"/.test(text)`)).toEqual([])
  })

  it('reads on after a private member with the name of a keyword', () => {
    for (const word of ['break', 'continue', 'return']) {
      expect(exact(`class A { #${word} = 4; go() { const a = this.#${word} / 2; return import("./a") } }`)).toEqual(['./a'])
    }
  })

  it('reads a regular expression after a break or a continue', () => {
    for (const word of ['break', 'continue']) {
      expect(importsOf(`for (;;) { ${word}\n/import ".\\/a"/.test(text) }`)).toEqual([])
    }
  })

  it('does not take a call of a private method named import for an import', () => {
    expect(importsOf('class A { #import(path: string) {}\n  load = () => this.#import(path)\n  go() { return this.#import("./a") } }')).toEqual([])
  })

  it('reads a regular expression after a block', () => {
    expect(importsOf(String.raw`if (found) {} /import "..\/ui\/hud"/.test(text)`)).toEqual([])
  })

  describe('in a file with JSX', () => {
    const exactJsx = (source: string) => importsOf(source, true).map((found) => found.specifier)

    it('reads the code around and inside an element, and not its text', () => {
      for (const text of ["It's ready", 'Press ` to open', 'src/* files', 'see https://iioengine.com', '"', 'import "../ui/no"', 'if (a) /b']) {
        expect(exactJsx(`const a = <p>${text}</p>; void import("./a")`)).toEqual(['./a'])
        expect(exactJsx(`const a = () => (\n  <p title="it's">\n    ${text}\n    <b>${text}</b>\n  </p>\n)\nvoid import("./a")`)).toEqual(['./a'])
      }
      expect(exactJsx(`const a = <p>it's {import("./a")} <b on={() => import('./b')} {...rest} /> {/* don't */}</p>; import("./c")`)).toEqual(['./a', './b', './c'])
      expect(exactJsx(`const a = <>it's {ready ? <b>don't {import("./a")}</b> : null}</>\nimport("./b")`)).toEqual(['./a', './b'])
      expect(exactJsx(`const a = <List<Item> of={items}>it's</List>; import("./a")`)).toEqual(['./a'])
      // Its type arguments are code: they can name a module.
      expect(exactJsx(`const a = <List<import('./a').Item, '>'> of={items}>it's</List>; import("./b")`)).toEqual(['./a', './b'])
      expect(importsOf(`const a = <List<\n  Map<string, import('./a').Item>\n> />\nimport('./b')`, true).map((found) => found.line)).toEqual([2, 4])
      for (const name of ['Café', 'État', 'ui.Panel', 'svg:rect', 'my-tag', '$']) {
        expect(exactJsx(`const a = <${name} b="c">press \` now</${name}>\nimport("./a")`)).toEqual(['./a'])
      }
    })

    it('counts lines through an element', () => {
      const source = 'const a = (\n  <p\n    title="two\nlines"\n  >\n    it\'s\n  </p>\n)\nvoid import("./a")'
      expect(importsOf(source, true)).toEqual([{ kind: 'exact', specifier: './a', line: 9 }])
      expect(importsOf('const a = <p>text</p\n>\nimport("./a")', true)[0]?.line).toBe(3)
    })

    it('does not take a type or a comparison for an element', () => {
      for (const before of ['type F = <T>(x: T) => T', 'const f = <T,>(x: T) => x', 'const f = <T extends object>(x: T) => x', 'const less = a < b && c > d', 'const f = g<T>(x)', 'type F = <A>(x: <B>(y: B) => A) => A']) {
        expect(exactJsx(`${before}\nconst p = <p>it's</p>; import("./a")`)).toEqual(['./a'])
      }
    })
  })

  it('reads on after a closing tag', () => {
    expect(exact('const a = <b>text</b>; void import("./a")')).toEqual(['./a'])
  })

  it('reads an import past any space the language allows', () => {
    expect(exact('\ufeffimport { a } from "./a"')).toEqual(['./a'])
    expect(exact('import\u00a0{ a }\u00a0from\u00a0"./a"')).toEqual(['./a'])
  })

  it('ends a comment where the line does, whatever ends it', () => {
    for (const end of ['\n', '\r\n', '\r', '\u2028', '\u2029']) {
      expect(exact(`// why${end}import { a } from "./a"${end}// and${end}import "./b"`)).toEqual(['./a', './b'])
    }
    for (const end of ['\r\n', '\r']) expect(importsOf(`// why${end}${end}import "./a"`)[0]?.line).toBe(3)
    expect(cssImportsOf('/* why */\r\r@import "./a.css";')[0]?.line).toBe(3)
  })

  it('reads names in quotes, and stops at the end of a clause', () => {
    expect(exact('import { "draw-frame" as draw } from "./a"')).toEqual(['./a'])
    expect(exact('export { draw as "draw-frame", type B } from "./a"')).toEqual(['./a'])
    expect(exact('export * as "draw-frame" from "./a"')).toEqual(['./a'])
    expect(exact('import def, { from } from "./a"\nimport from from "./b"')).toEqual(['./a', './b'])
    // With no semicolon, the next statement's import is not this one's.
    expect(importsOf('export { a }\nimport { b } from "./b"')).toEqual([{ kind: 'exact', specifier: './b', line: 2 }])
    expect(exact('export { a as "b" }\nconst from = "./c"')).toEqual([])
  })

  it('does not take a method named import for an import', () => {
    for (const source of [
      'export const actions = { import(path: string) { return path } }',
      'export const actions = { a: 1, async import(path) { return path } }',
      'class A { import(path: string): string { return path } }',
      'class A { a = 1; static import({ path }: Options) {} }',
      'class A { #import(path) {} }',
      'class A { set import(path: string) { this.path = path } }',
      'const a = { set import(path) { b = path }, get import() { return b } }',
      'interface A { set import(path: string) }',
      'class A { import(path: string)\n{ return path } }',
      'class A { import(path?: string)\n{ return path } }',
      'class A { import(...paths: string[])\n{ return paths } }',
      'class A { import({ a, b: [c] }: Options)\n{ return a } }',
      'class A { import([a]?: string[])\n{ return a } }',
      "class A { import(path = 'a.json', overwrite?: boolean)\n{ return path } }",
      'class A { import(path = f(1, [2]), { a }: Options)\n{ return path } }',
      'interface A { import(path: (x: string) => void): void }',
      // After a field with no semicolon.
      'class A {\n  a = 1\n  import(path) { return path }\n}',
      'class A {\n  a = [f()]\n  import(path: string): string { return path }\n}',
      'class A {\n  a = `x\n`\n  import(path) { return path }\n}',
      'class A {\n  a: Map<string, number>\n  import(path: string)\n  { return path }\n}',
      'interface A {\n  a: string\n  import(path: string): void\n}',
    ]) {
      expect(importsOf(source)).toEqual([])
    }
    // These run an import.
    for (const source of ['import(path)\n{ done() }', 'if (a) { import(path)\n{ done() } }', 'const a = b ? import(path) : c', 'const a = b ? await import(path) : c', 'f(a, import(path))', '{ import(path) }', 'const a = b\nimport(path)\n{ done() }', 'const a = b ?\nimport(path) : c', 'const a = b ? await\nimport(path) : c', 'const a = b ? () =>\nimport(path) : c', 'const a = b\nimport(path)', 'const a = set\nimport(path)', 'import(a ? b : c)\n{ done() }', 'import([a, b][0])\n{ done() }', 'import({ a }.a)\n{ done() }', 'import(path, { with: { type: "json" } })\n{ done() }', 'import(path, a ? b : c)\n{ done() }', 'import(f(a, { b: 1 }))\n{ done() }']) {
      expect(importsOf(source).map((found) => found.kind)).toEqual(['unreadable'])
    }
  })

  it('does not take a declaration, a property or a division for an import', () => {
    expect(importsOf(`export const from = "./a";\nexport function load() { return "./b" }\nexport default "./c"`)).toEqual([])
    expect(importsOf(`const x = module.import("./a"); const y = { import: "./b" }`)).toEqual([])
    expect(exact(`const half = total / 2; const more = half / 2;\nimport { a } from "./a"`)).toEqual(['./a'])
    expect(importsOf(`export const base = import.meta.url`)).toEqual([])
  })

  it('reads a call of require', () => {
    expect(exact('const { a } = require("./a"), b = require(`./b`)\nexports.c = require("./c").c')).toEqual(['./a', './b', './c'])
    expect(exact('import { createRequire } from "node:module"\nconst require = createRequire(import.meta.url)\nrequire("./a")')).toEqual(['node:module', './a'])
    expect(exact('declare function require(path: string): unknown\nrequire("./a")')).toEqual(['./a'])
    expect(importsOf('require("./" + name)\nif (a) require(b)').map((found) => `${found.kind} ${found.specifier}`)).toEqual(['unreadable require(…)', 'unreadable require(…)'])
    expect(exact('require?.("./a")')).toEqual(['./a'])
    expect(importsOf('require?.(name)').map((found) => found.kind)).toEqual(['unreadable'])
    // What a module's wrapper is handed, and a property of that name.
    expect(exact('define((require, exports) => { exports.a = require("./a") })')).toEqual(['./a'])
    expect(exact('const a = f({ b, require: 1 }, on ? require : null)\nrequire("./a")')).toEqual(['./a'])
    expect(exact('module.require("./a")\nmodule.require?.("./b")')).toEqual(['./a', './b'])
    // Once, and not again as a call.
    expect(importsOf('import type a = require("./a")')).toHaveLength(1)
  })

  it('does not take another thing called require for a module', () => {
    for (const source of ['loader.require("./a")', 'a.module.require("./a")', 'const module = { require: (n: string) => n }\nmodule.require("./a")', 'const f = (module: M, n: string) => module.require(n)', 'class A { #require(a) {} b() { this.#require("./a") } }', 'const a = { require(path) { return path } }', 'require.resolve("./a")', 'function require(ok) {}\nrequire(a > 0)', 'const require = (ok) => ok\nrequire("./a")', 'export const f = (require: (n: string) => number, n: string) => require(n)', 'export function f(n: string, require?: (n: string) => number) { return require?.(n) }', 'const { a, require } = tools\nrequire(a)', 'export const f = ({ require }: Tools, n: string) => require(n)', 'const a = "require(b)" // require("./a")']) {
      expect(importsOf(source)).toEqual([])
    }
    expect(exact('import { check as require } from "./check"\nrequire(a > 0)')).toEqual(['./check'])
    expect(exact('import { require as load } from "./check"\nrequire("./a")')).toEqual(['./check', './a'])
  })

  it('takes require for a name of the file\'s own only where it is one', () => {
    for (const source of [
      'export type Load = (require: (n: string) => unknown) => void\nexport const a = require("./a")',
      'export type Load = (require: string) => { a: 1 }\nrequire("./a")',
      'interface L { load(require: string): void }\nrequire("./a")',
      'interface L {\n  load(require: string): { a: 1 }\n  b: 1\n}\nrequire("./a")',
      'const f = (require: F) => require("./b")\nrequire("./a")',
      'const f = (require: F): number =>\n  require("./b") +\n  require("./c"), g = require("./a")',
      'function f(require: F): { a: 1 } { return require("./b") }\nrequire("./a")',
      'function f({ require }: F) { return `${require("./b")}` }\nrequire("./a")',
      'function f() { const require = g; return require("./b") }\nrequire("./a")',
      'function f() { const { require } = g; if (a) { require("./b") } }\nrequire("./a")',
      'function f() { const module = g; module.require("./b") }\nmodule.require("./a")',
      'class A { b(require: F) { require("./b") } c() { require("./a") } }',
    ]) {
      expect(exact(source)).toEqual(['./a'])
    }
  })

  it('reports an import that is worked out when the code runs', () => {
    expect(importsOf('export const load = (path) => import(path);')[0]?.kind).toBe('unreadable')
    expect(importsOf('export const load = (name) => import(`./${name}`);')[0]?.kind).toBe('unreadable')
    expect(importsOf('export const load = (name) => import("./" + name);').map((found) => found.kind)).toEqual(['unreadable'])
    expect(exact('export const load = () => import("./a", { with: { type: "json" } });')).toEqual(['./a'])
  })

  it('reads what is spread', () => {
    expect(importsOf('const all = { ...import.meta.glob("./*.ts") }')[0]?.kind).toBe('glob')
    expect(exact('const all = [...import("./a"), ...(await import("./b")).list]')).toEqual(['./a', './b'])
  })

  it('reports import.meta.glob, however it is spaced', () => {
    expect(importsOf(`export const all = import.meta.glob("./*.ts");`)[0]?.kind).toBe('glob')
    expect(importsOf(`const art = import.meta . /* why */ glob(["/public/*.png"], { eager: true });`)[0]?.kind).toBe('glob')
    expect(importsOf('export const all = import.meta.globEager(patterns);')[0]?.kind).toBe('glob')
    expect(importsOf(`// import.meta.glob("./*.ts")\nexport const note = "import.meta.glob";`)).toEqual([])
  })

  it('reads the stylesheets a stylesheet imports', () => {
    const source = `@import "../ui/panel.css";\n@import url(./a.css);\n@import url("b.css") screen;\n/* @import "../ui/no.css"; */\n@import 'https://example.com/x.css';\n`
    expect(cssImportsOf(source).map((found) => found.specifier)).toEqual(['../ui/panel.css', './a.css', './b.css', 'https://example.com/x.css'])
    expect(cssImportsOf(source).map((found) => found.line)).toEqual([1, 2, 3, 5])
    expect(cssImportsOf(`@import "../ui/review panel.css";`)[0]?.specifier).toBe('../ui/review panel.css')
    expect(cssImportsOf(`.a { content: "it\\"s"; }\n@import /* why */ "./b.css";`)[0]?.specifier).toBe('./b.css')
    expect(cssImportsOf('@import;')[0]?.kind).toBe('unreadable')
  })
})

describe('the layer rule', () => {
  it('finds the layer of a file', () => {
    expect(layerOf('src/sim/units/movement.ts', config)).toBe('sim')
    expect(layerOf('src/main.ts', config)).toBe(null)
    expect(layerOf('tools/build.ts', config)).toBe(null)
  })

  it('allows imports from a lower layer, the same layer and packages', () => {
    expect(problems('src/sim/step.ts', `import { x } from "../world/terrain";\nimport { y } from "./state";`)).toBe(0)
    expect(problems('src/core/hex.ts', `import { x } from "vitest";`)).toBe(0)
  })

  it('refuses imports from a higher or sideways layer, static or dynamic', () => {
    expect(problems('src/sim/step.ts', `import { x } from "../render/renderer";`)).toBe(1)
    expect(problems('src/render/passes/units.ts', `import { x } from "../../ui/panels/hud";`)).toBe(1)
    expect(problems('src/core/hex.ts', `import { x } from "../world/terrain";`)).toBe(1)
    expect(problems('src/sim/step.ts', `export const load = () => import("../render/renderer");`)).toBe(1)
    const [found] = importFindings('src/sim/step.ts', `\nimport { x } from "../render/renderer";`, config)
    expect(found).toMatchObject({ rule: 'layers/import', severity: 'error', file: 'src/sim/step.ts', line: 2 })
    expect(found?.why).toBeTruthy()
    expect(found?.fix).toBeTruthy()
  })

  it('lets a layer import only the files its row names from a layer it otherwise may not', () => {
    expect(problems('src/game/modes/build.ts', `import { pickTile } from "../../render/pick";`)).toBe(0)
    expect(problems('src/game/camera.ts', `import type { Scene } from "../render/scene.ts";`)).toBe(0)
    expect(problems('src/game/camera.ts', `export { scene } from "../render/scene.js";`)).toBe(0)
    expect(problems('src/game/session.ts', `import { draw } from "../render/passes/terrain";`)).toBe(1)
    expect(problems('src/ui/hud.ts', `import { pickTile } from "../render/pick";`)).toBe(1)
    expect(importFindings('src/game/session.ts', `import { render } from "../render/renderer";`, config)[0]?.message).toContain('except src/render/pick and src/render/scene')
  })

  it('refuses a folder that is not a layer, and a layer importing a file directly in the root', () => {
    expect(layerFinding('src/extras/x.ts', config)?.rule).toBe('layers/unknown')
    expect(layerFinding('src/extras/notes.md', config)?.rule).toBe('layers/unknown')
    expect(layerFinding('src/constructor/x.ts', config)?.rule).toBe('layers/unknown')
    expect(layerFinding('src/sim/x.ts', config)).toBe(null)
    expect(layerFinding('src/main.ts', config)).toBe(null)
    expect(importFindings('src/world/roads.ts', `import { x } from "../renderer";`, config)[0]?.rule).toBe('layers/root-file')
  })

  it("reads an import of a folder as its layer's own index", () => {
    expect(problems('src/render/draw.ts', `import { s } from "../sim";`)).toBe(0)
    expect(problems('src/render/draw.ts', `import { s } from "../sim/";`)).toBe(0)
    expect(problems('src/sim/step.ts', `import { s } from ".";`)).toBe(0)
    expect(problems('src/sim/step.ts', `import { s } from "/src/world";`)).toBe(0)
    expect(importFindings('src/sim/step.ts', `import { d } from "../render";`, config)[0]?.rule).toBe('layers/import')
    // The source folder's own index wires the layers, and so does a file with a layer's name.
    expect(importFindings('src/sim/step.ts', `import { m } from "..";`, config)[0]?.rule).toBe('layers/root-file')
    expect(importFindings('src/render/draw.ts', `import { s } from "../sim";`, config, ['src/sim.ts', 'src/sim/index.ts'])[0]?.rule).toBe('layers/root-file')
  })

  it('lets a row name a folder, or a file loaded with a query', () => {
    const named = (file: string) => configOf({ layers: { sim: { files: [file] }, render: {} } })
    const found = (specifier: string, file: string) => importFindings('src/sim/step.ts', `import d from "${specifier}";`, named(file)).map((item) => item.rule)
    expect(found('../render/draw.ts?raw', 'src/render/draw')).toEqual([])
    expect(found('../render/draw?worker', 'src/render/draw')).toEqual([])
    expect(found('../render/other.ts?raw', 'src/render/draw')).toEqual(['layers/import'])
    expect(found('../render', 'src/render')).toEqual([])
    expect(found('../render', 'src/render/index')).toEqual([])
    expect(found('../render/', 'src/render/index')).toEqual([])
    expect(found('../render/hud', 'src/render')).toEqual(['layers/import'])
    // A file directly in the root imports any layer, so naming one lets nothing through.
    expect(found('../main', 'src/main')).toEqual(['layers/root-file'])
  })

  it('refuses code outside the source folder, which it does not read', () => {
    const rule = (path: string, source: string, use = config) => importFindings(path, source, use).map((item) => item.rule)
    expect(rule('src/sim/step.ts', `import { x } from "../../lib/x";`)).toEqual(['layers/outside'])
    expect(rule('src/sim/step.ts', `import { x } from "../../lib/x.js?raw";`)).toEqual(['layers/outside'])
    expect(rule('src/sim/step.ts', `import { x } from "/lib/x";`)).toEqual(['layers/outside'])
    expect(rule('src/ui/hud.css', `@import "../../shared/base.css";`)).toEqual(['layers/outside'])
    expect(rule('src/sim/step.ts', `import art from "/public/art.png";\nimport { version } from "../../package.json";`)).toEqual([])
    expect(rule('src/sim/step.test.ts', `import { fake } from "../../tests/helpers";`)).toEqual([])
    expect(rule('src/main.ts', `import { x } from "../lib/x";`)).toEqual([])
    expect(rule('src/ui/hud.ts', `import { x } from "../../lib/x";`, configOf({ layers: { ui: { files: ['lib/x'] } } }))).toEqual([])
  })

  it('lets a row name a file outside the source folder only as the import does', () => {
    const found = (file: string) => importFindings('src/sim/step.ts', `import "../../lib/tool";`, configOf({ layers: { sim: { files: [file] } } })).map((item) => item.rule)
    expect(found('lib/tool')).toEqual([])
    // The import may be of lib/tool.ts, beside the folder.
    expect(found('lib/tool/index')).toEqual(['layers/outside'])
  })

  it('lets a file directly in the root import any layer, but not an import it cannot read', () => {
    expect(problems('src/main.ts', `void import("./ui/panel");\nimport { draw } from "./render/draw";`)).toBe(0)
    expect(problems('src/main.ts', "const name = 'hex';\nvoid import(`./core/${name}.ts`);")).toBe(1)
    expect(problems('src/sim/step.ts', 'export const load = (path) => import(path);')).toBe(1)
    expect(problems('src/assets/load.ts', `export const all = import.meta.glob("./*.ts");`)).toBe(1)
  })

  it("reads a path from the project's root, however many slashes start it", () => {
    expect(problems('src/assets/load.ts', `import { hud } from "/src/ui/hud";`)).toBe(1)
    expect(problems('src/core/probe.ts', `import { hud } from "//src/ui/hud";`)).toBe(1)
    expect(problems('src/assets/load.ts', `import { hex } from "/src/core/hex";`)).toBe(0)
    expect(problems('src/game/find.ts', `import art from "/public/art.png";`)).toBe(0)
  })

  it('refuses a test file imported by a file that is not a test', () => {
    expect(problems('src/sim/tick.ts', `import { now } from "./clock.test";`)).toBe(1)
    expect(problems('src/sim/tick.ts', `import text from "./clock.test.ts?raw";`)).toBe(1)
    expect(problems('src/main.ts', `const clock = await import("./sim/clock.test.js");`)).toBe(1)
    expect(problems('src/sim/tick.test.ts', `import { now } from "./clock.test";`)).toBe(0)
    expect(problems('src/sim/tick.ts', `import { latest } from "./latest";\nimport { contest } from "./contest";`)).toBe(0)
  })

  it('holds a stylesheet to the layer rule', () => {
    expect(problems('src/render/probe.css', `@import "../ui/reviewPanel.css";`)).toBe(1)
    expect(problems('src/render/probe.css', `@import url(/src/ui/reviewPanel.css);`)).toBe(1)
    // An address on another site, with the page's own protocol.
    expect(problems('src/render/probe.css', `@import "//fonts.example.com/a.css";\n@import url(//fonts.example.com/b.css);`)).toBe(0)
    expect(problems('src/render/probe.css', `@IMPORT\n"../ui/round5-probe.css";`)).toBe(1)
    expect(problems('src/ui/panels/hud.css', `@import "./shared.css";\n@import "tokens.css";`)).toBe(0)
    expect(problems('src/style.css', `@import "./ui/panel.css";`)).toBe(0)
    expect(problems('src/ui/probe.css', '@import;')).toBe(1)
    // The files a row names are code; a stylesheet does not get through as one.
    expect(problems('src/game/hud.css', `@import "../render/pick";`)).toBe(1)
  })
})

describe('kinds and sizes', () => {
  it('refuses code in a file the linter does not read', () => {
    for (const path of ['src/render/probe.mts', 'src/ui/panel.tsx', 'src/core/x.js', 'src/x.json', 'src/ui/panel.module.css', 'src/core/Makefile']) {
      expect(kindFinding(path, config)?.rule).toBe('files/kind')
    }
    for (const path of ['src/render/renderer.ts', 'src/style.css', 'src/render/CLAUDE.md', 'src/vite-env.d.ts']) {
      expect(kindFinding(path, config)).toBe(null)
    }
    expect(kindFinding('src/ui/panel.tsx', configOf({ ...RAW, kinds: ['ts', 'tsx'] }))).toBe(null)
  })

  it('counts lines as an editor does', () => {
    expect(lineCount('')).toBe(0)
    expect(lineCount('a\nb\n')).toBe(2)
    expect(lineCount('a\nb')).toBe(2)
    expect(lineCount('a\r\nb\r\n')).toBe(2)
    expect(lineCount('a\rb\r')).toBe(2)
  })

  it('warns over the warning line, fails over the limit, and lets a listed file over', () => {
    const sized = configOf({ ...RAW, sizes: { warn: 2, max: 3, allow: ['src/core/big.ts'] } })
    expect(sizeFinding('src/core/a.ts', 'a\nb\n', sized)).toBe(null)
    expect(sizeFinding('src/core/a.ts', 'a\nb\nc\n', sized)).toMatchObject({ rule: 'sizes/warn', severity: 'warning' })
    expect(sizeFinding('src/core/a.ts', 'a\nb\nc\nd\n', sized)).toMatchObject({ rule: 'sizes/max', severity: 'error' })
    expect(sizeFinding('src/core/big.ts', 'a\nb\nc\nd\n', sized)).toBe(null)
    expect(sizeFinding('src/core/art.png', 'a\nb\nc\nd\n\0', sized)).toBe(null)
  })
})

describe('the config', () => {
  it('fills in the defaults', () => {
    expect(config.root).toBe('src')
    expect(config.sizes).toEqual({ warn: 800, max: 1000, allow: [] })
    expect(config.kinds).toEqual(['ts', 'css', 'md'])
    expect(config.layers['core']).toEqual({ imports: [], files: [], pure: true })
  })

  it('reads the root however it is written', () => {
    for (const root of ['./src', 'src/', './src//', 'src/.']) expect(configOf({ ...RAW, root }).root).toBe('src')
    for (const root of ['.', './', '', '/src', 'src/../..', 'src\\game', 7]) {
      expect(parseConfig({ ...RAW, root }).errors?.[0]).toContain('"root" must be a folder inside the project')
    }
  })

  it('refuses a pure layer that names a file of a layer that is not', () => {
    const named = (file: string) => parseConfig({ layers: { sim: { pure: true, files: [file] }, core: { pure: true }, render: {} } })
    expect(named('src/render/pick').errors?.[0]).toContain('"sim" is pure but may import "src/render/pick"')
    expect(named('./src/render/pick').errors).toHaveLength(1)
    expect(named('src/render').errors).toHaveLength(1)
    expect(named('src/render/').errors).toHaveLength(1)
    expect(named('lib/pick').errors).toHaveLength(1)
    expect(named('src/core').errors).toBeUndefined()
    expect(named('src/core/hex').errors).toBeUndefined()
  })

  it('says what is wrong instead of throwing', () => {
    const errors = (raw: unknown) => parseConfig(raw).errors ?? []
    expect(errors(null)).toHaveLength(1)
    expect(errors({})).toHaveLength(1)
    expect(errors({ layers: { a: { imports: ['b'] } } })[0]).toContain('"b", which is not a layer')
    expect(errors({ layers: { a: { pure: true, imports: ['b'] }, b: {} } })[0]).toContain('is pure but imports "b"')
    expect(errors({ layers: { a: {} }, root: '../elsewhere' })).toHaveLength(1)
    expect(errors({ layers: { a: {} }, sizes: { warn: 10, max: 5 } })).toHaveLength(1)
    expect(errors({ layers: { a: {} }, kinds: [] })).toHaveLength(1)
    expect(errors({ layers: { a: 'core' } })).toHaveLength(1)
    expect(errors({ layers: { a: {} }, allow: { 'sizes/max': 'src/a.ts' } })).toHaveLength(1)
  })
})

describe('the command', () => {
  const bin = resolve(__dirname, '../bin/iioengine.mjs')
  let project: string

  const write = (file: string, text: string) => {
    mkdirSync(join(project, file, '..'), { recursive: true })
    writeFileSync(join(project, file), text)
  }
  /** Runs the command in the project, returning its exit code and output. */
  function run(args: string[]): { code: number; out: string } {
    try {
      return { code: 0, out: execFileSync(process.execPath, [bin, ...args], { cwd: project, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }
    } catch (e) {
      const err = e as { status: number; stdout: string; stderr: string }
      return { code: err.status, out: err.stdout + err.stderr }
    }
  }

  beforeEach(() => {
    project = mkdtempSync(join(tmpdir(), 'iioengine-lint-'))
    write('iio.config.json', JSON.stringify({ layers: { sim: {}, render: { imports: ['sim'] } } }))
    write('src/main.ts', `import { draw } from './render/draw'\ndraw()\n`)
    write('src/sim/state.ts', 'export const state = { tick: 0 }\n')
    write('src/render/draw.ts', `import { state } from '../sim/state'\nexport const draw = () => state.tick\n`)
  })
  afterEach(() => rmSync(project, { recursive: true, force: true }))

  it('passes a sound project and exits 0', () => {
    const { code, out } = run(['lint'])
    expect(code).toBe(0)
    expect(out).toContain('3 file(s), 0 error(s), 0 warning(s)')
    expect(lint(project)).toEqual({ ok: true, findings: [], files: 3 })
  })

  it('exits 1 on a broken rule, naming the file, line, rule, reason and fix', () => {
    write('src/sim/bad.ts', `// why\nimport { draw } from '../render/draw'\nexport const again = draw\n`)
    const { code, out } = run(['lint'])
    expect(code).toBe(1)
    expect(out).toContain(`error    src/sim/bad.ts:2: "sim" may not import from "render" ("../render/draw") [layers/import]`)
    expect(out).toContain('why: ')
    expect(out).toContain('fix: ')
    expect(out).toContain('1 error(s)')
  })

  it('gives the same result as JSON', () => {
    write('src/sim/bad.ts', `import { draw } from '../render/draw'\nexport const again = draw\n`)
    write('src/render/panel.tsx', 'export {}\n')
    const { code, out } = run(['lint', '--json'])
    expect(code).toBe(1)
    const result = JSON.parse(out) as ReturnType<typeof lint>
    expect(result.ok).toBe(false)
    expect(result.findings.map((found) => found.rule).sort()).toEqual(['files/kind', 'layers/import'])
    expect(result.findings.every((found) => found.why && found.fix)).toBe(true)
  })

  it('reads assertions in TypeScript, and not the text of a tag', () => {
    write('iio.config.json', JSON.stringify({ layers: { sim: {}, render: { imports: ['sim'] } }, kinds: ['ts', 'mts', 'tsx'] }))
    write('src/sim/a.mts', 'export const a = maybe!\n')
    write('src/sim/b.tsx', 'export const b = <p>Well done!</p>\n')
    expect(lint(project).findings.map((found) => `${found.rule} ${found.file}`)).toEqual(['assertions/non-null src/sim/a.mts'])
  })

  it('holds every kind of code the config lists to the layer rule', () => {
    const kinds = ['ts', 'tsx', 'mts', 'cts', 'js', 'jsx', 'mjs', 'cjs']
    write('iio.config.json', JSON.stringify({ layers: { sim: {}, render: {} }, kinds }))
    write('src/main.ts', '')
    write('src/render/draw.ts', '')
    for (const kind of kinds) write(`src/sim/bad.${kind}`, `import { draw } from '../render/draw'\nexport const again = draw\n`)
    expect(lint(project).findings.filter((found) => found.rule === 'layers/import').map((found) => found.file)).toEqual(kinds.map((kind) => `src/sim/bad.${kind}`).sort())
  })

  it('holds a call of require to the layer rule', () => {
    write('iio.config.json', JSON.stringify({ layers: { sim: {}, render: { imports: ['sim'] } }, kinds: ['ts', 'js', 'cjs'] }))
    write('src/sim/a.cjs', "exports.draw = require('../render/draw')\n")
    write('src/sim/b.js', "const load = (name) => require('../render/' + name)\n")
    write('src/render/c.cjs', "exports.state = require('../sim/state')\n")
    expect(lint(project).findings.map((found) => `${found.rule} ${found.file}`)).toEqual(['layers/import src/sim/a.cjs', 'layers/unreadable src/sim/b.js'])
  })

  it('holds a Markdown file to the size limit and to a listed folder', () => {
    write('iio.config.json', JSON.stringify({ layers: { sim: {}, render: { imports: ['sim'] } }, sizes: { warn: 4, max: 5 } }))
    write('src/sim/rules.md', 'rule\n'.repeat(6))
    write('src/notes/plan.md', 'plan\n')
    expect(lint(project).findings.map((found) => `${found.rule} ${found.file}`)).toEqual(['layers/unknown src/notes/plan.md', 'sizes/max src/sim/rules.md'])
  })

  it('reports a folder named for something every object has', () => {
    write('src/constructor/a.ts', `import { state } from '../sim/state'\nexport const a = state\n`)
    const { code, out } = run(['lint', '--json'])
    expect(code).toBe(1)
    expect((JSON.parse(out) as ReturnType<typeof lint>).findings.map((found) => found.rule)).toEqual(['layers/unknown'])
  })

  it('holds the layers when the root is written "./src"', () => {
    write('iio.config.json', JSON.stringify({ root: './src', layers: { sim: {}, render: { imports: ['sim'] } } }))
    write('src/sim/bad.ts', `import { draw } from '../render/draw'\nexport const again = draw\n`)
    expect(lint(project).findings.map((found) => found.rule)).toEqual(['layers/import'])
  })

  it('passes with only warnings', () => {
    write('iio.config.json', JSON.stringify({ layers: { sim: {}, render: { imports: ['sim'] } }, sizes: { warn: 1, max: 50 } }))
    const { code, out } = run(['lint'])
    expect(code).toBe(0)
    expect(out).toContain('warning  src/main.ts: 2 lines, over 1; the limit is 50 [sizes/warn]')
  })

  it('lets through a rule in a file the config allows, and no other', () => {
    write('src/sim/a.ts', 'export const a = maybe!\n')
    write('src/sim/b.ts', 'export const b = maybe!\n')
    write('iio.config.json', JSON.stringify({ layers: { sim: {}, render: { imports: ['sim'] } }, allow: { 'assertions/non-null': ['src/sim/a.ts'] } }))
    expect(lint(project).findings.map((found) => found.file)).toEqual(['src/sim/b.ts'])
  })

  it('says where the config is described, at an address a game can reach', () => {
    rmSync(join(project, 'iio.config.json'))
    expect(run(['lint']).out).toContain('https://docs.iioengine.com/architecture/linter')
  })

  it('reports a missing or broken config, and a root that is not there', () => {
    rmSync(join(project, 'iio.config.json'))
    expect(run(['lint']).code).toBe(1)
    expect(lint(project).findings[0]?.rule).toBe('config')
    write('iio.config.json', '{ not json')
    expect(lint(project).findings[0]?.message).toContain('not valid JSON')
    write('iio.config.json', JSON.stringify({ root: 'source', layers: { sim: {} } }))
    expect(lint(project).findings[0]?.message).toContain('"source", which is not a folder')
  })

  it('refuses an option it does not know', () => {
    const { code, out } = run(['lint', '--fix'])
    expect(code).toBe(1)
    expect(out).toContain('unknown option --fix')
  })

  it('formats a finding with and without a line', () => {
    const base = { rule: 'r', severity: 'error' as const, file: 'a.ts', message: 'm', why: 'w', fix: 'f' }
    expect(formatFinding(base)).toBe('error    a.ts: m [r]')
    expect(formatFinding({ ...base, severity: 'warning', line: 4 })).toBe('warning  a.ts:4: m [r]')
  })
})

describe('the assertion rule', () => {
  const found = (source: string) => assertionFindings('src/sim/a.ts', source).map((item) => item.line)

  it('allows `!` on a read by number from a list', () => {
    expect(found('const a = list[i]!\nconst b = grid[y]![x]!\nconst c = rows()[0]!.name\nconst d = this.cells[y * w + x]!')).toEqual([])
  })

  it('refuses `!` anywhere else', () => {
    expect(found('const a = maybe!')).toEqual([1])
    expect(found('const a = find(id)!.name')).toEqual([1])
    expect(found('const a = item["label"]!\nconst b = item[`label`]!')).toEqual([1, 2])
    expect(found('const a = [1, 2]!')).toEqual([1])
    expect(found('const a = `${map.get(k)!}`')).toEqual([1])
    expect(assertionFindings('src/a.ts', 'x!')[0]).toMatchObject({ rule: 'assertions/non-null', severity: 'error' })
  })

  it('does not take "not" or "not equal" for an assertion', () => {
    expect(found('if (!a) return !b\nconst c = a !== b && a != b\nconst d = [!a, !b]\nif (a) !b && run()\nreturn !list[0]\nconst e = typeof !a')).toEqual([])
    expect(found('const a = b\n!c && run()')).toEqual([])
    expect(found('// maybe!\nconst a = "x!"')).toEqual([])
    expect(found('const a = `${!ready} ${!list[0]}`')).toEqual([])
    expect(found('if (a) { b() } !c && d()')).toEqual([])
  })

  it('refuses `!` after an object written out, and after a template or a member with a keyword\'s name', () => {
    expect(found('const a = { name: "test" }!.name')).toEqual([1])
    expect(found('const a = f({ b: { c: 1 }! })')).toEqual([1])
    expect(found('const a = `${list[i]}`!')).toEqual([1])
    expect(found('const a = `x\ny`!')).toEqual([2])
    expect(found('const a = o.in!')).toEqual([1])
  })
})

describe('the parts of iio Engine a pure file may import', () => {
  const found = (source: string) => engineFindings('src/sim/a.ts', source).map((item) => item.rule)

  it('refuses every entry but the kernel', () => {
    for (const source of [
      "import { Assets } from 'iioengine/browser'",
      "import 'iioengine/browser'",
      "import { start } from 'iioengine'",
      "export * from 'iioengine'",
      "export const load = () => import('iioengine/box2d')",
      "import { Perf } from 'iioengine/testkit'",
      "import type { Loop } from 'iioengine/browser'",
      "const { Assets } = require('iioengine/browser')",
    ]) {
      expect(found(source)).toEqual(['pure/engine'])
    }
    expect(found("import { Clock } from 'iioengine/kernel'\nimport { a } from 'iioengine-extras'\nimport { b } from './iioengine'")).toEqual([])
  })
})

describe('values a pure file declares', () => {
  const lines = (source: string) => declareFindings('src/sim/a.ts', source).map((item) => item.line)

  it('refuses a value', () => {
    for (const source of [
      'declare const document: { title: string }',
      'export declare let host: number',
      'declare function setTimeout(run: () => void): number',
      'declare abstract class Image {}',
      'declare global { var document: { title: string } }',
      'declare global { interface Window { a: 1 } namespace Host { const a: number } }',
      'declare namespace Host { function now(): number }',
      'declare const { document }: { document: { title: string } }',
      'declare const [host]: number[]',
      'declare const brand: unique symbol, document: { title: string }',
      'declare global { const mark: unique symbol, other: unique symbol, host: number }',
    ]) {
      expect(lines(source)).toEqual([1])
    }
    expect(lines('const a = 1\ndeclare global {\n  interface A { a: 1 }\n  var b: number\n}')).toEqual([4])
  })

  it('allows types, the mark of a type, and what is not a declaration', () => {
    for (const source of [
      'declare const brand: unique symbol\nexport type Id = number & { readonly [brand]: true }',
      'declare const a: unique symbol, b: unique symbol',
      'declare global { interface Array<T> { const: T; function(): T } }',
      'declare namespace Shapes { interface Box { w: number } }',
      'declare module "./map" { interface Map { a: 1 } }',
      'class A { declare x: number; declare const: string }',
      'const declare = 1\nconst b = declare\nfunction c() {}',
      '// declare const a: number\nconst b = "declare const a"',
    ]) {
      expect(lines(source)).toEqual([])
    }
  })
})

describe('names a pure layer may not use', () => {
  const rules = (source: string) => nameFindings('src/sim/a.ts', source).map((item) => item.rule)

  it.each([
    ['Math.random', 'export const roll = () => Math.random()', 'pure/chance'],
    ['Math under another name', 'const rng = Math\nexport const roll = () => rng.random()', 'pure/chance'],
    ['Math destructured', 'const { random } = Math', 'pure/chance'],
    ['Math indexed', 'export const roll = (name: "random") => Math[name]()', 'pure/chance'],
    ['Date.now', 'export const now = () => Date.now()', 'pure/clock'],
    ['new Date()', 'export const now = () => new Date().getTime()', 'pure/clock'],
    ['Date as a type', 'export const at = (when: Date) => when.getTime()', 'pure/clock'],
    ['Date under another name', 'const Clock = Date', 'pure/clock'],
    ['Date in a template', 'export const text = () => `${Date.now()}`', 'pure/clock'],
    ['a call after a comment that holds a brace, in a template', 'export const a = `${/* } */ Math.random()}`', 'pure/chance'],
    ['a call after a regular expression that holds a brace, in a template', 'export const a = `${/}/.test("x") ? Date.now() : 0}`', 'pure/clock'],
    ['a call in a template inside a template', 'export const a = `${`${/* ` */ Date.now()}`}`', 'pure/clock'],
    ['a call divided by, after an increment', 'export const a = (n: number) => n++ / Math.random() / 2', 'pure/chance'],
    ['a call divided by, after a decrement', 'export const a = (n: number) => n-- / Math.random() / 2', 'pure/chance'],
    ['a call divided by, after an assertion', 'export const a = list[0]! / Math.random() / 2', 'pure/chance'],
    ['a call divided by, after a member with a keyword\'s name', 'export const a = o.in / Math.random() / 2', 'pure/chance'],
    ['a call divided by, after an object', 'export const a = { b: 1 } / Math.random() / 2', 'pure/chance'],
    ['Intl', 'export const clock = () => new Intl.DateTimeFormat().format()', 'pure/locale'],
    ['toLocaleString', 'export const shown = () => (1234.5).toLocaleString()', 'pure/locale'],
    ['localeCompare', 'export const order = (a: string, b: string) => a.localeCompare(b)', 'pure/locale'],
    ['a locale method read by a string', "export const shown = (n: number) => n['toLocaleString']()", 'pure/locale'],
    ['a locale method taken apart', 'const { toLocaleString: show } = n', 'pure/locale'],
    ['a locale method named in a template', 'export const name = (): string => `localeCompare`', 'pure/locale'],
    ['Reflect', 'export const make = () => Reflect.get(() => 0, "x")', 'pure/reach'],
    ['Function', 'export const roll = () => Function("return 1")()', 'pure/reach'],
    ['eval', 'export const roll = () => eval("1")', 'pure/reach'],
    ['globalThis', 'export const roll = () => globalThis.Math.random()', 'pure/reach'],
    ['a constructor read as a member', 'export const clock = (when: object) => when.constructor', 'pure/reach'],
    ['a constructor read by a string', "export const clock = (when: object) => when['constructor']", 'pure/reach'],
    ['a constructor taken apart', 'const { constructor: Clock } = Object.getPrototypeOf(when)', 'pure/reach'],
    ['a descriptor lookup', "export const look = (o: object) => Object.getOwnPropertyDescriptor(o, 'x')", 'pure/reach'],
  ])('refuses %s', (_name, code, rule) => {
    expect(rules(code)).toContain(rule)
  })

  it("allows the ordinary uses of Math, a class's constructor, and the names as a property's name", () => {
    const code = [
      'export const half = (n: number): number => Math.floor(n / 2) + Math.PI',
      'export const names = { Math: 1, Date: 2 }',
      'export const read = (o: { Math: number; Date: number }): number => o.Math + o.Date',
      'export class Grid {\n  constructor(readonly w: number) {}\n}',
      '// Date.now() and Math.random() are not used here',
    ].join('\n')
    expect(rules(code)).toEqual([])
  })

  it('reads a regular expression where a statement or an expression starts', () => {
    expect(rules('if (true) /Date/.test("word")')).toEqual([])
    expect(rules('for (const a of b) /Date/.test(a)')).toEqual([])
    expect(rules('if (a) { b() }\n/Date/.test("word")')).toEqual([])
    expect(rules('const f = () => { b() }\n/Date/.test("word")')).toEqual([])
    expect(rules('const a = `${/Date/.test("word")}`')).toEqual([])
    // Not a statement's head: a method that happens to be called `if`, then two divisions.
    expect(rules('const a = o.if(b) / Date.now() / 2')).toEqual(['pure/clock'])
  })

  it('does not take text in a string or a block comment for a directive', () => {
    expect(referenceFindings('src/sim/a.ts', 'export const text = `\n/// <reference lib="dom" />\n`\n/*\n/// <reference lib="dom" />\n*/')).toEqual([])
  })

  it('tells a value between `?` and `:` from the name of a property', () => {
    for (const value of ['new Date', 'typeof Date', 'await Date', 'Date', '\n  new\n  Date']) expect(rules(`const a = on ? ${value} : null`)).toEqual(['pure/clock'])
    expect(rules('switch (a) { case Date: break }')).toEqual(['pure/clock'])
    expect(rules('const a = on ? new Function : null')).toEqual(['pure/reach'])
    expect(rules('interface A {\n  a: string\n  Date: number\n  readonly Intl: string\n}\nclass B { static Date: number; private readonly Date: number }')).toEqual([])
  })

  it('lets a member have the name of something refused', () => {
    for (const source of [
      'interface Day { Date?: number }',
      'interface Day {\n  a: string[]\n  Date: number\n  b: Map<string, number>\n  Date?: number\n  c: { d: 1 }\n  Intl: string\n}',
      'interface Day { Date(): number; get Intl(): string }',
      'const a = { Date() { return 1 }, async eval(x) { return x }, *Function() {} }',
      'class A { get Date() { return 1 } static Date(n: number): number { return n } #Date = 1; b() { return this.#Date } }',
    ]) {
      expect(rules(source)).toEqual([])
    }
    for (const source of [
      'class A { Date<T>(value: T): T { return value } }',
      'interface A {\n  Date<T>(value: T): T\n  Date?(): number\n  eval?<T>(a: T): void\n}',
      'const a = {\n  b: 1,\n  Date()\n  {\n    return 1\n  },\n}',
      'class A extends mix(B)\n{\n  a = 1\n  Date()\n  {\n    return 1\n  }\n  Intl = 2\n  Function\n}',
      'enum A { Date, Intl = 2, Function }',
      'class A { a = `${1}`; Date<T>(b: T) {} }',
      'const a = { b: { Date() { return 1 } } }\nclass A {\n  a = 1\n  b: { Date(): number }\n}',
      'f({ Date() { return 1 } }, on ? { eval<T>(a: T) {} } : null)',
    ]) {
      expect(rules(source)).toEqual([])
    }
    for (const source of ['f(a, Date())', 'const a = on ? 2 * Date() : 0', 'const a = on ? Date() : 0', 'const a = on ? 2 * Date : 0', 'const a = { Date }', 'const a = [b, Date ? 1 : 2]', 'if (a) { Date() }', 'a = b\nDate()', 'switch (a) {\n  case 1: {\n    b()\n    Date()\n  }\n}', 'switch (a) { default: { Date() } }', 'work: { Date() }', 'const f = () => {\n  b()\n  work: {\n    b()\n    Date()\n  }\n}', 'if (a) { work: again: { Date() } }', 'class A { a = Date() }', 'class A { b() {\n  c()\n  Date()\n} }', 'class A { a: Map<string, Date> }', 'const a = { b: 1, Date }', 'const a = () => {\n  b()\n  Date()\n}', 'enum A { B = Date.length }']) {
      expect(rules(source)).toEqual(['pure/clock'])
    }
  })

  it('refuses a constructor that is taken apart', () => {
    for (const source of ['const { constructor } = a', 'const { b, constructor } = a', 'const { constructor = b, c } = a', 'const { constructor: b } = a', 'const f = ({ constructor }) => constructor.name', 'const f = ({ constructor }: A, b: number): string => b', 'function f(a, { constructor }) {}', '({ constructor } = a)', 'const { b: { constructor } } = a', 'for (const [{ constructor: b }] of a) {}', 'const { a = `${1}`, constructor } = b']) {
      expect(rules(source)).toContain('pure/reach')
    }
    // Put together, and not taken apart.
    for (const source of ['const a = { constructor }', 'const a = { b: { constructor }, c: 1 }', 'f({ b, constructor })', 'export { constructor }', 'const a = { constructor: B }', 'const a = on ? { constructor } : null', 'export const f = (constructor: number) => ({ constructor })', 'if (a) { constructor = b }', 'interface A { constructor: B }']) {
      expect(rules(source)).toEqual([])
    }
    expect(rules('class A { constructor(a: number) {} }\nclass B { private constructor() {} }\nconst make = (a, constructor, b) => build(constructor, a)')).toEqual([])
  })

  it('refuses a comment that hides the errors of the compiler', () => {
    const lines = (source: string) => uncheckedFindings('src/sim/a.ts', source).map((item) => item.line)
    expect(lines('// @ts-nocheck\nexport {}\n/* @ts-ignore */\n/**\n * @ts-expect-error: later\n */\n//@ts-ignore')).toEqual([1, 3, 5, 7])
    expect(lines('// Written without @ts-ignore.\n// @ts-check\nexport const a = "// @ts-nocheck"\nexport const b = `\n// @ts-ignore\n`')).toEqual([])
  })

  it('refuses a /// <reference> directive', () => {
    expect(referenceFindings('src/sim/a.ts', 'export {}\n  /// <reference lib="dom" />\n// <reference>')).toMatchObject([{ rule: 'pure/reference', line: 2 }])
  })
})

describe('type-checking the pure layers with no browser', () => {
  let project: string
  const write = (file: string, text: string) => {
    mkdirSync(join(project, file, '..'), { recursive: true })
    writeFileSync(join(project, file), text)
  }
  const rules = () => lint(project).findings.map((item) => `${item.rule} ${item.file}${item.line === undefined ? '' : `:${item.line}`}`)

  beforeEach(() => {
    project = mkdtempSync(join(tmpdir(), 'iioengine-pure-'))
    write('iio.config.json', JSON.stringify({ layers: { sim: { pure: true }, render: { imports: ['sim'] } } }))
    write('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, target: 'es2022', module: 'esnext', moduleResolution: 'bundler', lib: ['es2022', 'dom'], noEmit: true }, include: ['src'] }))
    write('src/sim/state.ts', 'export const state = { tick: 0 }\nexport const next = (n: number): number => Math.floor(n) + 1\n')
    write('src/render/draw.ts', `import { state } from '../sim/state'\nexport const draw = () => document.title + state.tick\n`)
    mkdirSync(join(project, 'node_modules'))
    symlinkSync(resolve(__dirname, '../node_modules/typescript'), join(project, 'node_modules/typescript'))
  })
  afterEach(() => rmSync(project, { recursive: true, force: true }))

  it('passes pure layers that use only the language, and lets other layers use the page', () => {
    expect(lint(project)).toEqual({ ok: true, findings: [], files: 2 })
  })

  it('refuses a browser name in a pure layer, however it is reached', () => {
    write('src/sim/title.ts', 'export const title = () => document.title\n')
    write('src/sim/later.ts', 'export const later = (run: () => void) => {\n  const start = setTimeout\n  start(run, 10)\n}\n')
    write('src/sim/tick.test.ts', 'export const now = () => performance.now()\n')
    expect(rules()).toEqual(['pure/browser src/sim/later.ts:2', 'pure/browser src/sim/title.ts:1'])
  })

  it('refuses a name that is spread', () => {
    expect(nameFindings('src/sim/a.ts', 'const keys = [...Reflect.ownKeys(o)]').map((found) => found.rule)).toEqual(['pure/reach'])
  })

  it('reads the code of an element in a pure layer, and not its text', () => {
    const source = "export const a = <p>Today's Date {Date.now()}</p>\nexport const b = Date.now()\n"
    expect(nameFindings('src/sim/a.tsx', source).map((found) => found.line)).toEqual([1, 2])
  })

  it('reads every kind of code in a pure layer, not only .ts', () => {
    const kinds = ['js', 'jsx', 'mts', 'tsx']
    write('iio.config.json', JSON.stringify({ layers: { sim: { pure: true }, render: { imports: ['sim'] } }, kinds: ['ts', ...kinds] }))
    for (const kind of kinds) write(`src/sim/${kind}file.${kind}`, 'export const title = () => document.title\nexport const now = () => Date.now()\n')
    write('src/sim/sound.js', 'export const twice = (n) => n * 2\n')
    const expected = kinds.flatMap((kind) => [`pure/browser src/sim/${kind}file.${kind}:1`, `pure/clock src/sim/${kind}file.${kind}:2`])
    expect(rules().sort()).toEqual(expected.sort())
  })

  it('refuses a library brought in by a directive', () => {
    write('src/sim/dom.ts', '/// <reference lib="dom" />\nexport const title = () => document.title\n')
    const found = rules()
    expect(found).toContain('pure/reference src/sim/dom.ts:1')
    expect(found.some((item) => item.startsWith('pure/library'))).toBe(true)
  })

  const options = { strict: true, target: 'es2022', module: 'esnext', moduleResolution: 'bundler', lib: ['es2022', 'dom'], noEmit: true }
  const image = () => write('src/sim/image.ts', 'export const a = new Image()\n')

  it('type-checks even when the game\'s own config turns checking off', () => {
    write('tsconfig.json', JSON.stringify({ compilerOptions: { ...options, noCheck: true }, include: ['src'] }))
    image()
    expect(rules()).toEqual(['pure/browser src/sim/image.ts:1'])
  })

  it('works with a config that asks for declarations and build records', () => {
    const emits = { declaration: true, declarationMap: true, declarationDir: 'types', emitDeclarationOnly: true, isolatedDeclarations: true, composite: true, incremental: true, tsBuildInfoFile: 'node_modules/.tmp/a.tsbuildinfo' }
    write('tsconfig.json', JSON.stringify({ compilerOptions: { ...options, noEmit: false, ...emits }, include: ['src'] }))
    expect(rules()).toEqual([])
    image()
    expect(rules()).toEqual(['pure/browser src/sim/image.ts:1'])
  })

  it('takes the options of the referenced project that holds the pure layers', () => {
    write('tsconfig.json', '{\n  // As Vite lays a new project out.\n  "files": [],\n  "references": [{ "path": "./tsconfig.node.json" }, { "path": "./tsconfig.app.json" }]\n}\n')
    write('tsconfig.node.json', JSON.stringify({ compilerOptions: { ...options, target: 'es5', lib: ['es5'] }, include: ['vite.config.ts'] }))
    write('vite.config.ts', 'export default {}\n')
    write('tsconfig.app.json', JSON.stringify({ compilerOptions: { ...options, paths: { '@/*': ['./src/*'] }, tsBuildInfoFile: './node_modules/.tmp/app.tsbuildinfo' }, include: ['src'] }))
    write('src/sim/counter.ts', 'export { state } from "@/sim/state"\nexport class Counter {\n  #n = 0\n  next(): number {\n    return ++this.#n\n  }\n}\n')
    expect(rules()).toEqual([])
    image()
    expect(rules()).toEqual(['pure/browser src/sim/image.ts:1'])
  })

  it('checks each pure file with the options of the project that holds it', () => {
    const project = (name: string) => JSON.stringify({ compilerOptions: { strict: true, composite: true, module: 'esnext', moduleResolution: 'bundler', paths: { [`@${name}/*`]: [`./src/${name}/*`] } }, include: [`src/${name}`] })
    write('iio.config.json', JSON.stringify({ layers: { sim: { pure: true }, core: { pure: true, imports: ['sim'] }, render: {} } }))
    write('tsconfig.json', JSON.stringify({ files: [], references: [{ path: './all' }] }))
    // One that leads to others in its turn.
    write('all/tsconfig.json', JSON.stringify({ files: [], references: [{ path: '../tsconfig.sim.json' }, { path: '../tsconfig.core.json' }] }))
    write('tsconfig.sim.json', project('sim'))
    write('tsconfig.core.json', project('core'))
    write('src/render/draw.ts', '')
    write('src/sim/a.ts', 'export { state } from "@sim/state"\n')
    write('src/core/value.ts', 'export const value = 1\n')
    write('src/core/b.ts', 'export { value } from "@core/value"\nexport { state } from "../sim/a"\n')
    expect(rules()).toEqual([])
    write('src/sim/a.ts', 'export { state } from "@sim/state"\nexport const a = new Image()\n')
    write('src/core/value.ts', 'export const value = document.title\n')
    expect(rules().sort()).toEqual(['pure/browser src/core/value.ts:1', 'pure/browser src/sim/a.ts:2'])
  }, 15_000)

  it('reads what one project imports of another, each with a root folder of its own', () => {
    const options = { strict: true, composite: true, rootDir: '../../src/LAYER', outDir: '../../dist/LAYER', module: 'esnext', moduleResolution: 'bundler' }
    const project = (layer: string, rest: object) => write(`projects/${layer}/tsconfig.json`, JSON.stringify({ compilerOptions: options, include: ['../../src/LAYER'], ...rest }).replaceAll('LAYER', layer))
    write('iio.config.json', JSON.stringify({ layers: { core: { pure: true }, sim: { pure: true, imports: ['core'] }, render: {} } }))
    write('tsconfig.json', JSON.stringify({ files: [], references: [{ path: './projects/core' }, { path: './projects/sim' }] }))
    project('core', {})
    project('sim', { references: [{ path: '../core' }] })
    write('src/render/draw.ts', '')
    write('src/core/k.ts', 'export const k = 1\n')
    write('src/sim/a.ts', "export { k } from '../core/k'\n")
    expect(rules()).toEqual([])
    write('src/sim/b.ts', 'export const title = () => document.title\n')
    expect(rules()).toEqual(['pure/browser src/sim/b.ts:1'])
  }, 15_000)

  it('keeps the root folder that leads from a built file to its source', () => {
    const options = { strict: true, target: 'es2022', module: 'nodenext', moduleResolution: 'nodenext', outDir: 'dist' }
    write('package.json', JSON.stringify({ name: 'game', type: 'module', imports: { '#k': './dist/sim/k.js' } }))
    write('tsconfig.json', JSON.stringify({ compilerOptions: { ...options, rootDir: 'src' }, include: ['src'] }))
    write('src/sim/k.ts', 'export const k = 1\n')
    write('src/sim/a.ts', "export { k } from '#k'\n")
    expect(rules()).toEqual([])
    image()
    expect(rules()).toEqual(['pure/browser src/sim/image.ts:1'])
    // With none, the compiler may ask for one.
    write('tsconfig.json', JSON.stringify({ compilerOptions: options, include: ['src'] }))
    write('src/sim/a.ts', "export { k } from './k.js'\n")
    expect(rules()).toEqual(['pure/browser src/sim/image.ts:1'])
  }, 15_000)

  it('refuses a file the compiler is told to pass over', () => {
    write('src/sim/uses.ts', '// @ts-nocheck\nexport const a = new Image()\n')
    expect(rules()).toEqual(['pure/unchecked src/sim/uses.ts:1'])
    write('src/sim/uses.ts', '/* @ts-ignore */\nexport const a = new Image()\n')
    expect(rules()).toEqual(['pure/unchecked src/sim/uses.ts:1'])
  })

  it('refuses a stylesheet, whatever the game says of imports for their effect', () => {
    write('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, module: 'esnext', moduleResolution: 'bundler', noUncheckedSideEffectImports: false } }))
    write('src/sim/uses.css', 'body {}\n')
    write('src/sim/setup.ts', 'export const ready = 1\n')
    write('src/sim/uses.ts', "import './setup'\nexport const a = 1\n")
    expect(rules()).toEqual([])
    write('src/sim/uses.ts', "import './uses.css'\nexport const a = 1\n")
    expect(rules()).toEqual(['pure/browser src/sim/uses.ts:1'])
    // With its types beside it, the compiler takes it.
    write('src/sim/uses.css.d.ts', 'export declare const box: string\n')
    for (const source of ["import './uses.css'\nexport const a = 1\n", "export { box } from './uses.css'\n", "export const a = () => import('./uses.css?inline')\n"]) {
      write('src/sim/uses.ts', source)
      expect(rules()).toEqual(['pure/browser src/sim/uses.ts:1'])
    }
  })

  it('refuses the browser parts of iio Engine when the compiler skips the types of packages', () => {
    write('tsconfig.json', JSON.stringify({ compilerOptions: { strict: true, module: 'esnext', moduleResolution: 'bundler', skipLibCheck: true } }))
    write('node_modules/iioengine/package.json', JSON.stringify({ name: 'iioengine', version: '2.0.0', exports: { './browser': { types: './browser.d.ts' }, './kernel': { types: './kernel.d.ts' } } }))
    write('node_modules/iioengine/browser.d.ts', 'export declare function draw(canvas: HTMLCanvasElement): void\n')
    write('node_modules/iioengine/kernel.d.ts', 'export declare const TAU: number\n')
    write('src/sim/uses.ts', "import { draw } from 'iioengine/browser'\nexport const a: unknown = draw\n")
    expect(rules()).toEqual(['pure/engine src/sim/uses.ts:1'])
    write('src/sim/uses.ts', "import { TAU } from 'iioengine/kernel'\nexport const a = TAU\n")
    expect(rules()).toEqual([])
  })

  it('refuses a stylesheet of any kind, from a package too', () => {
    for (const kind of ['pcss', 'scss', 'less']) {
      write(`node_modules/styled/a.${kind}`, '')
      write(`node_modules/styled/a.${kind}.d.ts`, 'export {}\n')
      write(`src/sim/${kind}.ts`, `import 'styled/a.${kind}'\nexport const a = 1\n`)
    }
    expect(rules()).toEqual(['pure/browser src/sim/less.ts:1', 'pure/browser src/sim/pcss.ts:1', 'pure/browser src/sim/scss.ts:1'])
  })

  it('reports what else is wrong on the line of a stylesheet', () => {
    write('src/sim/uses.ts', "import './uses.css'; export const title = document.title\n")
    const found = lint(project).findings
    expect(found.map((item) => item.message)).toEqual(['imports "./uses.css", a stylesheet', expect.stringContaining("'document'")])
  })

  it('refuses a name that is only declared', () => {
    write('src/sim/uses.ts', 'declare const document: { title: string }\nexport const title = () => document.title\n')
    expect(rules()).toEqual(['pure/declare src/sim/uses.ts:1'])
  })

  it('refuses a package whose types declare names beyond the language, and allows one whose types do not', () => {
    const add = (name: string, types: string) => {
      write(`node_modules/${name}/package.json`, JSON.stringify({ name, version: '1.0.0', types: 'index.d.ts' }))
      write(`node_modules/${name}/index.d.ts`, types)
    }
    add('plain', 'declare global {\n  interface Array<T> { readonly plain?: T }\n  namespace Only { interface Types { a: 1 } }\n}\nexport declare const plain: number\n')
    write('src/sim/uses.ts', "import { plain } from 'plain'\nexport const a = plain\n")
    expect(rules()).toEqual([])
    add('@types/host', 'declare var host: { uptime(): number }\n')
    add('leaky', '/// <reference types="host" />\nexport declare const leaky: number\n')
    write('src/sim/uses.ts', "import { leaky } from 'leaky'\nexport const a = leaky + host.uptime()\n")
    expect(rules()).toEqual(['pure/library tsconfig.json'])
    expect(lint(project).findings[0]?.message).toContain('@types/host')
    add('leaky', 'declare global {\n  function uptime(): number\n}\nexport declare const leaky: number\n')
    write('src/sim/uses.ts', "import { leaky } from 'leaky'\nexport const a = leaky + uptime()\n")
    expect(rules()).toEqual(['pure/library tsconfig.json'])
    for (const types of [
      'declare global {\n  abstract class Host { static uptime(): number }\n}\nexport declare const leaky: number\n',
      'declare global {\n  export abstract class Host { static uptime(): number }\n}\nexport declare const leaky: number\n',
      'declare abstract class Host { static uptime(): number }\n',
    ]) {
      add('leaky', types)
      write('src/sim/uses.ts', "import 'leaky'\nexport const a = Host.uptime()\n")
      expect(rules()).toEqual(['pure/library tsconfig.json'])
    }
    // A package may ship its source in place of `.d.ts` files.
    const ship = (source: string) => {
      write('node_modules/raw/package.json', JSON.stringify({ name: 'raw', version: '1.0.0', types: 'index.ts' }))
      write('node_modules/raw/index.ts', source)
    }
    ship('declare global {\n  var host: { uptime(): number }\n}\nexport const raw = 1\n')
    write('src/sim/uses.ts', "import { raw } from 'raw'\nexport const a = raw + host.uptime()\n")
    expect(rules()).toEqual(['pure/library tsconfig.json'])
    ship('const own = 1\nexport const raw = own\n')
    write('src/sim/uses.ts', "import { raw } from 'raw'\nexport const a = raw\n")
    expect(rules()).toEqual([])
    // Its files are modules, so what they declare is their own, export or not.
    ship("import './side'\nexport const raw = 1\n")
    write('node_modules/raw/side.ts', 'const own = 1\nvoid own\n')
    expect(rules()).toEqual([])
    write('src/sim/uses.ts', "import { raw } from 'raw'\nexport const a = raw + own\n")
    expect(rules()).toEqual(['pure/browser src/sim/uses.ts:2'])
    // An abstract class of the package's own is no global.
    add('leaky', 'export declare abstract class Host { static uptime(): number }\n')
    write('src/sim/uses.ts', "import { Host } from 'leaky'\nexport const a = Host.uptime()\n")
    expect(rules()).toEqual([])
  })

  it('uses the compiler of a folder above the game, and leaves nothing in the game', () => {
    const game = join(project, 'games/one')
    for (const file of ['iio.config.json', 'tsconfig.json', 'src']) cpSync(join(project, file), join(game, file), { recursive: true })
    writeFileSync(join(game, 'src/sim/uses.ts'), 'export const a = new Image()\n')
    expect(lint(game).findings.map((item) => `${item.rule} ${item.file}`)).toEqual(['pure/browser src/sim/uses.ts'])
    expect(readdirSync(game).sort()).toEqual(['iio.config.json', 'src', 'tsconfig.json'])
  })

  it('says so when the game has no compiler', () => {
    rmSync(join(project, 'node_modules'), { recursive: true, force: true })
    expect(rules()).toEqual(['pure/compiler package.json'])
  })

  it('says so when the compiler is installed half-way', () => {
    rmSync(join(project, 'node_modules/typescript'))
    write('node_modules/typescript/bin/tsc', '')
    expect(rules()).toEqual(['pure/compiler package.json'])
  })

  it('refuses a "pureLib" that is not the language alone', () => {
    write('iio.config.json', JSON.stringify({ layers: { sim: { pure: true } }, pureLib: 'dom' }))
    expect(rules()).toEqual(['config iio.config.json'])
  })
})
