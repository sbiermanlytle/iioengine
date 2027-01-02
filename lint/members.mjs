// What a name in curly brackets is: the name of a member, or a value, read from the tokens around it.
import { closedBy, hasType, isMethod, openedBy, startsMember } from './scan.mjs'

const is = (token, kind, text) => token !== undefined && token.kind === kind && token.text === text
const isPunct = (token, texts) => token?.kind === 'punct' && texts.includes(token.text)

/**
 * What the members in the `{` at `open` belong to: a `class` (or an interface), an `enum` or an
 * `object` (or its type). Null for a block, a body, and anything it cannot tell.
 */
function membersOf(list, open) {
  if (!is(list[open], 'punct', '{')) return null
  const prev = list[open - 1]
  if (isPunct(prev, ['=', '(', ',', '[', '?', '&', '|']) || is(prev, 'word', 'return')) return 'object'
  // `a: {` is an object and `case a: {` a block, so there the words before it are read.
  const afterColon = is(prev, 'punct', ':')
  // `work: {` names a block where a statement starts, which is not among the members of something.
  if (afterColon && list[open - 2]?.kind === 'word') {
    const before = list[open - 3]
    const startsStatement = !before || isPunct(before, [';', '{', '}', ')', ':']) || (before.kind !== 'punct' && (before.endLine ?? before.line) < list[open - 2].line)
    const outer = openedBy(list, open)
    if (startsStatement && (outer < 0 || (is(list[outer], 'punct', '{') && membersOf(list, outer) === null))) return null
  }
  for (let k = afterColon ? open - 2 : open - 1; k >= 0; k--) {
    const token = list[k]
    if (isPunct(token, [')', ']'])) k = openedBy(list, k)
    else if (isPunct(token, [';', '{', '}', '(', '[', '${', ...(afterColon ? [',', '?'] : [])])) break
    else if (token.kind !== 'word' || is(list[k - 1], 'punct', '.')) continue
    else if (afterColon && (token.text === 'case' || token.text === 'default')) return null
    else if (!afterColon && (token.text === 'class' || token.text === 'interface')) return 'class'
    else if (!afterColon && token.text === 'enum') return 'enum'
  }
  return afterColon ? 'object' : null
}

/**
 * Whether the word at `i` is the name of a property, a field or a method: `{ Date: 1 }`, `readonly
 * Date?: number` or `Date() {}`. In `x ? Date : y`, `x ? new Date : y` and `{ Date }` it is a value.
 */
export function isKey(list, i) {
  const prev = list[i - 1]
  const next = list[i + 1]
  // `#Date` is a name of the class's own.
  if (is(prev, 'punct', '#')) return true
  const members = membersOf(list, openedBy(list, i))
  if (members !== null && startsMember(list, i)) {
    if (members === 'enum' || isPunct(next, ['(', '<', '?', ':'])) return true
    // `Date = 1` and `Date;`, but not the `Date` of `a: Map<string, Date>`.
    if (members === 'class' && !is(prev, 'punct', ',')) return true
  }
  if (is(next, 'punct', '(')) return isMethod(list, i)
  const optional = is(next, 'punct', '?') ? 1 : 0
  return is(list[i + 1 + optional], 'punct', ':') && !is(prev, 'punct', '*') && startsMember(list, i)
}

/**
 * Whether the bracket at `open` takes a value apart, as in `const { a } = b`, `({ a } = b)` or
 * `({ a }) => a`, and does not put one together.
 */
export function takesApart(list, open) {
  const prev = list[open - 1]
  if (prev?.kind === 'word' && ['const', 'let', 'var'].includes(prev.text)) return true
  const close = closedBy(list, open)
  if (is(list[close + 1], 'punct', '=') && !isPunct(list[close + 2], ['=', '>'])) return true
  const outer = openedBy(list, open)
  if (is(list[outer], 'punct', '(')) {
    if (!isPunct(prev, ['(', ',', '...'])) return false
    // A parameter: it has a type, or the function's body comes after the brackets.
    const end = closedBy(list, outer)
    return hasType(list, open) || is(list[end + 1], 'punct', '{') || (is(list[end + 1], 'punct', '=') && is(list[end + 2], 'punct', '>'))
  }
  // One inside another: `{ a: { b } }`, `[{ b }]`.
  return outer >= 0 && isPunct(prev, [':', ',', '[']) && !is(list[outer], 'punct', '${') && takesApart(list, outer)
}
