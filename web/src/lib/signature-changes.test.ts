import { describe, expect, it } from 'vitest'
import {
  barCeilOf,
  barFloorOf,
  barNumberOf,
  barPositionOf,
  barStartOf,
  barsUntil,
  formatPosition,
  parseBarBeat,
  signatureAt,
  signatureBefore,
  type Meter,
} from '../views/transport/time'
import { rulerMarks, snapBy, snapIn, totalTicksOf } from './components/timegrid/grid'
import { deleteTime, insertTime } from './arrangement-commands'
import {
  addChangeAt,
  blockedBar,
  changesOf,
  editSignatureAt,
  meterAfter,
  meterAfterTime,
  moveChange,
  nextBarOf,
  removeChange,
  signatureRefusal,
} from './signature-changes'

const C = { numerator: 4, denominator: 4 }
const S68 = { numerator: 6, denominator: 8 }
/** 4/4, 6/8 from bar 3 (7680), 4/4 again from bar 5 (13440): the same song as the Rust tests. */
const SONG: Meter = [
  { tick: 0, signature: C },
  { tick: 7680, signature: S68 },
  { tick: 13440, signature: C },
]

describe('the meter (#990)', () => {
  it('counts bars and beats section by section, as the engine does', () => {
    expect(barPositionOf(SONG, 7679)).toEqual({ bar: 1, beat: 3, ticks: 959 })
    expect(barPositionOf(SONG, 7680 + 2880 + 3 * 480)).toEqual({ bar: 3, beat: 3, ticks: 0 })
    expect(barPositionOf(SONG, -1)).toEqual({ bar: -1, beat: 3, ticks: 959 })
    expect([-1, 0, 1, 2, 3, 4, 5, 6].map((b) => barStartOf(SONG, b))).toEqual([-3840, 0, 3840, 7680, 10560, 13440, 17280, 21120])
    expect(signatureAt(SONG, 9000)).toEqual(S68)
    expect(barFloorOf(SONG, 9000)).toBe(7680)
    expect(barCeilOf(SONG, 9000)).toBe(10560)
    expect(barNumberOf(SONG, 13440)).toBe(5)
    expect(barsUntil(SONG, 13441)).toBe(5)
    expect(formatPosition(7680 + 2880 + 3 * 480, SONG)).toBe('4.4.000')
  })
  it('reads "Go to" in the beats of the bar asked for', () => {
    expect(parseBarBeat('4.6', SONG)).toBe(10560 + 5 * 480)
    expect(parseBarBeat('5.6', SONG)).toBeNull()
    expect(parseBarBeat('5.4', SONG)).toBe(13440 + 3 * 960)
  })
  it('with one signature, counts as before', () => {
    expect(formatPosition(3840 * 2 + 961, C)).toBe('3.2.001')
    expect(totalTicksOf(10, C)).toBe(38400)
    expect(parseBarBeat('2.3', C)).toBe(3840 + 1920)
  })
  it('a change off a bar line starts a bar, the one before it short', () => {
    const merged: Meter = [
      { tick: 0, signature: C },
      { tick: 5000, signature: S68 },
    ]
    expect(barPositionOf(merged, 5000).bar).toBe(2)
    expect(barCeilOf(merged, 4000)).toBe(5000)
  })
  it('the ruler numbers each section from its change, and the snap counts from it', () => {
    const view = { pxPerTick: 0.05, scrollTick: 0 }
    const bars = rulerMarks(view, 1200, SONG, totalTicksOf(200, SONG))
      .filter((m) => m.kind === 'bar')
      .map((m) => m.tick)
    expect(bars.slice(0, 7)).toEqual([0, 3840, 7680, 10560, 13440, 17280, 21120])
    const labels = rulerMarks(view, 1200, SONG, totalTicksOf(200, SONG)).filter((m) => m.label !== null)
    expect(labels.find((m) => m.tick === 10560)?.label ?? '4').toBe('4')
    expect(snapIn(10000, 'bar', SONG, 0.05)).toBe(10560)
    expect(snapIn(8100, 'beat', SONG, 0.05)).toBe(8160)
    expect(snapIn(13000, 'bar', SONG, 0.05)).toBe(13440)
  })
})

describe('the gestures snap by the meter (#990)', () => {
  it('a snap function puts a drag on the bar lines of the section in force', () => {
    const bars = (t: number) => snapIn(t, 'bar', SONG, 0.05)
    expect(snapBy(10000, bars)).toBe(10560)
    expect(snapBy(7000, bars)).toBe(7680)
    expect(snapBy(-50, bars)).toBe(0)
    // A step stays a step from tick 0, and none rounds.
    expect(snapBy(10000, 3840)).toBe(11520)
    expect(snapBy(10000.4, null)).toBe(10000)
  })
  it('the triplet lines stay with a change', () => {
    const view = { pxPerTick: 0.2, scrollTick: 7680 }
    const marks = rulerMarks(view, 1000, SONG, totalTicksOf(200, SONG), 320)
    expect(marks.some((m) => m.kind === 'sub' && (m.tick - 7680) % 320 === 0 && m.tick % 480 !== 0)).toBe(true)
  })
})

describe('the edits of the time-signature changes (#990)', () => {
  it('lists the changes with their bars', () => {
    expect(changesOf(SONG)).toEqual([
      { tick: 7680, bar: 3, signature: S68 },
      { tick: 13440, bar: 5, signature: C },
    ])
  })
  it('edits the signature in force: the start, or the change there', () => {
    expect(editSignatureAt(SONG, 100, { numerator: 2, denominator: 4 })).toEqual({
      command: { type: 'transport.set_time_signature', numerator: 2, denominator: 4 },
      blockedBar: null,
    })
    expect(editSignatureAt(SONG, 9000, { numerator: 5, denominator: 8 })).toEqual({
      command: { type: 'arrangement.time_signature_change.set', tick: 7680, numerator: 5, denominator: 8 },
      blockedBar: 5,
    })
    expect(editSignatureAt(SONG, 9000, S68)).toBeNull()
  })
  it('names the bar of a later change an edit would leave inside a bar', () => {
    expect(removeChange(SONG, 7680)?.blockedBar).toBe(5)
    expect(removeChange(SONG, 13440)?.blockedBar).toBeNull()
    expect(blockedBar(SONG, [SONG[0]!, { tick: 7680, signature: { numerator: 5, denominator: 8 } }, SONG[2]!])).toBe(5)
  })
  it('adds at the playhead bar, never at the first or on another change', () => {
    expect(addChangeAt(SONG, 100)).toEqual({ reason: 'first' })
    expect(addChangeAt(SONG, 7700)).toEqual({ reason: 'there' })
    expect(addChangeAt(SONG, 11000)).toEqual({
      command: { type: 'arrangement.time_signature_change.set', tick: 10560, numerator: 6, denominator: 8 },
      bar: 4,
    })
  })
  it('moves by bars of the meter without the change, onto bar lines only', () => {
    expect(nextBarOf(SONG, 13440, -1)).toBe(10560)
    expect(nextBarOf(SONG, 13440, 1)).toBe(16320)
    expect(moveChange(SONG, 13440, 16320)).toEqual({
      command: { type: 'arrangement.time_signature_change.move', from_tick: 13440, to_tick: 16320 },
      blockedBar: null,
    })
    expect(moveChange(SONG, 13440, 15000)).toEqual({ reason: 'cannot' })
    expect(moveChange(SONG, 13440, 7680)).toEqual({ reason: 'cannot' })
  })
  it('turns the core refusal of such an edit into the bar it is about, from any command', () => {
    const set = { type: 'arrangement.time_signature_change.set', tick: 7680, numerator: 5, denominator: 8 } as const
    expect(meterAfter(SONG, set)?.[1]?.signature).toEqual({ numerator: 5, denominator: 8 })
    const error = { code: 'invalid', field: 'tick', message: 'x' } as const
    expect(signatureRefusal(set, error, SONG)).toEqual({ key: 'signature.saidBlocked', vars: { bar: 5 } })
    const fine = { type: 'arrangement.time_signature_change.set', tick: 7680, numerator: 3, denominator: 4 } as const
    expect(signatureRefusal(fine, error, SONG)).toBeNull()
    expect(signatureRefusal({ type: 'transport.set_time_signature', numerator: 5, denominator: 4 }, error, SONG)).toEqual({
      key: 'signature.saidBlocked',
      vars: { bar: 3 },
    })
  })
})

describe('the time edits move the changes (#962)', () => {
  const BAR = 3840
  const refused = (command: Parameters<typeof signatureRefusal>[0], meter: Meter = SONG) =>
    signatureRefusal(command, { code: 'invalid', field: 'length', message: 'x' }, meter)
  const ticks = (meter: Meter, command: Parameters<typeof meterAfterTime>[1]) => meterAfterTime(meter, command)?.after.map((p) => p.tick)

  it('as the core does: from the point on; a deletion keeps the signature of what follows', () => {
    expect(ticks(SONG, insertTime(7680, BAR))).toEqual([0, 7680 + BAR, 13440 + BAR])
    expect(ticks(SONG, insertTime(7681, 2880))).toEqual([0, 7680, 13440 + 2880])
    expect(ticks(SONG, insertTime(0, BAR))).toEqual([0, 7680 + BAR, 13440 + BAR])
    // 4/4 lands on 4/4: not restated. Inside the range: the last change moves to its start.
    expect(meterAfterTime(SONG, deleteTime(7680, 13440))).toEqual({ after: [SONG[0]], origins: [0] })
    expect(ticks(SONG, deleteTime(7680, 10560))).toEqual([0, 7680, 10560])
    expect(meterAfterTime(SONG, deleteTime(BAR, 13441))).toEqual({ after: [SONG[0]], origins: [0] })
    expect(meterAfterTime(SONG, deleteTime(10560, 14400))).toEqual({
      after: [SONG[0], SONG[1], { tick: 10560, signature: C }],
      origins: [0, 7680, 13440],
    })
    expect(meterAfterTime(SONG, deleteTime(0, 10560))).toEqual({
      after: [
        { tick: 0, signature: S68 },
        { tick: 2880, signature: C },
      ],
      origins: [0, 13440],
    })
    expect(meterAfterTime(SONG, deleteTime(0, 7680))).toEqual({
      after: [
        { tick: 0, signature: S68 },
        { tick: 13440 - 7680, signature: C },
      ],
      origins: [0, 13440],
    })
    expect(meterAfterTime(SONG, { type: 'arrangement.time_signature_change.remove', tick: 7680 })).toBeNull()
  })
  it('a refusal names the bar the change starts before the edit', () => {
    const bar = (n: number) => ({ key: 'signature.saidBlocked', vars: { bar: n } })
    expect(refused(insertTime(BAR, 960))).toEqual(bar(3))
    // The 4/4 change of bar 5, left two thirds into a bar; its new tick would be bar 6's.
    expect(refused(insertTime(13440, BAR))).toEqual(bar(5))
    // The 6/8 change, pulled inside a bar of 4/4: its old bar, not the one where it lands.
    expect(refused(deleteTime(BAR + 960, 10560))).toEqual(bar(3))
    expect(refused(deleteTime(BAR + 960, 7680))).toEqual(bar(3))
    // Pulled to a bar line with part of a 6/8 bar gone: the 4/4 change after it.
    expect(refused(deleteTime(0, 7680 + 480))).toEqual(bar(5))
    expect(refused(deleteTime(7680, 10560))).toBeNull()
    expect(refused(insertTime(BAR, BAR))).toBeNull()
  })
  it('says nothing of the bars for what the core refuses first, nor for a change already off a bar line', () => {
    for (const command of [insertTime(-1, 960), insertTime(BAR, 0), insertTime(BAR, 2 ** 41), deleteTime(BAR, BAR), deleteTime(-1, 960)]) {
      expect(refused(command)).toBeNull()
    }
    const merged: Meter = [
      { tick: 0, signature: C },
      { tick: 5000, signature: S68 },
    ]
    expect(refused(insertTime(BAR, 100), merged)).toBeNull()
  })
  it('inserted time is in the signature just before its position', () => {
    expect(signatureBefore(SONG, 0)).toEqual(C)
    expect(signatureBefore(SONG, 7680)).toEqual(C)
    expect(signatureBefore(SONG, 7681)).toEqual(S68)
    expect(signatureBefore(SONG, 13440)).toEqual(S68)
  })
})
