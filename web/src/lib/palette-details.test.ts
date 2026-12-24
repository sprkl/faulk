import { describe, expect, it } from 'vitest'
import { buildCommand, labelOf, listFor, paletteEntries, searchCommands } from './command-palette'
import { COMMAND_CATALOG, type CatalogEntry } from './generated/protocol'
import { translate, type MessageKey } from './i18n'
import { messages } from './i18n/app'
import { resolveFields, type PaletteContext } from './palette-fields'
import { HIDDEN_COMMANDS, PALETTE_INTERNAL } from './palette-hidden'

// #1249: the apostrophe of the keyboard in the search, the range a refused tempo says, the words of a level's help, the
// kind a new track starts on, and the commands without a musician's title.

const LANGS = ['en', 'fr'] as const
const entry = (name: string): CatalogEntry => {
  const found = COMMAND_CATALOG.find((c) => c.name === name)
  if (!found) throw new Error(`no command ${name}`)
  return found
}
const context: PaletteContext = {
  selectedTrack: null,
  clip: null,
  audioClip: null,
  scenes: [],
  markers: [],
  lanes: [],
  placements: [],
  notes: [],
  devices: [],
  signature: { numerator: 4, denominator: 4 },
  current: {},
}

describe('the search takes " \' " and " ’ " for the same character', () => {
  for (const lang of LANGS) {
    const entries = paletteEntries((key) => translate(lang, key)).filter((e) => !e.gesture)
    const names = (query: string) => searchCommands(entries, query).map((e) => e.entry.name)
    it(`in ${lang}: a label written with either one is found by either one`, () => {
      const withCurly = entries.filter((e) => e.label.includes('’') || e.summary.includes('’'))
      expect(withCurly.length).toBeGreaterThan(0)
      for (const e of withCurly) {
        const straight = e.label.replace(/’/g, "'")
        expect(names(straight), straight).toContain(e.entry.name)
        expect(names(e.label), e.label).toContain(e.entry.name)
      }
      const withStraight = entries.filter((e) => e.label.includes("'"))
      for (const e of withStraight) expect(names(e.label.replace(/'/g, '’')), e.label).toContain(e.entry.name)
    })
  }
  it('finds the commands the issue names', () => {
    const entries = paletteEntries((key) => translate('fr', key)).filter((e) => !e.gesture)
    const names = (query: string) => searchCommands(entries, query).map((e) => e.entry.name)
    expect(names("exporter l'audio")).toContain('project.export_audio')
    expect(names("l'audio")).toContain('project.export_audio')
    expect(names("réglages de l'enregistrement")).toContain('record.set_settings')
    expect(names("d'une piste")).toContain('launch.stop_track')
    expect(names("d'une piste")).toContain('track.set_color')
  })
})

describe('what a form says', () => {
  it('a tempo out of range says the range, a tempo inside runs', () => {
    const built = buildCommand(entry('transport.set_tempo'), { bpm: '5' })
    expect(built).toEqual({ ok: false, problems: { bpm: { key: 'palette.tempoRange', vars: { min: 20, max: 999 } } } })
    expect(buildCommand(entry('transport.set_tempo'), { bpm: '1000' }).ok).toBe(false)
    expect(buildCommand(entry('transport.set_tempo'), { bpm: '118' })).toEqual({ ok: true, command: { type: 'transport.set_tempo', bpm: 118 } })
    for (const lang of LANGS) expect(translate(lang, 'palette.tempoRange', { min: 20, max: 999 })).toMatch(/20.*999/)
  })

  it('the range the palette says is the one the command documents', () => {
    expect(entry('transport.set_tempo').summary).toContain('from 20 to 999')
  })

  it('the help of a field that can be none never says "null", and a word of the language does it', () => {
    for (const lang of LANGS) expect(messages[lang]['palette.nullable' as MessageKey]).not.toMatch(/null/i)
    for (const word of ['none', 'aucun', 'null']) {
      expect(buildCommand(entry('mixer.set_volume'), { track: 'T1', gain_db: word }), word).toEqual({
        ok: true,
        command: { type: 'mixer.set_volume', track: 'T1', gain_db: null },
      })
    }
    // Empty is still no answer: a Run with nothing typed never silences a track.
    expect(buildCommand(entry('mixer.set_volume'), { track: 'T1', gain_db: '' }).ok).toBe(false)
    // A free text keeps the word.
    expect(buildCommand(entry('project.new'), { name: 'aucun' })).toEqual({ ok: true, command: { type: 'project.new', name: 'aucun' } })
  })

  it('no nullable choice field has an option that reads as none (it would be sent as null)', () => {
    for (const c of COMMAND_CATALOG)
      for (const f of c.fields)
        if (f.nullable) for (const option of f.options ?? []) expect(['null', 'none', 'aucun'], `${c.name}.${f.name}`).not.toContain(option)
  })

  it('a new track starts on a MIDI track', () => {
    const fields = resolveFields(entry('track.create'), context).fields
    expect(fields.find((f) => f.field.name === 'kind')?.text).toBe('midi')
    expect(fields.filter((f) => f.field.name !== 'kind').every((f) => f.text === '')).toBe(true)
  })
})

describe('the commands without a musician title', () => {
  const entries = paletteEntries((key) => translate('en', key)).filter((e) => !e.gesture)

  it('every command listed, after a > too, has a title of its own', () => {
    const listed = listFor(entries, '>')
    expect(listed.length).toBeGreaterThan(100)
    for (const e of listed) {
      const key = `palette.cmd.${e.entry.name}`
      const history = `history.cmd.${e.entry.name}`
      expect(key in messages.en || history in messages.en, e.entry.name).toBe(true)
      // The title has its French twin.
      expect(key in messages.en ? key in messages.fr : history in messages.fr, e.entry.name).toBe(true)
      expect(e.label, e.entry.name).not.toBe(e.entry.name.replace(/[._]/g, ' '))
    }
  })

  it('the internal ones are written, exist, and are listed by no query', () => {
    const names = new Set(COMMAND_CATALOG.map((c) => c.name))
    for (const name of PALETTE_INTERNAL) {
      expect(names.has(name), name).toBe(true)
      expect(HIDDEN_COMMANDS.has(name), name).toBe(true)
      expect(
        listFor(entries, `>${name}`).map((e) => e.entry.name),
        name,
      ).not.toContain(name)
      // None has a title: a command with one is for a musician.
      expect(
        labelOf((key) => translate('en', key), name),
        name,
      ).toBe(name.replace(/[._]/g, ' '))
    }
  })

  it('titles the commands a musician can use, in both languages', () => {
    for (const name of ['project.choose_helper_folder']) {
      for (const lang of LANGS) {
        expect(messages[lang][`palette.cmd.${name}` as MessageKey], `${lang} ${name}`).toBeTruthy()
        expect(messages[lang][`palette.sum.${name}` as MessageKey], `${lang} ${name}`).toBeTruthy()
      }
      expect(listFor(entries, `>${name}`).map((e) => e.entry.name)).toContain(name)
    }
  })
})
