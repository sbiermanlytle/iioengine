import { hashState } from '../kernel/hash.js'

/** Throws a `TypeError` naming the tick if `command` is not plain data, the same data `hashState` reads. */
export function checkCommand(command: unknown, tick: number): void {
  try {
    hashState(command)
  } catch (cause) {
    throw new TypeError(`iio: the command scripted for tick ${tick} is not plain data (${cause instanceof Error ? cause.message : String(cause)})`, { cause })
  }
}

/**
 * A copy of a command that `checkCommand` accepted, sharing nothing with it. `structuredClone` will
 * not do: it gives an object with no prototype one, and a copy of shared memory is the same memory.
 */
export function copyCommand<C>(command: C): C {
  // What has been copied, so that two references to one object are still to one object in the copy.
  const copies = new Map<object, object>()
  // `copyOf` gives back what it is given: the same kind of value with the same contents.
  return copyOf(command, copies) as C
}

type ViewConstructor = new (buffer: ArrayBufferLike, byteOffset: number, length: number) => ArrayBufferView

function copyOf(value: unknown, copies: Map<object, object>): unknown {
  if (typeof value !== 'object' || value === null) return value
  const known = copies.get(value)
  if (known) return known
  const keep = <T extends object>(copy: T): T => {
    copies.set(value, copy)
    return copy
  }
  if (ArrayBuffer.isView(value)) {
    // The whole buffer, kept too: another view of it must see what is written through this one.
    const buffer = copies.get(value.buffer) ?? value.buffer.slice(0)
    copies.set(value.buffer, buffer)
    const length = 'length' in value ? value.length : value.byteLength
    // Every kind of view is made from a buffer, an offset and a length.
    return keep(new (value.constructor as ViewConstructor)(buffer as ArrayBufferLike, value.byteOffset, length as number))
  }
  // By name and not `instanceof`, which misses a Map or a Set from another realm.
  const tag = Object.prototype.toString.call(value)
  if (tag === '[object Map]') {
    const map = keep(new Map<unknown, unknown>())
    for (const [key, item] of value as ReadonlyMap<unknown, unknown>) map.set(copyOf(key, copies), copyOf(item, copies))
    return map
  }
  if (tag === '[object Set]') {
    const set = keep(new Set<unknown>())
    for (const item of value as ReadonlySet<unknown>) set.add(copyOf(item, copies))
    return set
  }
  const copy = keep(Array.isArray(value) ? new Array<unknown>(value.length) : (Object.create(Object.getPrototypeOf(value) as object | null) as object))
  for (const [key, item] of Object.entries(value)) {
    // Defined, not assigned: assigning to "__proto__" would set the prototype.
    Object.defineProperty(copy, key, { value: copyOf(item, copies), writable: true, enumerable: true, configurable: true })
  }
  return copy
}
