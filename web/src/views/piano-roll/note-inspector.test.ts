import { describe, expect, it } from 'vitest'
import type { Note } from '../../lib/generated/protocol'
import type { Signature } from '../transport/time'
import {
  beatsText,
  entryChanges,
  fieldText,
  inspectorShown,
  parseEntry,
  parseStart,
  sharedValue,
  startText,
  type EntryResult,
  type NoteField,
} from './note-inspector'
import { pitchName } from './roll'

// #192: the fields of the selected notes in the piano roll.

const note = (start: number, pitch = 60, length = 240, velocity = 100): Note => ({ start, pitch, length, velocity })
const C44: Signature = { numerator: 4, denominator: 4 }
const S68: Signature = { numerator: 6, denominator: 8 }
const S32: Signature = { numerator: 5, denominator: 32 }
const S21: Signature = { numerator: 2, denominator: 1 }
const CLIP = 3840

const apply = (notes: Note[], field: NoteField, text: string, all = notes): EntryResult | null => {
  const entry = parseEntry(field, text, C44, null)
  return entry && entryChanges(all, notes, field, entry, CLIP)
}
const values = (result: EntryResult | null, field: NoteField) => (result?.ok ? result.changes.map((c) => c.to[field]) : result)

describe('what a field shows', () => {
  it('is the value the notes share, or none when they differ or when nothing is selected', () => {
    expect(sharedValue([], 'pitch')).toBeNull()
    expect(sharedValue([note(0, 60), note(240, 60)], 'pitch')).toBe(60)
    expect(sharedValue([note(0, 60), note(240, 60)], 'start')).toBeNull()
    // Zero is a value, not an absence.
    expect(sharedValue([note(0), note(0, 64)], 'start')).toBe(0)
  })

  it('names a pitch as the roll does', () => {
    expect(fieldText('pitch', 61, C44, (p) => pitchName(p, true))).toBe('D♭4')
    expect(fieldText('velocity', 99, C44, pitchName)).toBe('99')
    expect(fieldText('length', 360, C44, pitchName)).toBe('0.375')
  })

  it('reads back exactly every position and length it shows, in any meter', () => {
    const wrong: string[] = []
    for (const sig of [C44, S68, S32, S21]) {
      for (let tick = 1; tick < 8000; tick++) {
        const start = startText(tick, sig)
        const length = beatsText(tick, sig)
        const read = parseEntry('length', length, sig, null)
        if (parseStart(start, sig) !== tick) wrong.push(start)
        if (!read || !('value' in read) || read.value !== tick) wrong.push(length)
      }
    }
    expect(wrong).toEqual([])
    expect(parseStart(startText(0, C44), C44)).toBe(0)
  })

  it('reads back every pitch it names, in sharps and in flats', () => {
    for (const flats of [false, true])
      for (let pitch = 0; pitch < 128; pitch++) expect(parseEntry('pitch', pitchName(pitch, flats), C44, null)).toEqual({ value: pitch })
  })

  it("counts positions and lengths in the signature's bars and beats", () => {
    expect(startText(2880, C44)).toBe('1.4')
    expect(startText(2880, S68)).toBe('2.1')
    expect(startText(3000, C44)).toBe('1.4.1.120')
    expect(startText(3120, C44)).toBe('1.4.2')
    expect(parseEntry('length', '1', S68, null)).toEqual({ value: 480 })
    expect(parseEntry('start', '+1', S68, null)).toEqual({ by: 480 })
  })
})

describe('what a text asks', () => {
  it('is a move with a sign, whatever the minus, and a value without', () => {
    expect(parseEntry('pitch', '+12', C44, null)).toEqual({ by: 12 })
    for (const minus of ['-', '−', '–']) expect(parseEntry('velocity', `${minus}10`, C44, null)).toEqual({ by: -10 })
    expect(parseEntry('start', ' + 0,5 ', C44, null)).toEqual({ by: 480 })
    expect(parseEntry('length', '-.25', C44, null)).toEqual({ by: -240 })
    expect(parseEntry('velocity', '64', C44, null)).toEqual({ value: 64 })
    expect(parseEntry('pitch', 'Eb3', C44, null)).toEqual({ value: 51 })
    expect(parseEntry('pitch', '60', C44, null)).toEqual({ value: 60 })
    expect(parseEntry('start', '1,2', C44, null)).toEqual({ value: 960 })
  })

  it("takes a drum kit's sound by its name", () => {
    const kit = new Map([
      [36, 'Kick'],
      [38, 'Snare'],
    ])
    expect(parseEntry('pitch', 'snare', C44, kit)).toEqual({ value: 38 })
    expect(parseEntry('pitch', '40', C44, kit)).toEqual({ value: 40 })
    expect(parseEntry('pitch', 'cowbell', C44, kit)).toBeNull()
  })

  it('means nothing when it is no number, no note or no place in the meter', () => {
    const bad: [NoteField, string][] = [
      ['start', ''],
      ['start', '—'],
      ['start', '0'],
      ['start', '1.5'],
      ['start', '1.1.5'],
      ['start', '1.1.1.240'],
      ['start', '1.1.1.1.1'],
      ['start', '1e3'],
      ['start', '+'],
      ['start', '+x'],
      ['length', '0'],
      ['length', '0.0001'],
      ['length', 'NaN'],
      ['length', '.'],
      ['length', 'Infinity'],
      ['pitch', '128'],
      ['pitch', 'H2'],
      ['pitch', '+1.5'],
      ['velocity', '1.5'],
      ['velocity', 'loud'],
      ['velocity', '--1'],
    ]
    for (const [field, text] of bad) expect(parseEntry(field, text, C44, null), `${field} ${text}`).toBeNull()
    // The fifth beat is a place in 6/8, its third sixteenth is not; a 32nd-note beat is 120 ticks.
    expect(parseEntry('start', '1.5', S68, null)).toEqual({ value: 1920 })
    expect(parseEntry('start', '1.5.3', S68, null)).toBeNull()
    expect(parseEntry('start', '1.1.1.120', S32, null)).toBeNull()
  })
})

describe('what an entry does', () => {
  it('gives every note the value, only the notes that change', () => {
    const notes = [note(0, 60), note(240, 64), note(480, 67)]
    expect(values(apply(notes, 'velocity', '80'), 'velocity')).toEqual([80, 80, 80])
    expect(values(apply(notes, 'pitch', 'E4'), 'pitch')).toEqual([64, 64])
    expect(values(apply(notes, 'length', '0.5'), 'length')).toEqual([480, 480, 480])
    expect(values(apply(notes, 'start', '1.3'), 'start')).toEqual([1920, 1920, 1920])
  })

  it('moves every note by the same amount', () => {
    const notes = [note(0, 60, 240, 100), note(240, 64, 480, 50)]
    expect(values(apply(notes, 'pitch', '-12'), 'pitch')).toEqual([48, 52])
    expect(values(apply(notes, 'velocity', '+10'), 'velocity')).toEqual([110, 60])
    expect(values(apply(notes, 'length', '+1'), 'length')).toEqual([1200, 1440])
    expect(values(apply(notes, 'start', '+0.5'), 'start')).toEqual([480, 720])
  })

  it('keeps the fields it does not edit (fine tuning, chance, repeat); nothing to do sends nothing', () => {
    const tuned: Note = { ...note(0), cents: -25, chance: 40, repeat: 3 }
    expect(apply([tuned], 'pitch', '+1')).toEqual({ ok: true, limited: false, changes: [{ from: tuned, to: { ...tuned, pitch: 61 } }] })
    for (const field of ['start', 'length', 'pitch', 'velocity'] as const) {
      expect(apply([], field, '+1')).toEqual({ ok: true, changes: [], limited: false })
      expect(apply([note(0)], field, '+0')).toEqual({ ok: true, changes: [], limited: false })
      expect(apply([note(0)], field, fieldText(field, note(0)[field], C44, pitchName))).toEqual({ ok: true, changes: [], limited: false })
    }
  })

  it('stops at the end and at the start of the clip, and says so', () => {
    const late = note(3600, 60, 240)
    expect(apply([late], 'length', '2')).toEqual({ ok: true, changes: [], limited: true })
    expect(apply([late], 'length', '+1')).toEqual({ ok: true, changes: [], limited: true })
    expect(apply([note(0, 60, 480)], 'start', '9')).toMatchObject({ limited: true, changes: [{ to: { start: 3360 } }] })
    // A move keeps the spacing: the group stops as one.
    expect(apply([note(240), note(960)], 'start', '-1')).toMatchObject({ limited: true, changes: [{ to: { start: 0 } }, { to: { start: 720 } }] })
  })

  it('keeps velocities in 1 to 127, each on its own', () => {
    const notes = [note(0, 60, 240, 120), note(240, 60, 240, 60)]
    expect(apply(notes, 'velocity', '+10')).toMatchObject({ limited: true, changes: [{ to: { velocity: 127 } }, { to: { velocity: 70 } }] })
    expect(apply(notes, 'velocity', '200')).toMatchObject({ limited: true, changes: [{ to: { velocity: 127 } }, { to: { velocity: 127 } }] })
    expect(apply(notes, 'velocity', '0')).toMatchObject({ limited: true, changes: [{ to: { velocity: 1 } }, { to: { velocity: 1 } }] })
    expect(apply([note(0, 60, 240, 127)], 'velocity', '+5')).toEqual({ ok: true, changes: [], limited: true })
  })

  it('refuses the whole entry when a note would leave the keyboard, vanish or double another', () => {
    expect(apply([note(0, 120), note(240, 60)], 'pitch', '+12')).toEqual({ ok: false, why: 'keyboard' })
    expect(apply([note(0, 60, 240), note(240, 60, 960)], 'length', '-0.25')).toEqual({ ok: false, why: 'short' })
    // A chord to one pitch; a note onto one that is not selected; stacked notes to one velocity.
    expect(apply([note(0, 60), note(0, 64)], 'pitch', 'C4')).toEqual({ ok: false, why: 'doubled' })
    const one = note(0, 60)
    expect(apply([one], 'pitch', '64', [one, note(0, 64)])).toEqual({ ok: false, why: 'doubled' })
    expect(apply([note(0, 60, 240, 100), note(0, 60, 240, 90)], 'velocity', '50')).toEqual({ ok: false, why: 'doubled' })
    const low = note(0, 60, 240, 99)
    expect(apply([low], 'velocity', '+1', [low, note(0, 60, 240, 100)])).toEqual({ ok: false, why: 'doubled' })
  })
})

describe('when the inspector row shows (#1086)', () => {
  it('is folded away with no selection, no text being typed and no message', () => {
    expect(inspectorShown(0, false, false)).toBe(false)
  })
  it('shows for a selection, for a text in the making, and for a message to read', () => {
    expect(inspectorShown(1, false, false)).toBe(true)
    expect(inspectorShown(32, false, false)).toBe(true)
    expect(inspectorShown(0, true, false)).toBe(true)
    expect(inspectorShown(0, false, true)).toBe(true)
  })
})
