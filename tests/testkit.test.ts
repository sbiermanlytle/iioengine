// `iioengine/testkit`: headless runs, replay, the determinism check and the perf tools.
import process from 'node:process'
import { describe, expect, it } from 'vitest'
import {
  checkDeterminism,
  hashState,
  Perf,
  perfAblate,
  perfGate,
  perfLive,
  perfRun,
  pixelHash,
  replay,
  runHeadless,
  type Recording,
} from 'iioengine/testkit'
import { nextRandom, seededRandom, type RandomState } from 'iioengine/kernel'

/** A small game with rules: a counter that drifts by chance and takes commands. */
interface State {
  tick: number
  value: number
  random: RandomState
  pending: Command[]
}
type Command = { kind: 'add'; amount: number } | { kind: 'double' }

const create = (seed: number): State => ({ tick: 0, value: 0, random: seededRandom(seed), pending: [] })
const issue = (state: State, command: Command): void => void state.pending.push(command)
function step(state: State): void {
  for (const command of state.pending) state.value = command.kind === 'add' ? state.value + command.amount : state.value * 2
  state.pending = []
  if (nextRandom(state.random) < 0.5) state.value++
  state.tick++
}

describe('runHeadless', () => {
  it('steps the game and hashes where it ends', () => {
    const state = create(1)
    const result = runHeadless({ state, step, ticks: 50 })
    expect(state.tick).toBe(50)
    expect(result).toEqual({ ticks: 50, hash: hashState(state), checkpoints: [] })
    expect(runHeadless({ state: create(1), step, ticks: 50 }).hash).toBe(result.hash)
    expect(runHeadless({ state: create(2), step, ticks: 50 }).hash).not.toBe(result.hash)
  })

  it('issues each scripted command just before its tick, keeping the order of those for one tick', () => {
    const seen: string[] = []
    const state = create(1)
    runHeadless({
      state,
      step: (s) => {
        seen.push(`${s.tick}:${s.pending.map((c) => c.kind).join('+')}`)
        step(s)
      },
      ticks: 3,
      issue,
      script: [
        { tick: 2, command: { kind: 'double' } },
        { tick: 0, command: { kind: 'add', amount: 5 } },
        { tick: 2, command: { kind: 'add', amount: 1 } },
      ],
    })
    expect(seen).toEqual(['0:add', '1:', '2:double+add'])
  })

  it('records checkpoints and hashes only what is selected', () => {
    const result = runHeadless({ state: create(1), step, ticks: 10, hashEvery: 4, select: (s) => s.value })
    expect(result.checkpoints.map(([tick]) => tick)).toEqual([4, 8])
    const state = create(1)
    runHeadless({ state, step, ticks: 10 })
    expect(result.hash).toBe(hashState(state.value))
  })

  it('refuses a script it could not run as written', () => {
    const script = [{ tick: 3, command: { kind: 'double' } as Command }]
    expect(() => runHeadless({ state: create(1), step, ticks: 3, issue, script })).toThrow(RangeError)
    expect(() => runHeadless({ state: create(1), step, ticks: 5, script })).toThrow('needs `issue`')
    expect(() => runHeadless({ state: create(1), step, ticks: 5, issue, script: [{ tick: 0.5, command: { kind: 'double' } }] })).toThrow(RangeError)
    expect(() => runHeadless({ state: create(1), step, ticks: -1 })).toThrow(RangeError)
  })

  it('refuses a hashEvery that would compare nothing on the way', () => {
    for (const hashEvery of [0, -1, 0.5, Number.NaN]) {
      expect(() => runHeadless({ state: create(1), step, ticks: 4, hashEvery })).toThrow('hashEvery must be')
    }
  })

  it('hands the game copies of the commands, so a game that changes one leaves the script alone', () => {
    const script = [{ tick: 0, command: { kind: 'add', amount: 1 } as Command }]
    const spoil = (state: State): void => {
      const [command] = state.pending
      step(state)
      if (command?.kind === 'add') command.amount++
    }
    expect(checkDeterminism({ create: () => create(1), step: spoil, issue, script, ticks: 3, hashEvery: 1 })).toMatchObject({ ok: true, divergedAt: null })
    const { hash } = runHeadless({ state: create(1), step: spoil, issue, script, ticks: 3 })
    expect(replay({ start: 1, ticks: 3, script, hash }, { create, step: spoil, issue }).ok).toBe(true)
    expect(script).toEqual([{ tick: 0, command: { kind: 'add', amount: 1 } }])
  })
})

describe('replay', () => {
  const script = [
    { tick: 0, command: { kind: 'add', amount: 3 } as Command },
    { tick: 7, command: { kind: 'double' } as Command },
  ]
  const recorded = runHeadless({ state: create(9), step, ticks: 20, issue, script })
  const recording: Recording<Command> = { start: 9, ticks: 20, script, hash: recorded.hash }

  it('ends where the recording did while the rules are the same', () => {
    expect(replay(recording, { create, step, issue })).toEqual({ ok: true, hash: recorded.hash, expected: recorded.hash })
  })

  it('starts the game from everything the recording holds, not only a seed', () => {
    const start = { seed: 9, bonus: 5 }
    const from = (setup: { seed: number; bonus: number }): State => {
      const state = create(setup.seed)
      state.value += setup.bonus
      return state
    }
    const { hash } = runHeadless({ state: from(start), step, ticks: 20, issue, script })
    const played: Recording<Command, typeof start> = { start, ticks: 20, script, hash }
    expect(replay(played, { create: from, step, issue }).ok).toBe(true)
    expect(hash).not.toBe(recorded.hash)
  })

  it('says so when the rules changed', () => {
    const changed = (state: State): void => {
      step(state)
      state.value++
    }
    const result = replay(recording, { create, step: changed, issue })
    expect(result.ok).toBe(false)
    expect(result.hash).not.toBe(result.expected)
  })
})

describe('checkDeterminism', () => {
  it('passes rules that draw from the seeded generator', () => {
    const result = checkDeterminism({ create: () => create(4), step, ticks: 100, runs: 3 })
    expect(result.ok).toBe(true)
    expect(result.hashes).toHaveLength(3)
    expect(result.divergedAt).toBe(null)
  })

  it('fails rules that depend on something outside the state, and finds where the runs part', () => {
    let outside = 0
    const leaky = (state: State): void => {
      step(state)
      // The 13th step ever taken differs: the second run meets it at another tick.
      if (++outside === 13) state.value += 100
    }
    const result = checkDeterminism({ create: () => create(4), step: leaky, ticks: 20, hashEvery: 1 })
    expect(result.ok).toBe(false)
    expect(result.divergedAt).toBe(13)
  })

  it('refuses a number of runs that compares nothing', () => {
    let started = 0
    const game = { create: () => create(++started), step, ticks: 1 }
    for (const runs of [Number.NaN, 0, 1, 2.5, Infinity]) expect(() => checkDeterminism({ ...game, runs })).toThrow('runs must be')
    expect(started).toBe(0)
  })

  it('refuses a step or an issue that returns a promise, whose work would go unhashed', () => {
    let outside = 0
    const late = async (state: State): Promise<void> => {
      state.tick++
      await Promise.resolve()
      state.value = ++outside
    }
    expect(() => checkDeterminism({ create: () => create(4), step: late, ticks: 5, hashEvery: 1 })).toThrow('`step` returned a promise')
    const script = [{ tick: 0, command: { kind: 'double' } as const }]
    expect(() => runHeadless({ state: create(4), step, issue: late, script, ticks: 1 })).toThrow('`issue` returned a promise')
    // Any other value a step gives back is ignored.
    expect(runHeadless({ state: { tick: 0 }, step: (state) => ++state.tick, ticks: 2 }).ticks).toBe(2)
  })

  it('leaves nothing to fail later when it refuses an async step', async () => {
    const unhandled: unknown[] = []
    const listen = (error: unknown): void => void unhandled.push(error)
    process.on('unhandledRejection', listen)
    try {
      const fails = async (): Promise<void> => {
        throw new Error('async failure')
      }
      expect(() => runHeadless({ state: {}, step: fails, ticks: 1 })).toThrow('`step` returned a promise')
      await new Promise((done) => setTimeout(done, 10))
    } finally {
      process.off('unhandledRejection', listen)
    }
    expect(unhandled).toEqual([])
  })

  it('fails runs that part and come together again', () => {
    let run = 0
    const strays = { create: () => ({ tick: 0, value: 0, run: run++ }), ticks: 6, select: (s: { tick: number; value: number }) => [s.tick, s.value] }
    const stray = (state: { tick: number; value: number; run: number }): void => {
      state.tick++
      state.value = state.tick === 3 ? state.run : 0
    }
    expect(checkDeterminism({ ...strays, step: stray, hashEvery: 1 })).toMatchObject({ ok: false, divergedAt: 3 })
    // With only the ends to compare, the same runs look alike.
    expect(checkDeterminism({ ...strays, step: stray })).toMatchObject({ ok: true, divergedAt: null })
  })
})

describe('a scripted command', () => {
  /** What the game is handed when `command` is scripted. */
  function handed<C>(command: C): C {
    const got: C[] = []
    runHeadless<object, C>({ state: {}, step: () => undefined, issue: (_state, c) => void got.push(c), script: [{ tick: 0, command }], ticks: 1 })
    return got[0] as C
  }

  it('reaches the game as it was written, and shares nothing with the script', () => {
    const shared = { x: 1 }
    const command = {
      list: [1, , 'two', undefined],
      map: new Map<unknown, unknown>([['k', shared]]),
      set: new Set([shared]),
      floats: new Float32Array([0, 1.5, 2.5]).subarray(1),
      view: new DataView(new ArrayBuffer(4), 1, 2),
      big: 5n,
      nothing: null,
      shared,
    }
    const copy = handed(command)
    expect(copy).toStrictEqual(command)
    expect(hashState(copy)).toBe(hashState(command))
    expect(1 in copy.list).toBe(false)
    expect(copy.shared).not.toBe(shared)
    expect(copy.map.get('k')).toBe(copy.shared)
    expect(copy.set.has(copy.shared)).toBe(true)
    copy.floats[0] = 9
    expect(command.floats[0]).toBe(1.5)
  })

  it('keeps an object with no prototype without one, and a key named "__proto__" a key', () => {
    const bare = Object.assign(Object.create(null) as { a?: number }, { a: 1 })
    expect('constructor' in handed(bare)).toBe(false)
    const odd = JSON.parse('{"__proto__":{"a":1}}') as object
    expect(Object.keys(handed(odd))).toEqual(['__proto__'])
    expect(Object.getPrototypeOf(handed(odd))).toBe(Object.prototype)
  })

  it('has memory of its own, when the script is in shared memory', () => {
    const command = new Uint8Array(new SharedArrayBuffer(1))
    command[0] = 1
    const read = (state: { value: number }, bytes: Uint8Array): void => {
      state.value = bytes[0] ?? 0
      bytes[0] = state.value + 1
    }
    const result = checkDeterminism({ create: () => ({ value: 0 }), step: () => undefined, issue: read, script: [{ tick: 0, command }], ticks: 1 })
    expect(result.ok).toBe(true)
    expect(command[0]).toBe(1)
    const two = { all: new Uint8Array(4), last: new Uint8Array(0) }
    two.last = two.all.subarray(3)
    const copy = handed(two)
    copy.last[0] = 7
    expect(copy.all[3]).toBe(7)
    expect(two.all[3]).toBe(0)
  })

  it('is refused before the first tick when it is not plain data', () => {
    class Build {
      tile = 1
    }
    let ticks = 0
    const run = (command: unknown) => () =>
      runHeadless<object, unknown>({ state: {}, step: () => void ticks++, issue: () => undefined, script: [{ tick: 2, command }], ticks: 3 })
    expect(run(new Build())).toThrow(TypeError)
    expect(run({ at: { build: new Build() } })).toThrow(/scripted for tick 2 is not plain data .*at\.build/)
    expect(run({ then: () => 1 })).toThrow('not plain data')
    expect(run(Object.defineProperty(new Uint8Array(3), 'length', { value: 1 }))).toThrow('the field "length" of a typed array')
    expect(ticks).toBe(0)
  })
})

describe('Perf', () => {
  /** A clock the test moves by hand. */
  function clock() {
    let time = 0
    return { now: () => time, pass: (ms: number) => void (time += ms) }
  }
  /** Draws a frame that spends `a` ms in the first span and `b` in the second. */
  function frame(perf: Perf<'sim' | 'draw'>, c: ReturnType<typeof clock>, a: number, b: number): void {
    perf.begin()
    c.pass(a)
    perf.lap(0)
    c.pass(b)
    perf.lap(1)
    perf.end()
  }

  it('records nothing until it is enabled', () => {
    const c = clock()
    const perf = new Perf({ spans: ['sim', 'draw'], now: c.now })
    frame(perf, c, 1, 2)
    expect(perf.snapshot()).toEqual({ frames: 0, mean: 0, median: 0, p95: 0, worst: 0, spans: { sim: 0, draw: 0 } })
  })

  it('gives the mean, median, 95th percentile and worst, and the mean of each span', () => {
    const c = clock()
    const perf = new Perf({ spans: ['sim', 'draw'], now: c.now })
    perf.enabled = true
    for (let i = 1; i <= 20; i++) frame(perf, c, 1, i)
    const s = perf.snapshot()
    expect(s.frames).toBe(20)
    expect(s.mean).toBeCloseTo(11.5)
    expect(s.median).toBe(11.5)
    expect(s.p95).toBe(20)
    expect(s.worst).toBe(21)
    expect(s.spans.sim).toBe(1)
    expect(s.spans.draw).toBeCloseTo(10.5)
  })

  it.each([
    [[7], 7, 7],
    [[101, 1], 51, 101],
    [[3, 1, 2], 2, 3],
    [[...Array<number>(19).fill(1), 101], 1, 1],
    [[...Array<number>(18).fill(1), 101, 101], 1, 101],
  ])('takes the middle and the nearest-rank 95th percentile of %j', (times, median, p95) => {
    const c = clock()
    const perf = new Perf({ spans: ['sim', 'draw'], now: c.now })
    perf.enabled = true
    for (const ms of times) frame(perf, c, 0, ms)
    expect(perf.snapshot()).toMatchObject({ median, p95 })
  })

  it('perfRun refuses a number of frames it cannot run, and never answers with older records', () => {
    const c = clock()
    const perf = new Perf({ spans: ['sim', 'draw'], now: c.now })
    perf.enabled = true
    frame(perf, c, 0, 5)
    const draw = (): void => {
      throw new Error('drew')
    }
    for (const frames of [0, -1, 2.5, Number.NaN]) expect(() => perfRun({ perf, draw, frames })).toThrow('frames must be')
    for (const warmup of [-1, 0.5, Number.NaN]) expect(() => perfRun({ perf, draw, warmup })).toThrow('warmup must be')
  })

  it.each([
    ['only some of the frames', (i: number) => (i === 0 ? 1 : 0), 'frame 1 was not timed'],
    ['two frames at a time', () => 2, 'frame 0 was timed more than once'],
    ['one frame twice and another not at all', (i: number) => [2, 0, 1][i] ?? 0, 'frame 0 was timed more than once'],
    ['the last frame twice', (i: number) => (i === 2 ? 2 : 1), 'frame 2 was timed more than once'],
  ])('perfRun refuses to answer when the drawing timed %s', (_what, times, message) => {
    const c = clock()
    const perf = new Perf({ spans: ['sim', 'draw'], now: c.now })
    const draw = (i: number): void => {
      for (let n = 0; n < times(i); n++) frame(perf, c, 0, 1)
      c.pass(50)
    }
    expect(() => perfRun({ perf, draw, frames: 3, warmup: 0 })).toThrow(message)
    expect(perf.snapshot().frames).toBe(0)
  })

  it('refuses a draw or a skip that returns a promise, and leaves nothing to fail later', async () => {
    const unhandled: unknown[] = []
    const listen = (error: unknown): void => void unhandled.push(error)
    process.on('unhandledRejection', listen)
    try {
      const c = clock()
      const perf = new Perf({ spans: ['sim', 'draw'], now: c.now })
      const draw = async (): Promise<void> => {
        frame(perf, c, 0, 1)
        await Promise.resolve()
        throw new Error('draw failed')
      }
      expect(() => perfRun({ perf, draw, frames: 1, warmup: 0 })).toThrow('`draw` returned a promise')
      expect(() => perfRun({ perf, draw, frames: 1 })).toThrow('`draw` returned a promise')
      expect(perf.enabled).toBe(false)
      const off = new Set<string>()
      const skip = async (part: string, isOff: boolean): Promise<void> => {
        await Promise.resolve()
        if (isOff) off.add(part)
        else off.delete(part)
      }
      expect(() => perfAblate({ parts: ['walls'], skip, run: () => 1 })).toThrow('`skip` returned a promise')
      await new Promise((done) => setTimeout(done, 10))
      // Switched back on, though late.
      expect(off.size).toBe(0)
    } finally {
      process.off('unhandledRejection', listen)
    }
    expect(unhandled).toEqual([])
  })

  it.each([
    ['begins a frame twice', 'begin lap begin lap end'],
    ['ends a frame twice', 'begin lap end lap end'],
    ['begins a frame it does not end', 'begin lap end begin lap'],
    ['ends a frame it did not begin', 'lap end begin lap end'],
  ])('perfRun refuses a drawing that %s, whose work would go untimed', (_what, calls) => {
    const c = clock()
    const perf = new Perf({ spans: ['sim', 'draw'], now: c.now })
    const draw = (): void => {
      for (const call of calls.split(' ')) {
        if (call === 'begin') perf.begin()
        else if (call === 'end') perf.end()
        else c.pass(50)
      }
    }
    expect(() => perfRun({ perf, draw, frames: 1, warmup: 1 })).toThrow('frame 1 was timed only in part')
    expect(perf.unpaired).toBe(0)
  })

  it('goes on after a frame that threw before its end, and counts it as unpaired', () => {
    const c = clock()
    const perf = new Perf({ spans: ['sim', 'draw'], now: c.now })
    perf.enabled = true
    perf.begin()
    expect(perf.unpaired).toBe(1)
    c.pass(50)
    frame(perf, c, 2, 3)
    expect(perf.snapshot()).toMatchObject({ frames: 1, mean: 5 })
    expect(perf.unpaired).toBe(1)
    perf.reset()
    expect(perf.unpaired).toBe(0)
  })

  it('perfRun refuses to answer when the drawing timed no frame', () => {
    const perf = new Perf({ spans: ['sim', 'draw'] })
    const other = new Perf({ spans: ['sim', 'draw'] })
    other.enabled = true
    const draw = (): void => {
      other.begin()
      other.end()
    }
    expect(() => perfRun({ perf, draw, frames: 2, warmup: 0 })).toThrow('frame 0 was not timed')
    expect(perf.enabled).toBe(false)
  })

  it('leaves out a frame it was switched on or reset in the middle of', () => {
    const c = clock()
    const perf = new Perf({ spans: ['sim', 'draw'], now: c.now })
    c.pass(50_000)
    const endFrame = (): void => {
      c.pass(5)
      perf.lap(0)
      perf.end()
    }
    perf.begin()
    perf.enabled = true
    endFrame()
    expect(perf.snapshot().frames).toBe(0)
    frame(perf, c, 2, 3)
    expect(perf.snapshot()).toMatchObject({ frames: 1, worst: 5, spans: { sim: 2, draw: 3 } })
    perf.begin()
    perf.reset()
    endFrame()
    expect(perf.snapshot().frames).toBe(0)
    // Switched off during one frame and on during a later one.
    perf.begin()
    perf.enabled = false
    endFrame()
    perf.begin()
    perf.enabled = true
    endFrame()
    expect(perf.snapshot().frames).toBe(0)
  })

  it('keeps only the last frames of its window, and a span never lapped counts as nothing', () => {
    const c = clock()
    const perf = new Perf({ spans: ['sim', 'draw'], window: 3, now: c.now })
    perf.enabled = true
    for (const ms of [100, 1, 2, 3]) frame(perf, c, 0, ms)
    expect(perf.snapshot().worst).toBe(3)
    perf.reset(2)
    perf.begin()
    c.pass(4)
    perf.end()
    expect(perf.snapshot()).toMatchObject({ frames: 1, mean: 4, spans: { sim: 0, draw: 0 } })
    perf.reset()
    for (const ms of [5, 6, 7, 8]) frame(perf, c, 0, ms)
    expect(perf.snapshot().frames).toBe(3)
  })

  it('refuses repeated span names and a window under one frame', () => {
    expect(() => new Perf({ spans: ['a', 'a'] })).toThrow('must differ')
    expect(() => new Perf({ spans: ['a'], window: 0 })).toThrow(RangeError)
    expect(() => new Perf({ spans: ['a'] }).reset(Number.NaN)).toThrow(RangeError)
  })

  it('perfRun times the frames after the warm-up and leaves the timer as it found it', () => {
    const c = clock()
    const perf = new Perf({ spans: ['sim', 'draw'], now: c.now })
    const drawn: number[] = []
    const s = perfRun({
      perf,
      frames: 4,
      warmup: 2,
      draw: (i) => {
        drawn.push(i)
        frame(perf, c, 0, i < 2 ? 1000 : 5)
      },
    })
    expect(drawn).toEqual([0, 1, 2, 3, 4, 5])
    expect(s).toMatchObject({ frames: 4, mean: 5, worst: 5 })
    expect(perf.enabled).toBe(false)
    expect(perf.snapshot().frames).toBe(0)
    perf.enabled = true
    expect(() =>
      perfRun({
        perf,
        draw: () => {
          throw new Error('draw failed')
        },
      }),
    ).toThrow('draw failed')
    expect(perf.enabled).toBe(true)
  })

  it('perfAblate times the frame with each part off in turn, and switches each back on', () => {
    const off = new Set<string>()
    const cost = { walls: 3, shadows: 5 }
    const log: string[] = []
    const rows = perfAblate({
      parts: ['walls', 'shadows'] as const,
      skip: (part, isOff) => {
        log.push(`${part}:${isOff}`)
        if (isOff) off.add(part)
        else off.delete(part)
      },
      run: () => 10 - (off.has('walls') ? cost.walls : 0) - (off.has('shadows') ? cost.shadows : 0),
    })
    expect(rows).toEqual([
      { skipped: 'nothing', meanMs: 10, savedMs: 0 },
      { skipped: 'walls', meanMs: 7, savedMs: 3 },
      { skipped: 'shadows', meanMs: 5, savedMs: 5 },
    ])
    expect(log).toEqual(['walls:true', 'walls:false', 'shadows:true', 'shadows:false'])
    let calls = 0
    expect(() =>
      perfAblate({
        parts: ['walls'] as const,
        skip: (_part, isOff) => void (isOff ? off.add('walls') : off.delete('walls')),
        run: () => {
          if (++calls === 2) throw new Error('run failed')
          return 1
        },
      }),
    ).toThrow('run failed')
    expect(off.has('walls')).toBe(false)
  })

  it('perfLive counts the frames shown and the longest gap between two', async () => {
    let time = 0
    const gaps = [10, 10, 40, 10, 10, 10, 10]
    const queue: (() => void)[] = []
    const promise = perfLive({ seconds: 0.1, now: () => time, request: (cb) => queue.push(cb) })
    queue.shift()?.()
    for (const gap of gaps) {
      time += gap
      queue.shift()?.()
    }
    expect(await promise).toEqual({ fps: 70, worstGapMs: 40 })
    expect(queue).toEqual([])
  })

  it('perfLive stops when what it measures goes away', async () => {
    const queue: (() => void)[] = []
    let valid = true
    const promise = perfLive({ now: () => 0, request: (cb) => queue.push(cb), valid: () => valid })
    queue.shift()?.()
    valid = false
    queue.shift()?.()
    await expect(promise).rejects.toThrow('went away')
  })

  it('perfLive rejects with the error a callback throws', async () => {
    const queue: (() => void)[] = []
    const valid = (): boolean => {
      throw new Error('no scene')
    }
    const promise = perfLive({ now: () => 0, request: (cb) => queue.push(cb), valid })
    expect(() => queue.shift()?.()).not.toThrow()
    await expect(promise).rejects.toThrow('no scene')
    expect(queue).toEqual([])
  })

  it('perfGate fails only over the budget by more than the noise', () => {
    expect(perfGate(11.5, { budgetMs: 12 })).toMatchObject({ ok: true, overMs: -0.5 })
    expect(perfGate(12.4, { budgetMs: 12, noiseMs: 0.5 }).ok).toBe(true)
    expect(perfGate(12.4, { budgetMs: 12 }).ok).toBe(false)
    // Over by exactly the noise, which floating point makes a little more than 0.4.
    expect(perfGate(12.4, { budgetMs: 12, noiseMs: 0.4 }).ok).toBe(true)
    expect(perfGate(12.41, { budgetMs: 12, noiseMs: 0.4 }).ok).toBe(false)
    const over = perfGate(14, { budgetMs: 12, noiseMs: 0.5 })
    expect(over.ok).toBe(false)
    expect(over.message).toBe('over budget by 2.00 ms: 14.00 ms against a budget of 12.00 ms (noise 0.50 ms)')
  })
})

describe('pixelHash', () => {
  it('is the same for the same bytes and differs when one changes', () => {
    expect(pixelHash([1, 2, 3, 255])).toBe(pixelHash(new Uint8ClampedArray([1, 2, 3, 255])))
    expect(pixelHash([1, 2, 3, 255])).not.toBe(pixelHash([1, 2, 4, 255]))
    expect(pixelHash([])).toBe('811c9dc5')
  })
})
