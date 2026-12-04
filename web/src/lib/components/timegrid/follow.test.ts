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
