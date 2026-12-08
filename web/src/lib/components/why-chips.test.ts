import { render } from 'svelte/server'
import { describe, expect, it } from 'vitest'
import type { Device, Track } from '../generated/protocol'
import { sortedTracks } from '../project/tracks'
import { createStores, storesContext } from '../stores'
import SourceMeter from './SourceMeter.svelte'
import WhyChips from './WhyChips.svelte'

const mixer = { mute: false, pan: 0, gain_db: 0 }
const effect = (kind: string, order: string, sidechain: string | null): Device =>
  ({ enabled: true, order, params: {}, role: 'effect', sidechain, source: { builtin: { id: kind, version: 1 } } }) as unknown as Device
const track = (order: string, over: Partial<Track> = {}): Track => ({
  automation: {},
  clips: {},
  devices: {},
  kind: 'midi',
  mixer,
  name: '',
  order,
  output: 'master',
  placements: {},
  ...over,
})
const tracks = {
  drums: track('a', { name: 'Drums' }),
  pad: track('b', { name: 'Pad', devices: { comp: effect('faulk.compressor', 'a', 'drums'), gate: effect('faulk.sluice', 'b', 'drums') } }),
}

function chips(lang: 'en' | 'fr', id: string, held: boolean) {
  const stores = createStores('arrangement', 'devices')
  stores.ui.setLang(lang)
  stores.project.view = { project: { tracks } } as never
  const entry = sortedTracks({ tracks }).find((e) => e.id === id)!
  return render(WhyChips, { props: { entry, held }, context: storesContext(stores) }).body
}

describe('the chips of a track (#1104)', () => {
  it('say what listens to which track, in English, the device named as its descriptor names it', () => {
    const body = chips('en', 'pad', false)
    expect(body).toContain('data-testid="why-chips"')
    expect(body.match(/data-testid="why-listens"/g)).toHaveLength(2)
    expect(body).toContain('>Listens to Drums<')
    expect(body).toContain('Compressor on Pad listens to Drums')
    expect(body).toContain('Sluice on Pad listens to Drums')
    expect(body).toContain('data-device="comp"')
    expect(body).not.toContain('why-grid')
  })

  it('say it in French, the device names left in English', () => {
    const body = chips('fr', 'pad', false)
    expect(body).toContain('>Écoute Drums<')
    expect(body).toContain('Compressor sur Pad écoute Drums')
    expect(body).toContain('Sluice sur Pad écoute Drums')
  })

  it('say that the grid holds a track, with or without a listening device', () => {
    const body = chips('en', 'drums', true)
    expect(body).toContain('data-testid="why-grid"')
    expect(body).toContain('>Plays from the grid<')
    expect(body).not.toContain('why-listens')
    expect(chips('fr', 'drums', true)).toContain('>Joue depuis la grille<')
    const both = chips('en', 'pad', true)
    expect(both).toContain('why-grid')
    expect(both).toContain('why-listens')
  })

  it('draw nothing for a track with nothing to say', () => {
    expect(chips('en', 'drums', false).trim()).not.toContain('why-chips')
  })
})

describe('the source meter of Sluice (#1104)', () => {
  const meter = (levelDb: number | null, lang: 'en' | 'fr' = 'en', peakDb: number | null = null) => {
    const stores = createStores('arrangement', 'devices')
    stores.ui.setLang(lang)
    const t = stores.ui.t
    return render(SourceMeter, {
      props: {
        levelDb,
        peakDb,
        openDb: -30,
        closeDb: -36,
        label: t('why.level'),
        hint: t('why.levelHint'),
        openLabel: t('why.thresholdOpen', { value: '−30.0' }),
        closeLabel: t('why.thresholdClose', { value: '−36.0' }),
        noneLabel: t('why.levelNone'),
        peakLabel: peakDb === null ? '' : t('why.peak', { value: peakDb.toFixed(1).replace('-', '−') }),
      },
      context: storesContext(stores),
    }).body
  }

  it('shows the level, and both thresholds on the same scale', () => {
    const body = meter(-23.4)
    expect(body).toContain('−23.4 dB')
    expect(body).toContain('aria-valuenow="-23"')
    // -30 dB of an -80..0 scale is 62.5 %, -36 dB is 55 %.
    expect(body).toContain('--at: 0.625')
    expect(body).toContain('--at: 0.55')
    expect(body).toContain('data-testid="source-mark-open"')
    expect(body).toContain('data-testid="source-mark-close"')
    expect(body).toContain('Opens at −30.0 dB')
    expect(body).toContain('Closes under −36.0 dB')
    expect(body).toContain('Detection level')
  })

  it('is in French, and says so when the engine reports no level', () => {
    const body = meter(null, 'fr')
    expect(body).toContain('Niveau de détection')
    expect(body).toContain('S’ouvre à −30.0 dB')
    expect(body).toContain('Pas de niveau')
    expect(body).not.toContain('aria-valuenow')
  })

  it('says a level under the scale as such', () => {
    expect(meter(-100)).toContain('&lt;−100.0 dB')
  })

  // #1153: the bar and the number are the level the gate compares now; the recent peak is only a mark, said in the accessible text.
  it('marks the recent peak apart from the level, which the number says', () => {
    const body = meter(-40, 'en', -14)
    expect(body).toContain('−40.0 dB')
    expect(body).not.toContain('−14.0 dB<')
    expect(body).toContain('data-testid="source-peak"')
    // -14 dB of an -80..0 scale is 82.5 %.
    expect(body).toContain('--at: 0.825')
    expect(body).toContain('Recent peak −14.0 dB')
    expect(meter(-40, 'fr', -14)).toContain('Crête récente −14.0 dB')
    expect(meter(-40)).not.toContain('source-peak')
  })
})
