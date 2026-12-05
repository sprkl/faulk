// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { bindMnemonicKeys, MNEMONIC_LETTERS, mnemonicCode, type MnemonicLetter } from './keyboard'
import { COMMAND_CATALOG } from './generated/protocol'
import { translate } from './i18n'
import { SHORTCUT_COMMANDS } from './shortcut-commands'
import { BARE_SHORTCUT_CODES, PLAYING_KEYS, TYPING_TOGGLE_CODE } from './keyboard'
import {
  chordId,
  chordLabels,
  chordText,
  commandChords,
  commandShortcutText,
  helpShortcut,
  keyHelpParams,
  keyLabel,
  layoutReader,
  noteKeysText,
  positionKey,
  labelShortcutText,
  readKeyLayout,
  SHORTCUT_GROUPS,
  SHORTCUT_SCOPES,
  shortcutConflicts,
  stepKeyParams,
  uncoveredShortcuts,
  withShortcut,
} from './shortcuts'

const key = (init: Partial<Parameters<typeof helpShortcut>[0]> & { key: string }) =>
  helpShortcut({ ctrlKey: false, metaKey: false, altKey: false, repeat: false, target: null, ...init })

describe('the shortcut list', () => {
  it('explains every bare shortcut of keyboard.ts and the key of musical typing', () => {
    // A key added to `keyboard.ts` without a line in `shortcuts.ts` shows up here by name.
    expect(uncoveredShortcuts()).toEqual([])
    expect(BARE_SHORTCUT_CODES.length).toBeGreaterThan(0)
    expect(TYPING_TOGGLE_CODE).toBe('Backquote')
  })

  it('has a label in both languages for every line and group, and no chord without a key', () => {
    for (const group of SHORTCUT_GROUPS) {
      for (const lang of ['en', 'fr'] as const) {
        expect(translate(lang, group.title)).not.toBe(group.title)
        for (const shortcut of group.shortcuts) {
          expect(translate(lang, shortcut.label)).not.toBe(shortcut.label)
          for (const chord of shortcut.chords) expect(chord.length).toBeGreaterThan(0)
        }
      }
    }
  })

  it('explains the note inspector in both languages: its fields and the signed offset (#1086)', () => {
    const piano = SHORTCUT_GROUPS.find((g) => g.id === 'pianoRoll')!
    const line = piano.shortcuts.find((s) => s.label === 'shortcut.noteInspector')
    expect(line).toBeDefined()
    expect(translate('en', 'shortcut.noteInspector')).toMatch(/start, length, pitch, velocity.*signed offset \(\+0\.5/)
    expect(translate('fr', 'shortcut.noteInspector')).toMatch(/début, longueur, hauteur, vélocité.*décalage signé \(\+0,5/)
  })

  it('lists no line twice', () => {
    const labels = SHORTCUT_GROUPS.flatMap((g) => g.shortcuts.map((s) => s.label))
    expect(new Set(labels).size).toBe(labels.length)
  })

  it('never gives a playing key as a bare shortcut chord: a letter plays or it is a shortcut, not both (UI-3)', () => {
    const playing = new Set(PLAYING_KEYS.map((code) => code.replace(/^Key/, '')))
    for (const group of SHORTCUT_GROUPS) {
      for (const shortcut of group.shortcuts) {
        for (const chord of shortcut.chords) {
          // A single letter alone, or with Shift only, would play: the chord needs Mod or Alt, or the letter is the octave (Z, X) or typing's own list.
          if (chord.length === 1 && playing.has(chord[0]!)) {
            expect(['shortcut.octave']).toContain(shortcut.label)
          }
        }
      }
    }
  })

  it('writes the modifiers the platform’s way', () => {
    expect(keyLabel('Mod', false)).toBe('Ctrl')
    expect(keyLabel('Mod', true)).toBe('Cmd')
    expect(keyLabel('Alt', true)).toBe('Option')
    expect(chordText(['Mod', 'Shift', 'Z'], false)).toBe('Ctrl+Shift+Z')
    expect(withShortcut('Play', ['Space'], false)).toBe('Play (Space)')
  })
})

describe('the ? key', () => {
  it('asks for the list on the ? character, with or without Shift held', () => {
    expect(key({ key: '?' })).toBe(true)
  })

  it('does not on another key, with Ctrl, Cmd or Alt, on a repeat, or in a text field', () => {
    expect(key({ key: '/' })).toBe(false)
    expect(key({ key: '?', ctrlKey: true })).toBe(false)
    expect(key({ key: '?', metaKey: true })).toBe(false)
    expect(key({ key: '?', altKey: true })).toBe(false)
    expect(key({ key: '?', repeat: true })).toBe(false)
    const field = document.createElement('input')
    field.type = 'text'
    expect(key({ key: '?', target: field })).toBe(false)
  })
})

describe('the keys of musical typing are named by position, from one source (#906)', () => {
  // The positions that differ on an AZERTY keyboard, as `navigator.keyboard.getLayoutMap()` reports them.
  const azertyMap = new Map([
    ['KeyQ', 'a'],
    ['KeyA', 'q'],
    ['KeyW', 'z'],
    ['KeyZ', 'w'],
    ['Period', ':'],
    ['Comma', ';'],
    ['BracketLeft', '^'],
    ['BracketRight', '$'],
  ])
  const find = (label: string) => SHORTCUT_GROUPS.flatMap((g) => g.shortcuts).find((s) => s.label === label)!

  it('declares the octave keys by code, so the list writes them as the layout does', () => {
    const octave = find('shortcut.octave')
    expect(octave.chords).toEqual([['KeyZ'], ['KeyX']])
    expect(octave.chords.map(([k]) => keyLabel(k!, false, azertyMap))).toEqual(['W', 'X'])
    expect(octave.chords.map(([k]) => keyLabel(k!, false, null))).toEqual(['Z', 'X'])
  })

  it('builds the notes line from the layout map: Q Z S E D F T G Y H U J K on AZERTY, A W S E D F T G Y H U J K on QWERTY', () => {
    expect(noteKeysText(azertyMap)).toBe('Q Z S E D F T G Y H U J K')
    expect(noteKeysText(null)).toBe('A W S E D F T G Y H U J K')
    const notes = find('shortcut.notes')
    expect(translate('fr', notes.label, notes.params!(azertyMap))).toContain('Q Z S E D F T G Y H U J K jouent')
    expect(translate('en', notes.label, notes.params!(null))).toContain('A W S E D F T G Y H U J K play')
    expect(notes.layoutNote).toBe(true)
    expect(translate('en', 'shortcut.layoutUnknown')).toContain('QWERTY')
    expect(translate('fr', 'shortcut.layoutUnknown')).toContain('QWERTY')
  })

  it('shows the layout character for the rest and lengthen keys of the step entry, never a word', () => {
    expect(stepKeyParams(azertyMap)).toEqual({ rest: ':', lengthen: ';', velDown: '^', velUp: '$' })
    expect(stepKeyParams(null)).toEqual({ rest: '.', lengthen: ',', velDown: '[', velUp: ']' })
    for (const lang of ['en', 'fr'] as const) {
      for (const label of ['shortcut.stepRest', 'shortcut.stepLengthen'] as const) {
        expect(translate(lang, label, find(label).params!(azertyMap))).toMatch(/\([:;]\)$/)
      }
      const hint = translate(lang, 'pianoRoll.stepEntryHint', stepKeyParams(azertyMap))
      expect(hint).toContain(':')
      expect(hint).not.toMatch(/\{|point|virgule|Period|Comma/)
    }
  })

  it('gives the Keyboard tab the same keys as the list', () => {
    expect(keyHelpParams(azertyMap)).toEqual({ notes: 'Q Z S E D F T G Y H U J K', down: 'W', up: 'X' })
    expect(keyHelpParams(null)).toEqual({ notes: 'A W S E D F T G Y H U J K', down: 'Z', up: 'X' })
    expect(translate('fr', 'keys.help', keyHelpParams(azertyMap))).toBe(
      'Les touches de la rangée du milieu jouent les notes (par position : Q Z S E D F T G Y H U J K). W / X changent d’octave.',
    )
  })
})

describe('keys by position are written as the layout names them', () => {
  const azerty = new Map([
    ['KeyQ', 'a'],
    ['KeyA', 'q'],
  ])
  it('shows the character on the key: A for the quantize key on AZERTY, Q on QWERTY', () => {
    expect(positionKey('KeyQ', azerty)).toBe('A')
    expect(positionKey('KeyQ', new Map([['KeyQ', 'q']]))).toBe('Q')
    expect(keyLabel('KeyQ', false, azerty)).toBe('A')
    expect(chordText(['Mod', 'KeyQ'], false, azerty)).toBe('Ctrl+A')
    expect(withShortcut('Quantize', ['KeyQ'], false, azerty)).toBe('Quantize (A)')
  })
  it('falls back to the letter of the code when the layout is unknown or gives no single character', () => {
    expect(positionKey('KeyQ', null)).toBe('Q')
    expect(positionKey('KeyQ', new Map())).toBe('Q')
    expect(positionKey('KeyQ', new Map([['KeyQ', 'dead']]))).toBe('Q')
    expect(keyLabel('KeyQ', false)).toBe('Q')
  })
  it('reads the layout map of the browser, and gives null where it is missing or refuses', async () => {
    expect(await readKeyLayout({ keyboard: { getLayoutMap: () => Promise.resolve(azerty) } })).toBe(azerty)
    expect(await readKeyLayout({})).toBeNull()
    expect(await readKeyLayout(undefined)).toBeNull()
    expect(await readKeyLayout({ keyboard: { getLayoutMap: () => Promise.reject(new Error('denied')) } })).toBeNull()
  })
})

describe('the layout reader (#1090)', () => {
  const azerty = new Map([['KeyQ', 'a']])
  const qwerty = new Map([['KeyQ', 'q']])
  const later = <T>() => {
    let resolve!: (value: T) => void
    const promise = new Promise<T>((r) => (resolve = r))
    return { promise, resolve }
  }
  it('applies each read in turn', async () => {
    const seen: unknown[] = []
    const maps = [azerty, qwerty]
    const read = layoutReader(
      () => Promise.resolve(maps.shift() ?? null),
      (l) => seen.push(l),
    )
    await read()
    await read()
    expect(seen).toEqual([azerty, qwerty])
  })
  it('drops an older read that resolves after a newer one', async () => {
    const seen: unknown[] = []
    const slow = later<Map<string, string>>()
    const reads = [() => slow.promise, () => Promise.resolve(qwerty)]
    const read = layoutReader(
      () => reads.shift()!(),
      (l) => seen.push(l),
    )
    const first = read()
    await read()
    slow.resolve(azerty)
    await first
    expect(seen).toEqual([qwerty])
  })
  it('does not lose a good map to a refused read that was started after it', async () => {
    const seen: unknown[] = []
    const slow = later<Map<string, string> | null>()
    const reads = [() => slow.promise, () => Promise.resolve(null)]
    const read = layoutReader(
      () => reads.shift()!(),
      (l) => seen.push(l),
    )
    const first = read()
    await read()
    slow.resolve(azerty)
    await first
    expect(seen.at(-1)).toBe(azerty) // the refused read may be applied first, the good map is what stays
  })
  it('names a letter of another script by its Latin letter when the shortcut kept its position', () => {
    bindMnemonicKeys(new Map([['KeyM', 'ь']]))
    expect(chordLabels(['Alt', 'M'], false, new Map([['KeyM', 'ь']]))).toEqual(['Alt', 'M'])
    expect(chordLabels(['Alt', 'M'], false, new Map([['KeyM', ',']]))).toEqual(['Alt', ','])
  })
  it('keeps the known layout when a later read is refused, and applies a first null', async () => {
    const seen: unknown[] = []
    const results = [null, azerty, null]
    const read = layoutReader(
      () => Promise.resolve(results.shift() ?? null),
      (l) => seen.push(l),
    )
    await read()
    await read()
    await read()
    expect(seen).toEqual([null, azerty])
  })
})

describe('the lettered Alt shortcuts are named by their letter, never by the key a position has on another layout (#1090)', () => {
  const azerty = new Map([
    ['KeyM', ','],
    ['Semicolon', 'm'],
    ['KeyW', 'z'],
    ['KeyZ', 'w'],
  ])
  const find = (label: string) => SHORTCUT_GROUPS.flatMap((g) => g.shortcuts).find((s) => s.label === label)!
  afterEach(() => bindMnemonicKeys(null))
  it('writes Measure level as Alt+Shift+M, not Alt+Shift+, on AZERTY', () => {
    bindMnemonicKeys(new Map([...azerty, ...'bcdefghijklnoprstuvxy'.split('').map((c) => [`Key${c.toUpperCase()}`, c] as [string, string])]))
    expect(labelShortcutText('shortcut.measureLevel', false, azerty)).toBe('Alt+Shift+M')
    expect(labelShortcutText('shortcut.panel', false, azerty)).toBe('Alt+M')
    expect(labelShortcutText('shortcut.fitSong', false, azerty)).toBe('Alt+Z')
    expect(labelShortcutText('shortcut.measureLevel', false, null)).toBe('Alt+Shift+M')
  })
  it('names the key that acts when a letter fell back to its position under a known layout', () => {
    bindMnemonicKeys(
      new Map([
        ['KeyM', ','],
        ['Quote', 'm'],
        ['Semicolon', 'm'],
      ]),
    ) // M on two keys: Alt+M keeps KeyM, which types ","
    expect(labelShortcutText('shortcut.panel', false, new Map([['KeyM', ',']]))).toBe('Alt+,')
    expect(labelShortcutText('shortcut.panel', false, null)).toBe('Alt+M')
  })
  it('walks every key bound to a code: the list names the character the layout has there, and the lettered ones the letter that acts', () => {
    // A full AZERTY map for the letters and the punctuation the registry uses.
    const entries: [string, string][] = [
      ...'bcdefghijklnoprstuvxy'.split('').map((c) => [`Key${c.toUpperCase()}`, c] as [string, string]),
      ['KeyQ', 'a'],
      ['KeyA', 'q'],
      ['KeyW', 'z'],
      ['KeyZ', 'w'],
      ['KeyM', ','],
      ['Semicolon', 'm'],
      ['Comma', ';'],
      ['Period', ':'],
    ]
    const map = new Map(entries)
    bindMnemonicKeys(map)
    let walked = 0
    for (const chord of SHORTCUT_GROUPS.flatMap((g) => g.shortcuts.flatMap((s) => s.chords))) {
      const labels = chordLabels(chord, false, map)
      chord.forEach((token, i) => {
        if (/^(Key[A-Z]|Period|Comma)$/.test(token)) {
          expect(labels[i], `${chord.join('+')} by position`).toBe(map.get(token)!.toUpperCase())
          walked++
        } else if (chord.includes('Alt') && (MNEMONIC_LETTERS as readonly string[]).includes(token)) {
          expect(labels[i], `${chord.join('+')} by letter`).toBe(token)
          expect(map.get(mnemonicCode(token as MnemonicLetter))?.toUpperCase(), `${token} acts on the key that types it`).toBe(token)
          walked++
        }
      })
    }
    expect(walked).toBeGreaterThan(20)
  })
  it('every lettered Alt chord of the registry is a letter that keyboard.ts binds', () => {
    const letters = SHORTCUT_GROUPS.flatMap((g) => g.shortcuts.flatMap((s) => s.chords))
      .filter((c) => c.includes('Alt'))
      .flatMap((c) => c.filter((t) => /^[A-Z]$/.test(t)))
    expect(new Set(letters)).toEqual(new Set(['M', 'Z', 'K', 'N', 'L', 'A', 'G', 'R', 'C', 'E', 'P', 'B', 'T']))
    for (const letter of letters) expect(MNEMONIC_LETTERS as readonly string[]).toContain(letter)
  })
  it('no lettered Alt chord of the registry is a Key<X> token (Period and Comma keep theirs, by position)', () => {
    const lettered = SHORTCUT_GROUPS.flatMap((g) => g.shortcuts.flatMap((s) => s.chords)).filter(
      (c) => c.includes('Alt') && c.some((t) => /^Key[A-Z]$/.test(t)),
    )
    expect(lettered).toEqual([])
    expect(find('shortcut.trackTaller').chords).toEqual([['Alt', 'Period']])
  })
  it('writes the row height keys as the keys carry them, by position (#1102)', () => {
    const chords = find('shortcut.noteRows').chords
    expect(chords).toEqual([
      ['Alt', 'Minus'],
      ['Alt', 'Equal'],
    ])
    expect(chords.map((c) => chordLabels(c, false, null))).toEqual([
      ['Alt', '-'],
      ['Alt', '='],
    ])
    // On a layout that has other characters there, the key is named as it is read.
    const map = new Map([
      ['Minus', ')'],
      ['Equal', '='],
    ])
    expect(chordLabels(['Alt', 'Minus'], false, map)).toEqual(['Alt', ')'])
    expect(chordLabels(['Alt', 'Minus'], true, null)).toEqual(['Option', '-'])
  })
})

describe('the registry has no two shortcuts on one chord in one scope (#109)', () => {
  it('has none today', () => {
    expect(shortcutConflicts()).toEqual([])
  })

  it('finds two shortcuts with the same chord in the same scope, whatever order the modifiers are written in', () => {
    const groups = [
      {
        id: 'a',
        title: 'shortcut.group.general' as const,
        scope: 'global' as const,
        shortcuts: [
          { label: 'shortcut.undo' as const, chords: [['Mod', 'Shift', 'Z']] },
          {
            label: 'shortcut.redo' as const,
            chords: [
              ['Shift', 'Mod', 'Z'],
              ['Mod', 'Y'],
            ],
          },
          { label: 'shortcut.save' as const, chords: [['Mod', 'S']], scope: 'grid' as const, shadows: true },
          { label: 'shortcut.saveAs' as const, chords: [['Mod', 'S']] },
        ],
      },
    ]
    expect(shortcutConflicts(groups)).toEqual([{ scope: 'global', chord: 'Mod+Shift+z', labels: ['shortcut.undo', 'shortcut.redo'] }])
    expect(chordId(['Shift', 'Alt', '←'])).toBe('Alt+Shift+←')
    expect(chordId(['Esc'])).toBe(chordId(['Escape']))
    expect(chordId(['Alt', 'Page Up'])).toBe(chordId(['Alt', 'PageUp']))
    expect(chordId(['KeyQ'])).toBe(chordId(['Q']))
  })

  it('reports a chord given twice by one shortcut, and each chord once however many shortcuts share it', () => {
    const shortcuts = [
      {
        label: 'shortcut.undo' as const,
        chords: [
          ['Mod', 'Z'],
          ['Mod', 'Z'],
        ],
      },
      { label: 'shortcut.redo' as const, chords: [['Mod', 'Z']] },
    ]
    expect(shortcutConflicts([{ id: 'a', title: 'shortcut.group.general', scope: 'global' as const, shortcuts }])).toEqual([
      { scope: 'global', chord: 'Mod+z', labels: ['shortcut.undo', 'shortcut.undo', 'shortcut.redo'] },
    ])
  })

  it('names, for each command, a line of the registry and a command of the catalogue', () => {
    const names = new Set(COMMAND_CATALOG.map((e) => e.name))
    const labels = new Set(SHORTCUT_GROUPS.flatMap((g) => g.shortcuts.map((s) => s.label)))
    for (const [command, label] of Object.entries(SHORTCUT_COMMANDS)) {
      expect(names.has(command), command).toBe(true)
      expect(labels.has(label), label).toBe(true)
      expect(commandChords(command).length, command).toBeGreaterThan(0)
    }
  })

  it('only shows the keys the page handles in every view: each command’s line is global', () => {
    for (const [command, label] of Object.entries(SHORTCUT_COMMANDS)) {
      const line = SHORTCUT_GROUPS.flatMap((g) => g.shortcuts.map((s) => ({ s, scope: s.scope ?? g.scope }))).filter((x) => x.s.label === label)
      expect(line.length, command).toBe(1)
      expect(line[0]!.scope, command).toBe('global')
    }
  })

  it('lists the edit of a signature from its mark on the ruler (#1084)', () => {
    const line = SHORTCUT_GROUPS.flatMap((g) => g.shortcuts).find((s) => s.label === 'shortcut.sigEdit')
    expect(line?.chords).toEqual([['F2']])
    expect(translate('en', 'shortcut.sigEdit')).toMatch(/double-click/)
    expect(translate('fr', 'shortcut.sigEdit')).toMatch(/double-clic/)
  })

  it('has each line once and every scope in the closed list', () => {
    const labels = SHORTCUT_GROUPS.flatMap((g) => g.shortcuts.map((s) => s.label))
    expect(new Set(labels).size).toBe(labels.length)
    for (const group of SHORTCUT_GROUPS) {
      expect(SHORTCUT_SCOPES).toContain(group.scope)
      for (const shortcut of group.shortcuts) if (shortcut.scope) expect(SHORTCUT_SCOPES).toContain(shortcut.scope)
    }
  })

  it('reports a focus line on a global chord unless it says it shadows it, and not two focus scopes on one chord', () => {
    const line = (
      label: 'shortcut.play' | 'shortcut.noteSelect' | 'shortcut.cursorMove',
      scope: 'global' | 'pianoRoll.note' | 'timeline.cursor',
      shadows?: boolean,
    ) => ({
      label,
      chords: [['Space']],
      scope,
      ...(shadows ? { shadows } : {}),
    })
    const group = (shortcuts: ReturnType<typeof line>[]) => [{ id: 'a', title: 'shortcut.group.general' as const, scope: 'global' as const, shortcuts }]
    expect(shortcutConflicts(group([line('shortcut.play', 'global'), line('shortcut.noteSelect', 'pianoRoll.note')]))).toEqual([
      { scope: 'global/pianoRoll.note', chord: 'space', labels: ['shortcut.play', 'shortcut.noteSelect'] },
    ])
    expect(shortcutConflicts(group([line('shortcut.play', 'global'), line('shortcut.noteSelect', 'pianoRoll.note', true)]))).toEqual([])
    expect(shortcutConflicts(group([line('shortcut.noteSelect', 'pianoRoll.note'), line('shortcut.cursorMove', 'timeline.cursor')]))).toEqual([])
    // Two focus lines of one scope on one global chord are both reported.
    const both = shortcutConflicts(
      group([line('shortcut.play', 'global'), line('shortcut.noteSelect', 'pianoRoll.note'), line('shortcut.cursorMove', 'pianoRoll.note')]),
    )
    expect(both.filter((c) => c.scope.startsWith('global/'))).toHaveLength(2)
  })

  it('gives a line of the registry to at most one command, so a key is shown beside one command only', () => {
    const labels = Object.values(SHORTCUT_COMMANDS)
    expect(new Set(labels).size).toBe(labels.length)
  })
})

describe('the keys the command palette shows beside a command (#109)', () => {
  it('writes the chords of a command the platform way, and nothing for a command no shortcut runs', () => {
    expect(commandChords('history.undo')).toEqual([['Mod', 'Z']])
    expect(commandShortcutText('history.undo', false)).toBe('Ctrl+Z')
    expect(commandShortcutText('history.undo', true)).toBe('Cmd+Z')
    expect(commandShortcutText('project.save_as', false)).toBe('Ctrl+Shift+S')
    expect(commandShortcutText('transport.set_tempo', false)).toBe('')
  })

  it('writes a key by position as the layout names it', () => {
    const groups = [
      {
        id: 'a',
        title: 'shortcut.group.general' as const,
        scope: 'global' as const,
        shortcuts: [{ label: 'shortcut.noteQuantize' as const, chords: [['KeyQ']] }],
      },
    ]
    const commands = { 'clip.notes.quantize': 'shortcut.noteQuantize' as const }
    expect(commandShortcutText('clip.notes.quantize', false, new Map([['KeyQ', 'a']]), groups, commands)).toBe('A')
    expect(commandShortcutText('clip.notes.quantize', false, null, groups, commands)).toBe('Q')
  })
})
