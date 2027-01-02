// The rules, run with no browser. `npm run check` runs these after the linter.
import { checkDeterminism, hashState, replay, runHeadless, type Recording } from 'iioengine/testkit'
import { hexNeighbor } from 'iioengine/kernel'
import { describe, expect, it } from 'vitest'
import { issue, type Command } from '../src/sim/commands'
import { createGame, MAX_LEVEL } from '../src/sim/state'
import { step, TIDE_TICKS } from '../src/sim/step'

const SCRIPT = [
  { tick: 0, command: { kind: 'raise', tile: 100 } as Command },
  { tick: 5, command: { kind: 'raise', tile: 100 } as Command },
  { tick: 30, command: { kind: 'lower', tile: 101 } as Command },
]

describe('the simulation', () => {
  it('makes the same islands from the same seed, and others from another', () => {
    expect(hashState(createGame(1))).toBe(hashState(createGame(1)))
    expect(hashState(createGame(1))).not.toBe(hashState(createGame(2)))
    const { level, cols, rows } = createGame(1)
    expect(level).toHaveLength(cols * rows)
    expect(level.every((l) => Number.isInteger(l) && l >= 0 && l <= MAX_LEVEL)).toBe(true)
    expect(new Set(level).size).toBeGreaterThan(2)
  })

  it('reaches the same state every run from the same seed and commands', () => {
    const result = checkDeterminism({ create: () => createGame(1), step, issue, script: SCRIPT, ticks: 600, hashEvery: 1 })
    expect(result).toMatchObject({ ok: true, divergedAt: null })
  })

  it('still plays the recorded session to the same end', () => {
    // Recorded with the rules as they are. A change to the rules changes this hash: say so in the
    // pull request, and record it again by running this test and copying the new hash.
    const recording: Recording<Command> = { start: 1, ticks: 600, script: SCRIPT, hash: '8418f6e3aab32ee2' }
    expect(replay(recording, { create: (seed) => createGame(seed), step, issue })).toEqual({ ok: true, hash: recording.hash, expected: recording.hash })
  })

  it('applies a command at the next tick and reports it', () => {
    const state = createGame(1)
    const before = state.level[100] ?? 0
    issue(state, { kind: 'raise', tile: 100 })
    expect(state.level[100]).toBe(before)
    expect(step(state)).toEqual([{ kind: 'levelChanged', tile: 100, level: before + 1 }])
    expect(state.level[100]).toBe(before + 1)
    expect(state.pending).toEqual([])
  })

  it('leaves the state of a refused command as if it had never been issued', () => {
    const refused = createGame(1)
    const untouched = createGame(1)
    issue(refused, { kind: 'raise', tile: -1 })
    step(refused)
    step(untouched)
    expect(hashState(refused)).toBe(hashState(untouched))
  })

  it('refuses a command that cannot be done, saying why', () => {
    const state = createGame(1)
    state.level[0] = 0
    state.level[1] = MAX_LEVEL
    for (const command of [{ kind: 'lower', tile: 0 }, { kind: 'raise', tile: 1 }, { kind: 'raise', tile: -1 }, { kind: 'raise', tile: 0.5 }] as Command[]) issue(state, command)
    expect(step(state).map((event) => event.kind)).toEqual(['commandRefused', 'commandRefused', 'commandRefused', 'commandRefused'])
    expect(state.level[0]).toBe(0)
    expect(state.level[1]).toBe(MAX_LEVEL)
  })

  it('lets the tide in from any of the six sides of a tile, and from nowhere else', () => {
    // Column 1 is odd and column 2 even, whose neighbours lie in different rows.
    for (const [col, row] of [[1, 1], [2, 2]] as const) {
      const taken = Array.from({ length: 20 }, (_, sea) => {
        const state = createGame(1, 5, 4)
        const tile = row * 5 + col
        if (sea === tile) return false
        // All high land but one low tile and one of sea, run until the tide has tried every tile.
        state.level = state.level.map((_level, i) => (i === tile ? 1 : i === sea ? 0 : 3))
        runHeadless({ state, step, ticks: TIDE_TICKS * 300 })
        return state.level[tile] === 0
      })
      const sides = Array.from({ length: 6 }, (_, dir) => hexNeighbor(col, row, dir)).map(([c, r]) => r * 5 + c)
      expect(taken.flatMap((was, sea) => (was ? [sea] : []))).toEqual(sides.sort((a, b) => a - b))
    }
  })

  it('lets the tide take low land beside the sea, never anything else', () => {
    const state = createGame(3)
    const before = [...state.level]
    runHeadless({ state, step, ticks: TIDE_TICKS * 400 })
    const changed = before.flatMap((level, tile) => (state.level[tile] === level ? [] : [[level, state.level[tile]]]))
    expect(changed.length).toBeGreaterThan(0)
    expect(changed.every(([from, to]) => from === 1 && to === 0)).toBe(true)
  })
})
