import { describe, expect, it } from 'vitest'
import { blocksInBox, hitBlock, laneTop, rowAt, type Block } from './arrangement'
import { ADD_ROW, CLIP_ROW_MAX, CLIP_ROW_MIN, FOLDED_ROW, LANE_ROW, layoutOf, rowIndexAt } from './automation/layout'
import { RULER_HEIGHT } from '../../lib/components/timegrid/render'
import { atDetent, draggedHeight, LARGE_ROW, presetHeight, presetOf, PRESETS, stepPreset } from './track-heights'

// #198: the height presets, the detents of the handle, and the layout of folded tracks.

const entries = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
const heights: Record<string, number> = { a: 28, c: 176 }
const mixed = (folded: string[] = [], open: string[] = ['b']) =>
  layoutOf(
    entries,
    new Set(open),
    () => ['l1', 'l2'],
    (id) => heights[id],
    44,
    new Set(folded),
  )

describe('layoutOf with folded tracks', () => {
  it('gives a folded track one low row, whatever its height, and hides its lanes and the row that adds one', () => {
    const layout = mixed(['b', 'c'])
    expect(layout.rows.map((r) => [r.kind, r.trackId, r.top, r.height])).toEqual([
      ['track', 'a', 0, 28],
      ['track', 'b', 28, FOLDED_ROW],
      ['track', 'c', 28 + FOLDED_ROW, FOLDED_ROW],
      ['track', 'd', 28 + 2 * FOLDED_ROW, 44],
    ])
    expect(layout.total).toBe(28 + 2 * FOLDED_ROW + 44)
    expect(layout.trackHeight).toEqual([28, FOLDED_ROW, FOLDED_ROW, 44])
  })
  it('gives the height and the lanes back when unfolded', () => {
    const layout = mixed()
    expect(layout.trackHeight).toEqual([28, 44, 176, 44])
    expect(layout.total).toBe(28 + 44 + 2 * LANE_ROW + ADD_ROW + 176 + 44)
  })
  it('a folded row is lower than the lowest height, so a fold is seen on a compact track', () => {
    expect(FOLDED_ROW).toBeLessThan(CLIP_ROW_MIN)
  })
  it('finds the row under a y over mixed and folded rows, at each edge', () => {
    const layout = mixed(['b'])
    for (const [i, row] of layout.rows.entries()) {
      expect(rowIndexAt(layout, row.top)).toBe(i)
      expect(rowIndexAt(layout, row.top + row.height - 0.5)).toBe(i)
    }
    expect(rowIndexAt(layout, layout.total)).toBe(-1)
  })
})

describe('pointing at clips over rows of mixed heights', () => {
  const view = { pxPerTick: 0.1, scrollTick: 0 }
  const block = (id: string, row: number): Block => ({
    id,
    row,
    track: entries[row]!.id,
    start: 100,
    end: 1100,
    length: 1000,
    offset: 0,
    clip: id,
    name: '',
    color: '#fff',
    clipLength: 1000,
    looping: null,
    notes: [],
    uses: 1,
    audio: null,
    fadeIn: 0,
    fadeOut: 0,
  })
  const blocks = entries.map((_, i) => block(`p${i}`, i))
  it('hits the clip of each row, folded or not, with a scroll', () => {
    const layout = mixed(['b'])
    for (const [i, b] of blocks.entries()) {
      for (const scroll of [0, 15]) {
        const y = laneTop(layout, i, scroll) + layout.trackHeight[i]! / 2
        if (y < RULER_HEIGHT) continue
        expect(hitBlock(blocks, layout, 60, y, view, scroll)?.block.id).toBe(b.id)
        expect(rowAt(layout, y, scroll)?.track).toBe(i)
      }
    }
  })
  it('a box takes the clips it touches and no other', () => {
    const layout = mixed(['b'])
    const mid = (i: number) => laneTop(layout, i, 0) + layout.trackHeight[i]! / 2
    expect(blocksInBox(blocks, layout, view, 0, { x0: 0, y0: mid(1), x1: 500, y1: mid(2) }).map((b) => b.id)).toEqual(['p1', 'p2'])
    expect(blocksInBox(blocks, layout, view, 0, { x0: 0, y0: mid(1), x1: 500, y1: mid(1) + 1 }).map((b) => b.id)).toEqual(['p1'])
  })
})

describe('the height presets', () => {
  it('are within the bounds and ordered', () => {
    expect(PRESETS.map(presetHeight)).toEqual([CLIP_ROW_MIN, null, LARGE_ROW])
    expect(LARGE_ROW).toBeLessThanOrEqual(CLIP_ROW_MAX)
  })
  it('say which one a track has: the default height is normal, set or not, also where it is the compact one', () => {
    expect(presetOf(null, 44)).toBe('normal')
    expect(presetOf(44, 44)).toBe('normal')
    expect(presetOf(28, 44)).toBe('compact')
    expect(presetOf(LARGE_ROW, 44)).toBe('large')
    expect(presetOf(60, 44)).toBeNull()
    expect(presetOf(null, 28)).toBe('normal')
    expect(presetOf(28, 28)).toBe('normal')
  })
  it('step up and down from any height, and stop at the ends', () => {
    expect(stepPreset(null, 44, 1)).toBe('large')
    expect(stepPreset(null, 44, -1)).toBe('compact')
    expect(stepPreset(28, 44, 1)).toBe('normal')
    expect(stepPreset(28, 44, -1)).toBeNull()
    expect(stepPreset(LARGE_ROW, 44, 1)).toBeNull()
    expect(stepPreset(176, 44, 1)).toBeNull()
    expect(stepPreset(176, 44, -1)).toBe('large')
    expect(stepPreset(60, 44, 1)).toBe('large')
    expect(stepPreset(60, 44, -1)).toBe('normal')
    // The compact density: normal and compact are the same height.
    expect(stepPreset(null, 28, -1)).toBeNull()
    expect(stepPreset(null, 28, 1)).toBe('large')
    expect(stepPreset(LARGE_ROW, 28, -1)).toBe('normal')
  })
  it('leave a row as it is for a press that barely moves, also near a preset, and within the bounds past it', () => {
    for (const from of [98, 94, 45, 28, 176]) for (const dy of [0, 1, -2]) expect(draggedHeight(from, dy, 44)).toBe(from)
    expect(draggedHeight(98, -3, 44)).toBe(LARGE_ROW)
    expect(draggedHeight(98, 10, 44)).toBe(108)
    expect(draggedHeight(44, -100, 44)).toBe(CLIP_ROW_MIN)
    expect(draggedHeight(44, 500, 44)).toBe(CLIP_ROW_MAX)
  })
  it('hold the handle within 3 px, and nowhere else', () => {
    for (const base of [44, 28]) {
      for (const stop of [28, base, LARGE_ROW]) for (const d of [-3, 0, 3]) expect(atDetent(stop + d, base)).toBe(stop)
    }
    expect(atDetent(84, 44)).toBe(84)
    expect(atDetent(48, 44)).toBe(48)
    expect(atDetent(44, 28)).toBe(44)
  })
})
