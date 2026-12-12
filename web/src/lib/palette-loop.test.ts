import { describe, expect, it } from 'vitest'
import { buildCommand, fieldHint, fieldLabel } from './command-palette'
import { COMMAND_CATALOG } from './generated/protocol'
import { translate, type MessageKey } from './i18n'
import { loopRegionFields, resolveFields, type PaletteContext } from './palette-fields'
import { HIDDEN_COMMANDS } from './palette-hidden'

const sig = { numerator: 4, denominator: 4 }
const BAR = 3840
const empty: PaletteContext = {
  selectedTrack: null,
  clip: null,
  audioClip: null,
  scenes: [],
  markers: [],
  lanes: [],
  placements: [],
  notes: [],
  devices: [],
  signature: sig,
  current: {},
}
const loop = COMMAND_CATALOG.find((c) => c.name === 'transport.set_loop')!
const en = (key: MessageKey) => translate('en', key)
const fr = (key: MessageKey) => translate('fr', key)

describe('"Loop bars" in the palette asks two bars, not ticks (#1171)', () => {
  it('is listed, and asks From and To in place of the region in ticks', () => {
    expect(HIDDEN_COMMANDS.has('transport.set_loop')).toBe(false)
    const { fields, missing } = resolveFields(loop, empty)
    expect(missing).toBeNull()
    expect(fields.filter((f) => f.shown).map((f) => f.field.name)).toEqual(['from', 'to'])
    expect(fieldLabel(en, 'transport.set_loop', fields[0]!.field)).toBe('From (bar or bar.beat)')
    expect(fieldLabel(fr, 'transport.set_loop', fields[1]!.field)).toBe('À (dernière mesure qui boucle, ou mesure.temps)')
    expect(fieldHint(en, 'transport.set_loop', fields[1]!.field)).toContain('last bar that loops')
  })

  it('starts on the current region, else on the playhead bar and four bars', () => {
    const texts = (region: { start: number; end: number } | null, tick: number) =>
      resolveFields(loop, { ...empty, current: loopRegionFields(sig, region, tick) }).fields.map((f) => f.text)
    expect(texts({ start: 32 * BAR, end: 40 * BAR }, 0)).toEqual(['33', '40'])
    expect(texts(null, 12 * BAR)).toEqual(['13', '16'])
  })

  it('builds one set_loop that turns the loop on, from bars typed like "Go to"', () => {
    expect(buildCommand(loop, { from: '33', to: '40' }, sig)).toEqual({
      ok: true,
      command: { type: 'transport.set_loop', loop_region: { start: 32 * BAR, end: 40 * BAR }, enabled: true },
    })
    expect(buildCommand(loop, { from: '33.3', to: '41.1' }, sig)).toEqual({
      ok: true,
      command: { type: 'transport.set_loop', loop_region: { start: 32 * BAR + 2 * 960, end: 40 * BAR }, enabled: true },
    })
  })

  it('says which field is empty or wrong, and refuses an end before the start', () => {
    expect(buildCommand(loop, { from: '', to: '40' }, sig)).toEqual({ ok: false, problems: { from: 'required' } })
    expect(buildCommand(loop, { from: '33', to: 'x' }, sig)).toEqual({ ok: false, problems: { to: 'invalid' } })
    expect(buildCommand(loop, { from: '40', to: '33' }, sig)).toEqual({ ok: false, problems: { to: 'invalid' } })
  })
})
