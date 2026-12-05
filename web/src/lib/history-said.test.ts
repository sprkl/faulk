import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { HistoryEntryView } from './generated/protocol'
import { translate, type MessageKey } from './i18n'
import { commandLabel, runHistory } from './history-said'

// Read at run time, never imported: schema.json is over a megabyte (see i18n/history.test.ts).
const schema = JSON.parse(readFileSync(new URL('./generated/schema.json', import.meta.url), 'utf8')) as {
  command: { catalog: { name: string; kind: string }[] }
}
const catalog = schema.command.catalog

const entry = (id: number, name: string): HistoryEntryView => ({ id, name, at: 0, author: 'user', others: 0, edits: 1 })

/** A history of two stacks; `applies` says whether the next undo or redo does something (a group still open: it does not). */
function host(undo: HistoryEntryView[], redo: HistoryEntryView[], applies = true) {
  return {
    run(command: { type: string }) {
      if (!applies) return
      const [from, to] = command.type === 'history.undo' ? [undo, redo] : [redo, undo]
      const moved = from.pop()
      if (moved) to.push(moved)
    },
    history: () => ({ undo: [...undo], redo: [...redo] }),
  }
}

function announcer(lang: 'en' | 'fr' = 'en') {
  const said: string[] = []
  return {
    said,
    t: (key: MessageKey, vars?: Record<string, string | number>) => translate(lang, key, vars),
    announceHistory: (text: string) => said.push(text),
  }
}

describe('undo and redo in words (#494)', () => {
  it('says what an undo and a redo did, with the entry label', () => {
    const h = host([entry(1, 'clip.create'), entry(2, 'clip.notes.update')], [])
    const ui = announcer()
    runHistory(h, ui, 'undo')
    runHistory(h, ui, 'redo')
    expect(ui.said).toEqual(['Undone: Edit notes', 'Redone: Edit notes'])
  })

  it('says it in French', () => {
    const ui = announcer('fr')
    runHistory(host([entry(1, 'clip.notes.add')], []), ui, 'undo')
    expect(ui.said).toEqual(['Annulé : Ajouter des notes'])
  })

  it('says an inserted or a deleted time as the history says it (#978)', () => {
    const subject = { count: 0, objects: [], within: [], unnamed: [], within_unnamed: [], at: '41', value: 4 }
    const inserted = { ...entry(1, 'arrangement.insert_time'), subject }
    const deleted = { ...entry(2, 'arrangement.delete_time'), subject: { ...subject, to: '45', value: null } }
    const ui = announcer()
    const h = host([inserted, deleted], [])
    runHistory(h, ui, 'undo')
    runHistory(h, ui, 'undo')
    runHistory(h, ui, 'redo')
    expect(ui.said).toEqual(['Undone: Delete bars 41 to 44', 'Undone: Insert 4 bars at bar 41', 'Redone: Insert 4 bars at bar 41'])
    const fr = announcer('fr')
    runHistory(host([deleted], []), fr, 'undo')
    expect(fr.said).toEqual(['Annulé : Supprimer les mesures 41 à 44'])
  })

  it('says nothing when there is nothing to undo or redo, or when the history did not move', () => {
    const ui = announcer()
    runHistory(host([], []), ui, 'undo')
    runHistory(host([], []), ui, 'redo')
    runHistory(host([entry(1, 'clip.create')], [], false), ui, 'undo')
    expect(ui.said).toEqual([])
  })

  it('says an undo and a redo of every recorded command as a sentence, in both languages (#1082)', () => {
    const recorded = catalog.filter((c) => (c.kind === 'edit' || c.kind === 'setting') && !c.name.startsWith('history.')).map((c) => c.name)
    expect(recorded.length).toBeGreaterThan(100)
    for (const lang of ['en', 'fr'] as const) {
      for (const name of recorded) {
        const ui = announcer(lang)
        const h = host([entry(1, name)], [])
        runHistory(h, ui, 'undo')
        runHistory(h, ui, 'redo')
        expect(ui.said, `${lang}: ${name}`).toHaveLength(2)
        for (const text of ui.said) {
          // The raw name ("arrangement.insert_time") and its words ("arrangement insert time") never reach the screen.
          expect(text, `${lang}: ${name}`).not.toContain(name)
          expect(text.toLowerCase(), `${lang}: ${name}`).not.toContain(name.replace(/[._]/g, ' '))
          expect(text, `${lang}: ${name}`).not.toMatch(/[a-z]\.[a-z]|_/)
        }
      }
    }
  })

  it('says a volume and a pan with the value before and after, in both languages (#1082)', () => {
    const subject = (param: { key: string }, from: number, value: number) => ({
      count: 1,
      objects: ['Vocals'],
      within: [],
      unnamed: [],
      within_unnamed: [],
      param: { kind: null, device: null, ...param },
      from,
      value,
    })
    const volume = { ...entry(1, 'mixer.set_volume'), subject: subject({ key: 'gain' }, -7, -9) }
    const pan = { ...entry(2, 'mixer.set_pan'), subject: subject({ key: 'pan' }, 0, -0.3) }
    const silence = { ...entry(3, 'mixer.set_volume'), subject: subject({ key: 'gain' }, -9.26, -96) }
    const en = announcer()
    const hEn = host([volume, pan, silence], [])
    for (let i = 0; i < 3; i++) runHistory(hEn, en, 'undo')
    expect(en.said).toEqual(['Undone: Volume of Vocals: −9.3 → −∞ dB', 'Undone: Pan of Vocals: C → L30', 'Undone: Volume of Vocals: −7 → −9 dB'])
    const fr = announcer('fr')
    const hFr = host([volume, silence], [])
    runHistory(hFr, fr, 'undo')
    runHistory(hFr, fr, 'undo')
    expect(fr.said).toEqual(['Annulé : Volume de Vocals : −9,3 → −∞ dB', 'Annulé : Volume de Vocals : −7 → −9 dB'])
  })

  it('keeps the minus sign of a small gain in French (#1082)', () => {
    const subject = {
      count: 1,
      objects: ['Chant'],
      within: [],
      unnamed: [],
      within_unnamed: [],
      param: { kind: null, device: null, key: 'gain' },
      from: -0.5,
      value: -2,
    }
    const fr = announcer('fr')
    runHistory(host([{ ...entry(1, 'mixer.set_volume'), subject }], []), fr, 'undo')
    expect(fr.said).toEqual(['Annulé : Volume de Chant : −0,5 → −2 dB'])
    const en = announcer()
    runHistory(host([{ ...entry(1, 'mixer.set_volume'), subject: { ...subject, from: -0.04 } }], []), en, 'undo')
    expect(en.said).toEqual(['Undone: Volume of Chant: 0 → −2 dB'])
  })

  it('says the master volume and pan, and a pan, before and after in both languages (#1082)', () => {
    const master = (key: string, from: number, value: number) => ({
      count: 0,
      objects: [],
      within: [],
      unnamed: [],
      within_unnamed: [],
      param: { kind: null, device: null, key },
      from,
      value,
    })
    const volume = { ...entry(1, 'mixer.set_master_volume'), subject: master('gain', 0, -3) }
    const pan = { ...entry(2, 'mixer.set_master_pan'), subject: master('pan', 0, 0.5) }
    const en = announcer()
    const hEn = host([volume, pan], [])
    runHistory(hEn, en, 'undo')
    runHistory(hEn, en, 'undo')
    expect(en.said).toEqual(['Undone: Master pan: C → R50', 'Undone: Master volume: 0 → −3 dB'])
    const fr = announcer('fr')
    const hFr = host([volume, pan], [])
    runHistory(hFr, fr, 'undo')
    runHistory(hFr, fr, 'undo')
    expect(fr.said).toEqual(['Annulé : Panoramique master : C → R50', 'Annulé : Volume master : 0 → −3 dB'])
    const track = {
      count: 1,
      objects: ['Chant'],
      within: [],
      unnamed: [],
      within_unnamed: [],
      param: { kind: null, device: null, key: 'pan' },
      from: 0,
      value: -0.3,
    }
    const frPan = announcer('fr')
    runHistory(host([{ ...entry(3, 'mixer.set_pan'), subject: track }], []), frPan, 'undo')
    expect(frPan.said).toEqual(['Annulé : Panoramique de Chant : C → L30'])
  })

  it('names a command without a label by its name in words', () => {
    expect(commandLabel((key) => translate('en', key), 'some.thing_new')).toBe('some thing new')
  })
})
