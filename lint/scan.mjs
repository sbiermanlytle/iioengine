// Reads what a TypeScript or CSS file imports, from its text. Plain Node, no dependencies, so
// `npx iioengine lint` runs in any game whatever compiler it uses.
//
// The TypeScript reader splits the source into tokens (skipping comments, and keeping strings,
// templates and regular expressions whole), then recognises the forms an import can take. It reads
// the plain forms and reports the rest as `unreadable`; it is not a parser.

/** Words that are followed by an expression: after one, a `/` starts a regular expression and a `!` is "not". */
export const EXPRESSION_AFTER_WORD = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await',
])

/**
 * The tokens of `source`. Each is `{ kind, text, line }`, where `kind` is `word`, `number`,
 * `string` (text is the string's contents), `template` (text is its contents, with `plain` false
 * when it has a `${}`), `regex` or `punct` (one character). The code inside each `${}` of a
 * template follows the template's own token. `firstLine` is the line `source` starts on.
 */
export function tokens(source, firstLine = 1) {
  const out = []
  let i = 0
  let line = firstLine
  const n = source.length
  const push = (kind, text, extra) => out.push({ kind, text, line, ...extra })

  // For each open `(`, whether it holds the condition of an `if`, `for`, `while` or `with`; and
  // the same of the last one closed. A statement follows such a `)`; anything else divides it.
  const conditions = []
  let afterCondition = false

  /** Whether a `/` here starts a regular expression, judged by the token before it. */
  const regexAllowed = () => {
    const last = out[out.length - 1]
    if (!last) return true
    if (last.kind === 'word') return EXPRESSION_AFTER_WORD.has(last.text)
    if (is(last, 'punct', ')')) return afterCondition
    // `</` closes a tag.
    if (last.kind === 'punct') return !']}<'.includes(last.text)
    return false
  }

  /**
   * Skips a template from just after its opening backtick. Returns its text, whether it had no
   * `${}`, and the code of each `${}` directly in it as `{ code, line }`.
   */
  const template = () => {
    let plain = true
    const parts = []
    const start = i
    while (i < n && source[i] !== '`') {
      if (source[i] === '\\') i++
      else if (source[i] === '\n') line++
      else if (source[i] === '$' && source[i + 1] === '{') {
        plain = false
        i += 2
        let depth = 1
        const partStart = i
        const partLine = line
        while (i < n && depth > 0) {
          const c = source[i]
          if (c === '{') depth++
          else if (c === '}') depth--
          else if (c === '\n') line++
          else if (c === '`') {
            i++
            template()
            continue
          } else if (c === '"' || c === "'") {
            const quote = c
            i++
            while (i < n && source[i] !== quote) i += source[i] === '\\' ? 2 : 1
          }
          i++
        }
        parts.push({ code: source.slice(partStart, i - 1), line: partLine })
        continue
      }
      i++
    }
    const text = source.slice(start, i)
    i++
    return { plain, text, parts }
  }

  while (i < n) {
    const c = source[i]
    if (c === '\n') {
      line++
      i++
    } else if (c === ' ' || c === '\t' || c === '\r') {
      i++
    } else if (c === '/' && source[i + 1] === '/') {
      while (i < n && source[i] !== '\n') i++
    } else if (c === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2)
      const stop = end < 0 ? n : end + 2
      for (let k = i; k < stop; k++) if (source[k] === '\n') line++
      i = stop
    } else if (c === '"' || c === "'") {
      const startLine = line
      let text = ''
      i++
      while (i < n && source[i] !== c && source[i] !== '\n') {
        if (source[i] === '\\') {
          text += source[i + 1] ?? ''
          i += 2
        } else text += source[i++]
      }
      i++
      out.push({ kind: 'string', text, line: startLine })
    } else if (c === '`') {
      const startLine = line
      i++
      const { plain, text, parts } = template()
      out.push({ kind: 'template', text, plain, line: startLine })
      for (const part of parts) out.push(...tokens(part.code, part.line))
    } else if (c === '/' && regexAllowed()) {
      const start = i
      let inClass = false
      i++
      while (i < n && source[i] !== '\n' && (inClass || source[i] !== '/')) {
        if (source[i] === '\\') i++
        else if (source[i] === '[') inClass = true
        else if (source[i] === ']') inClass = false
        i++
      }
      i++
      while (i < n && /[a-z]/i.test(source[i])) i++
      push('regex', source.slice(start, i))
    } else if (/[A-Za-z_$]/.test(c) || c > '\x7f') {
      const start = i
      while (i < n && (/[\w$]/.test(source[i]) || source[i] > '\x7f')) i++
      push('word', source.slice(start, i))
    } else if (/[0-9]/.test(c)) {
      const start = i
      while (i < n && /[\w.]/.test(source[i])) i++
      push('number', source.slice(start, i))
    } else {
      if (c === '(') conditions.push(opensCondition(out))
      else if (c === ')') afterCondition = conditions.pop() ?? false
      push('punct', c)
      i++
    }
  }
  return out
}

/** Whether a `(` after the tokens `list` opens the condition of an `if`, `for`, `while` or `with`. */
function opensCondition(list) {
  const last = list[list.length - 1]
  const before = list[list.length - 2]
  if (is(last, 'word', 'await')) return is(before, 'word', 'for')
  return last?.kind === 'word' && ['if', 'for', 'while', 'with'].includes(last.text) && !is(before, 'punct', '.')
}

/** The text of a string token, or of a template with no `${}` in it; else null. */
function literal(token) {
  if (!token) return null
  if (token.kind === 'string') return token.text
  return token.kind === 'template' && token.plain ? token.text : null
}

const is = (token, kind, text) => token !== undefined && token.kind === kind && token.text === text

/** Words that may come before a method's name. */
const MODIFIERS = new Set(['async', 'static', 'public', 'protected', 'private', 'override', 'abstract'])

/**
 * Whether the `import` at `i`, with a `(` after it, names a method, as in `{ import(path) {} }` or
 * `import(path: string): void`: it stands where a member starts, and its list of parameters is
 * followed by a body or a type. A module's name in a string is never a parameter.
 */
function isMethod(list, i) {
  const prev = list[i - 1]
  const starts = prev?.kind === 'punct' ? '{},;*#'.includes(prev.text) : prev?.kind === 'word' && MODIFIERS.has(prev.text)
  if (!starts || literal(list[i + 2]) !== null) return false
  let depth = 0
  for (let k = i + 1; k < list.length; k++) {
    if (is(list[k], 'punct', '(')) depth++
    else if (is(list[k], 'punct', ')') && --depth === 0) return is(list[k + 1], 'punct', '{') || is(list[k + 1], 'punct', ':')
  }
  return false
}

/** Tokens an import or export clause may hold between the keyword and `from`. */
const inClause = (token) => token.kind === 'word' || (token.kind === 'punct' && '{},*'.includes(token.text))

/**
 * Everything a TypeScript source imports: static imports, re-exports, `import()` calls,
 * `import("...")` types and `import x = require("...")`. Each entry has a `line` and is
 *
 * - `exact`: `specifier` names one module;
 * - `unreadable`: the module is worked out when the code runs, and `specifier` says what was
 *   written. A template with `${}` in it is one of these: what is put in can lead anywhere;
 * - `glob`: an `import.meta.glob`, which imports whatever files match when the game is built.
 */
export function importsOf(source) {
  const list = tokens(source)
  const found = []
  for (let i = 0; i < list.length; i++) {
    const token = list[i]
    if (token.kind !== 'word' || (token.text !== 'import' && token.text !== 'export')) continue
    // `x.import` and `{ import: 1 }` are names, not the keyword.
    if (is(list[i - 1], 'punct', '.')) continue
    const next = list[i + 1]
    if (token.text === 'import') {
      if (is(next, 'punct', '.')) {
        if (is(list[i + 2], 'word', 'meta') && is(list[i + 3], 'punct', '.') && /^glob(Eager)?$/.test(list[i + 4]?.text ?? '')) {
          found.push({ kind: 'glob', specifier: 'import.meta.glob', line: token.line })
        }
        continue
      }
      if (is(next, 'punct', '(')) {
        const arg = list[i + 2]
        if (!arg || is(arg, 'punct', ')') || isMethod(list, i)) continue
        // The path is the whole first argument: `"./" + name` starts with a string and is not one.
        const whole = is(list[i + 3], 'punct', ')') || is(list[i + 3], 'punct', ',')
        const text = whole ? literal(arg) : null
        found.push(text === null ? { kind: 'unreadable', specifier: 'import(…)', line: token.line } : { kind: 'exact', specifier: text, line: token.line })
        continue
      }
      const direct = literal(next)
      if (direct !== null) {
        found.push({ kind: 'exact', specifier: direct, line: token.line })
        continue
      }
    } else if (!(is(next, 'punct', '*') || is(next, 'punct', '{') || (is(next, 'word', 'type') && (is(list[i + 2], 'punct', '{') || is(list[i + 2], 'punct', '*'))))) {
      // `export const`, `export function` and the like declare; they import nothing.
      continue
    }
    // A clause, then `from "module"` or `= require("module")`.
    let k = i + 1
    while (k < list.length && inClause(list[k]) && !(is(list[k], 'word', 'from') && literal(list[k + 1]) !== null)) k++
    if (is(list[k], 'word', 'from')) {
      found.push({ kind: 'exact', specifier: literal(list[k + 1]), line: token.line })
    } else if (token.text === 'import' && is(list[k], 'punct', '=') && is(list[k + 1], 'word', 'require') && is(list[k + 2], 'punct', '(')) {
      const text = literal(list[k + 3])
      found.push(text === null ? { kind: 'unreadable', specifier: 'require(…)', line: token.line } : { kind: 'exact', specifier: text, line: token.line })
    }
  }
  return found
}

/**
 * The stylesheets a stylesheet pulls in with `@import`, as entries like `importsOf` gives. A
 * bundler inlines them, so a stylesheet's folder follows the layer rule like code does. Every
 * `@import` outside a comment is read, one written inside a string too; one with no path after
 * it is `unreadable`.
 */
export function cssImportsOf(source) {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))
  return [...text.matchAll(/@import\s*(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^\s"'();]+))?/gi)].map((match) => {
    const [, double, single, bare] = match
    const line = text.slice(0, match.index).split('\n').length
    const specifier = double ?? single ?? bare
    if (specifier === undefined) return { kind: 'unreadable', specifier: '@import', line }
    // In a stylesheet a bare name is a file beside it, not a package.
    return { kind: 'exact', specifier: /^([a-z]+:|\/\/|\/|\.)/i.test(specifier) ? specifier : `./${specifier}`, line }
  })
}
