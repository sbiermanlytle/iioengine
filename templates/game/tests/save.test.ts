// Saves: a game comes back as it was, and text that is not a sound save is refused, never trusted.
import { hashState } from 'iioengine/testkit'
import { describe, expect, it } from 'vitest'
import { issue } from '../src/sim/commands'
import { load, save, SAVE_VERSION } from '../src/sim/save'
import { createGame } from '../src/sim/state'
import { step } from '../src/sim/step'

/** A small game under way, with a command waiting. */
function underWay() {
  const state = createGame(1, 4, 3)
  for (let i = 0; i < 25; i++) step(state)
  issue(state, { kind: 'raise', tile: 3 })
  return state
}
/** The text of a save whose state has some fields replaced. */
const damaged = (fields: Record<string, unknown>) => JSON.stringify({ version: SAVE_VERSION, state: { ...underWay(), ...fields } })

describe('a save', () => {
  it('comes back as the same game', () => {
    const state = underWay()
    const result = load(save(state))
    expect(result).toEqual({ ok: true, state })
    expect(result.ok && hashState(result.state)).toBe(hashState(state))
  })

  it('keeps a waiting command for tile -0, which JSON would change, the same', () => {
    const state = createGame(1)
    issue(state, { kind: 'raise', tile: -0 })
    const result = load(save(state))
    expect(result.ok && hashState(result.state)).toBe(hashState(state))
  })

  it('still loads a save written by version 1', () => {
    // Kept as it was written. A new version gets a migration, and this text must still load.
    const text = '{"version":1,"state":{"tick":7,"random":{"state":12},"cols":2,"rows":1,"level":[0,3],"pending":[{"kind":"lower","tile":1}]}}'
    expect(load(text)).toEqual({ ok: true, state: { tick: 7, random: { state: 12 }, cols: 2, rows: 1, level: [0, 3], pending: [{ kind: 'lower', tile: 1 }] } })
  })

  it.each([
    ['text that is not JSON', '{', 'not JSON'],
    ['JSON that is not a save', '[1]', 'no game'],
    ['another version', JSON.stringify({ version: 2, state: {} }), 'version 2'],
    ['a tick that is not whole', damaged({ tick: 1.5 }), 'tick'],
    ['a generator with no state', damaged({ random: {} }), 'random.state'],
    ['a map with no width', damaged({ cols: 0 }), 'cols and rows'],
    ['too few tiles', damaged({ level: [1] }), 'level'],
    ['a tile too high', damaged({ level: Array<number>(12).fill(9) }), 'level'],
    ['a command of no known kind', damaged({ pending: [{ kind: 'flood', tile: 1 }] }), 'pending'],
    ['a command with no tile', damaged({ pending: [{ kind: 'raise', tile: null }] }), 'pending'],
  ])('refuses %s, saying what is wrong', (_what, text, error) => {
    const result = load(text)
    expect(result.ok).toBe(false)
    expect(!result.ok && result.errors.join('; ')).toContain(error)
  })

  it('lists everything wrong at once', () => {
    const result = load(damaged({ tick: -1, pending: 'none' }))
    expect(!result.ok && result.errors).toHaveLength(2)
  })
})
