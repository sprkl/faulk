import { describe, expect, it } from 'vitest'
import { barTicks, beatTicks, PPQ } from '../../../views/transport/time'
import {
  DEFAULT_PX_PER_TICK,
  DEFAULT_TOTAL_BARS,
  MAX_PX_PER_TICK,
  MIN_LABEL_PX,
  MIN_MARK_PX,
  MIN_PX_PER_TICK,
  ROLL_SNAP_SETTINGS,
  SNAP_SETTINGS,
  clampView,
  gridStep,
  keyStepAt,
  keyTargetAt,
  minPxPerTick,
  rulerMarks,
  scrollBy,
  snapIn,
  snapStep,
  snapTick,
  tickToX,
  totalTicksOf,
  tripletUnit,
  visibleRange,
  xToTick,
  zoomAt,
  type View,
} from './grid'

const common = { numerator: 4, denominator: 4 }
const waltz = { numerator: 3, denominator: 4 }
const compound = { numerator: 6, denominator: 8 }
const septuple = { numerator: 7, denominator: 8 }
const fine = { numerator: 4, denominator: 32 }
const SIGNATURES = [common, waltz, compound, septuple, fine, { numerator: 1, denominator: 1 }, { numerator: 32, denominator: 2 }]

const WIDTH = 1000
const TOTAL = totalTicksOf(DEFAULT_TOTAL_BARS, common)
const view = (pxPerTick: number, scrollTick = 0): View => ({ pxPerTick, scrollTick })

describe('ticks and pixels', () => {
  it('converts both ways and round-trips', () => {
    const v = view(0.25, 400)
    expect(tickToX(400, v)).toBe(0)
    expect(tickToX(1400, v)).toBe(250)
    expect(xToTick(250, v)).toBe(1400)
    for (const tick of [0, 1, 959, 960, 123456, TOTAL]) expect(xToTick(tickToX(tick, v), v)).toBeCloseTo(tick, 9)
  })

  it('one bar of 4/4 is 3840 ticks, 200 bars 768000', () => {
    expect(barTicks(common)).toBe(PPQ * 4)
    expect(TOTAL).toBe(768_000)
    expect(totalTicksOf(0, common)).toBe(barTicks(common))
  })

  it('reports the visible range', () => {
    expect(visibleRange(view(0.5, 100), 200)).toEqual([100, 500])
  })
})

describe('clampView', () => {
  it('keeps zoom and scroll inside the grid', () => {
    expect(clampView(view(DEFAULT_PX_PER_TICK, -50), WIDTH, TOTAL)).toEqual(view(DEFAULT_PX_PER_TICK, 0))
    expect(clampView(view(DEFAULT_PX_PER_TICK, 1e9), WIDTH, TOTAL).scrollTick).toBe(TOTAL - WIDTH / DEFAULT_PX_PER_TICK)
    expect(clampView(view(50), WIDTH, TOTAL).pxPerTick).toBe(MAX_PX_PER_TICK)
  })

  it('refuses a zoom that shows more than the grid holds', () => {
    expect(clampView(view(1e-9), WIDTH, TOTAL).pxPerTick).toBeCloseTo(WIDTH / TOTAL, 12)
    expect(clampView(view(1e-9), WIDTH, TOTAL).scrollTick).toBe(0)
  })

  it('never goes below the absolute minimum for a very long grid', () => {
    expect(minPxPerTick(WIDTH, 1e12)).toBe(MIN_PX_PER_TICK)
  })

  it('a grid shorter than the screen sits at the start', () => {
    const v = clampView(view(1, 500), WIDTH, 300)
    expect(v.scrollTick).toBe(0)
  })

  it('survives a zero width and non-finite numbers', () => {
    expect(clampView(view(DEFAULT_PX_PER_TICK, 500), 0, TOTAL).scrollTick).toBe(500)
    for (const bad of [NaN, Infinity, -Infinity]) {
      const v = clampView({ pxPerTick: bad, scrollTick: bad }, WIDTH, TOTAL)
      expect(Number.isFinite(v.pxPerTick) && Number.isFinite(v.scrollTick)).toBe(true)
      expect(v.pxPerTick).toBeGreaterThan(0)
    }
  })
})

describe('zoomAt', () => {
  it('keeps the tick under the pointer where it is', () => {
    const v = view(0.1, 20_000)
    for (const [factor, anchor] of [
      [2, 300],
      [0.5, 700],
      [1.25, 0],
      [3, 1000],
    ] as const) {
      const zoomed = zoomAt(v, factor, anchor, WIDTH, TOTAL)
      expect(xToTick(anchor, zoomed)).toBeCloseTo(xToTick(anchor, v), 6)
      expect(zoomed.pxPerTick).toBeCloseTo(v.pxPerTick * factor, 12)
    }
  })

  it('stops at the largest zoom and keeps the anchor there too', () => {
    const v = view(0.9, 10_000)
    const zoomed = zoomAt(v, 10, 400, WIDTH, TOTAL)
    expect(zoomed.pxPerTick).toBe(MAX_PX_PER_TICK)
    expect(xToTick(400, zoomed)).toBeCloseTo(xToTick(400, v), 6)
  })

  it('stops at the whole grid when zooming out', () => {
    const zoomed = zoomAt(view(0.1, 30_000), 1e-6, 500, WIDTH, TOTAL)
    expect(zoomed.pxPerTick).toBeCloseTo(WIDTH / TOTAL, 12)
    expect(zoomed.scrollTick).toBe(0)
  })

  it('ignores a factor that is not a number', () => {
    const v = view(0.1, 20_000)
    expect(zoomAt(v, NaN, 300, WIDTH, TOTAL)).toEqual(v)
  })
})

describe('scrollBy', () => {
  it('moves by pixels and clamps at both ends', () => {
    const v = view(0.1, 1000)
    expect(scrollBy(v, 100, WIDTH, TOTAL).scrollTick).toBe(2000)
    expect(scrollBy(v, -1e6, WIDTH, TOTAL).scrollTick).toBe(0)
    expect(scrollBy(v, 1e9, WIDTH, TOTAL).scrollTick).toBe(TOTAL - WIDTH / 0.1)
    expect(scrollBy(v, NaN, WIDTH, TOTAL)).toEqual(v)
  })
})

describe('gridStep', () => {
  it('is always at least the minimum width, and the finest such step', () => {
    for (const sig of SIGNATURES) {
      for (const px of [MIN_PX_PER_TICK, 0.002, 0.01, 0.05, 0.1, 0.3, 0.7, MAX_PX_PER_TICK]) {
        const step = gridStep(sig, px)
        expect(Number.isInteger(step), `${sig.numerator}/${sig.denominator} @${px}`).toBe(true)
        // Wide enough, unless even the largest step is too narrow.
        if (step < barTicks(sig) * 1024) expect(step * px).toBeGreaterThanOrEqual(MIN_MARK_PX)
      }
    }
  })

  it('walks from sixteenths of a beat to many bars as the zoom goes down', () => {
    expect(gridStep(common, MAX_PX_PER_TICK)).toBe(PPQ / 16)
    expect(gridStep(common, 0.1)).toBe(PPQ / 8)
    expect(gridStep(common, 0.05)).toBe(PPQ / 4)
    expect(gridStep(common, 0.03)).toBe(PPQ / 2)
    expect(gridStep(common, 0.02)).toBe(PPQ)
    expect(gridStep(common, 0.013)).toBe(PPQ)
    expect(gridStep(common, 0.0033)).toBe(barTicks(common))
    expect(gridStep(common, 0.001)).toBe(barTicks(common) * 4)
  })

  it('follows the beat of the signature', () => {
    expect(beatTicks(compound)).toBe(PPQ / 2)
    expect(gridStep(compound, 0.1)).toBe(PPQ / 2 / 4)
    // A thirty-second-note beat of 120 ticks has no whole sixteenth: the subdivisions that are not whole are skipped.
    expect(gridStep(fine, MAX_PX_PER_TICK)).toBe(15)
  })

  it('a bar is one beat long in x/1 and the step stays valid', () => {
    expect(gridStep({ numerator: 1, denominator: 1 }, 0.001)).toBeGreaterThan(0)
  })
})

describe('snapping', () => {
  it('rounds to the nearest multiple, halfway going later', () => {
    expect(snapTick(100, 240)).toBe(0)
    expect(snapTick(119, 240)).toBe(0)
    expect(snapTick(120, 240)).toBe(240)
    expect(snapTick(121, 240)).toBe(240)
    expect(snapTick(359, 240)).toBe(240)
    expect(snapTick(360, 240)).toBe(480)
  })

  it('is idempotent on its own result', () => {
    for (const tick of [0, 13, 5000, 123456.7]) {
      const once = snapTick(tick, 480)
      expect(snapTick(once, 480)).toBe(once)
    }
  })

  it('never goes before the start', () => {
    expect(snapTick(-5000, 240)).toBe(0)
    expect(snapTick(-1, null)).toBe(0)
    expect(snapTick(-0.4, 240)).toBe(0)
  })

  it('without a step only rounds to a whole tick', () => {
    expect(snapTick(1234.4, null)).toBe(1234)
    expect(snapTick(1234.6, null)).toBe(1235)
    expect(snapTick(1234.6, 0)).toBe(1235)
    expect(snapTick(1234.6, -3)).toBe(1235)
    expect(snapTick(NaN, 240)).toBe(0)
    expect(snapTick(Infinity, null)).toBe(0)
  })

  it('snaps to bars of the signature, beyond the first one', () => {
    const bar = barTicks(waltz)
    expect(bar).toBe(2880)
    expect(snapTick(bar * 7 + 1400, bar)).toBe(bar * 7 + 2880 * 0)
    expect(snapTick(bar * 7 + 1500, bar)).toBe(bar * 8)
  })

  it('has a step for every setting and signature', () => {
    for (const sig of SIGNATURES) {
      expect(snapStep('off', sig, 0.1)).toBeNull()
      for (const setting of SNAP_SETTINGS.filter((s) => s !== 'off')) {
        const step = snapStep(setting, sig, 0.1)
        expect(step, `${setting} ${sig.numerator}/${sig.denominator}`).toBeGreaterThanOrEqual(1)
      }
      expect(snapStep('bar', sig, 0.1)).toBe(barTicks(sig))
      expect(snapStep('beat', sig, 0.1)).toBe(beatTicks(sig))
      expect(snapStep('half-beat', sig, 0.1)).toBe(beatTicks(sig) / 2)
      expect(snapStep('quarter-beat', sig, 0.1)).toBe(beatTicks(sig) / 4)
    }
  })

  it('snaps to half a bar, whole in ticks, in every signature (#194)', () => {
    for (const sig of SIGNATURES) {
      const half = snapStep('half-bar', sig, 0.1) as number
      expect(half, `${sig.numerator}/${sig.denominator}`).toBe(barTicks(sig) / 2)
      expect(Number.isInteger(half)).toBe(true)
      // Every bar line stays a snap point.
      expect(snapTick(barTicks(sig) * 5 + 1, half)).toBe(barTicks(sig) * 5)
    }
    // Under changes of signature, counted from the change: 4/4 for two bars, then 3/4.
    const changed = [
      { tick: 0, signature: common },
      { tick: 7680, signature: waltz },
    ]
    expect(snapIn(1900, 'half-bar', changed, 0.1)).toBe(1920)
    expect(snapIn(7680 + 1300, 'half-bar', changed, 0.1)).toBe(7680 + 1440)
    expect(snapIn(7680 + 2800, 'half-bar', changed, 0.1)).toBe(7680 + 2880)
    expect(snapIn(7600, 'half-bar', changed, 0.1)).toBe(7680)
  })

  it('every mode holds at the project start, at the zoom limits and at the far end of a grid (#194)', () => {
    for (const sig of SIGNATURES) {
      const total = totalTicksOf(DEFAULT_TOTAL_BARS, sig)
      const meter = [{ tick: 0, signature: sig }]
      for (const px of [MIN_PX_PER_TICK, 0.02, 0.1, MAX_PX_PER_TICK]) {
        for (const setting of SNAP_SETTINGS) {
          const at = `${setting} ${sig.numerator}/${sig.denominator} ${px}`
          for (const tick of [-1e9, -1, -0.4, 0, NaN]) expect(snapIn(tick, setting, meter, px), at).toBe(0)
          const end = snapIn(total, setting, meter, px)
          expect(Number.isInteger(end), at).toBe(true)
          // The last bar line is a snap point of every mode, but for the bars by two, four... of a far zoom.
          if (setting !== 'auto') expect(end, at).toBe(total)
          const once = snapIn(1234.5, setting, meter, px)
          expect(snapIn(once, setting, meter, px), at).toBe(once)
        }
        // Off moves by the tick, whatever the zoom; the fixed divisions do not follow it.
        expect(snapIn(1234.4, 'off', meter, px)).toBe(1234)
        expect(snapStep('beat', sig, px)).toBe(beatTicks(sig))
      }
      // Auto is finer at every step in, never coarser.
      const steps = [MIN_PX_PER_TICK, 0.002, 0.005, 0.02, 0.05, 0.1, 0.5, MAX_PX_PER_TICK].map((px) => snapStep('auto', sig, px) as number)
      for (let i = 1; i < steps.length; i++) expect(steps[i]!).toBeLessThanOrEqual(steps[i - 1]!)
      expect(steps.at(-1)!).toBeLessThan(steps[0]!)
    }
  })

  it('auto follows the zoom, so snapping gets coarser as the grid zooms out', () => {
    expect(snapStep('auto', common, 0.1)).toBe(gridStep(common, 0.1))
    expect(snapStep('auto', common, 0.005)).toBeGreaterThan(snapStep('auto', common, 0.1) as number)
  })

  it('a snapped position of the pointer lands on a ruler mark in auto', () => {
    const v = view(0.1, 5000)
    const marks = new Set(rulerMarks(v, WIDTH, common, TOTAL).map((m) => m.tick))
    const step = snapStep('auto', common, v.pxPerTick)
    for (let x = 0; x <= WIDTH; x += 37) {
      const snapped = snapTick(xToTick(x, v), step)
      if (snapped >= v.scrollTick && snapped <= visibleRange(v, WIDTH)[1]) expect(marks.has(snapped), `x=${x}`).toBe(true)
    }
  })
})

describe('rulerMarks', () => {
  it('covers the visible range with marks of the right kind', () => {
    const marks = rulerMarks(view(0.1, 0), WIDTH, common, TOTAL)
    expect(marks[0]).toMatchObject({ tick: 0, x: 0, kind: 'bar', label: '1' })
    const bar2 = marks.find((m) => m.tick === 3840)
    expect(bar2).toMatchObject({ kind: 'bar', label: '2', x: 384 })
    expect(marks.find((m) => m.tick === 960)?.kind).toBe('beat')
    expect(marks.find((m) => m.tick === 480)?.kind).toBe('sub')
    for (const m of marks) {
      expect(m.x).toBeGreaterThanOrEqual(0)
      expect(m.x).toBeLessThanOrEqual(WIDTH)
    }
  })

  it('includes the marks on both edges and none outside', () => {
    const v = view(0.1, 960)
    const marks = rulerMarks(v, 960 * 0.1 * 2, common, TOTAL)
    expect(marks[0].tick).toBe(960)
    expect(marks[marks.length - 1].tick).toBeLessThanOrEqual(2880)
  })

  it('stays bounded in count at every zoom, over the 200 bars', () => {
    for (const sig of SIGNATURES) {
      const total = totalTicksOf(DEFAULT_TOTAL_BARS, sig)
      for (const px of [MIN_PX_PER_TICK, 0.003, 0.02, 0.1, 0.5, MAX_PX_PER_TICK]) {
        const v = clampView(view(px, total / 3), WIDTH, total)
        expect(rulerMarks(v, WIDTH, sig, total).length).toBeLessThanOrEqual(WIDTH / MIN_MARK_PX + 2)
      }
    }
  })

  it('names bars so two names are never closer than the minimum, and every name is a real bar', () => {
    for (const px of [0.001, 0.0017, 0.003, 0.006, 0.01, 0.02, 0.1]) {
      const v = clampView(view(px, 0), WIDTH, TOTAL)
      const labelled = rulerMarks(v, WIDTH, common, TOTAL).filter((m) => m.label !== null)
      expect(labelled.length).toBeGreaterThan(0)
      for (let i = 0; i < labelled.length; i++) {
        expect(labelled[i].label).toBe(String(labelled[i].tick / barTicks(common) + 1))
        if (i > 0) expect(labelled[i].x - labelled[i - 1].x).toBeGreaterThanOrEqual(MIN_LABEL_PX - 1e-9)
      }
    }
  })

  it('stops at the end of the grid', () => {
    const v = clampView(view(0.1, 1e9), WIDTH, TOTAL)
    const marks = rulerMarks(v, WIDTH, common, TOTAL)
    expect(marks[marks.length - 1].tick).toBeLessThanOrEqual(TOTAL)
    expect(marks.some((m) => m.tick === TOTAL)).toBe(true)
  })

  it('draws bars of other signatures where they fall', () => {
    const marks = rulerMarks(view(0.1, 0), WIDTH, waltz, totalTicksOf(10, waltz))
    expect(marks.filter((m) => m.kind === 'bar').map((m) => m.tick)).toEqual([0, 2880, 5760, 8640].filter((t) => t <= 10000 && t <= totalTicksOf(10, waltz)))
    expect(marks.filter((m) => m.kind === 'beat').map((m) => m.tick)).toContain(960)
  })

  it('an empty width gives no mark past the first', () => {
    expect(rulerMarks(view(0.1, 0), 0, common, TOTAL).length).toBeLessThanOrEqual(1)
  })
})

describe('the triplet snap of the piano roll (#711)', () => {
  it('offers the two triplets of the quantize grid after the arrangement settings, which keep their list', () => {
    expect(ROLL_SNAP_SETTINGS).toEqual([...SNAP_SETTINGS, 'eighth-triplet', 'sixteenth-triplet'])
    expect(SNAP_SETTINGS).not.toContain('eighth-triplet')
  })

  it('steps by a quarter note in three and in six, whatever the zoom and the signature', () => {
    for (const sig of SIGNATURES) {
      for (const px of [0.001, 0.1, MAX_PX_PER_TICK]) {
        expect(snapStep('eighth-triplet', sig, px)).toBe(PPQ / 3)
        expect(snapStep('sixteenth-triplet', sig, px)).toBe(PPQ / 6)
      }
    }
    expect(tripletUnit('eighth-triplet')).toBe(320)
    expect(tripletUnit('sixteenth-triplet')).toBe(160)
    for (const setting of SNAP_SETTINGS) expect(tripletUnit(setting)).toBeNull()
  })

  it('draws three lines a beat for an eighth triplet, beats and bars where they fall', () => {
    const marks = rulerMarks(view(0.1, 0), WIDTH, common, TOTAL, PPQ / 3)
    const ticks = marks.map((m) => m.tick)
    expect(ticks.slice(0, 7)).toEqual([0, 320, 640, 960, 1280, 1600, 1920])
    expect(marks.find((m) => m.tick === 960)?.kind).toBe('beat')
    expect(marks.find((m) => m.tick === 320)?.kind).toBe('sub')
    expect(marks.find((m) => m.tick === 3840)?.kind).toBe('bar')
    // No binary line: every mark is a line of the unit.
    for (const m of marks) expect(m.tick % 320).toBe(0)
  })

  it('every sub line is a line of the unit, every bar and beat of the ruler stays, at any zoom and signature, bounded in count', () => {
    for (const sig of SIGNATURES) {
      const total = totalTicksOf(DEFAULT_TOTAL_BARS, sig)
      for (const unit of [PPQ / 3, PPQ / 6]) {
        for (const px of [MIN_PX_PER_TICK, 0.003, 0.02, 0.05, 0.1, 0.5, MAX_PX_PER_TICK]) {
          const v = clampView(view(px, total / 3), WIDTH, total)
          const marks = rulerMarks(v, WIDTH, sig, total, unit)
          const at = `${sig.numerator}/${sig.denominator} ${px}`
          expect(marks.length, at).toBeLessThanOrEqual(2 * (WIDTH / MIN_MARK_PX + 2))
          for (const m of marks) if (m.kind === 'sub') expect(m.tick % unit, at).toBe(0)
          // In order, one mark per tick.
          for (let i = 1; i < marks.length; i++) expect(marks[i]!.tick, at).toBeGreaterThan(marks[i - 1]!.tick)
          // The bars and beats the ruler draws without the unit are all there, with the same names.
          const ticks = new Map(marks.map((m) => [m.tick, m]))
          for (const m of rulerMarks(v, WIDTH, sig, total).filter((m) => m.kind !== 'sub'))
            expect(ticks.get(m.tick), `${at} ${m.tick}`).toMatchObject({ kind: m.kind, label: m.label })
        }
      }
    }
  })

  it('keeps the bar lines and numbers of a 7/8 bar, which no triplet line meets', () => {
    const total = totalTicksOf(10, septuple)
    const marks = rulerMarks(view(0.1, 0), WIDTH, septuple, total, PPQ / 3)
    const bar2 = marks.find((m) => m.tick === barTicks(septuple))
    expect(bar2).toMatchObject({ kind: 'bar', label: '2' })
    expect(marks.find((m) => m.tick === 320)?.kind).toBe('sub')
    // The 7/8 beats stay as beat lines, for orientation, though no triplet line falls on them.
    expect(marks.find((m) => m.tick === 480)?.kind).toBe('beat')
  })

  it('a sixteenth triplet coarsens to the eighth triplet, then to the beat, as the grid zooms out', () => {
    expect(gridStep(common, 0.1, MIN_MARK_PX, PPQ / 6)).toBe(160)
    expect(gridStep(common, 0.05, MIN_MARK_PX, PPQ / 6)).toBe(320)
    expect(gridStep(common, 0.03, MIN_MARK_PX, PPQ / 6)).toBe(960)
    expect(gridStep(common, 0.001, MIN_MARK_PX, PPQ / 6)).toBe(barTicks(common) * 4)
  })

  it('a snapped position lands on a drawn line', () => {
    const v = view(0.1, 5000)
    const marks = new Set(rulerMarks(v, WIDTH, common, TOTAL, PPQ / 3).map((m) => m.tick))
    for (let x = 0; x <= WIDTH; x += 37) {
      const snapped = snapTick(xToTick(x, v), snapStep('eighth-triplet', common, v.pxPerTick))
      if (snapped >= v.scrollTick && snapped <= visibleRange(v, WIDTH)[1]) expect(marks.has(snapped), `x=${x}`).toBe(true)
    }
  })
})

describe('keyStepAt (#1000)', () => {
  const change = 24 * barTicks(common)
  const meter = [
    { tick: 0, signature: common },
    { tick: change, signature: compound },
  ]
  const px = DEFAULT_PX_PER_TICK

  it('steps one bar of the signature in force at the position, going later', () => {
    expect(keyStepAt(meter, 'bar', px, change, 1)).toBe(barTicks(compound))
    expect(keyStepAt(meter, 'bar', px, change - barTicks(common), 1)).toBe(barTicks(common))
  })
  it('going earlier, takes the bar that ends at the position', () => {
    expect(keyStepAt(meter, 'bar', px, change, -1)).toBe(barTicks(common))
    expect(keyStepAt(meter, 'bar', px, change + barTicks(compound), -1)).toBe(barTicks(compound))
  })
  it('follows the beat of the signature in force', () => {
    expect(keyStepAt(meter, 'beat', px, change, 1)).toBe(beatTicks(compound))
    expect(keyStepAt(meter, 'beat', px, change, -1)).toBe(beatTicks(common))
  })
  it('with the snap off, steps a bar', () => {
    expect(keyStepAt(meter, 'off', px, change, 1)).toBe(barTicks(compound))
  })
  it('with a beat floor (the free cursor, #1003), never goes finer than a beat of the signature in force', () => {
    // Auto at the default zoom is finer than a beat: the floor lifts it to the beat, of each signature.
    expect(keyStepAt(meter, 'auto', px, 0, 1, true)).toBe(beatTicks(common))
    expect(keyStepAt(meter, 'auto', px, change, 1, true)).toBe(beatTicks(compound))
    expect(keyStepAt(meter, 'bar', px, change, 1, true)).toBe(barTicks(compound))
    expect(keyStepAt(meter, 'off', px, change, 1, true)).toBe(barTicks(compound))
    expect(keyTargetAt(meter, 'auto', px, change, 1, true)).toBe(change + beatTicks(compound))
    expect(keyTargetAt(meter, 'off', px, change, 1, true)).toBe(change + barTicks(compound))
    expect(keyTargetAt(meter, 'auto', px, change, -1, true)).toBe(change - beatTicks(common))
  })
  it('with one signature, is the starting step', () => {
    expect(keyStepAt([{ tick: 0, signature: waltz }], 'bar', px, 5000, 1)).toBe(barTicks(waltz))
  })
})

describe('keyTargetAt (#1000)', () => {
  // 4/4 to bar 3 (tick 7680), then 6/8: the bars after it start at 7680 + k * 2880, not at multiples of 2880.
  const change = 2 * barTicks(common)
  const meter = [
    { tick: 0, signature: common },
    { tick: change, signature: compound },
  ]
  const px = DEFAULT_PX_PER_TICK

  it('goes to the next bar line of the section, counted from its change', () => {
    expect(keyTargetAt(meter, 'bar', px, change, 1)).toBe(change + barTicks(compound))
    expect(keyTargetAt(meter, 'bar', px, change + barTicks(compound), 1)).toBe(change + 2 * barTicks(compound))
  })
  it('goes to the previous bar line, and over the change back into the 4/4 bars', () => {
    expect(keyTargetAt(meter, 'bar', px, change + 2 * barTicks(compound), -1)).toBe(change + barTicks(compound))
    expect(keyTargetAt(meter, 'bar', px, change + barTicks(compound), -1)).toBe(change)
    expect(keyTargetAt(meter, 'bar', px, change, -1)).toBe(barTicks(common))
  })
  it('stops at the change going later, and never goes before 0', () => {
    expect(keyTargetAt(meter, 'bar', px, change - 100, 1)).toBe(change)
    expect(keyTargetAt(meter, 'bar', px, 0, -1)).toBe(0)
  })
  it('counts beats from the change too', () => {
    expect(keyTargetAt(meter, 'beat', px, change, 1)).toBe(change + beatTicks(compound))
    expect(keyTargetAt(meter, 'beat', px, change + 10, -1)).toBe(change)
  })
})
