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

  text(s: string): void {
    for (let i = 0; i < s.length; i++) this.code(s.charCodeAt(i))
    // An end mark, so "ab" then "c" differs from "a" then "bc".
    this.code(0xffff)
  }

  digest(): string {
    const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0')
    return hex(this.a) + hex(this.b)
  }
}

function feed(h: Hasher, value: unknown, path: string): void {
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
  if (Array.isArray(value)) {
    h.text(`[${value.length}`)
    for (let i = 0; i < value.length; i++) feed(h, value[i], `${path}[${i}]`)
    return
  }
  if (ArrayBuffer.isView(value)) {
    const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
    // "[object Uint8Array]": the kind of array is part of the state.
    h.text(`${Object.prototype.toString.call(value)}${bytes.length}`)
    for (let i = 0; i < bytes.length; i++) h.code(bytes[i] ?? 0)
    return
  }
  if (value instanceof Map) {
    h.text(`M${value.size}`)
    let i = 0
    for (const [key, item] of value) {
      feed(h, key, `${path}<key ${i}>`)
      feed(h, item, `${path}<value ${i++}>`)
    }
    return
  }
  if (value instanceof Set) {
    h.text(`S${value.size}`)
    let i = 0
    for (const item of value) feed(h, item, `${path}<item ${i++}>`)
    return
  }
  const proto: unknown = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) {
    throw new TypeError(`iio: cannot hash an instance of a class at ${path || 'the top'}; state is plain data`)
  }
  const record = value as Record<string, unknown>
  // Keys in a fixed order, so two objects built in different orders hash alike. A property set to
  // undefined counts as missing, as it does once saved as JSON.
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort()
  h.text(`{${keys.length}`)
  for (const key of keys) {
    h.text(key)
    feed(h, record[key], path ? `${path}.${key}` : key)
  }
}

/**
 * A hash of a game's state, as 16 hex digits: the same for the same state on every machine and
 * every run, so two runs can be compared by one line. Not for security.
 *
 * State is plain data: numbers, strings, booleans, `null`, bigints, arrays, typed arrays, plain
 * objects, and `Map`s and `Set`s (whose order counts, as it does when they are walked). Object
 * keys are read in sorted order. A function, a symbol or an instance of a class throws a
 * `TypeError` naming where it is. Walks the whole value once; allocates the sorted key list of
 * each object.
 */
export function hashState(state: unknown): string {
  const h = new Hasher()
  feed(h, state, '')
  return h.digest()
}
