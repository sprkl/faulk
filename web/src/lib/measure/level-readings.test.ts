import { describe, expect, it, vi } from 'vitest'
import type { AgentResult } from '../generated/protocol'
import { failureOf, formatDb, formatDelta, LevelReadings, MAX_READINGS, measureRange } from './level-readings.svelte'
import { COMMON } from '../../views/transport/time'

const applied = (peak: number | null, rms: number | null, limiter = 0): AgentResult => ({
  status: 'applied',
  output: { mix: { peak_db: peak, rms_db: rms, limiter_reduction_db: limiter, silenced_frames: 0 }, without: [], without_mix: null, rms_gap_db: null },
})

function rig(answers: AgentResult[] = [], over: { busy?: boolean; ready?: boolean; muted?: string[]; soloed?: string[] } = {}) {
  const calls: { from: number; to: number; signal: AbortSignal }[] = []
  let mix = { muted: over.muted ?? [], soloed: over.soloed ?? [] }
  const readings = new LevelReadings({
    measure: (from, to, signal) => {
      calls.push({ from, to, signal })
      return Promise.resolve(answers.shift() ?? applied(-6, -18))
    },
    busy: () => over.busy ?? false,
    ready: () => over.ready ?? true,
    mixState: () => mix,
  })
  return { readings, calls, setMix: (next: typeof mix) => (mix = next) }
}

describe('LevelReadings (#201)', () => {
  it('measures the bars it is given, opens the panel and lists the reading with the mix state of the moment', async () => {
    const { readings, calls } = rig([applied(-3.2, -14.1)], { muted: ['Lead'], soloed: [] })
    await readings.measure(9, 16)
    expect(calls.map((c) => [c.from, c.to])).toEqual([[9, 16]])
    expect(readings.open).toBe(true)
    expect(readings.running).toBeNull()
    expect(readings.failure).toBeNull()
    expect(readings.readings).toHaveLength(1)
    expect(readings.readings[0]).toMatchObject({ fromBar: 9, toBar: 16, peakDb: -3.2, rmsDb: -14.1, muted: ['Lead'], soloed: [], rmsDelta: null })
  })

  it('gives each reading its RMS gap to the previous reading of the same bars, and none to another range', async () => {
    const { readings, setMix } = rig([applied(-3, -12), applied(-4, -15.5), applied(-1, -10), applied(-3, -12)])
    await readings.measure(9, 16)
    setMix({ muted: ['Lead'], soloed: [] })
    await readings.measure(9, 16)
    await readings.measure(1, 4)
    await readings.measure(9, 16)
    const [last, other, without, first] = readings.readings
    expect(first.rmsDelta).toBeNull()
    expect(without.rmsDelta).toBeCloseTo(-3.5, 9)
    expect(without.muted).toEqual(['Lead'])
    expect(other.rmsDelta).toBeNull()
    // Compared with the newest reading of the same bars (the one without the lead).
    expect(last.rmsDelta).toBeCloseTo(3.5, 9)
  })

  it('has no gap when either side is silence', async () => {
    const { readings } = rig([applied(null, null), applied(-3, -12), applied(-3, -12)])
    await readings.measure(1, 2)
    await readings.measure(1, 2)
    expect(readings.readings[0].rmsDelta).toBeNull()
    await readings.measure(1, 2)
    expect(readings.readings[0].rmsDelta).toBe(0)
  })

  it(`keeps the ${MAX_READINGS} newest readings`, async () => {
    const { readings } = rig()
    for (let bar = 1; bar <= MAX_READINGS + 2; bar++) await readings.measure(bar, bar)
    expect(readings.readings).toHaveLength(MAX_READINGS)
    expect(readings.readings[0].fromBar).toBe(MAX_READINGS + 2)
    expect(readings.readings.at(-1)?.fromBar).toBe(3)
  })

  it('starts nothing while another render runs, and says so', async () => {
    const { readings, calls } = rig([], { busy: true })
    await readings.measure(1, 4)
    expect(calls).toHaveLength(0)
    expect(readings.open).toBe(true)
    expect(readings.failure).toBe('measure.busy')
  })

  it('ignores a second measure while one runs, then lists only the first', async () => {
    let resolve: (result: AgentResult) => void = () => {}
    const calls: number[] = []
    const readings = new LevelReadings({
      measure: (from) => {
        calls.push(from)
        return new Promise((r) => (resolve = r))
      },
      busy: () => false,
      ready: () => true,
      mixState: () => ({ muted: [], soloed: [] }),
    })
    const first = readings.measure(1, 4)
    expect(readings.running).toEqual({ fromBar: 1, toBar: 4 })
    await readings.measure(5, 8)
    expect(calls).toEqual([1])
    resolve(applied(-6, -18))
    await first
    expect(readings.running).toBeNull()
    expect(readings.readings.map((r) => r.fromBar)).toEqual([1])
  })

  it('stops the measure on cancel: the signal is aborted and nothing is listed nor said', async () => {
    let signal: AbortSignal | null = null
    const readings = new LevelReadings({
      measure: (_from, _to, s) => {
        signal = s
        return new Promise((resolve) =>
          s.addEventListener('abort', () => resolve({ status: 'unavailable', reason: 'the call was cancelled: nothing was measured' })),
        )
      },
      busy: () => false,
      ready: () => true,
      mixState: () => ({ muted: [], soloed: [] }),
    })
    const running = readings.measure(1, 4)
    readings.cancel()
    await running
    expect(signal!.aborted).toBe(true)
    expect(readings.running).toBeNull()
    expect(readings.readings).toEqual([])
    expect(readings.failure).toBeNull()
  })

  it('says why a measure gave nothing, and a thrown error is a failure, not a crash', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const readings = new LevelReadings({
      measure: () => Promise.reject(new Error('boom')),
      busy: () => false,
      ready: () => true,
      mixState: () => ({ muted: [], soloed: [] }),
    })
    await readings.measure(1, 4)
    // The page was ready: a render that did not answer is a failed measure, not "start audio".
    expect(readings.failure).toBe('measure.failed')
    expect(readings.running).toBeNull()
    error.mockRestore()
    const { readings: other } = rig([{ status: 'applied', output: {} }])
    await other.measure(1, 4)
    expect(other.failure).toBe('measure.failed')
  })

  it('starts nothing without a project and an engine, and says to start audio', async () => {
    const { readings, calls } = rig([], { ready: false })
    await readings.measure(1, 4)
    expect(calls).toHaveLength(0)
    expect(readings.failure).toBe('measure.unavailable')
  })

  it('says a render that did not finish (failed, past its time cap) as a failed measure once the page is ready', async () => {
    const { readings } = rig([{ status: 'unavailable', reason: 'the analysis took more than 50 s: it was stopped' }])
    await readings.measure(1, 64)
    expect(readings.failure).toBe('measure.failed')
  })

  it('has no gap when the new reading is silence after an audible one', async () => {
    const { readings } = rig([applied(-3, -12), applied(null, null)])
    await readings.measure(1, 2)
    await readings.measure(1, 2)
    expect(readings.readings[0].rmsDb).toBeNull()
    expect(readings.readings[0].rmsDelta).toBeNull()
  })

  it('clears the readings and the failure, and closing keeps them', async () => {
    const { readings } = rig([{ status: 'refused', error: { code: 'limit', entity: 'analyze seconds', max: 600 } }, applied(-1, -9)])
    await readings.measure(1, 400)
    expect(readings.failure).toBe('measure.tooLong')
    await readings.measure(1, 4)
    expect(readings.failure).toBeNull()
    readings.close()
    expect(readings.open).toBe(false)
    expect(readings.readings).toHaveLength(1)
    readings.clear()
    expect(readings.readings).toEqual([])
  })
})

describe('LevelReadings fields (#1087)', () => {
  const context = { meter: COMMON, loop: null as { start: number; end: number } | null, songEnd: 4 * 3840 * 4 }
  function fields(loop: { start: number; end: number } | null = null) {
    const calls: [number, number][] = []
    const readings = new LevelReadings({
      measure: (from, to) => {
        calls.push([from, to])
        return Promise.resolve(applied(-6, -18))
      },
      busy: () => false,
      ready: () => true,
      mixState: () => ({ muted: [], soloed: [] }),
      context: () => ({ ...context, loop }),
    })
    return { readings, calls }
  }

  it('starts from the song, then the loop, then the selection, and reads each field as text', () => {
    const song = fields()
    expect([song.readings.fromText, song.readings.toText]).toEqual(['1', '16'])
    const loop = fields({ start: 8 * 3840, end: 12 * 3840 })
    expect([loop.readings.fromText, loop.readings.toText]).toEqual(['9', '12'])
    loop.readings.select({ start: 2 * 3840, end: 3 * 3840 })
    expect([loop.readings.fromText, loop.readings.toText]).toEqual(['3', '3'])
  })

  it('measures the typed bars, and a new selection takes the fields back', async () => {
    const { readings, calls } = fields()
    readings.setFrom('9')
    readings.setTo('12')
    expect(readings.chosen).toEqual({ fromBar: 9, toBar: 12 })
    await readings.measureChosen()
    expect(calls).toEqual([[9, 12]])
    // Editing one field keeps the other as it shows.
    readings.setTo('14')
    expect([readings.fromText, readings.toText]).toEqual(['9', '14'])
    readings.select({ start: 0, end: 3840 })
    expect([readings.fromText, readings.toText]).toEqual(['1', '1'])
  })

  it('says which bars are not a range and measures nothing for them', async () => {
    for (const [from, to] of [
      ['0', '4'],
      ['5', '4'],
      ['', '4'],
      ['1.5', '4'],
      ['a', '4'],
      ['1', '99999999999999999999'],
    ]) {
      const { readings, calls } = fields()
      readings.setFrom(from)
      readings.setTo(to)
      expect(readings.chosen, `${from}-${to}`).toBeNull()
      await readings.measureChosen()
      expect(calls).toEqual([])
      expect(readings.failure).toBe('measure.badBars')
      expect(readings.open).toBe(true)
    }
  })
})

describe('failureOf', () => {
  it('names each way a measure is refused or not run', () => {
    expect(failureOf({ status: 'refused', error: { code: 'limit', entity: 'analyze seconds', max: 600 } }, true)).toBe('measure.tooLong')
    expect(
      failureOf({ status: 'refused', error: { code: 'invalid', field: 'render', message: 'the project changed while it was measured: ask again' } }, true),
    ).toBe('measure.changed')
    expect(failureOf({ status: 'refused', error: { code: 'invalid', field: 'from_bar', message: 'past the end' } }, true)).toBe('measure.nothing')
    expect(failureOf({ status: 'unavailable', reason: 'the page has no project yet' }, false)).toBe('measure.unavailable')
    expect(failureOf({ status: 'unavailable', reason: 'the render failed' }, true)).toBe('measure.failed')
    expect(failureOf({ status: 'invalid', message: 'not a command' }, true)).toBe('measure.failed')
  })
})

describe('formatDb and formatDelta', () => {
  it('write one decimal with a true minus sign, and silence as −∞', () => {
    expect(formatDb(-14.06)).toBe('−14.1')
    expect(formatDb(0.04)).toBe('0.0')
    expect(formatDb(-0.04)).toBe('0.0')
    expect(formatDb(1.25)).toBe('1.3')
    expect(formatDb(null)).toBe('−∞')
    expect(formatDelta(2.44)).toBe('+2.4')
    expect(formatDelta(-0.76)).toBe('−0.8')
    expect(formatDelta(0.01)).toBe('0.0')
  })
})

describe('measureRange (#201)', () => {
  const BAR = 3840
  const seven = { numerator: 7, denominator: 8 }
  it('takes the time selection first, as whole bars from the bar of its start to the bar of its last tick', () => {
    expect(measureRange(COMMON, { start: BAR, end: 3 * BAR }, { start: 0, end: BAR }, 10 * BAR)).toEqual({ fromBar: 2, toBar: 3 })
    // A selection inside bars measures the bars it touches.
    expect(measureRange(COMMON, { start: BAR + 960, end: 2 * BAR + 1 }, null, 10 * BAR)).toEqual({ fromBar: 2, toBar: 3 })
  })
  it('else the loop region, else the whole song up to its last placement', () => {
    expect(measureRange(COMMON, null, { start: 2 * BAR, end: 6 * BAR }, 10 * BAR)).toEqual({ fromBar: 3, toBar: 6 })
    expect(measureRange(COMMON, null, null, 10 * BAR - 100)).toEqual({ fromBar: 1, toBar: 10 })
    // Bars of the signature in force: 7/8 bars are 3360 ticks.
    expect(measureRange(seven, null, null, 3 * 3360)).toEqual({ fromBar: 1, toBar: 3 })
  })
  it('gives bar 1 for an empty song, which the command refuses', () => {
    expect(measureRange(COMMON, null, null, 0)).toEqual({ fromBar: 1, toBar: 1 })
  })
})
