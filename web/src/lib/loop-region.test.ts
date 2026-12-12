import { describe, expect, it } from 'vitest'
import { translate } from './i18n/app'
import { PPQ } from '../views/transport/time'
import { loopFieldTexts, loopLabel, parseLoopRegion, selectionRegion } from './loop-region'

const sig = { numerator: 4, denominator: 4 }
const bar = PPQ * 4
const en = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate('en', key, vars)
const fr = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate('fr', key, vars)

describe('the loop region typed in bars (#1171)', () => {
  it('takes a bare end bar as the last bar that loops', () => {
    expect(parseLoopRegion('33', '40', sig)).toEqual({ ok: true, start: 32 * bar, end: 40 * bar })
    expect(parseLoopRegion('33', '33', sig)).toEqual({ ok: true, start: 32 * bar, end: 33 * bar })
  })
  it('takes an end with a beat as the exact position, the way "Go to" does', () => {
    expect(parseLoopRegion('33.3', '41.1', sig)).toEqual({ ok: true, start: 32 * bar + 2 * PPQ, end: 40 * bar })
    expect(parseLoopRegion('33', '40.3', sig)).toEqual({ ok: true, start: 32 * bar, end: 39 * bar + 2 * PPQ })
  })
  it('counts the bars of the signature in force', () => {
    const meter = [
      { tick: 0, signature: { numerator: 4, denominator: 4 } },
      { tick: 4 * bar, signature: { numerator: 3, denominator: 4 } },
    ]
    expect(parseLoopRegion('5', '6', meter)).toEqual({ ok: true, start: 4 * bar, end: 4 * bar + 2 * 3 * PPQ })
  })
  it('says which field is wrong, and when the end is not after the start', () => {
    expect(parseLoopRegion('x', '40', sig)).toEqual({ ok: false, reason: 'from' })
    expect(parseLoopRegion('33', '', sig)).toEqual({ ok: false, reason: 'to' })
    expect(parseLoopRegion('33', '0', sig)).toEqual({ ok: false, reason: 'to' })
    expect(parseLoopRegion('40', '33', sig)).toEqual({ ok: false, reason: 'order' })
    expect(parseLoopRegion('33.3', '33.3', sig)).toEqual({ ok: false, reason: 'order' })
  })
  it('starts the fields on the current region, else on the playhead bar and four bars', () => {
    expect(loopFieldTexts({ start: 32 * bar, end: 40 * bar }, sig, 0)).toEqual({ from: '33', to: '40' })
    expect(loopFieldTexts({ start: 32 * bar + 2 * PPQ, end: 40 * bar + PPQ }, sig, 0)).toEqual({ from: '33.3', to: '41.2' })
    expect(loopFieldTexts(null, sig, 12 * bar + 5)).toEqual({ from: '13', to: '16' })
  })
  it('reads the extent of the selected clips', () => {
    expect(selectionRegion([])).toBeNull()
    expect(
      selectionRegion([
        { start: 8 * bar, end: 12 * bar },
        { start: 4 * bar, end: 6 * bar },
      ]),
    ).toEqual({ start: 4 * bar, end: 12 * bar })
    expect(selectionRegion([{ start: 4 * bar, end: 4 * bar }])).toBeNull()
    // An end off the sixteenth grid (an audio clip) is widened outward, so that what is said is exact.
    expect(selectionRegion([{ start: 4 * bar + 5, end: 6 * bar + 1 }])).toEqual({ start: 4 * bar, end: 6 * bar + 240 })
  })
})

describe('the loop region said (#1171)', () => {
  it('names the bars on the Loop button', () => {
    const region = { start: 32 * bar, end: 40 * bar }
    expect(loopLabel(region, sig, en)).toBe('Loop, bars 33 to 40')
    expect(loopLabel(region, sig, fr)).toBe('Boucle, mesures 33 à 40')
    expect(loopLabel({ start: 32 * bar, end: 33 * bar }, sig, en)).toBe('Loop, bar 33')
    expect(loopLabel({ start: 32 * bar, end: 33 * bar }, sig, fr)).toBe('Boucle, mesure 33')
    expect(loopLabel({ start: 32 * bar + 2 * PPQ, end: 40 * bar }, sig, en)).toBe('Loop, from 33.3 to 41.1')
    expect(loopLabel({ start: 32 * bar + 2 * PPQ, end: 40 * bar }, sig, fr)).toBe('Boucle, de 33.3 à 41.1')
    expect(loopLabel(null, sig, en)).toBe('Loop')
    // A bound off the sixteenth grid is not said rounded: the bare name.
    expect(loopLabel({ start: 32 * bar + 5, end: 40 * bar }, sig, en)).toBe('Loop')
    expect(loopLabel(null, sig, fr)).toBe('Boucle')
  })
})
