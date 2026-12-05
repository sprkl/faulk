import { afterEach, describe, expect, it } from 'vitest'
import type { Note } from '../../lib/generated/protocol'
import { PLAYING_KEYS, BARE_SHORTCUT_CODES, QUANTIZE_CODE, bindMnemonicKeys, mnemonicCode } from '../../lib/keyboard'
import { PPQ } from '../transport/time'
import {
  ACCENT_FLOOR,
  accentVelocity,
  advanceTo,
  beforeZoom,
  barBeat,
  dropLast,
  isStepEntryToggle,
  LENGTHEN_CODE,
  lengthenLast,
  movedVelocity,
  neighbourLength,
  REST_CODE,
  stepEntryKey,
  VELOCITY_DOWN_CODE,
  VELOCITY_STEP,
  VELOCITY_UP_CODE,
  type EntryStep,
} from './step-entry'

const key = (over: Partial<Parameters<typeof stepEntryKey>[0]> = {}) => ({
  code: 'KeyA',
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
  ...over,
})

const note = (over: Partial<Note> = {}): Note => ({ start: 0, pitch: 60, length: 240, velocity: 100, ...over })

describe('stepEntryKey', () => {
  it('takes every musical-typing letter as a note', () => {
    for (const code of PLAYING_KEYS) expect(stepEntryKey(key({ code }))).toEqual({ kind: 'note', code, accent: false })
  })

  it('maps rest, lengthen and Backspace', () => {
    expect(stepEntryKey(key({ code: REST_CODE }))).toEqual({ kind: 'rest' })
    expect(stepEntryKey(key({ code: LENGTHEN_CODE }))).toEqual({ kind: 'lengthen' })
    expect(stepEntryKey(key({ code: 'Backspace' }))).toEqual({ kind: 'back' })
  })

  it('leaves Ctrl, Cmd, Alt and repeats to others', () => {
    for (const over of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }]) {
      expect(stepEntryKey(key(over))).toBeNull()
      expect(stepEntryKey(key({ code: REST_CODE, ...over }))).toBeNull()
      expect(stepEntryKey(key({ code: 'Backspace', ...over }))).toBeNull()
    }
  })

  it('ignores Shift on the three control keys and every other key', () => {
    for (const code of [REST_CODE, LENGTHEN_CODE, 'Backspace']) expect(stepEntryKey(key({ code, shiftKey: true }))).toBeNull()
    for (const code of ['Space', 'Enter', 'Tab', 'Home', 'ArrowLeft', 'Digit1', 'KeyZ', 'KeyX', 'KeyQ', 'Backquote'])
      expect(stepEntryKey(key({ code }))).toBeNull()
  })

  it('uses keys that are neither played nor bare shortcuts already, so no key does two things', () => {
    expect(PLAYING_KEYS).not.toContain(REST_CODE)
    expect(PLAYING_KEYS).not.toContain(LENGTHEN_CODE)
    expect(BARE_SHORTCUT_CODES).not.toContain(REST_CODE)
    expect(BARE_SHORTCUT_CODES).not.toContain(LENGTHEN_CODE)
    expect([REST_CODE, LENGTHEN_CODE, QUANTIZE_CODE]).toEqual(['Period', 'Comma', 'KeyQ'])
  })
})

describe('accent, velocity and length keys (#1097)', () => {
  it('Shift + a letter is an accented note, any other letter is not', () => {
    for (const code of PLAYING_KEYS) {
      expect(stepEntryKey(key({ code, shiftKey: true }))).toEqual({ kind: 'note', code, accent: true })
      expect(stepEntryKey(key({ code }))).toEqual({ kind: 'note', code, accent: false })
    }
  })

  it('"[" and "]" lower and raise the velocity, Shift + them take the previous and the next length', () => {
    expect(stepEntryKey(key({ code: VELOCITY_DOWN_CODE }))).toEqual({ kind: 'velocity', delta: -VELOCITY_STEP })
    expect(stepEntryKey(key({ code: VELOCITY_UP_CODE }))).toEqual({ kind: 'velocity', delta: VELOCITY_STEP })
    expect(stepEntryKey(key({ code: VELOCITY_DOWN_CODE, shiftKey: true }))).toEqual({ kind: 'length', direction: -1 })
    expect(stepEntryKey(key({ code: VELOCITY_UP_CODE, shiftKey: true }))).toEqual({ kind: 'length', direction: 1 })
  })

  it('leaves them to others with Ctrl, Cmd, Alt or a repeat', () => {
    for (const code of [VELOCITY_DOWN_CODE, VELOCITY_UP_CODE])
      for (const over of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }]) expect(stepEntryKey(key({ code, ...over }))).toBeNull()
  })

  it('uses keys that play nothing, are no bare shortcut and are not the zoom or the help', () => {
    for (const code of [VELOCITY_DOWN_CODE, VELOCITY_UP_CODE]) {
      expect(PLAYING_KEYS).not.toContain(code)
      expect(BARE_SHORTCUT_CODES).not.toContain(code)
      expect([REST_CODE, LENGTHEN_CODE, QUANTIZE_CODE, 'Backspace', 'Minus', 'Equal']).not.toContain(code)
    }
  })

  it('gives an accent of at least 100 and at most 127', () => {
    expect(accentVelocity(60)).toBe(100)
    expect(accentVelocity(1)).toBe(ACCENT_FLOOR)
    expect(accentVelocity(100)).toBe(120)
    expect(accentVelocity(115)).toBe(127)
    expect(accentVelocity(127)).toBe(127)
  })

  it('moves the velocity by a step, kept between 1 and 127', () => {
    expect(movedVelocity(100, VELOCITY_STEP)).toBe(110)
    expect(movedVelocity(100, -VELOCITY_STEP)).toBe(90)
    expect(movedVelocity(124, VELOCITY_STEP)).toBe(127)
    expect(movedVelocity(5, -VELOCITY_STEP)).toBe(1)
  })

  it('finds the previous and the next length by size, null at the ends', () => {
    const bar = 4 * PPQ
    expect(neighbourLength(PPQ, bar, 1)).toBe('half')
    expect(neighbourLength(PPQ, bar, -1)).toBe('eighth')
    // A length that is no value of the list (a snap step, a last length) goes to the nearest on each side.
    expect(neighbourLength(PPQ * 0.4, bar, 1)).toBe('eighth')
    expect(neighbourLength(PPQ * 0.4, bar, -1)).toBe('eighth-triplet')
    expect(neighbourLength(4 * bar, bar, 1)).toBeNull()
    expect(neighbourLength(PPQ / 8, bar, -1)).toBeNull()
    expect(neighbourLength(bar, bar, 1)).toBe('two-bars')
  })
})

describe('the velocity and length keys come before the zoom (#1097)', () => {
  // A simulated German layout: the key at BracketRight writes "+" ("*" with Shift), and the zoom reads that character.
  const german = (code: string, shiftKey = false) => ({
    ...key({ code, shiftKey }),
    key: code === 'BracketRight' ? (shiftKey ? '*' : '+') : shiftKey ? 'Ü' : 'ü',
  })

  it('takes the key that writes "+" on that layout, by position, with and without Shift', () => {
    expect(german(VELOCITY_UP_CODE).key).toBe('+')
    expect(beforeZoom(german(VELOCITY_UP_CODE))).toBe(true)
    expect(beforeZoom(german(VELOCITY_UP_CODE, true))).toBe(true)
    expect(beforeZoom(german(VELOCITY_DOWN_CODE))).toBe(true)
  })

  it('leaves the zoom keys of the other positions, the letters and the modified keys alone', () => {
    for (const code of ['Equal', 'Minus', 'NumpadAdd', 'Home', 'KeyA', REST_CODE]) expect(beforeZoom(key({ code }))).toBe(false)
    expect(beforeZoom(key({ code: VELOCITY_UP_CODE, ctrlKey: true }))).toBe(false)
  })
})

describe('isStepEntryToggle', () => {
  afterEach(() => bindMnemonicKeys(null))
  it('follows the key that types E on the layout (#1090)', () => {
    bindMnemonicKeys(
      new Map([
        ['KeyR', 'e'],
        ['KeyE', 'r'],
      ]),
    ) // a layout that swaps E and R
    expect(isStepEntryToggle(key({ code: 'KeyR', altKey: true }))).toBe(true)
    expect(isStepEntryToggle(key({ code: 'KeyE', altKey: true }))).toBe(false)
  })
  it('is Alt+E alone, without a repeat', () => {
    expect(isStepEntryToggle(key({ code: mnemonicCode('E'), altKey: true }))).toBe(true)
    expect(isStepEntryToggle(key({ code: mnemonicCode('E') }))).toBe(false)
    expect(isStepEntryToggle(key({ code: mnemonicCode('E'), altKey: true, shiftKey: true }))).toBe(false)
    expect(isStepEntryToggle(key({ code: mnemonicCode('E'), altKey: true, ctrlKey: true }))).toBe(false)
    expect(isStepEntryToggle(key({ code: mnemonicCode('E'), altKey: true, repeat: true }))).toBe(false)
    expect(isStepEntryToggle(key({ code: 'KeyG', altKey: true }))).toBe(false)
  })
})

describe('advanceTo', () => {
  it('moves on while the clip has room and says null at its end', () => {
    expect(advanceTo(240, 1920)).toBe(240)
    expect(advanceTo(1919, 1920)).toBe(1919)
    expect(advanceTo(1920, 1920)).toBeNull()
    expect(advanceTo(2400, 1920)).toBeNull()
  })
})

describe('lengthenLast by a note length (#899)', () => {
  // The view passes the toolbar's note length as the unit (the Playwright spec drives that call site); here, the grid it keeps.
  it('keeps the cursor on the grid of the unit, seven lengthenings of an eighth make a bar', () => {
    const eighth = 480
    let steps: EntryStep[] = [{ start: 0, length: eighth, notes: [note({ length: eighth })] }]
    let cursor = eighth
    for (let i = 0; i < 7; i++) {
      const r = lengthenLast(steps, eighth, 7680)!
      steps = r.steps
      cursor = r.cursor
    }
    expect(steps[0]!.length).toBe(8 * eighth)
    expect(cursor).toBe(8 * eighth)
    expect(cursor % eighth).toBe(0)
  })
})

describe('lengthenLast', () => {
  it('is null before any step', () => {
    expect(lengthenLast([], 240, 1920)).toBeNull()
  })

  it('grows the last note by one unit and puts the cursor at its end', () => {
    const n = note()
    const steps: EntryStep[] = [{ start: 0, length: 240, notes: [n] }]
    const r = lengthenLast(steps, 120, 1920)!
    expect(r.changes).toEqual([{ from: n, to: { ...n, length: 360 } }])
    expect(r.steps).toEqual([{ start: 0, length: 360, notes: [{ ...n, length: 360 }] }])
    expect(r.cursor).toBe(360)
    expect(r.cut).toBe(false)
  })

  it('touches only the last step, and every note of a chord', () => {
    const a = note({ pitch: 60 })
    const b = note({ pitch: 64 })
    const first = { start: 0, length: 240, notes: [note({ pitch: 50 })] }
    const r = lengthenLast(
      [
        first,
        {
          start: 240,
          length: 240,
          notes: [
            { ...a, start: 240 },
            { ...b, start: 240 },
          ],
        },
      ],
      240,
      1920,
    )!
    expect(r.steps[0]).toBe(first)
    expect(r.changes.map((c) => c.to.length)).toEqual([480, 480])
    expect(r.cursor).toBe(720)
  })

  it('stops at the clip end and says it was cut', () => {
    const n = note({ start: 1800, length: 60 })
    const r = lengthenLast([{ start: 1800, length: 60, notes: [n] }], 240, 1920)!
    expect(r.changes[0]!.to.length).toBe(120)
    expect(r.cut).toBe(true)
    expect(r.cursor).toBe(1920)
    const full = lengthenLast([{ start: 1800, length: 120, notes: [{ ...n, length: 120 }] }], 240, 1920)!
    expect(full.changes).toEqual([])
    expect(full.steps.at(-1)!.length).toBe(120)
  })

  it('lengthens a rest too: more silence, no note to update', () => {
    const r = lengthenLast([{ start: 480, length: 240, notes: [] }], 240, 1920)!
    expect(r.changes).toEqual([])
    expect(r.steps).toEqual([{ start: 480, length: 480, notes: [] }])
    expect(r.cursor).toBe(960)
  })
})

describe('dropLast', () => {
  const n = note()
  it('is null before any step', () => {
    expect(dropLast([])).toBeNull()
  })

  it('removes the last step and puts the cursor back where it began', () => {
    const steps: EntryStep[] = [
      { start: 0, length: 240, notes: [note()] },
      { start: 240, length: 240, notes: [{ ...n, start: 240 }] },
    ]
    const r = dropLast(steps)!
    expect(r.steps).toEqual([steps[0]])
    expect(r.notes).toEqual([{ ...n, start: 240 }])
    expect(r.cursor).toBe(240)
  })

  it('keeps going back through a rest, with no note to remove', () => {
    const r = dropLast([{ start: 0, length: 240, notes: [] }])!
    expect(r.notes).toEqual([])
    expect(r.cursor).toBe(0)
    expect(r.steps).toEqual([])
  })

  it('hands back the notes the caller refreshed, none when an undo took them', () => {
    expect(dropLast([{ start: 0, length: 240, notes: [n] }])!.notes).toEqual([n])
    expect(dropLast([{ start: 0, length: 240, notes: [] }])!.notes).toEqual([])
  })
})

describe('barBeat', () => {
  it('counts from 1, the beat to a hundredth', () => {
    const four = { numerator: 4, denominator: 4 }
    expect(barBeat(0, four)).toEqual({ bar: 1, beat: 1 })
    expect(barBeat(1440, four)).toEqual({ bar: 1, beat: 2.5 })
    expect(barBeat(3840, four)).toEqual({ bar: 2, beat: 1 })
  })

  it("counts in the denominator's beat (#981)", () => {
    const six8 = { numerator: 6, denominator: 8 }
    expect(barBeat(480, six8)).toEqual({ bar: 1, beat: 2 })
    expect(barBeat(2880, six8)).toEqual({ bar: 2, beat: 1 })
    expect(barBeat(2880 + 720, six8)).toEqual({ bar: 2, beat: 2.5 })
    expect(barBeat(960 * 3 + 960, { numerator: 3, denominator: 4 })).toEqual({ bar: 2, beat: 2 })
    expect(barBeat(960, { numerator: 3, denominator: 2 })).toEqual({ bar: 1, beat: 1.5 })
  })
})
