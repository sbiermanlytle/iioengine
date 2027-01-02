// The assertion rule of `npx iioengine lint`: `!` (the non-null assertion) is only for a read by
// number from a list, `list[i]!`, which the compiler cannot prove is in range. Anywhere else it
// hides a value that may be missing.
//
// The rule reads how the code is written, not its types: `x[y]!` passes unless `y` is text.
import { EXPRESSION_AFTER_WORD, tokens } from './scan.mjs'

/** What the rule is for and the plain way to satisfy it. */
export const RULES = {
  'assertions/non-null': {
    why: '`!` tells the compiler a value is there without checking; a wrong one fails far from its cause.',
    fix: 'Check for the missing value and handle it, or throw an error that says what was expected. `!` stays only on `list[i]!`.',
  },
}

const is = (token, kind, text) => token !== undefined && token.kind === kind && token.text === text

/** The index of the bracket that opens the group closed at `close`, or -1. */
function opener(list, close) {
  const closing = list[close].text
  const opening = closing === ')' ? '(' : '['
  let depth = 0
  for (let i = close; i >= 0; i--) {
    const token = list[i]
    if (token.kind !== 'punct') continue
    if (token.text === closing) depth++
    else if (token.text === opening && --depth === 0) return i
  }
  return -1
}

/** Whether the `!` at `i` comes after a value (an assertion), not before one ("not"). */
function isAssertion(list, i) {
  const prev = list[i - 1]
  const next = list[i + 1]
  // `a != b` and `a !== b`.
  if (!prev || is(next, 'punct', '=')) return false
  // A `!` that starts a line is "not": nothing is written `value⏎!`.
  if (prev.line !== list[i].line) return false
  if (prev.kind === 'word') return !EXPRESSION_AFTER_WORD.has(prev.text)
  if (prev.kind === 'string' || prev.kind === 'template' || prev.kind === 'number' || prev.kind === 'regex') return true
  if (is(prev, 'punct', ']')) return true
  if (is(prev, 'punct', ')')) {
    // `if (a) !b` and `while (a) !b` start a statement with "not".
    const head = list[opener(list, i - 1) - 1]
    return !(head?.kind === 'word' && ['if', 'while', 'for', 'with'].includes(head.text))
  }
  return false
}

/** Whether the rule reads the file at `path`: TypeScript, but not `.tsx`, where `!` is also text in a tag. */
export const hasAssertions = (path) => /\.[cm]?ts$/.test(path)

/** Findings for the `!` assertions in a TypeScript source. */
export function assertionFindings(path, source) {
  const list = tokens(source)
  const out = []
  for (let i = 0; i < list.length; i++) {
    if (!is(list[i], 'punct', '!') || !isAssertion(list, i)) continue
    let allowed = false
    if (is(list[i - 1], 'punct', ']')) {
      const open = opener(list, i - 1)
      const before = list[open - 1]
      // `x[...]`, not an array written out: something to read from comes before the bracket.
      const indexed = open > 0 && (before.kind === 'word' ? !EXPRESSION_AFTER_WORD.has(before.text) : is(before, 'punct', ')') || is(before, 'punct', ']') || is(before, 'punct', '!'))
      // `item["label"]!` is a property read written with brackets.
      const byText = i - 1 - open === 2 && (list[open + 1].kind === 'string' || list[open + 1].kind === 'template')
      allowed = indexed && !byText && i - 1 - open > 1
    }
    if (!allowed) {
      out.push({ rule: 'assertions/non-null', severity: 'error', file: path, line: list[i].line, message: '`!` is only for a read by number from a list, `list[i]!`', ...RULES['assertions/non-null'] })
    }
  }
  return out
}
