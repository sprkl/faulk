import { describe, expect, it } from 'vitest'
import type { Device, Track } from './generated/protocol'
import { sortedTracks } from './project/tracks'
import { GESTURE_TTL_MS, UiStore } from './stores/ui.svelte'
import { listenings } from './why-silent'
import { messages } from './i18n/app'

const mixer = { mute: false, pan: 0, gain_db: 0 }
const device = (kind: string, order: string, sidechain: string | null = null, role: Device['role'] = 'effect'): Device =>
  ({ enabled: true, order, params: {}, role, sidechain, source: { builtin: { id: kind, version: 1 } } }) as unknown as Device
function track(order: string, over: Partial<Track> = {}): Track {
  return { automation: {}, clips: {}, devices: {}, kind: 'midi', mixer, name: '', order, output: 'master', placements: {}, ...over }
}
const t = (_key: 'tracks.defaultName', vars: { n: number }) => `Track ${vars.n}`
const entryOf = (project: { tracks: Record<string, Track> }, id: string) => sortedTracks(project).find((e) => e.id === id)!

describe('the devices that listen to another track (#1104)', () => {
  const project = {
    tracks: {
      drums: track('a', { name: 'Drums' }),
      pad: track('b', {
        name: 'Pad',
        devices: {
          synth: device('faulk.osc_synth', 'a', null, 'instrument'),
          comp: device('faulk.compressor', 'b', 'drums'),
          gate: device('faulk.sluice', 'c', 'blank'),
          own: device('faulk.compressor', 'd', null),
        },
      }),
      blank: track('c'),
    },
  }

  it('lists them in chain order with the device name and the shown name of the source', () => {
    expect(listenings(project, entryOf(project, 'pad'), t)).toEqual([
      { device: 'comp', deviceName: 'Compressor', source: 'drums', sourceLabel: 'Drums' },
      { device: 'gate', deviceName: 'Sluice', source: 'blank', sourceLabel: 'Track 3' },
    ])
  })

  it('lists none for a track whose devices listen to nothing, or that has none', () => {
    expect(listenings(project, entryOf(project, 'drums'), t)).toEqual([])
    const own = { tracks: { a: track('a', { devices: { c: device('faulk.compressor', 'a') } }) } }
    expect(listenings(own, entryOf(own, 'a'), t)).toEqual([])
  })

  it('leaves out a source that is gone and the track itself', () => {
    const odd = {
      tracks: {
        a: track('a', { name: 'A', devices: { gone: device('faulk.compressor', 'a', 'deleted'), self: device('faulk.sluice', 'b', 'a') } }),
      },
    }
    expect(listenings(odd, entryOf(odd, 'a'), t)).toEqual([])
  })

  it('leaves out a bypassed device: it moves nothing', () => {
    const off = { tracks: { a: track('a', { devices: { c: { ...device('faulk.compressor', 'a', 'b'), enabled: false } } }), b: track('b') } }
    expect(listenings(off, entryOf(off, 'a'), t)).toEqual([])
  })

  it('adds the position when two tracks are shown alike', () => {
    const twins = {
      tracks: {
        k1: track('a', { name: 'Kick' }),
        k2: track('b', { name: 'Kick' }),
        pad: track('c', { name: 'Pad', devices: { c: device('faulk.compressor', 'a', 'k2') } }),
      },
    }
    expect(listenings(twins, entryOf(twins, 'pad'), t)[0]!.sourceLabel).toBe('Kick (2)')
  })

  it('names a device the page cannot name by null', () => {
    const odd = { tracks: { a: track('a', { devices: { m: device('mod.unknown', 'a', 'b') } }), b: track('b') } }
    expect(listenings(odd, entryOf(odd, 'a'), t)[0]!.deviceName).toBeNull()
  })
})

describe('the request to show a device (#1104)', () => {
  const store = () => new UiStore('arrangement', 'devices')

  it('is taken once, by the card it names', () => {
    const ui = store()
    ui.requestDevice('d1')
    expect(ui.takeDeviceRequest('d2')).toBe(false)
    expect(ui.takeDeviceRequest('d1')).toBe(true)
    expect(ui.takeDeviceRequest('d1')).toBe(false)
  })

  it('is replaced by a second request before the first is taken', () => {
    const ui = store()
    ui.requestDevice('d1')
    ui.requestDevice('d2')
    expect(ui.takeDeviceRequest('d1')).toBe(false)
    expect(ui.takeDeviceRequest('d2')).toBe(true)
  })

  it('is dropped when no card took it in time, so a card that mounts later keeps the focus where it is', () => {
    const ui = store()
    ui.requestDevice('gone')
    const later = Date.now() + GESTURE_TTL_MS + 1
    expect(ui.takeDeviceRequest('gone', later)).toBe(false)
    expect(ui.deviceRequest).toBeNull()
    expect(ui.takeDeviceRequest('gone')).toBe(false)
  })
})

describe('the words of the chips', () => {
  it('exist in both languages, with the device name left to the descriptor', () => {
    for (const lang of ['en', 'fr'] as const) {
      const m = messages[lang]
      for (const key of ['why.chips', 'why.grid', 'why.gridHint', 'why.listens', 'why.listensHint', 'why.listensUnnamed', 'why.level'] as const) {
        expect(m[key], `${lang} ${key}`).toBeTruthy()
      }
    }
    expect(messages.en['why.listens']).toBe('Listens to {source}')
    expect(messages.fr['why.listens']).toBe('Écoute {source}')
    expect(messages.fr['why.grid']).toBe('Joue depuis la grille')
    // The device's name is a variable, never a word of the catalogue.
    expect(messages.fr['why.listensHint']).toContain('{device}')
  })
})
