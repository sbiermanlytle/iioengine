// Reads what a TypeScript or CSS file imports, from its text. Plain Node, no dependencies, so
// `npx iioengine lint` runs in any game whatever compiler it uses.
//
// The TypeScript reader splits the source into tokens (skipping comments, and keeping strings,
// templates and regular expressions whole), then recognises the forms an import can take. It reads
// the plain forms and reports the rest as `unreadable`; it is not a parser.

/** Words that are followed by an expression: after one, a `/` starts a regular expression and a `!` is "not". */
export const EXPRESSION_AFTER_WORD = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await', 'default',
])
/** Of those, the words a `{` after which opens a block and not an object. */
const BLOCK_AFTER_WORD = new Set(['do', 'else'])
/** Words whose `(…)` is followed by a statement, so what comes after the `)` starts afresh. */
const STATEMENT_HEAD = new Set(['if', 'while', 'for', 'with'])

/**
 * The tokens of `source`. Each is `{ kind, text, line }`, where `kind` is `word`, `number`,
 * `string` (text is the string's contents), `template` (text is its contents, with `plain` false
 * when it has a `${}`), `regex` or `punct` (one character, or `++`, `--` or `${`). The code inside
 * each `${}` of a template comes before the template's own token, after a `${` of its own.
 *
 * `value` is true on a token that ends a value: after one, `/` divides and `!` asserts. On a `!` it
 * says the `!` is itself an assertion, `value!`. `onComment(text, line)` is given each `//` comment.
 */
export function tokens(source, onComment) {
  const out = []
  let i = 0
  let line = 1
  const n = source.length
  const push = (kind, text, extra) => out.push({ kind, text, line, value: kind !== 'punct', ...extra })
  /** Whether the code so far ends in a value. */
  const afterValue = () => out[out.length - 1]?.value === true

  /** Whether a `(` here follows the word of a statement, as in `if (`, and not a method of that name. */
  const opensHead = () => {
    let at = out.length - 1
    if (out[at]?.text === 'await' && out[at - 1]?.text === 'for') at--
    const word = out[at]
    return word?.kind === 'word' && STATEMENT_HEAD.has(word.text) && out[at - 1]?.text !== '.'
  }
  /** Whether a `{` here opens an object written out, and not a block or a body. */
  const opensObject = () => {
    const last = out[out.length - 1]
    if (!last) return false
    if (last.kind === 'word') return !last.value && !BLOCK_AFTER_WORD.has(last.text)
    if (last.kind !== 'punct' || ')]};'.includes(last.text)) return false
    // `=> {` opens a function's body. A `{` straight after a `{` starts a block.
    return last.text !== '{' && !(last.text === '>' && out[out.length - 2]?.text === '=')
  }

  /** Reads a template from just after its opening backtick, adding the code in it and then its token. */
  const template = () => {
    let plain = true
    const start = i
    const startLine = line
    while (i < n && source[i] !== '`') {
      if (source[i] === '$' && source[i + 1] === '{') {
        plain = false
        push('punct', '${')
        i += 2
        code(true)
        continue
      }
      if (source[i] === '\\') i++
      if (source[i] === '\n') line++
      i++
    }
    push('template', source.slice(start, i), { plain, line: startLine, endLine: line })
    i++
  }

  /** Reads code to the end of the source or, `inTemplate`, past the `}` that closes a `${`. */
  const code = (inTemplate) => {
    /** For each bracket open here, whether its closing one ends a value. */
    const open = []
    while (i < n) {
      const c = source[i]
      if (c === '\n') {
        line++
        i++
      } else if (c === ' ' || c === '\t' || c === '\r') {
        i++
      } else if (c === '/' && source[i + 1] === '/') {
        const start = i
        while (i < n && source[i] !== '\n') i++
        onComment?.(source.slice(start, i), line)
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
            if (source[i + 1] === '\n') line++
            text += source[i + 1] ?? ''
            i += 2
          } else text += source[i++]
        }
        i++
        push('string', text, { line: startLine, endLine: line })
      } else if (c === '`') {
        i++
        template()
      } else if (c === '/' && !afterValue() && out[out.length - 1]?.text !== '<') {
        // `</` closes a tag.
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
        const text = source.slice(start, i)
        // `o.in` is a member's name, not the keyword.
        push('word', text, { value: !EXPRESSION_AFTER_WORD.has(text) || out[out.length - 1]?.text === '.' })
      } else if (/[0-9]/.test(c)) {
        const start = i
        while (i < n && /[\w.]/.test(source[i])) i++
        push('number', source.slice(start, i))
      } else if (c === '(' || c === '[' || c === '{') {
        open.push(c === '(' ? !opensHead() : c === '[' || opensObject())
        push('punct', c)
        i++
      } else if (c === ')' || c === ']' || c === '}') {
        if (inTemplate && c === '}' && open.length === 0) {
          i++
          return
        }
        push('punct', c, { value: open.pop() ?? c !== '}' })
        i++
      } else if ((c === '+' || c === '-') && source[i + 1] === c) {
        // Nothing starts with a regular expression after one, so it ends a value: `n++ / 2`.
        push('punct', c + c, { value: true })
        i += 2
      } else if (c === '!') {
        // `a != b` compares, and a `!` that starts a line is "not": nothing is written `value⏎!`.
        const last = out[out.length - 1]
        push('punct', c, { value: afterValue() && source[i + 1] !== '=' && (last.endLine ?? last.line) === line })
        i++
      } else {
        push('punct', c)
        i++
      }
    }
  }
  code(false)
  return out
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
