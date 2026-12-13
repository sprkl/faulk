import { describe, expect, it } from 'vitest'
import { translate, type MessageKey } from '../i18n'
import { readingsText } from './readings-text'
import type { LevelReading } from './level-readings.svelte'

const base = { limiterDb: 0, muted: [], soloed: [], without: [], rmsDelta: null, reference: null }
const full: LevelReading = { ...base, id: 1, fromBar: 2, toBar: 3, peakDb: -3, rmsDb: -14.04 }
const without: LevelReading = {
  ...base,
  id: 2,
  fromBar: 2,
  toBar: 3,
  peakDb: -5,
  rmsDb: -17,
  without: ['Lead'],
  rmsDelta: -2.96,
  reference: { fromBar: 2, toBar: 3, muted: [], soloed: [], without: [] },
}
const t = (lang: 'en' | 'fr') => (key: MessageKey, vars?: Record<string, string | number>) => translate(lang, key, vars)

describe('readingsText (#1186)', () => {
  it('writes one line per reading, with the range, the tracks, the levels, the gap and what it is compared with', () => {
    expect(readingsText([without, full], t('en')).split('\n')).toEqual([
      'Bars 2–3 · Without: Lead · peak −5.0 dBFS · RMS −17.0 dBFS · Δ RMS −3.0 dB vs All tracks, Bars 2–3',
      'Bars 2–3 · All tracks · peak −3.0 dBFS · RMS −14.0 dBFS',
    ])
  })
  it('is in French too, and says silence as −∞', () => {
    expect(readingsText([{ ...full, peakDb: null, rmsDb: null }], t('fr'))).toBe('Mesures 2–3 · Toutes les pistes · crête −∞ dBFS · RMS −∞ dBFS')
  })
  it('is empty with no reading', () => {
    expect(readingsText([], t('en'))).toBe('')
  })
})
