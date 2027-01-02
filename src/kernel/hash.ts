/** Two 32-bit FNV-1a hashes run side by side from different starts, for a 64-bit result. */
class Hasher {
  private a = 0x811c9dc5
  private b = 0xcbf29ce4

  /** Mixes in one whole number; its low 16 bits are used, two bytes. */
  code(n: number): void {
    this.a = Math.imul(this.a ^ (n & 0xff), 0x01000193)
    this.a = Math.imul(this.a ^ ((n >>> 8) & 0xff), 0x01000193)
    this.b = Math.imul(this.b ^ (n & 0xff), 0x01000197)
    this.b = Math.imul(this.b ^ ((n >>> 8) & 0xff), 0x01000197)
  }

  /** Mixes in a string, its length first, so "ab" then "c" differs from "a" then "bc" whatever they hold. */
  text(s: string): void {
    this.code(s.length)
    this.code(s.length >>> 16)
    for (let i = 0; i < s.length; i++) this.code(s.charCodeAt(i))
  }

  digest(): string {
    const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0')
    return hex(this.a) + hex(this.b)
  }
}

/** How many prototypes `value` has: 1 for a plain object, 2 for an array, one more for each class that extends them. */
function depth(value: object): number {
  let count = 0
  for (let proto: unknown = Object.getPrototypeOf(value); proto !== null; proto = Object.getPrototypeOf(proto)) count++
  return count
}

/** Whether `value`, with `protos` prototypes, is a plain object, made in this realm or another (a frame, a Node `vm` context). */
function isPlain(value: object, protos: number): boolean {
  const proto: unknown = Object.getPrototypeOf(value)
  // Every realm has an `Object.prototype` of its own: the prototype with none above it that owns this.
  return proto === null || (protos === 1 && Object.prototype.hasOwnProperty.call(proto, 'isPrototypeOf'))
}

/** The last name an array owns, unless that is `length`: items are listed before it, added fields after. */
function fieldOf(list: readonly unknown[]): string | undefined {
  const last = Object.getOwnPropertyNames(list).at(-1)
  return last === 'length' ? undefined : last
}

/** What is read from a typed array to hash or to copy it: a field of the same name would be read in its place. */
const VIEW_FIELDS = ['buffer', 'byteOffset', 'byteLength', 'length', 'constructor']

/** The first of `VIEW_FIELDS` a typed array owns itself; listing all its names would list every item. */
function hiddenBy(view: ArrayBufferView): string | undefined {
  return VIEW_FIELDS.find((name) => Object.prototype.hasOwnProperty.call(view, name))
}

/**
 * Whether `value` owns a field called `key`, looked up without running a getter. Throws when the
 * field is a getter or setter, whose value is not state, or is hidden from `Object.keys`.
 * `iio.config.json` lets this file read descriptors: no other lookup tells a getter from a value.
 */
function owns(value: object, key: string | number, path: string): boolean {
  const field = Object.getOwnPropertyDescriptor(value, key)
  if (field === undefined) return false
  if (field.get !== undefined || field.set !== undefined) throw new TypeError(`iio: cannot hash a getter or setter at ${path}; state is plain data`)
  if (field.enumerable !== true) throw new TypeError(`iio: cannot hash a non-enumerable field at ${path}; state is plain data`)
  return true
}

/**
 * The name a built-in kind's prototype gives itself, such as "Map". Read as a stored value, so a
 * class that answers with a getter has none, and the getter does not run.
 */
function tagOf(value: object): unknown {
  const proto = Object.getPrototypeOf(value) as object | null
  return proto === null ? undefined : Object.getOwnPropertyDescriptor(proto, Symbol.toStringTag)?.value
}

/** Whether a view is a typed array itself: a `DataView`, and a class that extends either, has no item size of its own. */
function isTypedArray(view: ArrayBufferView): boolean {
  return Object.prototype.hasOwnProperty.call(Object.getPrototypeOf(view), 'BYTES_PER_ELEMENT')
}

/**
 * How many objects deep a state may go. Each level takes some of the stack: a worker with 0.4 MB of
 * it takes about 350, so this is met first unless the caller has used most of the stack already.
 */
const MAX_NESTING = 200

function feed(h: Hasher, value: unknown, path: string, nesting: number): void {
  if (value === null) return h.text('null')
  switch (typeof value) {
    case 'undefined':
      return h.text('undefined')
    case 'boolean':
      return h.text(value ? 'true' : 'false')
    case 'number':
      // `String(-0)` is "0"; the two are different states.
      return h.text(Object.is(value, -0) ? 'n-0' : `n${value}`)
    case 'bigint':
      return h.text(`i${value}`)
    case 'string':
      h.text('s')
      return h.text(value)
    case 'object':
      break
    default:
      throw new TypeError(`iio: cannot hash a ${typeof value} at ${path || 'the top'}; state is plain data`)
  }
  if (nesting > MAX_NESTING) {
    throw new TypeError(`iio: cannot hash state nested more than ${MAX_NESTING} deep, or that holds itself, at ${path.slice(0, 80)}…; state is plain data`)
  }
  const where = path || 'the top'
  // What the walk below would pass over is refused, so that no part of a state goes unhashed.
  if (Object.getOwnPropertySymbols(value).length > 0) throw new TypeError(`iio: cannot hash a symbol key at ${where}; state is plain data`)
  const protos = depth(value)
  // A `Map` or a `Set` has two; a plain object, which most are, has one.
  const tag = protos === 2 ? tagOf(value) : undefined
  const bytesOf = ArrayBuffer.isView(value) ? value : undefined
  const isMap = tag === 'Map'
  const isSet = tag === 'Set'
  const list: readonly unknown[] | undefined = Array.isArray(value) ? value : undefined
  // A typed array has one prototype more than the others, shared by every kind of them.
  const builtIn = list || isMap || isSet || bytesOf
  if (builtIn ? protos !== (bytesOf && isTypedArray(bytesOf) ? 3 : 2) : !isPlain(value, protos)) {
    throw new TypeError(`iio: cannot hash an instance of a class at ${where}; state is plain data`)
  }
  const field = list ? fieldOf(list) : isMap || isSet ? Object.getOwnPropertyNames(value)[0] : bytesOf && hiddenBy(bytesOf)
  if (field !== undefined) throw new TypeError(`iio: cannot hash the field "${field}" of ${list ? 'an array' : isMap ? 'a Map' : isSet ? 'a Set' : 'a typed array'} at ${where}; state is plain data`)
  if (list) {
    h.text(`[${list.length}`)
    for (let i = 0; i < list.length; i++) {
      const at = `${path}[${i}]`
      // A hole is not an item set to undefined: `forEach` passes over it.
      if (owns(list, i, at)) feed(h, list[i], at, nesting + 1)
      else h.text('hole')
    }
    return
  }
  if (bytesOf) {
    const bytes = new Uint8Array(bytesOf.buffer, bytesOf.byteOffset, bytesOf.byteLength)
    // "[object Uint8Array]": the kind of array is part of the state.
    h.text(`${Object.prototype.toString.call(value)}${bytes.length}`)
    for (let i = 0; i < bytes.length; i++) h.code(bytes[i] ?? 0)
    return
  }
  if (isMap) {
    const map = value as ReadonlyMap<unknown, unknown>
    h.text(`M${map.size}`)
    let i = 0
    for (const [key, item] of map) {
      feed(h, key, `${path}<key ${i}>`, nesting + 1)
      feed(h, item, `${path}<value ${i++}>`, nesting + 1)
    }
    return
  }
  if (isSet) {
    const set = value as ReadonlySet<unknown>
    h.text(`S${set.size}`)
    let i = 0
    for (const item of set) feed(h, item, `${path}<item ${i++}>`, nesting + 1)
    return
  }
  const record = value as Record<string, unknown>
  // Keys in a fixed order, so two objects built in different orders hash alike. A property set to
  // undefined counts as missing, as it does once saved as JSON.
  const at = (key: string): string => (path ? `${path}.${key}` : key)
  const keys = Object.getOwnPropertyNames(record)
    .filter((key) => owns(record, key, at(key)) && record[key] !== undefined)
    .sort()
  h.text(`{${keys.length}`)
  for (const key of keys) {
    h.text(key)
    feed(h, record[key], at(key), nesting + 1)
  }
}

/**
 * A hash of a game's state, as 16 hex digits: the same for the same state on every machine and
 * every run, so two runs can be compared by one line. Not for security.
 *
 * State is plain data: numbers, strings, booleans, `null`, bigints, arrays, typed arrays, plain
 * objects, and `Map`s and `Set`s (whose order counts, as it does when they are walked). Object
 * keys are read in sorted order. Anything else throws a `TypeError` naming where it is: a function,
 * a symbol, an instance of a class (one that extends `Map` or an array too), a symbol key, a getter
 * or setter, a non-enumerable field, and a field added to an array, a `Map` or a `Set`. Fields added
 * to a typed array are not looked for, but for one that hides its `length`, `buffer`, `byteLength`,
 * `byteOffset` or `constructor`, which throws. A hole in an array differs from an item set to `undefined`.
 * An object built to pass for another kind, by a forged prototype, is not looked for either, and may
 * hash wrongly. State that holds itself, or is nested more than 200 deep, throws too.
 * Walks the whole value once; allocates the list of keys of each object and array.
 */
export function hashState(state: unknown): string {
  const h = new Hasher()
  feed(h, state, '', 0)
  return h.digest()
}
