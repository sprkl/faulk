import { render } from 'svelte/server'
import { describe, expect, it } from 'vitest'
import type { Clip, ProjectView } from '../../lib/generated/protocol'
import { createStores, storesContext } from '../../lib/stores'
import PianoRollView from './PianoRollView.svelte'
import { afterChanges, noteKey, toggled } from './roll'

const midiClip = (name: string): Clip => ({ name, content: { midi: { length: 7680, notes: [{ start: 0, pitch: 60, length: 480, velocity: 100 }] } } })

function view(kind: 'midi' | 'audio', clips: Record<string, Clip> = {}): ProjectView {
  return {
    project: {
      meter: [{ tick: 0, signature: { numerator: 4, denominator: 4 } }],
      tracks: { t1: { kind, order: 'a', name: 'T', clips, placements: {}, devices: {} } },
    },
    session: { selected_track: 't1' },
  } as unknown as ProjectView
}

function body(project: ProjectView | null, lang: 'en' | 'fr' = 'en') {
  const stores = createStores('arrangement', 'piano-roll')
  stores.ui.lang = lang
  if (project) stores.project.show(project)
  return render(PianoRollView, { context: storesContext(stores) }).body
}

describe('the mode indicator beside the note counter (#899)', () => {
  const withClip = (
    mutate: (ui: ReturnType<typeof createStores>['ui']) => void,
    lang: 'en' | 'fr' = 'en',
    started = true,
    more?: (stores: ReturnType<typeof createStores>) => void,
  ) => {
    const stores = createStores('arrangement', 'piano-roll')
    stores.ui.lang = lang
    stores.engine.started = started
    mutate(stores.ui)
    more?.(stores)
    stores.project.show(view('midi', { c1: midiClip('A') }))
    return render(PianoRollView, { context: storesContext(stores) }).body
  }

  it('says the letters play, write or do nothing', () => {
    expect(withClip(() => {})).toMatch(/data-testid="roll-letters" data-mode="play"[^>]*>Letters play</)
    expect(withClip((ui) => (ui.stepEntry = true))).toMatch(/data-mode="write"[^>]*>Letters write</)
    expect(withClip((ui) => (ui.typing = 'shortcuts'))).toMatch(/data-mode="off"[^>]*>Letters off</)
    // Audio not started: the letters play nothing, and the roll does not say they play; step entry writes without it.
    expect(withClip(() => {}, 'en', false)).toMatch(/data-mode="mute"[^>]*>Audio off</)
    expect(withClip((ui) => (ui.stepEntry = true), 'en', false)).toMatch(/data-mode="write"/)
  })

  it('says the letters play while a take records, step entry armed (#1192)', () => {
    const recording = (stores: ReturnType<typeof createStores>) => (stores.recorder.phase = 'recording')
    expect(withClip((ui) => (ui.stepEntry = true), 'en', true, recording)).toMatch(/data-mode="take"[^>]*>Letters play: recording</)
    expect(withClip((ui) => (ui.stepEntry = true), 'fr', true, recording)).toContain('Les lettres jouent : prise en cours')
    expect(withClip(() => {}, 'en', true, recording)).toMatch(/data-mode="play"/)
    // The take is not over until it is committed or dropped: the closing phase counts, idle does not.
    const closing = (stores: ReturnType<typeof createStores>) => (stores.recorder.phase = 'closing')
    expect(withClip((ui) => (ui.stepEntry = true), 'en', true, closing)).toMatch(/data-mode="take"/)
    expect(withClip((ui) => (ui.stepEntry = true), 'en', true)).toMatch(/data-mode="write"/)
  })

  it('is translated', () => {
    expect(withClip((ui) => (ui.stepEntry = true), 'fr')).toContain('Les lettres écrivent')
  })
})

describe('step entry armed with no clip to write into (#916)', () => {
  const armed = (lang: 'en' | 'fr', kind: 'midi' | 'audio' = 'midi', started = true) => {
    const stores = createStores('arrangement', 'piano-roll')
    stores.ui.lang = lang
    stores.ui.stepEntry = true
    stores.engine.started = started
    stores.project.show(view(kind))
    return render(PianoRollView, { context: storesContext(stores) }).body
  }

  it('says in the empty state that the letters play until a clip opens, in both languages', () => {
    expect(armed('en')).toMatch(/data-testid="roll-armed"[^>]*>Step entry is on\. The letters play notes until a clip opens/)
    expect(armed('fr')).toContain('Saisie pas à pas activée. Les lettres jouent des notes jusqu’à l’ouverture d’un clip')
    expect(armed('en', 'audio')).toContain('data-testid="roll-armed"')
    // The audio is not started: the letters play nothing, and the text does not say they play.
    expect(armed('en', 'midi', false)).toContain('the audio is not started: the letters play nothing')
  })

  it('says nothing when step entry is off', () => {
    expect(body(view('midi'))).not.toContain('roll-armed')
  })
})

describe('the clip-length field (#907)', () => {
  const lengthField = (length: number, lang: 'en' | 'fr' = 'en') => {
    const clip: Clip = { name: 'A', content: { midi: { length, notes: [] } } }
    const html = body(view('midi', { c1: clip }), lang)
    return /data-testid="roll-length"[^>]*value="([^"]*)"|value="([^"]*)"[^>]*data-testid="roll-length"/.exec(html)?.slice(1).find(Boolean)
  }

  it('shows a whole number of bars as that number', () => {
    expect(lengthField(7680)).toBe('2')
  })

  it('shows the real length when it is not a whole number of bars, in the page language', () => {
    expect(lengthField(3840 + 960)).toBe('1 bar 1 beat')
    expect(lengthField(3840 + 960, 'fr')).toBe('1 mesure 1 temps')
    expect(lengthField(960 * 3)).toBe('3 beats')
  })
})

describe('what the piano roll shows before it has a clip to edit', () => {
  it('asks for a MIDI track when none is selected, in the page language', () => {
    expect(body(null)).toContain('Select a MIDI track to edit its notes.')
    expect(body(null, 'fr')).toContain('Sélectionne une piste MIDI pour modifier ses notes.')
  })

  it('says an audio track has no notes', () => {
    expect(body(view('audio'))).toContain('An audio track has no notes to edit.')
  })

  it('offers to create a clip on a MIDI track that has none', () => {
    const html = body(view('midi'))
    expect(html).toContain('data-testid="roll-create-clip"')
    expect(html).toContain('This track has no clip yet.')
    expect(html).not.toContain('data-testid="piano-roll"')
  })

  it('opens on the clip of the track, with its notes counted and its length shown in bars', () => {
    const html = body(view('midi', { a: midiClip('Bass') }))
    expect(html).toContain('data-testid="piano-roll"')
    expect(html).toContain('data-note-count="1"')
    expect(html).toContain('data-clip-length="7680"')
    expect(html).toContain('Bass')
    expect(html).toContain('value="2"')
    // One clip: its name, not a choice.
    expect(html).not.toContain('data-testid="roll-clip"')
    expect(body(view('midi', { a: midiClip('A'), b: midiClip('B') }))).toContain('data-testid="roll-clip"')
  })
})

describe('the tool and the snap across clips (#835)', () => {
  const checked = (html: string, testid: string) =>
    new RegExp(`aria-checked="true"[^>]*data-testid="${testid}"|data-testid="${testid}"[^>]*aria-checked="true"`).test(html)

  it('opens on Draw the first time', () => {
    const html = body(view('midi', { a: midiClip('A') }))
    expect(checked(html, 'roll-tool-draw')).toBe(true)
    expect(checked(html, 'roll-tool-select')).toBe(false)
  })

  it('opens a roll built again with the tool and the snap the previous one left', () => {
    const stores = createStores('arrangement', 'piano-roll')
    const shown = view('midi', { a: midiClip('A'), b: midiClip('B') })
    stores.project.show({ ...shown, session: { ...shown.session, snap: { arrangement: 'bar', piano_roll: 'beat' } } })
    stores.ui.remember('piano-roll-tool', 'select')
    const html = render(PianoRollView, { context: storesContext(stores) }).body
    expect(checked(html, 'roll-tool-select')).toBe(true)
    expect(checked(html, 'roll-tool-draw')).toBe(false)
    expect(html).toMatch(/<option value="beat" selected/)
  })
})

describe('the selection', () => {
  const a = { start: 0, pitch: 60, length: 480, velocity: 100 }
  const b = { ...a, pitch: 62 }

  it('toggles a note in and out', () => {
    const on = toggled(new Set(), noteKey(a))
    expect([...on.picked]).toEqual([noteKey(a)])
    expect(on.on).toBe(true)
    const off = toggled(on.picked, noteKey(a))
    expect(off.picked.size).toBe(0)
    expect(off.on).toBe(false)
  })

  it('follows the notes through a change: the old values leave, the new ones come in, the others stay', () => {
    const c = { ...a, pitch: 64 }
    const next = afterChanges(new Set([noteKey(a), noteKey(b)]), [{ from: a, to: c }])
    expect([...next].sort()).toEqual([noteKey(b), noteKey(c)].sort())
  })
})
