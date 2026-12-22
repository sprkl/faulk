import { describe, expect, it } from 'vitest'
import { buildCommand, fieldHint, fieldLabel } from './command-palette'
import { COMMAND_CATALOG, type CatalogEntry, type Note } from './generated/protocol'
import { messages } from './i18n/app'
import { translate, type MessageKey } from './i18n'
import { playheadFields, positionText, parseTickText, resolveFields, tickUnit, type Need, type PaletteContext } from './palette-fields'
import { HIDDEN_COMMANDS } from './palette-hidden'

const sig = { numerator: 4, denominator: 4 }
const BAR = 3840
const note = (pitch: number): Note => ({ start: 0, pitch, length: 960, velocity: 100, cents: 0, chance: 100, repeat: 1 }) as Note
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
const full: PaletteContext = {
  selectedTrack: 'T1',
  clip: 'C1',
  audioClip: {
    id: 'A1',
    name: 'loop.wav',
    track: 'T1',
    frames: 176_400,
    rate: 44_100,
    looping: { start: 22_050, end: 88_200 },
    bpm: 120,
    signature: sig,
  },
  placements: [{ id: 'P1', clip: 'C1' }],
  notes: [note(60), note(64)],
  devices: [{ id: 'D1', name: 'Oscillator' }],
  scenes: [{ id: 'S1', name: 'Scene 1' }],
  markers: [{ id: 'M1', name: 'Verse' }],
  lanes: [{ id: 'L1', name: 'Oscillator cutoff' }],
  signature: sig,
  current: { 'project.rename.name': 'My song', 'transport.set_tempo.bpm': '108' },
}
const entry = (name: string): CatalogEntry => COMMAND_CATALOG.find((c) => c.name === name)!
const visible = COMMAND_CATALOG.filter((c) => !HIDDEN_COMMANDS.has(c.name))
const NEEDS: Need[] = ['track', 'clip', 'audioClip', 'placement', 'placements', 'notes', 'device', 'scene', 'lane', 'marker', 'preset']

describe('the forms of the palette fill themselves from the selection (#926)', () => {
  it('transposes the selected notes of the open clip without an identifier or JSON shown', () => {
    const { fields, missing } = resolveFields(entry('clip.notes.transpose'), full)
    expect(missing).toBeNull()
    expect(fields.filter((f) => f.shown).map((f) => f.field.name)).toEqual(['degrees', 'semitones'])
    const built = buildCommand(entry('clip.notes.transpose'), { ...Object.fromEntries(fields.map((f) => [f.field.name, f.text])), semitones: '2' })
    expect(built).toEqual({ ok: true, command: { type: 'clip.notes.transpose', clip: 'C1', notes: [note(60), note(64)], placement: 'P1', semitones: 2 } })
  })

  it('says what to select, shows no field and no JSON, when nothing usable is selected', () => {
    for (const [name, need] of [
      ['clip.notes.transpose', 'clip'],
      ['arrangement.delete', 'placements'],
      ['arrangement.split', 'placement'],
      ['device.set_bypass', 'device'],
      ['track.rename', 'track'],
      ['scene.rename', 'scene'],
      ['automation.lane.clear', 'lane'],
      ['arrangement.marker.delete', 'marker'],
    ] as const) {
      const { missing } = resolveFields(entry(name), empty)
      expect(missing, name).toBe(need)
    }
    expect(resolveFields(entry('clip.notes.transpose'), { ...empty, clip: 'C1' }).missing).toBe('notes')
  })

  it('pastes the selected placements as they are, with their clips, not their identifiers (#1157)', () => {
    expect(resolveFields(entry('arrangement.paste'), full).missing).toBe('placements')
    const placement = { clip: 'C1', start: 0, span: { ticks: { length: 960, offset: 0 } } }
    const clip = { name: 'A', color: null, slot: null, content: { midi: { length: 960, looping: null, notes: [] } } }
    const copy = { placements: [{ track: 'T1', row: 0, placement }], clips: [{ id: 'C1', clip }] }
    const { fields, missing } = resolveFields(entry('arrangement.paste'), { ...full, copy } as PaletteContext)
    expect(missing).toBeNull()
    const texts = Object.fromEntries(fields.map((f) => [f.field.name, f.text]))
    const built = buildCommand(entry('arrangement.paste'), { ...texts, at: '3', linked: 'false' })
    expect(built.ok && built.command).toMatchObject({ type: 'arrangement.paste', placements: copy.placements, clips: copy.clips })
  })

  it('takes the placement, or the several placements, selected in the timeline', () => {
    expect(resolveFields(entry('arrangement.split'), full).fields.find((f) => f.field.name === 'placement')?.text).toBe('P1')
    const two = {
      ...full,
      placements: [
        { id: 'P1', clip: 'C1' },
        { id: 'P2', clip: 'C2' },
      ],
    }
    expect(resolveFields(entry('arrangement.split'), two).missing).toBe('placement')
    expect(resolveFields(entry('arrangement.delete'), two).fields[0]!.text).toBe('["P1","P2"]')
  })

  it('asks which device when the track has several, never guesses, and fills the only one', () => {
    const many = {
      ...full,
      devices: [
        { id: 'D1', name: 'Oscillator' },
        { id: 'D2', name: 'Echo' },
      ],
    }
    const field = resolveFields(entry('device.remove'), many).fields[0]!
    expect(field.shown).toBe(true)
    expect(field.choices).toEqual([
      { value: 'D1', label: 'Oscillator' },
      { value: 'D2', label: 'Echo' },
    ])
    expect(resolveFields(entry('device.remove'), full).fields[0]).toMatchObject({ shown: false, text: 'D1' })
  })

  it('starts a field on its current value', () => {
    expect(resolveFields(entry('project.rename'), full).fields[0]!.text).toBe('My song')
    expect(resolveFields(entry('transport.set_tempo'), full).fields[0]!.text).toBe('108')
  })

  it('asks which scene, marker or lane, never guessing even when there is only one', () => {
    for (const [name, field] of [
      ['scene.delete', 'scene'],
      ['arrangement.marker.delete', 'marker'],
      ['automation.lane.clear', 'lane'],
    ] as const) {
      const item = resolveFields(entry(name), full).fields.find((f) => f.field.name === field)!
      expect(item.shown, name).toBe(true)
      expect(item.text, name).toBe('')
      expect(item.choices?.length, name).toBe(1)
      expect(buildCommand(entry(name), { [field]: '' }).ok, name).toBe(false)
    }
  })

  it('gives notes the open clip and the other commands the selected placement clip first', () => {
    const both = { ...full, clip: 'OPEN', placements: [{ id: 'P9', clip: 'PLACED' }] }
    expect(resolveFields(entry('clip.notes.transpose'), both).fields.find((f) => f.field.name === 'clip')?.text).toBe('OPEN')
    expect(resolveFields(entry('clip.rename'), both).fields.find((f) => f.field.name === 'clip')?.text).toBe('PLACED')
  })

  it('does not guess the destination track of a clip, but fills the track of a device', () => {
    expect(resolveFields(entry('clip.move'), full).fields.find((f) => f.field.name === 'track')?.text).toBe('')
    expect(resolveFields(entry('device.insert'), full).fields.find((f) => f.field.name === 'track')?.text).toBe('T1')
  })
})

describe('the loop of an audio clip is asked in bars and beats (#1008)', () => {
  const loop = entry('clip.audio.set_loop')
  const filled = (ctx: PaletteContext) => Object.fromEntries(resolveFields(loop, ctx).fields.map((f) => [f.field.name, f.text]))
  const form = (over: object = {}) => ({ clip: { ...full.audioClip!, ...over }, typed: { start: true, end: true } })
  const build = (texts: Record<string, string>, f: Parameters<typeof buildCommand>[3] = form()) => buildCommand(loop, { ...filled(full), ...texts }, sig, f)

  it('is listed, and filled from the audio clip picked: its name, its loop, never frames nor JSON', () => {
    expect(HIDDEN_COMMANDS.has('clip.audio.set_loop')).toBe(false)
    const { fields, missing } = resolveFields(loop, full)
    expect(missing).toBeNull()
    expect(fields.find((f) => f.field.name === 'clip')).toMatchObject({ source: 'audioClip', text: 'A1', name: 'loop.wav', shown: false })
    expect(fields.filter((f) => f.shown).map((f) => [f.field.name, f.text])).toEqual([
      ['looped', 'true'],
      ['loop_start', '1.2'],
      ['loop_end', '2.1'],
    ])
  })

  it('starts on the whole clip when it has no loop', () => {
    expect(filled({ ...full, audioClip: { ...full.audioClip!, looping: null } })).toMatchObject({ looped: 'true', loop_start: '1.1', loop_end: '3.1' })
  })

  it('never takes the MIDI clip open in the roll nor the selected placement, for the three commands of an audio clip', () => {
    for (const name of ['clip.audio.set_loop', 'clip.audio.set_range', 'clip.audio.set_gain']) {
      expect(resolveFields(entry(name), { ...full, audioClip: null }).missing, name).toBe('audioClip')
      expect(resolveFields(entry(name), full).fields.find((f) => f.field.name === 'clip')?.text, name).toBe('A1')
    }
  })

  it('sends the loop typed in frames, keeping the exact frames of an untouched bound', () => {
    expect(build({ loop_end: '3.1' })).toEqual({ ok: true, command: { type: 'clip.audio.set_loop', clip: 'A1', looping: { start: 22_050, end: 176_400 } } })
    // The project moved the start off the grid while the form was open: an untouched text does not move it back.
    const moved = { ...form({ looping: { start: 23_001, end: 88_200 } }), typed: { start: false, end: true } }
    expect(build({ loop_end: '3.1' }, moved)).toMatchObject({ command: { looping: { start: 23_001, end: 176_400 } } })
    // Typed again as it is shown, it is that position: a bound off the sixteenths is put on it.
    expect(build({}, form({ looping: { start: 23_001, end: 88_200 } }))).toMatchObject({ command: { looping: { start: 22_050, end: 88_200 } } })
    expect(build({ loop_start: '', loop_end: '' })).toMatchObject({ command: { looping: { start: 0, end: 176_400 } } })
  })

  it('removes the loop only when asked: never by a field left out', () => {
    expect(build({ looped: 'false' })).toEqual({ ok: true, command: { type: 'clip.audio.set_loop', clip: 'A1', looping: null } })
    expect(build({ looped: '' })).toEqual({ ok: false, problems: { looped: 'required' } })
    expect(buildCommand(loop, { clip: 'A1' })).toEqual({ ok: false, problems: { looped: 'required' } })
    // The clip went away under the form.
    expect(build({}, { ...form(), clip: null })).toEqual({ ok: false, problems: { looped: 'invalid' } })
  })

  it('says why a bound is refused, under its field', () => {
    expect(build({ loop_end: '9' })).toEqual({ ok: false, problems: { loop_end: { key: 'audio.loopPast', vars: { end: '3.1' } } } })
    expect(build({ loop_start: 'soon' })).toEqual({ ok: false, problems: { loop_start: { key: 'audio.loopUnread', vars: {} } } })
    expect(build({ loop_start: '2.1' })).toEqual({ ok: false, problems: { loop_end: { key: 'audio.loopEmpty', vars: {} } } })
  })
})

describe('positions and lengths are typed in bars and beats (#926)', () => {
  it('reads positions like "Go to", lengths in bars and steps in beats', () => {
    expect(parseTickText('position', '33', sig, false)).toBe(32 * BAR)
    expect(parseTickText('position', '33.2', sig, false)).toBe(32 * BAR + 960)
    expect(parseTickText('position', '33.2.3', sig, false)).toBe(32 * BAR + 960 + 480)
    expect(parseTickText('position', '0', sig, false)).toBeNull()
    expect(parseTickText('position', 'soon', sig, false)).toBeNull()
    expect(parseTickText('bars', '2', sig, false)).toBe(2 * BAR)
    expect(parseTickText('bars', '0,5', sig, false)).toBe(BAR / 2)
    expect(parseTickText('bars', '-1', sig, true)).toBe(-BAR)
    expect(parseTickText('bars', '-1', sig, false)).toBeNull()
    expect(parseTickText('beats', '0.25', sig, false)).toBe(240)
    expect(positionText(32 * BAR + 960, sig)).toBe('33.2')
    expect(positionText(32 * BAR, sig)).toBe('33.1')
  })

  it('builds a command from such texts, for every tick field of the commands listed', () => {
    const seek = buildCommand(entry('transport.seek'), { tick: '33.2' }, sig)
    expect(seek).toEqual({ ok: true, command: { type: 'transport.seek', tick: 32 * BAR + 960 } })
    expect(buildCommand(entry('transport.seek'), { tick: 'soon' }, sig)).toEqual({ ok: false, problems: { tick: 'invalid' } })
    const waltz = { numerator: 3, denominator: 4 }
    expect(buildCommand(entry('transport.seek'), { tick: '2' }, waltz)).toEqual({ ok: true, command: { type: 'transport.seek', tick: 2880 } })
    const ticks = visible.flatMap((c) => c.fields.filter((f) => f.ref === 'Tick').map((f) => `${c.name}.${f.name}`))
    expect(ticks.length).toBeGreaterThan(10)
    for (const c of visible)
      for (const f of c.fields.filter((x) => x.ref === 'Tick')) expect(tickUnit(f), `${c.name}.${f.name}: decide its unit in palette-fields.ts`).not.toBeNull()
    // The units, pinned by field name: a position is typed like Go to, a length in bars, a step in beats.
    const units = new Map<string, string>()
    for (const c of visible) for (const f of c.fields.filter((x) => x.ref === 'Tick')) units.set(f.name, tickUnit(f)!)
    expect(Object.fromEntries([...units].sort())).toEqual({
      at: 'position',
      by: 'bars',
      fade_in: 'beats',
      fade_out: 'beats',
      from: 'position',
      grid: 'beats',
      length: 'bars',
      offset: 'bars',
      start: 'position',
      tick: 'position',
      to: 'position',
      until: 'position',
    })
  })

  it('lists no optional clip, which would run on its default instead of saying what to select', () => {
    for (const c of visible) for (const f of c.fields) if (f.ref === 'ClipId') expect(f.required, `${c.name}.${f.name}`).toBe(true)
  })
})

describe('what a musician is asked, for every command listed (#926)', () => {
  for (const lang of ['en', 'fr'] as const) {
    it(`labels every shown field in ${lang} and shows no identifier or JSON field, with or without a selection`, () => {
      const t = (key: MessageKey) => translate(lang, key)
      for (const c of visible)
        for (const ctx of [empty, full]) {
          for (const item of resolveFields(c, ctx).fields.filter((f) => f.shown)) {
            const f = item.field
            expect(f.kind, `${c.name}.${f.name}`).not.toBe('json')
            // No identifier or internal value is typed: such a field is a choice among named things.
            if (!item.choices) expect(f.ref ?? '', `${c.name}.${f.name}`).not.toMatch(/(Id|Hash|OrderKey|Ref)$/)
            const label = fieldLabel(t, c.name, f)
            expect(
              `palette.field.${c.name}.${f.name}` in messages[lang] || `palette.field.${f.name}` in messages[lang],
              `${lang} label of ${c.name}.${f.name}`,
            ).toBe(true)
            expect(label, c.name).not.toContain('_')
          }
        }
    })

    it(`has a sentence in ${lang} for everything a command can need selected`, () => {
      for (const need of NEEDS) expect(`palette.needs.${need}` in messages[lang], need).toBe(true)
      for (const source of ['track', 'clip', 'audioClip', 'placement', 'placements', 'notes', 'device'])
        expect(`palette.uses.${source}` in messages[lang], source).toBe(true)
    })
  }

  it('lists no command with a required structured field the selection cannot fill', () => {
    for (const c of visible)
      for (const f of c.fields.filter((x) => x.kind === 'json' && x.required)) expect(['notes', 'placements'], `${c.name}.${f.name}`).toContain(f.name)
  })

  it('names the need of every identifier of a command listed', () => {
    for (const c of visible) {
      const { fields } = resolveFields(c, empty)
      for (const f of fields.filter((x) => x.missing)) expect(NEEDS, `${c.name}.${f.field.name}`).toContain(f.missing)
    }
  })
})

describe('"Insert time" counts its length in the bars it lengthens (#962)', () => {
  const song = [
    { tick: 0, signature: sig },
    { tick: 2 * BAR, signature: { numerator: 6, denominator: 8 } },
  ]
  const length = (at: string, text: string) => {
    const built = buildCommand(entry('arrangement.insert_time'), { at, length: text }, song)
    return built.ok && built.command.type === 'arrangement.insert_time' ? [built.command.at, built.command.length] : built
  }
  it('in the signature just before the position', () => {
    expect(length('1', '2')).toEqual([0, 2 * BAR])
    // At the change: the 4/4 section grows, the change moves after it.
    expect(length('3', '1')).toEqual([2 * BAR, BAR])
    expect(length('4', '1')).toEqual([2 * BAR + 2880, 2880])
    expect(length('4', '0,5')).toEqual([2 * BAR + 2880, 1440])
  })
  it('an empty or wrong position is still the problem', () => {
    expect(length('', '1')).toEqual({ ok: false, problems: { at: 'required' } })
    expect(length('soon', '1')).toEqual({ ok: false, problems: { at: 'invalid' } })
  })
})

describe('"Insert time" and "Delete time" start at the bar of the playhead (#978)', () => {
  const song = [
    { tick: 0, signature: sig },
    { tick: 2 * BAR, signature: { numerator: 6, denominator: 8 } },
  ]
  const start = (tick: number) => {
    const current = playheadFields(song, tick)
    const ctx = { ...empty, signature: song, current }
    const text = (name: string) => resolveFields(entry(name), ctx).fields.find((f) => ['at', 'from'].includes(f.field.name))?.text
    return [text('arrangement.insert_time'), text('arrangement.delete_time')]
  }
  it('fills the position and the start with the bar that holds the playhead', () => {
    expect(start(0)).toEqual(['1', '1'])
    expect(start(40 * BAR)).toEqual(['53', '53'])
    // Mid-bar: the bar it is in, counted with the signature in force there.
    expect(start(2 * BAR + 2880 + 100)).toEqual(['4', '4'])
    expect(start(-5)).toEqual(['1', '1'])
  })
  it('builds the command from the filled text as typed', () => {
    const [at] = start(2 * BAR + 2880 + 100)
    expect(buildCommand(entry('arrangement.insert_time'), { at: at!, length: '1' }, song)).toEqual({
      ok: true,
      command: { type: 'arrangement.insert_time', at: 2 * BAR + 2880, length: 2880 },
    })
  })
})

describe('the end of "Delete time" says it is kept (#978)', () => {
  const to = entry('arrangement.delete_time').fields.find((f) => f.name === 'to')!
  const en = (key: MessageKey) => translate('en', key)
  const fr = (key: MessageKey) => translate('fr', key)
  it('labels the field as not removed and explains it with an example, in both languages', () => {
    expect(fieldLabel(en, 'arrangement.delete_time', to)).toBe('Until (bar.beat, not removed)')
    expect(fieldLabel(fr, 'arrangement.delete_time', to)).toBe('Jusqu’à (mesure.temps, non supprimée)')
    expect(fieldHint(en, 'arrangement.delete_time', to)).toBe('The position typed here is kept: with a start of 41, 45 removes bars 41 to 44.')
    expect(fieldHint(fr, 'arrangement.delete_time', to)).toBe('La position tapée ici est conservée : si tu pars de 41, 45 supprime les mesures 41 à 44.')
  })
  it('has no hint for any other field, and leaves the other commands’ labels alone', () => {
    const from = entry('arrangement.delete_time').fields.find((f) => f.name === 'from')!
    expect(fieldHint(en, 'arrangement.delete_time', from)).toBeNull()
    expect(fieldHint(en, 'arrangement.insert_time', to)).toBeNull()
    expect(fieldLabel(en, 'transport.seek', { ...to, name: 'to' })).toBe('To (bar.beat)')
  })
})
