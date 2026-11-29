import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { audioUrl, collect, ENTRIES, entryErrors, folderOf, midiUrl, packUrl, sectionBeats, sheetUrl } from './entries'
import type { JourneyEntry } from './types'

const files = readdirSync(new URL('./entries/', import.meta.url)).filter((f) => f.endsWith('.ts'))

/** A valid entry to break one field at a time. */
const base = ENTRIES[ENTRIES.length - 1]
const stem = folderOf(base)
const broken = (patch: Partial<JourneyEntry>) => entryErrors({ ...base, ...patch }, stem)

describe('journey entries', () => {
  it('loads every file of entries/, each valid, newest first, one per day', () => {
    expect(files.length).toBeGreaterThanOrEqual(3)
    expect(ENTRIES).toHaveLength(files.length)
    for (const entry of ENTRIES) expect(entryErrors(entry, folderOf(entry)), folderOf(entry)).toEqual([])
    const days = ENTRIES.map((e) => e.date)
    expect([...days].sort().reverse()).toEqual(days)
    expect(new Set(days).size).toBe(days.length)
    expect(files.map((f) => f.replace(/\.ts$/, '')).sort()).toEqual(ENTRIES.map(folderOf).sort())
  })

  it('takes the style profile as optional: absent, or a one-line name', () => {
    expect(entryErrors({ ...base, style: undefined }, stem)).toEqual([])
    for (const style of ['morzak', 'a', 'x'.repeat(40), 'two words']) expect(broken({ style }), style).toEqual([])
    // The first profile is the founder's own, and the day it was applied says so.
    expect(ENTRIES.find((e) => e.date === '2026-11-03')?.style).toBe('morzak')
  })

  it('points at the journey repository through raw.githubusercontent.com and GitHub', () => {
    const e = ENTRIES[0]
    expect(audioUrl(e)).toBe(`https://raw.githubusercontent.com/sprkl/faulk-journey/main/tracks/${folderOf(e)}/track.mp3`)
    expect(midiUrl(e)).toBe(`https://raw.githubusercontent.com/sprkl/faulk-journey/main/tracks/${folderOf(e)}/track.mid`)
    expect(sheetUrl(e)).toBe(`https://github.com/sprkl/faulk-journey/blob/main/tracks/${folderOf(e)}/sheet.md`)
    expect(packUrl(e)).toBe(`https://raw.githubusercontent.com/sprkl/faulk-journey/main/tracks/${folderOf(e)}/project.faulkpack`)
  })

  it('refuses each kind of mistake, by name', () => {
    expect(broken({ date: '2026-02-30' })[0]).toMatch(/^date/)
    expect(broken({ date: '2026-2-3' }).some((e) => e.startsWith('date'))).toBe(true)
    expect(broken({ slug: 'Neon Rocade' }).some((e) => e.startsWith('slug'))).toBe(true)
    expect(entryErrors(base, '2026-01-01-other')).toEqual([`file: "2026-01-01-other" must be named after "${stem}"`])
    expect(broken({ title: ' ' })).toEqual(['title: empty'])
    expect(broken({ commit: 'develop' })[0]).toMatch(/^commit/)
    expect(broken({ bpm: 0 })[0]).toMatch(/^bpm/)
    expect(broken({ bpm: NaN })[0]).toMatch(/^bpm/)
    expect(broken({ key: { tonic: 'H' as never, mode: 'minor' } })[0]).toMatch(/^key.tonic/)
    expect(broken({ key: { tonic: 'A', mode: 'blues' as never } })[0]).toMatch(/^key.mode/)
    expect(broken({ duration: -1 })[0]).toMatch(/^duration/)
    expect(broken({ skills: [] })[0]).toMatch(/^skills/)
    for (const style of [
      '',
      ' morzak',
      'morzak ',
      'two\nlines',
      'two\rlines',
      `two${String.fromCharCode(0x2028)}lines`,
      `two${String.fromCharCode(0x2029)}lines`,
      'x'.repeat(41),
    ])
      expect(broken({ style })[0], JSON.stringify(style)).toMatch(/^style/)
    expect(broken({ brief: { en: 'x', fr: '' } })).toEqual(['brief: missing fr text'])
    expect(broken({ gaps: [] })).toEqual(['gaps: empty'])
    expect(broken({ tested: [{ en: '', fr: 'x' }] })).toEqual(['tested[0]: missing en text'])
    expect(broken({ journal: 'https://github.com/sprkl/faulk/issues/361#issuecomment-1' })[0]).toMatch(/^journal/)
    expect(broken({ tracks: [{ name: 'Bass', color: 'red' }] })[0]).toMatch(/^tracks\[0\]: colour/)
    expect(broken({ sections: [{ name: { en: 'A', fr: 'A' }, bars: 3, parts: 1 }] })).toEqual([`sections: 3 bars, the entry says ${base.bars}`])
  })

  it('takes a section length in beats as optional: a positive number of quarter notes, else bars × 4 (#1012)', () => {
    const [first, ...rest] = base.sections
    const withBeats = (beats: number | undefined) => broken({ sections: [{ ...first, beats }, ...rest] })
    expect(withBeats(undefined)).toEqual([])
    expect(withBeats(first.bars * 4 - 2)).toEqual([])
    // A bar of 7/8 in a 4/4 song is 3.5 quarter notes.
    expect(withBeats(first.bars * 4 - 0.5)).toEqual([])
    for (const beats of [0, -4, NaN, Infinity]) expect(withBeats(beats)[0], String(beats)).toMatch(/^sections\[0\]: beats/)
    expect(sectionBeats({ ...first, beats: undefined })).toBe(first.bars * 4)
    expect(sectionBeats({ ...first, beats: 7 })).toBe(7)
  })

  it('states the length of the section of the bar of 2/4 of Crue: 62 beats, and no other section but one of Apnée states one (#1012, #1019)', () => {
    const crue = ENTRIES.find((en) => en.date === '2026-11-29')!
    expect(crue.sections.map((s) => s.beats)).toEqual([undefined, undefined, undefined, undefined, 62, undefined, undefined, undefined])
    // Bars 49 to 64: fifteen bars of four beats and the bar of 2/4.
    expect(crue.sections[4].bars).toBe(16)
    expect(crue.sections[4].bars * 4 - 2).toBe(62)
    // The earlier entries are untouched but Apnée's: none of their sections has a length of its own.
    for (const entry of ENTRIES.filter((en) => en.date < '2026-11-29' && en.date !== '2026-11-12'))
      for (const s of entry.sections) expect(s.beats, folderOf(entry)).toBeUndefined()
  })

  it('states the length of the outro of Apnée: 48 beats, the 12 bars its audio holds, not the 15 of its sheet (#1019)', () => {
    const apnee = ENTRIES.find((en) => en.date === '2026-11-12')!
    expect(apnee.sections.map((s) => s.beats)).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, 48])
    // Bars 1 to 57 are four beats each: the empty bars 25 and 50 sit where the audio has them (measured on the MP3).
    expect(apnee.sections.slice(0, 6).reduce((n, s) => n + s.bars, 0)).toBe(57)
    // 57 bars and 48 beats are 276 beats: 135.7 s at 122 bpm, and the MP3 lasts 137.7 s (2 s of tail).
    const beats = apnee.sections.reduce((n, s) => n + sectionBeats(s), 0)
    expect(beats).toBe(276)
    expect((beats * 60) / apnee.bpm).toBeCloseTo(135.74, 2)
  })

  it('never states a form longer than its audio: the beats of the sections fit in the duration, to a beat (#1019)', () => {
    // The player marks the section playing from the beats, from the start, and holds the last one to the end: a form that outlasts
    // the audio leaves the progress of its last section short. The audio may be longer (the tail of the last note), never shorter
    // than the form. Only the total is checked: a middle section wrongly announced and hidden by a long tail is not seen here.
    for (const entry of ENTRIES) {
      const form = entry.sections.reduce((n, s) => n + sectionBeats(s), 0)
      expect((entry.duration * entry.bpm) / 60, folderOf(entry)).toBeGreaterThanOrEqual(form - 1)
    }
  })

  it('throws on a bad set: an invalid entry, or two entries on one day', () => {
    const mod = (e: JourneyEntry) => ({ default: e })
    expect(() => collect({ [`./entries/${stem}.ts`]: mod({ ...base, bpm: -5 }) })).toThrow(/bpm/)
    const twin = { ...base, slug: 'twin' }
    expect(() => collect({ [`./entries/${stem}.ts`]: mod(base), [`./entries/${folderOf(twin)}.ts`]: mod(twin) })).toThrow(/more than one entry/)
    expect(collect({ [`./entries/${stem}.ts`]: mod(base) })).toEqual([base])
  })
})
