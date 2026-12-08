import { describe, expect, it } from 'vitest'
import { SCALE_INTERVALS, type Scale } from './generated/protocol'
import { messages, translate, type MessageKey } from './i18n/app'
import { inScale, keyOwner, kindOf, pitchClasses, ROOTS, SCALE_MODES, scaleAt, scaleMark, scaleName, scaleShort, stepDegrees, usesFlats } from './scale'

const en = (key: MessageKey, vars?: Record<string, string | number>) => translate('en', key, vars)
const fr = (key: MessageKey, vars?: Record<string, string | number>) => translate('fr', key, vars)

describe('the project scale on the page (#695)', () => {
  it('lists the twelve scales of the Rust table, in its order, each named in both languages', () => {
    expect(SCALE_MODES).toEqual([
      'major',
      'natural_minor',
      'harmonic_minor',
      'melodic_minor',
      'dorian',
      'phrygian',
      'lydian',
      'mixolydian',
      'locrian',
      'major_pentatonic',
      'minor_pentatonic',
      'blues',
    ])
    for (const mode of SCALE_MODES)
      for (const prefix of ['scale.mode.', 'scale.name.', 'scale.short.', 'scale.mark.']) {
        const key = `${prefix}${mode}` as MessageKey
        expect(messages.en[key], key).toBeTruthy()
        expect(messages.fr[key], key).toBeTruthy()
      }
    for (const root of ROOTS) expect(messages.fr[`scale.root.${root}` as MessageKey]).toBeTruthy()
  })

  it('gives the pitch classes of each scale on every root, from the generated degrees', () => {
    expect([...pitchClasses({ root: 5, mode: 'natural_minor' })!].sort((a, b) => a - b)).toEqual([0, 1, 3, 5, 7, 8, 10])
    expect([...pitchClasses({ root: 11, mode: 'major' })!].sort((a, b) => a - b)).toEqual([1, 3, 4, 6, 8, 10, 11])
    expect(pitchClasses(null)).toBeNull()
    for (const { mode, intervals } of SCALE_INTERVALS)
      for (const root of ROOTS) {
        const set = pitchClasses({ root, mode })!
        expect(set.size).toBe(intervals.length)
        expect(set.has(root)).toBe(true)
        for (const pc of set) expect(pc >= 0 && pc < 12).toBe(true)
      }
  })

  it('marks a key change on the ruler with the tonic and an abbreviated mode, in both languages (#1084)', () => {
    expect(scaleMark({ root: 3, mode: 'major' }, en)).toBe('E♭ maj')
    expect(scaleMark({ root: 3, mode: 'major' }, fr)).toBe('Mi♭ maj')
    expect(scaleMark({ root: 9, mode: 'natural_minor' }, fr)).toBe('La min')
    expect(scaleMark({ root: 9, mode: 'natural_minor' }, en)).toBe('A min')
    expect(scaleMark({ root: 2, mode: 'dorian' }, fr)).toBe('Ré dor')
    expect(scaleMark({ root: 2, mode: 'melodic_minor' }, fr)).toBe('Ré min mél')
    expect(scaleMark(null, en)).toBe('Scale')
  })

  it('names a scale in full and in short, in English and French; none is "No scale"', () => {
    const fMinor = { root: 5, mode: 'natural_minor' } as const
    const dDorian = { root: 2, mode: 'dorian' } as const
    expect(scaleName(fMinor, en)).toBe('F natural minor')
    expect(scaleShort(fMinor, en)).toBe('Fm')
    expect(scaleShort(dDorian, en)).toBe('D dor.')
    expect(scaleName(fMinor, fr)).toBe('Fa mineur naturel')
    expect(scaleShort(fMinor, fr)).toBe('Fa m')
    expect(scaleShort({ root: 10, mode: 'major' }, en)).toBe('B♭')
    expect(scaleShort({ root: 6, mode: 'blues' }, fr)).toBe('Fa♯ blues')
    expect(scaleName(null, en)).toBe('No scale')
    expect(scaleName(null, fr)).toBe('Sans gamme')
    expect(scaleShort(undefined, en)).toBe('Scale')
  })

  it('names no scale as chromatic for the command', () => {
    expect(kindOf(null)).toEqual({ root: 0, mode: 'chromatic' })
    expect(kindOf({ root: 7, mode: 'lydian' })).toEqual({ root: 7, mode: 'lydian' })
  })
})

describe('flat or sharp note names by key (#943)', () => {
  const MAJOR = [0, 2, 4, 5, 7, 9, 11]
  const DIATONIC = ['major', 'natural_minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'locrian', 'major_pentatonic', 'minor_pentatonic']
  // The picker's spelling of a major key's root decides: a flat in it, or F.
  const flatKey = (tonic: number) => tonic === 5 || en(`scale.root.${tonic}` as MessageKey).includes('♭')

  it('has the picker spell the same roots with a flat in both languages', () => {
    for (const tonic of ROOTS)
      expect(fr(`scale.root.${tonic}` as MessageKey).includes('♭'), String(tonic)).toBe(en(`scale.root.${tonic}` as MessageKey).includes('♭'))
  })
  it('follows the picker spelling of the key signature for the twelve tonics of every diatonic and pentatonic scale', () => {
    for (const mode of DIATONIC)
      for (const root of ROOTS) {
        const scale = { root, mode } as Parameters<typeof usesFlats>[0]
        const notes = [...pitchClasses(scale)!]
        // The major keys that hold all the notes of the scale (from the protocol degrees); the scale's own is among them.
        const keys = ROOTS.filter((tonic) => notes.every((n) => MAJOR.some((d) => (tonic + d) % 12 === n)))
        // A pentatonic scale fits several keys: it reads like the heptatonic scale it comes from.
        const parent = mode === 'major_pentatonic' ? 'major' : mode === 'minor_pentatonic' ? 'natural_minor' : mode
        if (parent === mode) expect(keys.length, `${root} ${mode}`).toBe(1)
        const own = keys.length === 1 ? keys[0] : -1
        const expected = en(`scale.root.${root}` as MessageKey).includes('♭') || (parent === mode && own !== 1 && own !== 6 && flatKey(own))
        if (parent === mode) expect(usesFlats(scale, en), `${root} ${mode}`).toBe(expected)
        else expect(usesFlats(scale, en), `${root} ${mode}`).toBe(usesFlats({ root, mode: parent } as typeof scale, en))
        expect(usesFlats(scale, fr), `${root} ${mode} fr`).toBe(usesFlats(scale, en))
      }
  })
  it('answers for every offered scale on every root, and names the keys of the issue', () => {
    for (const mode of SCALE_MODES) for (const root of ROOTS) expect(typeof usesFlats({ root, mode }, en)).toBe('boolean')
    expect(usesFlats({ root: 5, mode: 'natural_minor' }, en)).toBe(true)
    expect(usesFlats({ root: 5, mode: 'major' }, en)).toBe(true)
    expect(usesFlats({ root: 2, mode: 'natural_minor' }, en)).toBe(true)
    expect(usesFlats({ root: 1, mode: 'major' }, en)).toBe(false)
    expect(usesFlats({ root: 10, mode: 'natural_minor' }, en)).toBe(true)
    expect(usesFlats({ root: 3, mode: 'natural_minor' }, en)).toBe(true)
    expect(usesFlats({ root: 8, mode: 'mixolydian' }, en)).toBe(true)
    expect(usesFlats({ root: 1, mode: 'mixolydian' }, en)).toBe(false)
    expect(usesFlats({ root: 8, mode: 'natural_minor' }, en)).toBe(true)
    expect(usesFlats({ root: 10, mode: 'locrian' }, en)).toBe(true)
    expect(usesFlats({ root: 3, mode: 'phrygian' }, en)).toBe(true)
    expect(usesFlats({ root: 6, mode: 'natural_minor' }, en)).toBe(false)
    expect(usesFlats({ root: 6, mode: 'major' }, en)).toBe(false)
    expect(usesFlats({ root: 9, mode: 'natural_minor' }, en)).toBe(false)
    expect(usesFlats({ root: 7, mode: 'major' }, en)).toBe(false)
    expect(usesFlats({ root: 0, mode: 'major' }, en)).toBe(false)
    expect(usesFlats(null, en)).toBe(false)
  })
})

describe('the key in force at a position (#953)', () => {
  const d = { root: 2, mode: 'major' } as const
  const f = { root: 5, mode: 'major' } as const
  const project = {
    scale: d,
    key_changes: [
      { tick: 3840 * 4, scale: f },
      { tick: 3840 * 8, scale: null },
    ],
  }
  it('is the last change at or before the tick, else the starting key', () => {
    expect(scaleAt(project, 0)).toEqual(d)
    expect(scaleAt(project, 3840 * 4 - 1)).toEqual(d)
    expect(scaleAt(project, 3840 * 4)).toEqual(f)
    expect(scaleAt(project, 3840 * 8 - 1)).toEqual(f)
    expect(scaleAt(project, 3840 * 8)).toBeNull()
    expect(scaleAt({ scale: d }, 1e9)).toEqual(d)
    expect(scaleAt({ scale: null }, 5)).toBeNull()
    expect(scaleAt(null, 5)).toBeNull()
  })
  it('names where the key comes from: its change, or the start (null)', () => {
    expect(keyOwner(project, 10).tick).toBeNull()
    expect(keyOwner(project, 3840 * 5).tick).toBe(3840 * 4)
    expect(keyOwner(project, 3840 * 8).tick).toBe(3840 * 8)
  })
  it('says every key change text in both languages', () => {
    for (const key of Object.keys(messages.en).filter((k) => k.startsWith('scale.keyChange.'))) expect(messages.fr[key as MessageKey], key).toBeTruthy()
  })
})

// #1096: the same table as crates/project/tests/it/scale_degrees.rs.
describe('stepDegrees (#1096)', () => {
  const sc = (root: number, mode: Scale['mode']): Scale => ({ root, mode })
  const C_MAJOR = sc(0, 'major')
  const E_MINOR = sc(4, 'natural_minor')
  const C_PENTA = sc(0, 'major_pentatonic')
  const A_BLUES = sc(9, 'blues')
  const D_DORIAN = sc(2, 'dorian')
  const C_LOCRIAN = sc(0, 'locrian')
  const table: [Scale | null, number, number, number | null][] = [
    [C_MAJOR, 60, 1, 62],
    [C_MAJOR, 64, 1, 65],
    [C_MAJOR, 71, 1, 72],
    [C_MAJOR, 60, 7, 72],
    [C_MAJOR, 60, -1, 59],
    [C_MAJOR, 60, -7, 48],
    [C_MAJOR, 60, 0, 60],
    [E_MINOR, 64, 1, 66],
    [E_MINOR, 66, 1, 67],
    [E_MINOR, 71, -2, 67],
    [D_DORIAN, 62, 2, 65],
    [C_PENTA, 64, 1, 67],
    [C_PENTA, 69, 1, 72],
    [C_PENTA, 60, 5, 72],
    [A_BLUES, 69, 1, 72],
    [A_BLUES, 76, -6, 64],
    [C_MAJOR, 61, 1, 63],
    [C_MAJOR, 61, -1, 59],
    [C_MAJOR, 66, 1, 68],
    [C_MAJOR, 70, 2, 73],
    [E_MINOR, 63, 1, 65],
    [C_PENTA, 65, 1, 67],
    [C_MAJOR, 126, -1, 124],
    [C_LOCRIAN, 127, -1, 126],
    [C_LOCRIAN, 127, 1, null],
    [C_MAJOR, 127, 1, null],
    [C_MAJOR, 0, -1, null],
    [C_MAJOR, 60, 100, null],
    [C_MAJOR, 60, -100, null],
    [C_MAJOR, 1, -1, null],
    [null, 60, 1, 61],
    [null, 60, -60, 0],
    [null, 127, 1, null],
  ]
  it.each(table)('%j: %i by %i gives %j', (scale, pitch, degrees, expected) => {
    expect(stepDegrees(scale, pitch, degrees)).toBe(expected)
  })
  it('knows whether a pitch is in the scale', () => {
    expect(inScale(C_MAJOR, 61)).toBe(false)
    expect(inScale(C_MAJOR, 62)).toBe(true)
    expect(inScale(null, 61)).toBe(true)
  })
})
