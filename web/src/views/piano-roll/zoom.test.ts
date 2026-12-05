import { describe, expect, it } from 'vitest'
import { clampView } from '../../lib/components/timegrid/grid'
import type { Note } from '../../lib/generated/protocol'
import { PPQ } from '../transport/time'
import { DEFAULT_ROW_HEIGHT, MAX_PITCH, MAX_ROW_HEIGHT, MIN_ROW_HEIGHT, clampScrollY, pitchAt } from './roll'
import { fitRows, fitTime, parseRowHeight, soundsKey, stepRowHeight, wholeClip, zoomRowsAt } from './zoom'

const note = (start: number, pitch: number, length = PPQ): Note => ({ start, pitch, length, velocity: 100 })
const TOP = 28

describe('the row height (#1102)', () => {
  it('steps up and down by a quarter, always by at least one pixel, between the two bounds', () => {
    expect(stepRowHeight(16, 1)).toBe(20)
    expect(stepRowHeight(16, -1)).toBe(13)
    expect(stepRowHeight(MIN_ROW_HEIGHT, -1)).toBe(MIN_ROW_HEIGHT)
    expect(stepRowHeight(MAX_ROW_HEIGHT, 1)).toBe(MAX_ROW_HEIGHT)
    expect(stepRowHeight(9, -1)).toBe(8)
    expect(stepRowHeight(31, 1)).toBe(32)
    let h = DEFAULT_ROW_HEIGHT
    for (let i = 0; i < 20; i++) {
      const next = stepRowHeight(h, 1)
      if (next === h) break
      expect(next).toBeGreaterThan(h)
      h = next
    }
    expect(h).toBe(MAX_ROW_HEIGHT)
    for (let i = 0; i < 20; i++) {
      const next = stepRowHeight(h, -1)
      if (next === h) break
      expect(next).toBeLessThan(h)
      h = next
    }
    expect(h).toBe(MIN_ROW_HEIGHT)
  })

  it('reads a remembered height: a whole number between the bounds, else the default', () => {
    expect(parseRowHeight(20)).toBe(20)
    expect(parseRowHeight(20.4)).toBe(20)
    expect(parseRowHeight(2)).toBe(MIN_ROW_HEIGHT)
    expect(parseRowHeight(900)).toBe(MAX_ROW_HEIGHT)
    for (const bad of [undefined, null, '16', Number.NaN, Infinity, {}]) expect(parseRowHeight(bad), JSON.stringify(bad)).toBe(DEFAULT_ROW_HEIGHT)
  })

  it('keeps the row under the anchor where it is when the height changes', () => {
    const before = { rowHeight: 16, scrollY: 1000, top: TOP }
    const anchorY = 200
    const pitch = pitchAt(anchorY, before)
    const after = zoomRowsAt(before, 24, anchorY, 400)
    expect(after.rowHeight).toBe(24)
    expect(pitchAt(anchorY, { ...before, ...after })).toBe(pitch)
  })

  it('keeps the scroll inside the keyboard at the new height and the height inside the bounds', () => {
    const out = zoomRowsAt({ rowHeight: 16, scrollY: 100000, top: TOP }, 8, 100, 300)
    expect(out.scrollY).toBe(clampScrollY(out.scrollY, 300, { rowHeight: 8, top: TOP }))
    expect(zoomRowsAt({ rowHeight: 16, scrollY: 0, top: TOP }, 500, 100, 300).rowHeight).toBe(MAX_ROW_HEIGHT)
    expect(zoomRowsAt({ rowHeight: 16, scrollY: 0, top: TOP }, 0, 100, 300).rowHeight).toBe(MIN_ROW_HEIGHT)
  })
})

describe('"Fit to notes" (#1102)', () => {
  const height = 300
  const room = height - TOP

  it('frames the pitches of the notes: tall rows for a narrow range, every note in sight', () => {
    const notes = [note(0, 60), note(0, 64), note(0, 67)]
    const fit = fitRows(notes, [], height, TOP)!
    expect(fit.rowHeight).toBeGreaterThan(DEFAULT_ROW_HEIGHT)
    expect(fit.rowHeight).toBeLessThanOrEqual(MAX_ROW_HEIGHT)
    for (const n of notes) {
      const y = TOP + (MAX_PITCH - n.pitch) * fit.rowHeight - fit.scrollY
      expect(y, `pitch ${n.pitch}`).toBeGreaterThanOrEqual(TOP)
      expect(y + fit.rowHeight).toBeLessThanOrEqual(height)
    }
  })

  it('makes the rows small enough for a wide range, down to the bound', () => {
    const wide = fitRows([note(0, 40), note(0, 70)], [], height, TOP)!
    expect(wide.rowHeight).toBeLessThan(DEFAULT_ROW_HEIGHT)
    expect(wide.rowHeight * 31).toBeLessThanOrEqual(room)
    const huge = fitRows([note(0, 0), note(0, 127)], [], height, TOP)!
    expect(huge.rowHeight).toBe(MIN_ROW_HEIGHT)
    expect(huge.scrollY).toBe(clampScrollY(huge.scrollY, height, { rowHeight: MIN_ROW_HEIGHT, top: TOP }))
  })

  it('takes the sounds of a drum kit into the frame, alone when the clip is empty, and null with nothing to frame', () => {
    expect(fitRows([], [36, 38, 42], height, TOP)).not.toBeNull()
    expect(fitRows([], [], height, TOP)).toBeNull()
    const both = fitRows([note(0, 40)], [36, 49], height, TOP)!
    expect(both.rowHeight * 14).toBeLessThanOrEqual(room)
  })

  it('never fails on a stage with no height', () => {
    const fit = fitRows([note(0, 60)], [], 0, TOP)!
    expect(fit.rowHeight).toBe(MIN_ROW_HEIGHT)
    expect(Number.isFinite(fit.scrollY)).toBe(true)
  })

  it('frames the time of the notes with a little room, inside the grid', () => {
    const notes = [note(PPQ * 4, 60), note(PPQ * 8, 62, PPQ * 2)]
    const total = PPQ * 4 * 16
    const view = fitTime(notes, 800, total)!
    expect(view.scrollTick).toBeLessThan(PPQ * 4)
    expect(view.scrollTick + 800 / view.pxPerTick).toBeGreaterThan(PPQ * 10)
    expect((PPQ * 6 * view.pxPerTick) / 800).toBeGreaterThan(0.8)
    expect(view).toEqual(clampView(view, 800, total))
    expect(fitTime([], 800, total)).toBeNull()
  })

  it('does not start before the first tick when the first note is at the start', () => {
    expect(fitTime([note(0, 60)], 800, PPQ * 16)!.scrollTick).toBe(0)
  })
})

describe('"Whole clip" (#1102)', () => {
  it('shows the clip from its start to its end', () => {
    const view = wholeClip(PPQ * 16, 800, PPQ * 4 * 200)
    expect(view.scrollTick).toBe(0)
    expect(view.pxPerTick * PPQ * 16).toBeCloseTo(800, 5)
  })
  it('stays inside the grid bounds for a clip longer than the grid', () => {
    const total = PPQ * 4 * 200
    const view = wholeClip(total * 3, 800, total)
    expect(view).toEqual(clampView(view, 800, total))
  })
})

describe('the instrument change (#310)', () => {
  it('has one key for a set of sounds, whatever the order, and none without a kit', () => {
    expect(soundsKey(null)).toBe('')
    const kick = new Map([[36, 'Kick']])
    expect(
      soundsKey(
        new Map([
          [38, 'Snare'],
          [36, 'Kick'],
        ]),
      ),
    ).toBe(
      soundsKey(
        new Map([
          [36, 'Kick'],
          [38, 'Snare'],
        ]),
      ),
    )
    expect(soundsKey(kick)).not.toBe(
      soundsKey(
        new Map([
          [36, 'Kick'],
          [38, 'Snare'],
        ]),
      ),
    )
    expect(soundsKey(kick)).toBe(soundsKey(new Map([[36, 'Bass drum']])))
  })
})
