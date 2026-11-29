import { describe, expect, it } from 'vitest'
import type { Project } from '../generated/protocol'
import { audioClipOf, boundText, loopBlocker, loopOfTexts, loopRefusal, loopTexts, type AudioLoopClip } from './clip-loop'

const BAR = 3840
const meter44 = [{ tick: 0, signature: { numerator: 4, denominator: 4 } }]
/** A clip of 4 s at 44.1 kHz and 120 bpm: two bars exactly. */
const clip = (over: Partial<AudioLoopClip> = {}): AudioLoopClip => ({
  id: 'C',
  name: 'loop.wav',
  track: 'T',
  frames: 176_400,
  rate: 44_100,
  looping: null,
  bpm: 120,
  signature: { numerator: 4, denominator: 4 },
  ...over,
})

const project = (over: { placements?: object; looping?: object | null; name?: string; meter?: object } = {}): Project =>
  ({
    tempo: [{ tick: 0, bpm: 120 }],
    meter: over.meter ?? meter44,
    tracks: {
      T: {
        name: over.name ?? 'Guitar',
        order: 'a',
        kind: 'audio',
        clips: {
          C: {
            name: 'loop.wav',
            slot: null,
            content: {
              audio: {
                media: { hash: 'h', sample_rate: 44_100, channels: 2, frames: 400_000, name: 'f' },
                start: 0,
                frames: 176_400,
                gain_db: 0,
                looping: over.looping ?? null,
              },
            },
          },
          M: { name: 'midi', slot: null, content: { midi: { length: BAR, looping: null, notes: [] } } },
        },
        placements: over.placements ?? {},
      },
    },
  }) as unknown as Project
const placed = (start: number, length: number, offset = 0, of = 'C') => ({ clip: of, start, span: { frames: { length, offset } } })

describe('what a loop is read from (#1008)', () => {
  it('gives an audio clip with its track, rate, tempo and loop; nothing for a MIDI or missing clip', () => {
    expect(audioClipOf(project({ looping: { start: 1, end: 2 } }), 'C')).toEqual(clip({ looping: { start: 1, end: 2 } }))
    expect(audioClipOf(project(), 'M')).toBeNull()
    expect(audioClipOf(project(), 'nope')).toBeNull()
    expect(audioClipOf(undefined, 'C')).toBeNull()
    expect(audioClipOf(project(), null)).toBeNull()
  })

  it('counts in the signature in force at its earliest placement, else the starting one', () => {
    const meter = [...meter44, { tick: 2 * BAR, signature: { numerator: 3, denominator: 4 } }]
    expect(audioClipOf(project({ meter }), 'C')!.signature).toEqual({ numerator: 4, denominator: 4 })
    const late = project({ meter, placements: { p: placed(9 * BAR, 10), q: placed(2 * BAR, 10) } })
    expect(audioClipOf(late, 'C')!.signature).toEqual({ numerator: 3, denominator: 4 })
    const both = project({ meter, placements: { p: placed(2 * BAR, 10), q: placed(0, 10) } })
    expect(audioClipOf(both, 'C')!.signature).toEqual({ numerator: 4, denominator: 4 })
    // Another clip of the track, placed earlier, has no say.
    const other = project({ meter, placements: { p: placed(0, 10, 0, 'M'), q: placed(2 * BAR, 10) } })
    expect(audioClipOf(other, 'C')!.signature).toEqual({ numerator: 3, denominator: 4 })
  })
})

describe('a bound as text', () => {
  it('reads bar.beat, with the sixteenth when it is not on the beat', () => {
    expect(boundText(clip(), 0)).toBe('1.1')
    expect(boundText(clip(), 88_200)).toBe('2.1')
    expect(boundText(clip(), 22_050)).toBe('1.2')
    expect(boundText(clip(), 5_513)).toBe('1.1.2')
  })

  it('rounds down to the sixteenth, never past the clip, whatever part of a tick is missing', () => {
    // Two bars less ten frames, then less one: 7679.6 and 7679.96 ticks, not 7680.
    expect(boundText(clip({ frames: 176_390 }), 176_390)).toBe('2.4.4')
    expect(boundText(clip({ frames: 176_399 }), 176_399)).toBe('2.4.4')
    expect(boundText(clip(), 5_000)).toBe('1.1')
    expect(boundText(clip(), 15_000)).toBe('1.1.3')
  })

  it('reads back what a typed position gave, at any rate and tempo', () => {
    for (const rate of [8_000, 22_050, 44_100, 48_000, 96_000, 192_000])
      for (const bpm of [20, 87.3, 120, 133.33, 174, 999]) {
        const c = clip({ rate, bpm, frames: rate * 600 })
        for (const text of ['1.1', '1.1.2', '1.3.4', '2.1', '3.4.3']) {
          const read = loopOfTexts(c, { start: text, end: null })
          expect(read, `${rate} ${bpm} ${text}`).toHaveProperty('looping')
          if ('looping' in read) expect(boundText(c, read.looping.start), `${rate} ${bpm} ${text}`).toBe(text)
        }
      }
  })
})

describe('the texts of a loop', () => {
  it('are the loop of the clip, or the whole clip when it has none', () => {
    expect(loopTexts(clip())).toEqual({ start: '1.1', end: '3.1' })
    expect(loopTexts(clip({ looping: { start: 22_050, end: 88_200 } }))).toEqual({ start: '1.2', end: '2.1' })
  })

  it('become frames: a bar, a beat, a sixteenth, in the signature of the clip', () => {
    expect(loopOfTexts(clip(), { start: '1.2', end: '2.1' })).toEqual({ looping: { start: 22_050, end: 88_200 } })
    expect(loopOfTexts(clip(), { start: ' 1,2 ', end: '2' })).toEqual({ looping: { start: 22_050, end: 88_200 } })
    // 6/8: an eighth-note beat, a bar of 2880 ticks.
    const six = clip({ signature: { numerator: 6, denominator: 8 } })
    expect(loopOfTexts(six, { start: '1.4', end: '2' })).toEqual({ looping: { start: 33_075, end: 66_150 } })
  })

  it('keep the exact frames of a bound nobody typed in', () => {
    const odd = clip({ looping: { start: 5_000, end: 15_000 } })
    expect(loopOfTexts(odd, { start: null, end: '1.2' })).toEqual({ looping: { start: 5_000, end: 22_050 } })
    expect(loopOfTexts(odd, { start: '1.1', end: null })).toEqual({ looping: { start: 0, end: 15_000 } })
    expect(loopOfTexts(odd, { start: null, end: null })).toEqual({ looping: { start: 5_000, end: 15_000 } })
    expect(loopOfTexts(clip({ frames: 12_345 }), { start: null, end: null })).toEqual({ looping: { start: 0, end: 12_345 } })
  })

  it('emptied, are the start and the end of the clip', () => {
    const odd = clip({ frames: 100_001, looping: { start: 5_000, end: 15_000 } })
    expect(loopOfTexts(odd, { start: '', end: ' ' })).toEqual({ looping: { start: 0, end: 100_001 } })
  })

  it('take an end at the clip end, and one past it by less than a tick', () => {
    expect(loopOfTexts(clip(), { start: null, end: '3.1' })).toEqual({ looping: { start: 0, end: 176_400 } })
    expect(loopOfTexts(clip({ frames: 176_399 }), { start: null, end: '3.1' })).toEqual({ looping: { start: 0, end: 176_399 } })
  })

  it('a typed end short of the clip end is that end: a loop on the beat of a file with a tail', () => {
    expect(loopOfTexts(clip({ frames: 180_000 }), { start: null, end: '3.1' })).toEqual({ looping: { start: 0, end: 176_400 } })
  })

  it('say why they are not a loop', () => {
    expect(loopOfTexts(clip(), { start: 'soon', end: null })).toEqual({ field: 'start', key: 'audio.loopUnread', vars: {} })
    expect(loopOfTexts(clip(), { start: null, end: '0' })).toEqual({ field: 'end', key: 'audio.loopUnread', vars: {} })
    expect(loopOfTexts(clip(), { start: '1.5', end: null })).toEqual({ field: 'start', key: 'audio.loopUnread', vars: {} })
    expect(loopOfTexts(clip(), { start: '2.1', end: '2.1' })).toEqual({ field: 'end', key: 'audio.loopEmpty', vars: {} })
    expect(loopOfTexts(clip(), { start: '2.2', end: '2.1' })).toEqual({ field: 'end', key: 'audio.loopEmpty', vars: {} })
    expect(loopOfTexts(clip(), { start: null, end: '3.1.2' })).toEqual({ field: 'end', key: 'audio.loopPast', vars: { end: '3.1' } })
    expect(loopOfTexts(clip(), { start: '9', end: null })).toEqual({ field: 'start', key: 'audio.loopPast', vars: { end: '3.1' } })
    expect(loopOfTexts(clip(), { start: '3.1', end: '' })).toEqual({ field: 'end', key: 'audio.loopEmpty', vars: {} })
  })

  it('never give a loop the command would refuse', () => {
    const odd = clip({ frames: 100 })
    for (const start of [null, '', '1.1', '1.1.2', '1.2', '99999'])
      for (const end of [null, '', '1.1', '1.1.2', '1.2', '99999']) {
        const read = loopOfTexts(odd, { start, end })
        if (!('looping' in read)) continue
        expect(read.looping.start).toBeGreaterThanOrEqual(0)
        expect(read.looping.start).toBeLessThan(read.looping.end)
        expect(read.looping.end).toBeLessThanOrEqual(100)
      }
  })
})

describe('why a loop cannot be removed (#996)', () => {
  const remove = { type: 'clip.audio.set_loop', clip: 'C', looping: null } as const

  it('finds the earliest placement that plays past the clip, its bars', () => {
    const p = project({
      looping: { start: 0, end: 88_200 },
      placements: { a: placed(8 * BAR, 400_000), b: placed(2 * BAR, 2 * 176_400), c: placed(0, 176_400), d: placed(BAR, 999_999, 0, 'M') },
    })
    expect(loopBlocker(p, 'C')).toEqual({ start: 2 * BAR, end: 6 * BAR })
    expect(loopRefusal(p, remove)).toEqual({ key: 'audio.loopKept', vars: { track: 'Guitar', from: 3, to: 6 } })
    // An absent loop is none, as for the command.
    expect(loopRefusal(p, { type: 'clip.audio.set_loop', clip: 'C' })).not.toBeNull()
  })

  it('names a track without a name by its place', () => {
    const p = project({ name: ' ', looping: { start: 0, end: 10 }, placements: { b: placed(0, 176_500) } })
    expect(loopRefusal(p, remove)).toEqual({ key: 'audio.loopKeptUnnamed', vars: { n: 1, from: 1, to: 3 } })
  })

  it('is not a placement that ends on the tick of the clip: the command cuts it (#1021)', () => {
    const at = (length: number, offset = 0) => loopRefusal(project({ looping: { start: 0, end: 10 }, placements: { b: placed(0, length, offset) } }), remove)
    // Two bars: 176 411 frames still end on tick 7680, 176 412 on 7681.
    expect(at(176_401)).toBeNull()
    expect(at(176_411)).toBeNull()
    expect(at(176_412)).not.toBeNull()
    expect(at(88_211, 88_200)).toBeNull()
    expect(at(88_212, 88_200)).not.toBeNull()
    // Read from past the clip's end: nothing to keep.
    expect(at(1, 176_400)).not.toBeNull()
    // The one named is one that blocks, not an earlier one that is cut.
    const both = project({ looping: { start: 0, end: 10 }, placements: { a: placed(0, 176_411), b: placed(4 * BAR, 400_000) } })
    expect(loopBlocker(both, 'C')?.start).toBe(4 * BAR)
  })

  it('counts the bars by the signatures in force', () => {
    const meter = [...meter44, { tick: 2 * BAR, signature: { numerator: 3, denominator: 4 } }]
    const p = project({ meter, looping: { start: 0, end: 10 }, placements: { b: placed(2 * BAR, 2 * 176_400) } })
    // 15 360 ticks from bar 3, in bars of 2 880: five and a third.
    expect(loopRefusal(p, remove)?.vars).toMatchObject({ from: 3, to: 8 })
  })

  it('says nothing for a placement inside the clip, its offset counted, nor for another command', () => {
    const inside = project({ looping: { start: 0, end: 10 }, placements: { b: placed(0, 176_400), c: placed(4 * BAR, 100, 176_300) } })
    expect(loopRefusal(inside, remove)).toBeNull()
    const past = project({ looping: { start: 0, end: 10 }, placements: { c: placed(4 * BAR, 130, 176_300) } })
    expect(loopRefusal(past, remove)).not.toBeNull()
    expect(loopRefusal(past, { type: 'clip.audio.set_loop', clip: 'C', looping: { start: 0, end: 5 } })).toBeNull()
    expect(loopRefusal(past, { type: 'clip.set_loop', clip: 'C', looping: null })).toBeNull()
    expect(loopRefusal(undefined, remove)).toBeNull()
    // A clip that has no loop already: the command changes nothing and is not refused.
    expect(loopRefusal(project({ placements: { c: placed(0, 999_999) } }), remove)).toBeNull()
  })
})
