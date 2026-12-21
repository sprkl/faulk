import { describe, expect, it } from 'vitest'
import type { Clip, Track } from '../../lib/generated/protocol'
import type { TrackEntry } from '../../lib/project/tracks'
import { RULER_HEIGHT } from '../../lib/components/timegrid/render'
import { BLOCK_INSET, FADE_BAND_PX, blocksOf, fadeGain, fadeTo, fadesOf, hitBlock, type Block } from './arrangement'
import { layoutOf } from './automation/layout'
import { parseFadeBeats } from './fades'
import { setFades } from '../../lib/arrangement-commands'

/** One audio track holding a 2 s clip of a 48 kHz file, placed whole from tick 0 at 120 bpm (3840 ticks) with fades. */
function audioBlock(fadeIn?: number, fadeOut?: number): Block {
  const clip = {
    name: 'Tone',
    content: { audio: { frames: 96_000, start: 0, gain_db: 0, media: { hash: 'h', sample_rate: 48_000, channels: 2, frames: 96_000 } } },
  } as unknown as Clip
  const placement = {
    clip: 'c',
    start: 0,
    span: { frames: { length: 96_000, offset: 0 } },
    ...(fadeIn === undefined ? {} : { fade_in: fadeIn }),
    ...(fadeOut === undefined ? {} : { fade_out: fadeOut }),
  }
  const entry: TrackEntry = { id: 't', index: 0, track: { clips: { c: clip }, placements: { p: placement }, color: '#ff0000' } as unknown as Track }
  return blocksOf([entry], 120)[0]!
}

describe('fades of a block (#1237)', () => {
  it('come from the placement, 0 when it has none, and none on a MIDI block', () => {
    expect(audioBlock()).toMatchObject({ length: 3840, fadeIn: 0, fadeOut: 0 })
    expect(audioBlock(960, 1920)).toMatchObject({ fadeIn: 960, fadeOut: 1920 })
    const midi = {
      id: 't',
      index: 0,
      track: {
        clips: { m: { name: '', content: { midi: { length: 3840, notes: [] } } } },
        placements: { q: { clip: 'm', start: 0, span: { ticks: { length: 3840, offset: 0 } } } },
      },
    } as unknown as TrackEntry
    expect(blocksOf([midi])[0]).toMatchObject({ fadeIn: 0, fadeOut: 0, audio: null })
  })

  it('are bounded to the block for the picture, the fade-in first', () => {
    // A tempo change may leave fades longer than the placement: they are drawn within it.
    expect(fadesOf({ length: 3840, fadeIn: 3000, fadeOut: 3000 })).toEqual({ fadeIn: 3000, fadeOut: 840 })
    expect(fadesOf({ length: 3840, fadeIn: 5000, fadeOut: 10 })).toEqual({ fadeIn: 3840, fadeOut: 0 })
    expect(fadesOf({ length: 3840, fadeIn: -5, fadeOut: 10 })).toEqual({ fadeIn: 0, fadeOut: 10 })
  })

  it('follow a dragged handle on the snap, within the block, the dragged one pushing the other', () => {
    const b = audioBlock(960, 960)
    // The fade-in's handle to tick 1000, snapped to the beat: one beat; to 1500, two.
    expect(fadeTo(b, 'in', 1000, 960)).toEqual({ fadeIn: 960, fadeOut: 960 })
    expect(fadeTo(b, 'in', 1500, 960)).toEqual({ fadeIn: 1920, fadeOut: 960 })
    // Past the fade-out's start: the fade-out gives way.
    expect(fadeTo(b, 'in', 3500, null)).toEqual({ fadeIn: 3500, fadeOut: 340 })
    // Beyond the block, or before it: clamped.
    expect(fadeTo(b, 'in', 9000, null)).toEqual({ fadeIn: 3840, fadeOut: 0 })
    expect(fadeTo(b, 'in', -100, null)).toEqual({ fadeIn: 0, fadeOut: 960 })
    // The fade-out's handle, from the end.
    expect(fadeTo(b, 'out', 1920, 960)).toEqual({ fadeIn: 960, fadeOut: 1920 })
    expect(fadeTo(b, 'out', 200, null)).toEqual({ fadeIn: 200, fadeOut: 3640 })
    expect(fadeTo(b, 'out', 5000, null)).toEqual({ fadeIn: 960, fadeOut: 0 })
  })

  it("draw the engine's equal-power curve", () => {
    expect(fadeGain(0)).toBe(0)
    expect(fadeGain(0.5)).toBeCloseTo(Math.SQRT1_2, 12)
    expect(fadeGain(1)).toBe(1)
    expect(fadeGain(-1)).toBe(0)
    expect(fadeGain(2)).toBe(1)
  })
})

describe('the fade handles (#1237)', () => {
  const layout = layoutOf([{ id: 't' }], new Set(), () => [])
  const view = { pxPerTick: 0.1, scrollTick: 0 }
  const top = RULER_HEIGHT + BLOCK_INSET
  const band = top + FADE_BAND_PX / 2
  it('are grabbed in the band at the top of an audio block, before its ends', () => {
    // 3840 ticks: x 0..384; the fade-in ends at x 96, the fade-out starts at x 192.
    const b = [audioBlock(960, 1920)]
    expect(hitBlock(b, layout, 96, band, view, 0)?.zone).toBe('fadeIn')
    expect(hitBlock(b, layout, 100, band, view, 0)?.zone).toBe('fadeIn')
    expect(hitBlock(b, layout, 190, band, view, 0)?.zone).toBe('fadeOut')
    // Away from the handles, or below the band: the body and the ends as before.
    expect(hitBlock(b, layout, 140, band, view, 0)?.zone).toBe('body')
    expect(hitBlock(b, layout, 96, top + 20, view, 0)?.zone).toBe('body')
    expect(hitBlock(b, layout, 383, top + 20, view, 0)?.zone).toBe('end')
  })

  it('sit at the corners when there is no fade, and win there in the band only', () => {
    const b = [audioBlock()]
    expect(hitBlock(b, layout, 2, band, view, 0)?.zone).toBe('fadeIn')
    expect(hitBlock(b, layout, 382, band, view, 0)?.zone).toBe('fadeOut')
    expect(hitBlock(b, layout, 2, top + 20, view, 0)?.zone).toBe('start')
    expect(hitBlock(b, layout, 382, top + 20, view, 0)?.zone).toBe('end')
  })

  it('are not on a MIDI block', () => {
    const midi = { ...audioBlock(), audio: null }
    expect(hitBlock([midi], layout, 2, band, view, 0)?.zone).toBe('start')
  })
})

describe('the fades field (#1237)', () => {
  it('reads beats, with a point or a comma, empty as none', () => {
    expect(parseFadeBeats('2', 960)).toBe(1920)
    expect(parseFadeBeats(' 0.5 ', 960)).toBe(480)
    expect(parseFadeBeats('1,25', 960)).toBe(1200)
    expect(parseFadeBeats('', 960)).toBe(0)
    expect(parseFadeBeats('0', 480)).toBe(0)
    expect(parseFadeBeats('3', 480)).toBe(1440)
  })

  it('refuses what is not a number of beats', () => {
    for (const text of ['-1', 'two', '1.2345', '123456', '1.', '.5', '1e3']) expect(parseFadeBeats(text, 960), text).toBeNull()
  })
})

describe('the command (#1237)', () => {
  it('sends the fades given, one or both', () => {
    expect(setFades('p', 960)).toEqual({ type: 'arrangement.set_fades', placement: 'p', fade_in: 960 })
    expect(setFades('p', undefined, 480)).toEqual({ type: 'arrangement.set_fades', placement: 'p', fade_out: 480 })
    expect(setFades('p', 0, 0)).toEqual({ type: 'arrangement.set_fades', placement: 'p', fade_in: 0, fade_out: 0 })
  })
})
