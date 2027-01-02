// Reads what a TypeScript or CSS file imports, from its text. Plain Node, no dependencies, so
// `npx iioengine lint` runs in any game whatever compiler it uses.
//
// The TypeScript reader splits the source into tokens (skipping comments, and keeping strings,
// templates and regular expressions whole), then recognises the forms an import can take. It reads
// the plain forms and reports the rest as `unreadable`; it is not a parser.

/** The line endings of Windows and of the old Mac, which are read as `\n`. */
export const LINE_END = /\r\n?/g
/** A letter of a JSX name, as a pattern: `Hud`, `ui.Panel`, `svg:rect`, `Café`. */
const NAME_LETTER = '(?:[\\w$.:-]|(?!\\s)[^\\x00-\\x7f])'
const JSX_NAME = new RegExp(`^${NAME_LETTER}*`)
const JSX_OPENS = new RegExp(`^<(?:${NAME_LETTER}|>)`)
const JSX_CLOSES = new RegExp(`^</\\s*(${NAME_LETTER}*)\\s*>`)
/** The type parameters of an arrow function, as a `.tsx` file writes them: `<T,>` or `<T extends object>`. */
const TYPE_PARAMETERS = /^<(const\s+)?[^\s<>,=]+\s*(,|=|extends\s)/

/** Words that are followed by an expression: after one, a `/` starts a regular expression and a `!` is "not". */
export const EXPRESSION_AFTER_WORD = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await', 'default', 'break', 'continue',
])
/** Of those, the words a `{` after which opens a block and not an object. */
const BLOCK_AFTER_WORD = new Set(['do', 'else'])
/** Words whose `(…)` is followed by a statement, so what comes after the `)` starts afresh. */
const STATEMENT_HEAD = new Set(['if', 'while', 'for', 'with'])

/**
 * The tokens of `source`. Each is `{ kind, text, line }`, where `kind` is `word`, `number`,
 * `string` (text is the string's contents), `template` (text is its contents, with `plain` false
 * when it has a `${}`), `regex`, `tag` (a whole JSX element) or `punct` (one character, or `++`,
 * `--`, `...`, `${` or the `$}` that closes one). The code inside each `${}` of a template, and each `{}` of an element, comes before
 * the template's or element's own token, after a `${` of its own. So do an element's type arguments.
 *
 * `value` is true on a token that ends a value: after one, `/` divides and `!` asserts. On a `!` it
 * says the `!` is itself an assertion, `value!`. `onComment(text, line)` is given each comment.
 * `jsx` says the source may hold JSX, as a `.tsx` or `.jsx` file does; its text is not code.
 */
export function tokens(text, onComment, jsx = false) {
  const source = text.replace(LINE_END, '\n')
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

  /** Where the regular expression that opens at `i` ends, past its closing `/`; -1 if none closes it on its line. */
  const regexEnd = () => {
    let inClass = false
    for (let k = i + 1; k < n && !/[\n\u2028\u2029]/.test(source[k]); k++) {
      if (source[k] === '\\') k++
      else if (source[k] === '[') inClass = true
      else if (source[k] === ']') inClass = false
      else if (source[k] === '/' && !inClass) return k + 1
    }
    return -1
  }

  /** Where a `<` was found not to open an element, so it is not tried again. */
  const notElements = new Set()

  /**
   * Reads the JSX element that opens at `i`, adding the code in it and then its token. Returns false,
   * with nothing read, when it is not one: `<T>(x: T) => T` is a type, and never closes.
   */
  const element = () => {
    if (notElements.has(i) || !JSX_OPENS.test(source.slice(i, i + 2)) || TYPE_PARAMETERS.test(source.slice(i, i + 200))) return false
    const start = { i, line, length: out.length }
    if (readElement()) {
      push('tag', '', { line: start.line, endLine: line })
      return true
    }
    notElements.add(start.i)
    i = start.i
    line = start.line
    out.length = start.length
    return false
  }
  /** Reads the code of a `{}` in an element; returns whether it closes. */
  const braces = () => {
    push('punct', '${')
    i++
    return code(true)
  }
  /** Reads an element from its `<` past its end; returns whether it was one. */
  const readElement = () => {
    const name = JSX_NAME.exec(source.slice(i + 1, i + 200))[0]
    i += 1 + name.length
    // The type arguments of `<List<Item> …>`.
    if (source[i] === '<') {
      const start = i
      let depth = 0
      do {
        const c = source[i]
        if (c === '<') depth++
        else if (c === '>' && source[i - 1] !== '=') depth--
        // A `>` in a string closes nothing.
        else if (c === '"' || c === "'" || c === '`') i = Math.max(i, source.indexOf(c, i + 1))
        i++
      } while (i < n && depth > 0)
      // They are types, where `import("…")` names a module.
      push('punct', '${')
      const types = source.slice(start, i)
      for (const token of tokens(types)) out.push({ ...token, line: token.line + line - 1, ...(token.endLine ? { endLine: token.endLine + line - 1 } : {}) })
      push('punct', '$}')
      line += types.split('\n').length - 1
    }
    // Attributes, to the end of the opening tag.
    while (source[i] !== '>') {
      const c = source[i]
      if (i >= n) return false
      if (c === '/' && source[i + 1] === '>') {
        i += 2
        return true
      }
      if (c === '{') {
        if (!braces()) return false
      } else if (c === '<') {
        if (!readElement()) return false
      } else if (c === '"' || c === "'" || source.startsWith('/*', i)) {
        const closing = c === '/' ? '*/' : c
        const end = source.indexOf(closing, i + closing.length)
        if (end < 0) return false
        for (; i < end + closing.length; i++) if (source[i] === '\n') line++
      } else if (source.startsWith('//', i)) {
        while (i < n && source[i] !== '\n') i++
      } else if (/[\w$:.=-]/.test(c) || /\s/.test(c) || c > '\x7f') {
        if (c === '\n') line++
        i++
      } else return false
    }
    i++
    // Text, code in braces and other elements, to the closing tag.
    while (i < n) {
      const c = source[i]
      if (source.startsWith('</', i)) {
        const close = JSX_CLOSES.exec(source.slice(i, i + 400))
        if (!close || close[1] !== name) return false
        for (const c of close[0]) if (c === '\n') line++
        i += close[0].length
        return true
      }
      if (c === '{') {
        if (!braces()) return false
      } else if (c === '<') {
        if (!readElement()) return false
      } else if (c === '>' || c === '}') {
        // Neither is allowed in the text of an element.
        return false
      } else {
        if (c === '\n') line++
        i++
      }
    }
    return false
  }

  /**
   * Reads code to the end of the source or, `inTemplate`, past the `}` that closes a `${`. Returns
   * whether it found that `}`.
   */
  const code = (inTemplate) => {
    /** For each bracket open here, whether its closing one ends a value. */
    const open = []
    while (i < n) {
      const c = source[i]
      if (c === '\n') {
        line++
        i++
      } else if (/\s/.test(c)) {
        // Any space the language allows, among them the mark some editors put at the start of a file.
        i++
      } else if (c === '/' && source[i + 1] === '/') {
        const start = i
        while (i < n && !/[\n\u2028\u2029]/.test(source[i])) i++
        onComment?.(source.slice(start, i), line)
      } else if (c === '/' && source[i + 1] === '*') {
        const end = source.indexOf('*/', i + 2)
        const stop = end < 0 ? n : end + 2
        onComment?.(source.slice(i, stop), line)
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
      } else if (jsx && c === '<' && !afterValue() && element()) {
        continue
      } else if (c === '/' && !afterValue() && out[out.length - 1]?.text !== '<' && regexEnd() > 0) {
        // `</` closes a tag, and a `/` that nothing closes divides.
        const start = i
        i = regexEnd()
        while (i < n && /[a-z]/i.test(source[i])) i++
        push('regex', source.slice(start, i))
      } else if (/[A-Za-z_$]/.test(c) || c > '\x7f') {
        const start = i
        while (i < n && (/[\w$]/.test(source[i]) || (source[i] > '\x7f' && !/\s/.test(source[i])))) i++
        const text = source.slice(start, i)
        // `o.in` and `#in` are a member's name, not the keyword.
        push('word', text, { value: !EXPRESSION_AFTER_WORD.has(text) || ['.', '#'].includes(out[out.length - 1]?.text) })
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
          push('punct', '$}')
          i++
          return true
        }
        push('punct', c, { value: open.pop() ?? c !== '}' })
        i++
      } else if ((c === '+' || c === '-') && source[i + 1] === c) {
        // Nothing starts with a regular expression after one, so it ends a value: `n++ / 2`.
        push('punct', c + c, { value: true })
        i += 2
      } else if (source.startsWith('...', i)) {
        // Whole, so that what is spread is not taken for a member: `...import.meta.glob("./*.ts")`.
        push('punct', '...')
        i += 3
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
    return false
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

/** Words that may come before the name of a method or a field. */
const MODIFIERS = new Set(['async', 'static', 'public', 'protected', 'private', 'override', 'abstract', 'readonly', 'declare', 'accessor'])

/**
 * Whether the word at `i` stands where the name of a member of a class, a type or an object does. A
 * member may start on the line after a field with no semicolon, which ends in a value or in a type
 * such as `T<U>`.
 */
export function startsMember(list, i) {
  const prev = list[i - 1]
  // `*a() {}` is a method, and `b * a` is not.
  if (is(prev, 'punct', '*')) return startsMember(list, i - 1)
  if (prev?.kind === 'punct' && '{},;#'.includes(prev.text)) return true
  if (prev?.kind === 'word' && MODIFIERS.has(prev.text)) return true
  const fieldEnds = prev !== undefined && (prev.value || (is(prev, 'punct', '>') && !is(list[i - 2], 'punct', '=')))
  return fieldEnds && (prev.endLine ?? prev.line) < list[i].line
}

/** Whether the parameter that starts at `k` has a type: `a: T`, `a?: T`, `...a: T[]` or `{ a }: T`. */
export function hasType(list, k) {
  if (is(list[k], 'punct', '...')) k++
  if (is(list[k], 'punct', '{') || is(list[k], 'punct', '[')) {
    let depth = 0
    do {
      if (is(list[k], 'punct', '{') || is(list[k], 'punct', '[')) depth++
      else if (is(list[k], 'punct', '}') || is(list[k], 'punct', ']')) depth--
      k++
    } while (k < list.length && depth > 0)
  } else k++
  if (is(list[k], 'punct', '?')) k++
  return is(list[k], 'punct', ':')
}

/** Whether any of the parameters that start at `k`, just after their `(`, has a type. */
function anyHasType(list, k) {
  if (hasType(list, k)) return true
  for (let depth = 0; k < list.length && depth >= 0; k++) {
    const { kind, text } = list[k]
    if (kind !== 'punct') continue
    if ('([{'.includes(text)) depth++
    else if (')]}'.includes(text)) depth--
    else if (text === ',' && depth === 0 && hasType(list, k + 1)) return true
  }
  return false
}

/**
 * Whether the word at `i`, with a `(` after it, names a method, as in `{ import(path) {} }` or
 * `import(path: string): void`: it stands where a member starts, and its list of parameters is
 * followed by a body or a type. A module's name in a string is never a parameter. A `{` on the next
 * line may be a block after a call, so there a parameter must have a type.
 */
export function isMethod(list, i) {
  const prev = list[i - 1]
  // A getter or a setter, which in a type may have no body and no type after its parameter.
  if ((is(prev, 'word', 'set') || is(prev, 'word', 'get')) && prev.line === list[i].line) return true
  if (!startsMember(list, i) || literal(list[i + 2]) !== null) return false
  let depth = 0
  for (let k = i + 1; k < list.length; k++) {
    if (is(list[k], 'punct', '(')) depth++
    else if (is(list[k], 'punct', ')') && --depth === 0) {
      const after = list[k + 1]
      return is(after, 'punct', ':') || (is(after, 'punct', '{') && (after.line === list[k].line || anyHasType(list, i + 2)))
    }
  }
  return false
}

/**
 * The index of the token after the clause that starts at `k`, the part of an import or export between
 * the keyword and `from`: `a`, `* as b`, `type { c, "d-e" as f }` and the like.
 */
function clauseEnd(list, k) {
  let inBraces = false
  for (; k < list.length; k++) {
    const token = list[k]
    if (inBraces) {
      if (is(token, 'punct', '}')) return k + 1
      if (token.kind !== 'word' && token.kind !== 'string' && !is(token, 'punct', ',')) return k
    } else if (is(token, 'punct', '{')) inBraces = true
    else if (is(token, 'word', 'from') && literal(list[k + 1]) !== null) return k
    // `export * as "a-b" from`: a name may be in quotes.
    else if (token.kind === 'string' ? !is(list[k - 1], 'word', 'as') : token.kind !== 'word' && !is(token, 'punct', ',') && !is(token, 'punct', '*')) return k
  }
  return k
}

/** The entry for a call whose path starts at `k`: `exact` when one plain string is the whole first argument. */
function callEntry(list, k, name, line) {
  // `"./" + name` starts with a string and is not one.
  const whole = is(list[k + 1], 'punct', ')') || is(list[k + 1], 'punct', ',')
  const text = whole ? literal(list[k]) : null
  return text === null ? { kind: 'unreadable', specifier: `${name}(…)`, line } : { kind: 'exact', specifier: text, line }
}

const isOpening = (token) => token?.kind === 'punct' && ['(', '[', '{', '${'].includes(token.text)
const isClosing = (token) => token?.kind === 'punct' && [')', ']', '}', '$}'].includes(token.text)

/** The index of the bracket that is open at `i`; -1 when none is. */
export function openedBy(list, i) {
  let depth = 0
  for (let k = i - 1; k >= 0; k--) {
    if (isClosing(list[k])) depth++
    else if (isOpening(list[k]) && depth-- === 0) return k
  }
  return -1
}

/** Whether a parameter with a type starts at `k`: `a: T` or `{ a }: T`, in the brackets of a function. */
const isTypedParameter = (list, k) => (is(list[k - 1], 'punct', '(') || is(list[k - 1], 'punct', ',')) && hasType(list, k) && is(list[openedBy(list, k)], 'punct', '(')

/** The index of the bracket that closes the one at `open`; the list's length when none does. */
export function closedBy(list, open) {
  let depth = 0
  for (let k = open; k < list.length; k++) {
    if (isOpening(list[k])) depth++
    else if (isClosing(list[k]) && --depth === 0) return k
  }
  return list.length
}

/** Words that start a statement or a declaration, so what is before one on the line above has ended. */
const STATEMENT_WORD = new Set(['export', 'import', 'const', 'let', 'var', 'function', 'class', 'interface', 'type', 'enum', 'declare', 'if', 'for', 'while', 'return'])

/** Where the type or the expression that starts at `k` ends: the index after its last token. */
function runEnd(list, k, stopsAt = () => false) {
  for (let at = k; at < list.length; at++) {
    const token = list[at]
    if (isClosing(token) || is(token, 'punct', ';') || is(token, 'punct', ',')) return at
    if (at > k) {
      if (stopsAt(at)) return at
      const prev = list[at - 1]
      const ended = prev.value || prev.text === 'void' || STATEMENT_WORD.has(token.text)
      if (token.kind === 'word' && ended && token.line > (prev.endLine ?? prev.line) && !['in', 'instanceof', 'as', 'satisfies'].includes(token.text)) return at
    }
    if (isOpening(token)) at = closedBy(list, at)
  }
  return list.length
}

/** Where the function whose parameters are in the `(` at `open` ends; a type's ends with the type. */
function functionEnd(list, open) {
  const isArrow = (at) => is(list[at], 'punct', '=') && is(list[at + 1], 'punct', '>')
  let k = closedBy(list, open) + 1
  // The type of what it returns. A `{` after a whole type is the body.
  if (is(list[k], 'punct', ':')) k = runEnd(list, k + 1, (at) => isArrow(at) || (is(list[at], 'punct', '{') && !['|', '&'].includes(list[at - 1].text)))
  if (isArrow(k)) k += 2
  else if (!is(list[k], 'punct', '{')) return k
  return is(list[k], 'punct', '{') ? closedBy(list, k) : runEnd(list, k)
}

/**
 * Where the name at `i`, `require` or `module`, is the file's own, when it is given to something there:
 * the first index and the one it ends before, or null when it is not. A `require` made with
 * `createRequire` loads modules like the usual one, and a `declare` says the usual one is there. So does
 * a parameter with no type, which is how a module's wrapper is handed them.
 */
function ownName(list, i) {
  const prev = list[i - 1]
  const next = list[i + 1]
  if (is(list[i - 2], 'word', 'declare')) return null
  /** The function whose parameter starts at `k`. */
  const inFunction = (k) => [k, functionEnd(list, openedBy(list, k))]
  /** The block that holds what is declared at `k`. */
  const inBlock = (k) => {
    let open = openedBy(list, k)
    while (open >= 0 && !is(list[open], 'punct', '{')) open = openedBy(list, open)
    return open < 0 ? [0, list.length] : [open, closedBy(list, open)]
  }
  const declares = (token) => token?.kind === 'word' && ['const', 'let', 'var'].includes(token.text)
  if (is(prev, 'word', 'function')) return inBlock(i)
  if (isTypedParameter(list, i)) return inFunction(i)
  // Taken apart: `const { require } = tools`, `({ require }: Tools) =>`.
  if (is(next, 'punct', ',') || is(next, 'punct', '}') || is(next, 'punct', '=')) {
    const open = openedBy(list, i)
    if (is(list[open], 'punct', '{')) {
      if (declares(list[open - 1])) return inBlock(open)
      if (isTypedParameter(list, open)) return inFunction(open)
    }
  }
  if (!declares(prev)) return null
  for (let k = i + 1; k < list.length && list[k].line === list[i].line; k++) if (is(list[k], 'word', 'createRequire')) return null
  return inBlock(i)
}

/**
 * Everything a TypeScript source imports: static imports, re-exports, `import()` calls,
 * `import("...")` types, `import x = require("...")` and `require()` calls. Each entry has a `line`
 * and is
 *
 * - `exact`: `specifier` names one module;
 * - `unreadable`: the module is worked out when the code runs, and `specifier` says what was
 *   written. A template with `${}` in it is one of these: what is put in can lead anywhere;
 * - `glob`: an `import.meta.glob`, which imports whatever files match when the game is built.
 *
 * `jsx` says the source may hold JSX.
 *
 * Where a file gives the name `require` to something of its own, such as a check it imports, it calls
 * that and no module.
 */
export function importsOf(source, jsx = false) {
  const list = tokens(source, undefined, jsx)
  const found = []
  /** The entries that are calls of `require`, with where each is, and where that is a name of the file's own. */
  const required = new Map()
  const own = { require: [], module: [] }
  for (let i = 0; i < list.length; i++) {
    const token = list[i]
    if (is(token, 'word', 'module')) {
      const scope = ownName(list, i)
      if (scope) own.module.push(scope)
      continue
    }
    if (is(token, 'word', 'require')) {
      // `require?.(` calls it too.
      const open = is(list[i + 1], 'punct', '?') && is(list[i + 2], 'punct', '.') ? i + 3 : i + 1
      const scope = ownName(list, i)
      // `module.require(` is the usual one, and that of anything else is a method.
      const ofModule = is(list[i - 1], 'punct', '.') && is(list[i - 2], 'word', 'module') && !is(list[i - 3], 'punct', '.')
      if (scope) own.require.push(scope)
      else if (is(list[open], 'punct', '(') && !is(list[open + 1], 'punct', ')') && (ofModule || !is(list[i - 1], 'punct', '.')) && !is(list[i - 1], 'punct', '#') && !is(list[i - 1], 'word', 'function') && !isMethod(list, i)) {
        const entry = callEntry(list, open + 1, 'require', token.line)
        required.set(entry, { at: i, name: ofModule ? 'module' : 'require' })
        found.push(entry)
      }
      continue
    }
    if (token.kind !== 'word' || (token.text !== 'import' && token.text !== 'export')) continue
    // `x.import`, `#import` and `{ import: 1 }` are names, not the keyword.
    if (is(list[i - 1], 'punct', '.') || is(list[i - 1], 'punct', '#')) continue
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
        found.push(callEntry(list, i + 2, 'import', token.line))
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
    const k = clauseEnd(list, i + 1)
    if (is(list[k], 'word', 'from') && literal(list[k + 1]) !== null) {
      found.push({ kind: 'exact', specifier: literal(list[k + 1]), line: token.line })
      // `import { check as require } from`, and not `import { require as load } from`.
      if (token.text === 'import') {
        for (let at = i + 1; at < k; at++) if ((is(list[at], 'word', 'require') || is(list[at], 'word', 'module')) && !is(list[at + 1], 'word', 'as')) own[list[at].text].push([0, list.length])
      }
    } else if (token.text === 'import' && is(list[k], 'punct', '=') && is(list[k + 1], 'word', 'require') && is(list[k + 2], 'punct', '(')) {
      found.push(callEntry(list, k + 3, 'require', token.line))
      // Read here, so not again as a call.
      i = k + 1
    }
  }
  return found.filter((entry) => {
    const call = required.get(entry)
    return !call || !own[call.name].some(([from, to]) => call.at >= from && call.at < to)
  })
}

/**
 * The stylesheets a stylesheet pulls in with `@import`, as entries like `importsOf` gives. A
 * bundler inlines them, so a stylesheet's folder follows the layer rule like code does. Every
 * `@import` outside a comment is read, one written inside a string too; one with no path after
 * it is `unreadable`.
 */
export function cssImportsOf(source) {
  const text = source.replace(LINE_END, '\n').replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '))
  return [...text.matchAll(/@import\s*(?:url\(\s*)?(?:"([^"]*)"|'([^']*)'|([^\s"'();]+))?/gi)].map((match) => {
    const [, double, single, bare] = match
    const line = text.slice(0, match.index).split('\n').length
    const specifier = double ?? single ?? bare
    if (specifier === undefined) return { kind: 'unreadable', specifier: '@import', line }
    // In a stylesheet a bare name is a file beside it, not a package.
    return { kind: 'exact', specifier: /^([a-z]+:|\/\/|\/|\.)/i.test(specifier) ? specifier : `./${specifier}`, line }
  })
}
