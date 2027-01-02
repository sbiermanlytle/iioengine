/**
 * Throws if `result` is a promise, which TypeScript lets a function typed to return `void` give back.
 * `name` says what returned it and `because` why it may not.
 */
export function refusePromise(result: unknown, name: string, because: string): void {
  if (typeof result === 'object' && result !== null && 'then' in result && typeof result.then === 'function') {
    // Nobody will wait for it: if it fails later, that must not end the process that caught the error below.
    void Promise.resolve(result).catch(() => undefined)
    throw new Error(`iio: ${name} returned a promise; ${because}`)
  }
}
