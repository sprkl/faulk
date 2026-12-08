import { describe, expect, it } from 'vitest'
import { DEFAULT_ROW_HEIGHT, MAX_ROW_HEIGHT, MAX_VELOCITY, MIN_ROW_HEIGHT } from './roll'
import { alphaOf, kitNameShown, MAX_CAP_SHARE, velocityCap, VELOCITY_FLOOR } from './draw'

describe('the look of a velocity (#1102)', () => {
  it('is brighter as the note is louder, from the floor to full', () => {
    expect(alphaOf(0)).toBeCloseTo(VELOCITY_FLOOR, 10)
    expect(alphaOf(MAX_VELOCITY)).toBeCloseTo(1, 10)
    for (let v = 1; v <= MAX_VELOCITY; v++) expect(alphaOf(v)).toBeGreaterThan(alphaOf(v - 1))
    // Never outside the range, whatever it is asked.
    expect(alphaOf(-5)).toBeCloseTo(VELOCITY_FLOOR, 10)
    expect(alphaOf(900)).toBeCloseTo(1, 10)
  })

  it('tells 60, 80 and 105 apart by at least 0.11 of opacity', () => {
    expect(alphaOf(80) - alphaOf(60)).toBeGreaterThanOrEqual(0.11)
    expect(alphaOf(105) - alphaOf(80)).toBeGreaterThanOrEqual(0.11)
  })

  it('tells them apart by the dimmed top as well, at every row height', () => {
    // Every height the buttons, the keys and the wheel can reach.
    for (let rows = MIN_ROW_HEIGHT; rows <= MAX_ROW_HEIGHT; rows++) {
      const caps = [60, 80, 105].map((v) => velocityCap(v, rows))
      expect(caps[0], `rows ${rows}`).toBeGreaterThan(caps[1]!)
      expect(caps[1], `rows ${rows}`).toBeGreaterThan(caps[2]!)
    }
    expect([60, 80, 105].map((v) => velocityCap(v, DEFAULT_ROW_HEIGHT))).toEqual([6, 4, 2])
  })

  it('dims nothing at the loudest and never the bottom quarter of the note', () => {
    expect(velocityCap(MAX_VELOCITY, DEFAULT_ROW_HEIGHT)).toBe(0)
    for (const rows of [MIN_ROW_HEIGHT, DEFAULT_ROW_HEIGHT, MAX_ROW_HEIGHT])
      for (const v of [-3, 0, 1, 64, 127, 500]) {
        const cap = velocityCap(v, rows)
        expect(cap).toBeGreaterThanOrEqual(0)
        expect(cap).toBeLessThanOrEqual(Math.ceil((rows - 1) * MAX_CAP_SHARE))
      }
  })
})

describe('the names of a drum kit on short rows (#1102)', () => {
  const kit = new Map([
    [36, 'Kick'],
    [38, 'Snare'],
    [39, 'Clap'],
    [42, 'Closed Hat'],
  ])

  it('names every sound while the rows are tall enough to read', () => {
    for (const rows of [11, DEFAULT_ROW_HEIGHT, MAX_ROW_HEIGHT])
      for (const pitch of kit.keys()) expect(kitNameShown(pitch, rows, kit), `${pitch} at ${rows}`).toBe(true)
  })

  it('skips a name whose row above is a sound too, on rows too short for two names, and keeps the others', () => {
    // 38 and 39 are neighbours: 39 is the upper one, drawn over 38's name if both were.
    expect(kitNameShown(39, MIN_ROW_HEIGHT, kit)).toBe(true)
    expect(kitNameShown(38, MIN_ROW_HEIGHT, kit)).toBe(false)
    for (const pitch of [36, 39, 42]) expect(kitNameShown(pitch, MIN_ROW_HEIGHT, kit), String(pitch)).toBe(true)
  })

  it('never lets two names of neighbouring rows be drawn together at any height', () => {
    for (let rows = MIN_ROW_HEIGHT; rows <= MAX_ROW_HEIGHT; rows++)
      for (const pitch of kit.keys()) if (rows < 11 && kit.has(pitch + 1)) expect(kitNameShown(pitch, rows, kit), `${pitch} at ${rows}`).toBe(false)
  })
})
