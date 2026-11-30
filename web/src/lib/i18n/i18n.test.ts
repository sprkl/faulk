import { describe, expect, it } from 'vitest'
import { DEVICE_NAME_KEYS, features } from './app'
import { defaultLang, journeyMessages, landingMessages, messages, translate } from './index'
import { DEVICES } from '../generated/protocol'
import { LANDING_DEVICE_NAME_KEYS } from './landing'

/** Every catalogue of the app: the DAW, the landing page and the Journey page. */
const catalogues = { app: messages, landing: landingMessages, journey: journeyMessages } as const

describe('i18n', () => {
  for (const [name, catalogue] of Object.entries(catalogues)) {
    it(`${name}: has the same keys in every language, none empty`, () => {
      const en = Object.keys(catalogue.en).sort()
      expect(Object.keys(catalogue.fr).sort()).toEqual(en)
      for (const lang of ['en', 'fr'] as const) {
        for (const [key, text] of Object.entries(catalogue[lang])) expect(text.trim(), `${lang} ${key}`).not.toBe('')
      }
    })

    it(`${name}: uses the same placeholders in every language`, () => {
      const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort()
      const en = catalogue.en as Record<string, string>
      const fr = catalogue.fr as Record<string, string>
      for (const key of Object.keys(en)) expect(vars(fr[key]), key).toEqual(vars(en[key]))
    })
  }

  describe('features of the DAW', () => {
    for (const [name, feature] of Object.entries(features)) {
      it(`${name}: has the same keys in English and French, none empty`, () => {
        expect(Object.keys(feature.en).length).toBeGreaterThan(0)
        expect(Object.keys(feature.fr).sort()).toEqual(Object.keys(feature.en).sort())
        for (const lang of ['en', 'fr'] as const) {
          for (const [key, text] of Object.entries(feature[lang])) expect(text.trim(), `${lang} ${key}`).not.toBe('')
        }
      })
    }

    it('declares each key in one feature only, and the assembly holds them all', () => {
      const all = Object.values(features).flatMap((feature) => Object.keys(feature.en))
      expect(new Set(all).size).toBe(all.length)
      expect(Object.keys(messages.en).sort()).toEqual([...all].sort())
    })
  })

  it('keeps the names of the built-in devices out of the DAW catalogue (they come from the descriptors)', () => {
    for (const { name } of DEVICES) {
      for (const lang of ['en', 'fr'] as const) {
        const keys = Object.entries(messages[lang]).filter(([, text]) => text === name)
        expect(
          keys.map(([key]) => key).filter((key) => !DEVICE_NAME_KEYS.includes(key as never)),
          `${lang} ${name}`,
        ).toEqual([])
      }
    }
  })

  it('shows each device name as one name, the same in every language', () => {
    const lists = [
      [messages, DEVICE_NAME_KEYS],
      [landingMessages, LANDING_DEVICE_NAME_KEYS],
    ] as const
    // The landing page names its sound objects; the DAW names none since DV-1 (the panels take
    // the name from the device's descriptor).
    expect(LANDING_DEVICE_NAME_KEYS.length).toBeGreaterThan(0)
    for (const [catalogue, keys] of lists) {
      const en = catalogue.en as Record<string, string>
      const fr = catalogue.fr as Record<string, string>
      for (const key of keys) {
        expect(en[key]?.trim(), key).toBeTruthy()
        expect(fr[key], key).toBe(en[key])
      }
    }
  })

  it('has, for every parameter of every device, its label and its tooltip in both languages, and for every enumerated value its label', () => {
    // A device added to the registry without its text fails here, not in the panel (which falls back to the key and the description).
    for (const d of DEVICES) {
      const kind = d.kind.replace(/^faulk\./, '')
      for (const p of d.params) {
        expect(p.description.trim(), `${d.kind} ${p.key} description`).not.toBe('')
        for (const lang of ['en', 'fr'] as const) {
          const catalogue = messages[lang] as Record<string, string>
          expect(catalogue[`${kind}.${p.key}`], `${lang} ${kind}.${p.key}`).toBeTruthy()
          expect(catalogue[`${kind}.${p.key}.hint`], `${lang} ${kind}.${p.key}.hint`).toBeTruthy()
          for (const value of p.values) expect(catalogue[`${kind}.${value}`], `${lang} ${kind}.${value}`).toBeTruthy()
        }
        // One English text for agents and for the tooltip: they cannot drift apart.
        expect((messages.en as Record<string, string>)[`${kind}.${p.key}.hint`], `${kind}.${p.key}`).toBe(p.description)
      }
    }
  })

  it('fills placeholders', () => {
    expect(translate('en', 'engine.latency', { ms: 12 })).toBe('~12 ms (estimated)')
    expect(translate('fr', 'helper.refused', { n: 3 })).toBe('Code incorrect. Encore 3 essais.')
  })

  it('names the real recheck button in the French blocked-access text', () => {
    const recheck = translate('fr', 'helper.recheck')
    expect(translate('fr', 'helper.localAccessBlocked')).toContain(`« ${recheck} »`)
  })

  it('names the real start button in the stream-refused text, in both languages', () => {
    expect(translate('en', 'engine.streamError')).toContain(`"${translate('en', 'start.button')}"`)
    expect(translate('fr', 'engine.streamError')).toContain(`« ${translate('fr', 'start.button')} »`)
  })

  it('picks the stored language, else the browser one', () => {
    expect(defaultLang('fr', 'en-US')).toBe('fr')
    expect(defaultLang('en', 'fr-FR')).toBe('en')
    expect(defaultLang(null, 'fr-BE')).toBe('fr')
    expect(defaultLang(null, 'FR')).toBe('fr')
    expect(defaultLang(null, 'de-DE')).toBe('en')
    expect(defaultLang('xx', undefined)).toBe('en')
    expect(defaultLang(null, '')).toBe('en')
  })

  describe('the French of the app speaks to the user as "tu" (#1028)', () => {
    /**
     * A form of "vous": the pronoun and its possessives, "veuillez", and any plural verb in -ez ("Saisissez", "cliquez", "montrez-lui"),
     * which is also what the imperative and the present of "vous" end in; "faites", "dites" and "êtes" end in -tes. The landing page and
     * the Journey page are not the app and keep their own address.
     */
    const VOUS = /(?<![\p{L}])(?:vous|v[oô]tres?|vos|veuillez|[\p{L}]*(?:faites|dites)|êtes|[\p{L}]+ez)(?![\p{L}])/giu
    /** The words of the app's French that match without being a "vous", each with why: one entry per occurrence excused. */
    const NOT_VOUS: Readonly<Record<string, readonly string[]>> = {
      // "assez": an adverb ("not enough room").
      'pack.noRoom': ['assez'],
      // "faites": the past participle of "faire" ("the changes made since the last save", "the pairs are made of").
      'confirm.loadFolder.body': ['faites'],
      'agentConfirm.loadFolder.body': ['faites'],
      'swing.grid.hint': ['faites'],
    }
    const vouvoiements = (fr: Record<string, string>) =>
      Object.entries(fr).flatMap(([key, text]) => {
        const excused = [...(NOT_VOUS[key] ?? [])]
        return (text.match(VOUS) ?? [])
          .filter((word) => {
            const at = excused.indexOf(word.toLowerCase())
            if (at === -1) return true
            excused.splice(at, 1)
            return false
          })
          .map((word) => `${key}: ${word}`)
      })

    it('has no form of "vous" in a text of the app, but the listed exceptions', () => {
      expect(vouvoiements(messages.fr)).toEqual([])
    })

    it('finds the forms it is meant to refuse, and none of the "tu" ones', () => {
      const found = (text: string) => vouvoiements({ 'some.key': text })
      expect(found('Saisissez une mesure.')).toEqual(['some.key: Saisissez'])
      expect(found('Montrez-lui le dossier, puis cliquez.')).toEqual(['some.key: Montrez', 'some.key: cliquez'])
      expect(found('Vos modifications et celles de votre agent.')).toEqual(['some.key: Vos', 'some.key: votre'])
      expect(found('Veuillez patienter. Vous pouvez fermer.')).toEqual(['some.key: Veuillez', 'some.key: Vous', 'some.key: pouvez'])
      expect(found('Faites-le. Vous êtes prêt.')).toEqual(['some.key: Faites', 'some.key: Vous', 'some.key: êtes'])
      expect(found('À la vôtre. Refaites-le, puis redites-le.')).toEqual(['some.key: vôtre', 'some.key: Refaites', 'some.key: redites'])
      expect(found('Saisis une mesure, clique, montre-lui le dossier. Tes modifications.')).toEqual([])
    })

    it('excuses an occurrence once: a second "faites" in an excused text is still refused', () => {
      const text = 'Les modifications faites. Faites-le.'
      expect(vouvoiements({ 'swing.grid.hint': text })).toEqual(['swing.grid.hint: Faites'])
    })

    it('keeps every exception real: the word is still in the text it excuses', () => {
      for (const [key, words] of Object.entries(NOT_VOUS)) {
        const text = (messages.fr as Record<string, string>)[key]
        expect(text, key).toBeDefined()
        for (const word of words) expect(text!.toLowerCase(), key).toMatch(new RegExp(`(?<![\\p{L}])${word}(?![\\p{L}])`, 'u'))
      }
    })

    it('has no French address in the English texts', () => {
      for (const [key, text] of Object.entries(messages.en)) expect(text, key).not.toMatch(/(?<![\p{L}])(?:vous|tu|toi)(?![\p{L}])/iu)
    })
  })
})
