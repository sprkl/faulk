import { describe, expect, it } from 'vitest'
import { PAGE_LEAD, isScrollKey, isScrollWheel, pageTo, sideOf } from './follow'

const view = { pxPerTick: 0.1, scrollTick: 1000 }
// 500 px at 0.1 px per tick: ticks 1000 to 6000.
const W = 500
const TOTAL = 40000

describe('pageTo', () => {
  it('leaves the view alone while the position is in the window or there is none', () => {
    expect(pageTo(view, 1000, W, TOTAL)).toBeNull()
    expect(pageTo(view, 6000, W, TOTAL)).toBeNull()
    expect(pageTo(view, null, W, TOTAL)).toBeNull()
    expect(pageTo(view, 9000, 0, TOTAL)).toBeNull()
    expect(pageTo(view, Number.NaN, W, TOTAL)).toBeNull()
  })

  it('turns the page: the position lands near the left edge, the zoom is kept', () => {
    const next = pageTo(view, 9000, W, TOTAL)!
    expect(next.pxPerTick).toBe(0.1)
    expect(next.scrollTick).toBeCloseTo(9000 - 5000 * PAGE_LEAD)
  })

  it('turns back to a position before the window, and stays inside the timeline', () => {
    expect(pageTo(view, 400, W, TOTAL)!.scrollTick).toBeCloseTo(150)
    expect(pageTo(view, 100, W, TOTAL)!.scrollTick).toBe(0)
    expect(pageTo(view, 39990, W, TOTAL)!.scrollTick).toBe(TOTAL - 5000)
  })
})

describe('pageTo with a loop', () => {
  // Window 1000 to 6000 (5000 ticks wide).
  it('lands on the start of a loop that fits the window, with the head in it', () => {
    const loop = { start: 7000, end: 10000 }
    const next = pageTo(view, 9000, W, TOTAL, loop)!
    expect(next.scrollTick).toBeCloseTo(7000 - 5000 * PAGE_LEAD)
    // The whole loop is then in sight: the head's wrap to the start turns nothing back.
    expect(pageTo(next, 7000, W, TOTAL, loop)).toBeNull()
    expect(pageTo(next, 9999, W, TOTAL, loop)).toBeNull()
  })

  it('follows the head when the loop is wider than the window, or when the head is outside the loop', () => {
    expect(pageTo(view, 9000, W, TOTAL, { start: 7000, end: 14000 })!.scrollTick).toBeCloseTo(9000 - 5000 * PAGE_LEAD)
    expect(pageTo(view, 9000, W, TOTAL, { start: 12000, end: 14000 })!.scrollTick).toBeCloseTo(9000 - 5000 * PAGE_LEAD)
    expect(pageTo(view, 9000, W, TOTAL, { start: 3, end: 3 })!.scrollTick).toBeCloseTo(9000 - 5000 * PAGE_LEAD)
  })

  it('leaves the view alone while the head is in the window, loop or not', () => {
    expect(pageTo(view, 3000, W, TOTAL, { start: 7000, end: 10000 })).toBeNull()
  })
})

describe('sideOf', () => {
  it('says which edge the position is past', () => {
    expect(sideOf(view, 999, W)).toBe('before')
    expect(sideOf(view, 6001, W)).toBe('after')
    expect(sideOf(view, 3000, W)).toBeNull()
    expect(sideOf(view, null, W)).toBeNull()
    expect(sideOf(view, 3000, 0)).toBeNull()
  })
})

describe('hand scroll', () => {
  const none = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false }
  it('is the bare arrows and Home, and a Shift or horizontal wheel', () => {
    expect(isScrollKey({ ...none, key: 'ArrowLeft' })).toBe(true)
    expect(isScrollKey({ ...none, key: 'Home' })).toBe(true)
    expect(isScrollKey({ ...none, key: 'ArrowUp' })).toBe(false)
    expect(isScrollKey({ ...none, ctrlKey: true, key: 'ArrowLeft' })).toBe(false)
    expect(isScrollWheel({ ...none, deltaX: 0, deltaY: 40 })).toBe(false)
    expect(isScrollWheel({ ...none, deltaX: 40, deltaY: 3 })).toBe(true)
    expect(isScrollWheel({ ...none, shiftKey: true, deltaX: 0, deltaY: 40 })).toBe(true)
    expect(isScrollWheel({ ...none, ctrlKey: true, shiftKey: true, deltaX: 0, deltaY: 40 })).toBe(false)
  })
})
