/**
 * The shortcut list the "?" button and the `?` key open (#474). The one place that says what each key does for
 * the person reading, kept beside `keyboard.ts`, which says what each key does for the page: a test holds
 * the two together, every bare shortcut of `BARE_SHORTCUT_CODES` and the key of musical typing must be
 * covered by an entry here, so a key added to `keyboard.ts` without a line in this list fails the tests.
 */
import type { MessageKey } from './i18n'
import { SHORTCUT_COMMANDS } from './shortcut-commands'
import {
  BARE_SHORTCUT_CODES,
  isTextTarget,
  MNEMONIC_LETTERS,
  mnemonicCode,
  type MnemonicLetter,
  NOTE_KEY_CODES,
  OCTAVE_DOWN_CODE,
  OCTAVE_UP_CODE,
  TYPING_TOGGLE_CODE,
} from './keyboard'

/** A key as shown: `Mod` is Ctrl (Cmd on macOS), `Alt` is Option on macOS, the rest is shown as written. */
export type KeyToken = string

/**
 * Where a shortcut works: `global` is the whole page, the others are the focus it needs (a clip, a free cursor, a lane, a
 * point, a note...). The list is closed, so a mistyped scope does not compile instead of hiding a conflict.
 */
export const SHORTCUT_SCOPES = [
  'global',
  'timeline.clip',
  'timeline.cursor',
  'timeline.ruler',
  'timeline.view',
  'timeline.marker',
  'timeline.signature',
  'timeline.lane',
  'timeline.point',
  'pianoRoll.note',
  'pianoRoll.cursor',
  'pianoRoll.step',
  'topbar.name',
  'grid',
  'control.slider',
  'control.tempo',
  'device.presets',
] as const
export type ShortcutScope = (typeof SHORTCUT_SCOPES)[number]

export interface Shortcut {
  /** What it does, in the catalogue. */
  label: MessageKey
  /** Where it works, when not the group's scope: two shortcuts with the same chord in one scope are a conflict (`shortcutConflicts`). */
  scope?: ShortcutScope
  /** This line takes over a key a `global` line also has, in its own focus only (Space plays, but on a note of the piano roll it selects it). Without it, the same chord as a global line is a conflict. */
  shadows?: boolean
  /** The ways to press it: each is a chord (keys held together), alternatives are separate chords. May be empty when the label says the keys itself. */
  chords: readonly (readonly KeyToken[])[]
  /** The `BARE_SHORTCUT_CODES` entries (and the typing key) this line explains. */
  covers?: readonly string[]
  /** The keys the label names, by position, as the layout writes them (the label has `{notes}`, `{rest}`... holes). */
  params?: (layout: KeyLayout | null) => Record<string, string>
  /** Says, after the label, that the keys are a QWERTY keyboard's when the browser does not tell the layout. */
  layoutNote?: boolean
}

export interface ShortcutGroup {
  id: string
  title: MessageKey
  /** Where the group's shortcuts work: `global` is the whole page, any other is the focus it needs (a clip, a lane, a note...). */
  scope: ShortcutScope
  shortcuts: readonly Shortcut[]
}

export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    id: 'general',
    scope: 'global',
    title: 'shortcut.group.general',
    shortcuts: [
      { label: 'shortcut.play', chords: [['Space']], covers: ['Space'] },
      { label: 'shortcut.undo', chords: [['Mod', 'Z']] },
      {
        label: 'shortcut.redo',
        chords: [
          ['Mod', 'Shift', 'Z'],
          ['Mod', 'Y'],
        ],
      },
      { label: 'shortcut.save', chords: [['Mod', 'S']] },
      { label: 'shortcut.saveAs', chords: [['Mod', 'Shift', 'S']] },
      { label: 'shortcut.renameProject', scope: 'topbar.name', chords: [['F2']] },
      {
        label: 'shortcut.views',
        chords: [
          ['Alt', '1'],
          ['Alt', '2'],
          ['Alt', '3'],
        ],
      },
      { label: 'shortcut.presetList', scope: 'device.presets', chords: [['Enter']] },
      { label: 'shortcut.panel', chords: [['Alt', 'M']] },
      { label: 'shortcut.tap', chords: [['Alt', 'T']] },
      { label: 'shortcut.browser', chords: [['Alt', 'B']] },
      { label: 'shortcut.help', chords: [['?']] },
      { label: 'shortcut.goTo', chords: [['Mod', 'G']] },
      { label: 'shortcut.loopRegion', chords: [['Mod', 'Shift', 'G']] },
      { label: 'shortcut.palette', chords: [['Mod', 'K']] },
      { label: 'shortcut.timeInsert', chords: [] },
      { label: 'shortcut.timeDelete', chords: [] },
      { label: 'shortcut.tab', chords: [['Tab'], ['Shift', 'Tab']], covers: ['Tab'] },
      { label: 'shortcut.cancel', chords: [['Esc']], covers: ['Escape'] },
    ],
  },
  {
    id: 'notes',
    scope: 'global',
    title: 'shortcut.group.notes',
    shortcuts: [
      { label: 'shortcut.typing', chords: [['`'], ['²']], covers: [TYPING_TOGGLE_CODE] },
      { label: 'shortcut.notes', chords: [], params: (layout) => ({ notes: noteKeysText(layout) }), layoutNote: true },
      { label: 'shortcut.octave', chords: [[OCTAVE_DOWN_CODE], [OCTAVE_UP_CODE]] },
      { label: 'shortcut.pianoKeys', chords: [] },
    ],
  },
  {
    id: 'timeline',
    scope: 'timeline.clip',
    title: 'shortcut.group.timeline',
    shortcuts: [
      { label: 'shortcut.tlScroll', scope: 'timeline.view', chords: [['←'], ['→']], covers: ['ArrowLeft', 'ArrowRight'] },
      { label: 'shortcut.tlStart', scope: 'timeline.view', chords: [['Home']], covers: ['Home'] },
      { label: 'shortcut.tlZoom', scope: 'timeline.view', chords: [['+'], ['-']], covers: ['+', '=', '-', '_'] },
      { label: 'shortcut.fitSong', chords: [['Alt', 'Z']] },
      { label: 'shortcut.measureLevel', chords: [['Alt', 'Shift', 'M']] },
      { label: 'shortcut.loopSelection', chords: [['Alt', 'Shift', 'G']] },
      { label: 'shortcut.clipNew', chords: [['Alt', 'N']] },
      { label: 'shortcut.markerAdd', chords: [['Alt', 'K']] },
      {
        label: 'shortcut.markerJump',
        chords: [
          ['Alt', 'Page Up'],
          ['Alt', 'Page Down'],
        ],
      },
      { label: 'shortcut.clipMove', chords: [['←'], ['→'], ['↑'], ['↓']], covers: ['ArrowUp', 'ArrowDown'] },
      {
        label: 'shortcut.clipExtend',
        chords: [
          ['Shift', '←'],
          ['Shift', '→'],
        ],
      },
      {
        label: 'shortcut.clipShift',
        chords: [
          ['Alt', '←'],
          ['Alt', '→'],
          ['Alt', '↑'],
          ['Alt', '↓'],
        ],
      },
      {
        label: 'shortcut.clipResize',
        chords: [
          ['Alt', 'Shift', '←'],
          ['Alt', 'Shift', '→'],
        ],
      },
      { label: 'shortcut.clipEnds', chords: [['Home'], ['End']] },
      { label: 'shortcut.clipOpen', chords: [['Enter']], covers: ['Enter'] },
      { label: 'shortcut.clipCopy', chords: [['Mod', 'C']] },
      { label: 'shortcut.clipCut', chords: [['Mod', 'X']] },
      { label: 'shortcut.clipPaste', chords: [['Mod', 'V']] },
      { label: 'shortcut.clipPasteLinked', chords: [['Mod', 'Shift', 'V']] },
      { label: 'shortcut.clipDuplicate', chords: [['Mod', 'D']] },
      { label: 'shortcut.clipDuplicateLinked', chords: [['Mod', 'Shift', 'D']] },
      { label: 'shortcut.clipRepeat', chords: [['Mod', 'Shift', 'R']] },
      { label: 'shortcut.clipLengthen', chords: [['Mod', 'Shift', 'L']] },
      // The free cursor (#494): the timeline's and the piano roll's.
      { label: 'shortcut.cursorFree', shadows: true, scope: 'timeline.cursor', chords: [['Esc']] },
      { label: 'shortcut.cursorMove', scope: 'timeline.cursor', chords: [['←'], ['→'], ['↑'], ['↓']] },
      {
        label: 'shortcut.cursorBar',
        scope: 'timeline.cursor',
        chords: [
          ['Shift', '←'],
          ['Shift', '→'],
        ],
      },
      { label: 'shortcut.clipCreate', scope: 'timeline.cursor', chords: [['Enter']] },
      { label: 'shortcut.playheadCursor', scope: 'timeline.ruler', chords: [['Enter'], ['Shift', 'Enter']] },
      {
        label: 'shortcut.markerMove',
        scope: 'timeline.marker',
        chords: [
          ['Alt', '←'],
          ['Alt', '→'],
        ],
      },
      { label: 'shortcut.rulerStep', scope: 'timeline.marker', chords: [['←'], ['→'], ['Home'], ['End']] },
      { label: 'shortcut.remove', scope: 'timeline.marker', chords: [['Delete'], ['Backspace']], covers: ['Delete', 'Backspace'] },
      { label: 'shortcut.rename', scope: 'timeline.marker', chords: [['F2']], covers: ['F2'] },
      { label: 'shortcut.sigEdit', scope: 'timeline.signature', chords: [['F2']] },
      // Folding and heights (#198): the selected track's, wherever the focus is in the arrangement.
      { label: 'shortcut.trackFold', scope: 'timeline.view', chords: [['Alt', 'L']] },
      { label: 'shortcut.trackFoldAll', scope: 'timeline.view', chords: [['Alt', 'Shift', 'L']] },
      { label: 'shortcut.laneFoldAll', scope: 'timeline.view', chords: [['Alt', 'Shift', 'A']] },
      { label: 'shortcut.trackTaller', scope: 'timeline.view', chords: [['Alt', 'Period']] },
      { label: 'shortcut.trackShorter', scope: 'timeline.view', chords: [['Alt', 'Comma']] },
      { label: 'shortcut.laneVolume', scope: 'timeline.lane', chords: [['Enter'], ['0-9']] },
      { label: 'shortcut.laneHeight', scope: 'timeline.lane', chords: [['↑'], ['↓'], ['Home'], ['End']], covers: ['End'] },
      // The automation lanes at the keyboard (#769): their head, then their points as cells of the timeline's grid.
      { label: 'shortcut.lanePoint', scope: 'timeline.lane', chords: [['KeyI'], ['Insert']] },
      { label: 'shortcut.laneRamp', scope: 'timeline.lane', chords: [['KeyR']] },
      { label: 'shortcut.lanePoints', scope: 'timeline.lane', chords: [['→']] },
      { label: 'shortcut.pointStep', scope: 'timeline.point', chords: [['←'], ['→'], ['Home'], ['End']] },
      {
        label: 'shortcut.pointSelect',
        scope: 'timeline.point',
        chords: [
          ['Shift', '←'],
          ['Shift', '→'],
          ['Shift', 'Home'],
          ['Shift', 'End'],
          ['Mod', 'A'],
        ],
      },
      { label: 'shortcut.pointEdit', scope: 'timeline.point', chords: [['Enter']] },
      {
        label: 'shortcut.pointNudge',
        scope: 'timeline.point',
        chords: [
          ['↑'],
          ['↓'],
          ['Shift', '↑'],
          ['Shift', '↓'],
          ['Alt', '↑'],
          ['Alt', '↓'],
          ['Alt', 'Shift', '↑'],
          ['Alt', 'Shift', '↓'],
          ['Alt', '←'],
          ['Alt', '→'],
        ],
      },
      { label: 'shortcut.pointRemove', scope: 'timeline.point', chords: [['Delete'], ['Backspace']] },
      // A point's curve (#881).
      { label: 'shortcut.pointCurve', scope: 'timeline.point', chords: [['KeyC'], ['Shift', 'KeyC']] },
    ],
  },
  {
    id: 'pianoRoll',
    scope: 'pianoRoll.note',
    title: 'shortcut.group.pianoRoll',
    shortcuts: [
      { label: 'shortcut.noteAll', chords: [['Mod', 'A']] },
      {
        label: 'shortcut.noteCopy',
        chords: [
          ['Mod', 'C'],
          ['Mod', 'X'],
          ['Mod', 'V'],
        ],
      },
      { label: 'shortcut.noteDuplicate', chords: [['Mod', 'D']] },
      { label: 'shortcut.noteRepeat', chords: [['Mod', 'Shift', 'R']] },
      { label: 'shortcut.noteGenerate', chords: [['Alt', 'G']] },
      { label: 'shortcut.noteQuantize', chords: [['KeyQ']] },
      { label: 'shortcut.stepEntry', scope: 'pianoRoll.cursor', chords: [['Alt', 'E']] },
      { label: 'shortcut.clipPlacement', chords: [['Alt', 'P']] },
      {
        label: 'shortcut.noteRows',
        chords: [
          ['Alt', 'Minus'],
          ['Alt', 'Equal'],
        ],
      },
      { label: 'shortcut.stepRest', scope: 'pianoRoll.step', chords: [['Period']], params: (layout) => stepKeyParams(layout) },
      { label: 'shortcut.stepLengthen', scope: 'pianoRoll.step', chords: [['Comma']], params: (layout) => stepKeyParams(layout) },
      { label: 'shortcut.stepBack', scope: 'pianoRoll.step', chords: [['Backspace']] },
      { label: 'shortcut.stepAccent', scope: 'pianoRoll.step', chords: [['Shift', 'KeyA']], params: (layout) => stepKeyParams(layout) },
      {
        label: 'shortcut.stepVelocity',
        scope: 'pianoRoll.step',
        chords: [['BracketLeft'], ['BracketRight']],
        params: (layout) => stepKeyParams(layout),
      },
      {
        label: 'shortcut.stepLength',
        scope: 'pianoRoll.step',
        chords: [
          ['Shift', 'BracketLeft'],
          ['Shift', 'BracketRight'],
        ],
        params: (layout) => stepKeyParams(layout),
      },
      {
        label: 'shortcut.noteStep',
        chords: [['←'], ['→'], ['↑'], ['↓'], ['Shift', '←'], ['Shift', '→'], ['Shift', '↑'], ['Shift', '↓']],
      },
      { label: 'shortcut.noteSelectBar', chords: [['Alt', 'R']] },
      { label: 'shortcut.noteSelectChord', chords: [['Alt', 'C']] },
      { label: 'shortcut.noteSelect', shadows: true, chords: [['Space'], ['Enter']] },
      {
        label: 'shortcut.noteShift',
        chords: [
          ['Alt', '←'],
          ['Alt', '→'],
        ],
      },
      {
        label: 'shortcut.noteResize',
        chords: [
          ['Alt', 'Shift', '←'],
          ['Alt', 'Shift', '→'],
        ],
      },
      {
        label: 'shortcut.noteTranspose',
        chords: [
          ['Alt', '↑'],
          ['Alt', '↓'],
          ['Alt', 'Shift', '↑'],
          ['Alt', 'Shift', '↓'],
        ],
      },
      {
        label: 'shortcut.noteTransposeDegree',
        chords: [
          ['Mod', 'Alt', '↑'],
          ['Mod', 'Alt', '↓'],
        ],
      },
      { label: 'shortcut.noteCursor', scope: 'pianoRoll.cursor', chords: [['←'], ['→'], ['↑'], ['↓'], ['Shift', '↑'], ['Shift', '↓']] },
      { label: 'shortcut.noteCreate', scope: 'pianoRoll.cursor', chords: [['Enter']] },
      { label: 'shortcut.noteCursorEnds', scope: 'pianoRoll.cursor', chords: [['Home'], ['End']] },
      {
        label: 'shortcut.noteCursorBar',
        scope: 'pianoRoll.cursor',
        chords: [
          ['Mod', '←'],
          ['Mod', '→'],
        ],
      },
      {
        label: 'shortcut.noteVelocity',
        chords: [['Page Up'], ['Page Down'], ['Shift', 'Page Up'], ['Shift', 'Page Down']],
        covers: ['PageUp', 'PageDown'],
      },
      // The note inspector's fields (#1086): the label says how to type, as there is no key of its own.
      { label: 'shortcut.noteInspector', chords: [] },
    ],
  },
  {
    id: 'grid',
    scope: 'grid',
    title: 'shortcut.group.grid',
    shortcuts: [
      { label: 'shortcut.gridMove', chords: [['←'], ['→'], ['↑'], ['↓']] },
      {
        label: 'shortcut.gridCopy',
        chords: [
          ['Mod', 'C'],
          ['Mod', 'V'],
        ],
      },
    ],
  },
  {
    id: 'controls',
    scope: 'control.slider',
    title: 'shortcut.group.controls',
    shortcuts: [
      { label: 'shortcut.sliderStep', chords: [['←'], ['→'], ['↑'], ['↓']] },
      {
        label: 'shortcut.sliderFine',
        chords: [
          ['Mod', '←'],
          ['Mod', '→'],
        ],
      },
      { label: 'shortcut.sliderBig', chords: [['Page Up'], ['Page Down'], ['Home'], ['End']], covers: ['PageUp', 'PageDown'] },
      { label: 'shortcut.sliderDefault', chords: [['Delete']] },
      { label: 'shortcut.sliderType', scope: 'control.slider', chords: [['Enter']] },
      {
        label: 'shortcut.tempo',
        scope: 'control.tempo',
        chords: [['↑'], ['↓'], ['Shift', '↑'], ['Shift', '↓'], ['Enter']],
      },
    ],
  },
]

/** Every `BARE_SHORTCUT_CODES` entry (and the typing key) the list explains: the test compares it with `keyboard.ts`. */
export const COVERED_KEYS: ReadonlySet<string> = new Set(SHORTCUT_GROUPS.flatMap((g) => g.shortcuts.flatMap((s) => s.covers ?? [])))

/** The bare shortcut codes `keyboard.ts` has and the list does not explain: empty when the list is complete. */
export function uncoveredShortcuts(): string[] {
  return [...BARE_SHORTCUT_CODES, TYPING_TOGGLE_CODE].filter((code) => !COVERED_KEYS.has(code))
}

/** Ctrl or Cmd + A: the browser's select-all (by the key's code, so a non-Latin layout counts too). */
export function selectAllShortcut(event: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey'>): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && (event.code === 'KeyA' || event.key.toLowerCase() === 'a')
}

/** Whether a key event asks for the shortcut list: the `?` character, not in a text field, with no Ctrl, Cmd or Alt. It plays nothing (no letter, no Semicolon). */
export function helpShortcut(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'repeat' | 'target'>): boolean {
  return event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat && !isTextTarget(event.target)
}

/** Whether the platform is a Mac: its modifier keys are Cmd and Option. */
export function isMac(platform: string = typeof navigator === 'undefined' ? '' : navigator.platform): boolean {
  return /^(Mac|iPhone|iPad|iPod)/i.test(platform)
}

/**
 * What the keyboard layout calls the keys, by position: the browser's `navigator.keyboard.getLayoutMap()`
 * (`KeyQ` is "a" on an AZERTY keyboard). A key that works by position (`KeyboardEvent.code`, like the musical typing keys
 * and Q for the quantize) is labelled with the character the user reads on it, never the one the code is named after.
 */
export interface KeyLayout {
  get(code: string): string | undefined
}

/** The layout of the keyboard, or null where the browser cannot say (Firefox, Safari, an insecure page, an error). */
type KeyboardNav = { keyboard?: { getLayoutMap?: () => Promise<KeyLayout> } }
export async function readKeyLayout(nav: KeyboardNav | undefined = globalThis.navigator as unknown as KeyboardNav | undefined): Promise<KeyLayout | null> {
  try {
    return (await nav?.keyboard?.getLayoutMap?.()) ?? null
  } catch {
    return null
  }
}

/**
 * The reader of the layout the page runs (#1090): each call reads the map again; the newest read wins (an older promise that
 * resolves late is dropped), and a refused read (null) after a good one keeps the layout already known, so a focus event at a
 * bad moment never unbinds a working layout. The first read may be null (a browser without the map).
 */
export function layoutReader(read: () => Promise<KeyLayout | null>, apply: (layout: KeyLayout | null) => void): () => Promise<void> {
  let latest = 0
  let goodAt = 0
  return async () => {
    const mine = ++latest
    const layout = await read()
    if (layout !== null) {
      // A map the browser gave is never lost to a read that was refused, only to a newer map.
      if (mine < goodAt) return
      goodAt = mine
      apply(layout)
      return
    }
    // A refused read says nothing when a map is already known, or when a newer read is on its way.
    if (goodAt > 0 || mine !== latest) return
    apply(null)
  }
}

/** A position-based token (`KeyQ`) as written on the key: the layout's character in capitals, else the letter of the code. */
export function positionKey(code: string, layout: KeyLayout | null = null): string {
  const named = layout?.get(code)
  if (named && named.length === 1) return named.toUpperCase()
  if (code === 'Period') return '.'
  if (code === 'Comma') return ','
  if (code === 'BracketLeft') return '['
  if (code === 'BracketRight') return ']'
  if (code === 'Minus') return '-'
  if (code === 'Equal') return '='
  return code.replace(/^Key/, '')
}

/** The keys of the first octave of musical typing as the layout writes them: "A W S E D F T G Y H U J K" on QWERTY, "Q Z S E D F T G Y H U J K" on AZERTY. */
export function noteKeysText(layout: KeyLayout | null): string {
  return NOTE_KEY_CODES.map((code) => positionKey(code, layout)).join(' ')
}

/** What the texts that name the step entry's keys fill their holes with (the "?" list and the step entry's tooltip). */
export function stepKeyParams(layout: KeyLayout | null): Record<string, string> {
  return {
    rest: positionKey('Period', layout),
    lengthen: positionKey('Comma', layout),
    velDown: positionKey('BracketLeft', layout),
    velUp: positionKey('BracketRight', layout),
  }
}

/** What the Keyboard tab's help fills its holes with: the same keys as the "?" list, from the same functions. */
export function keyHelpParams(layout: KeyLayout | null): Record<string, string> {
  return {
    notes: noteKeysText(layout),
    down: positionKey(OCTAVE_DOWN_CODE, layout),
    up: positionKey(OCTAVE_UP_CODE, layout),
  }
}

/** A key token as the platform writes it. A token `Key<X>` is a key by position, written as the layout names it. */
export function keyLabel(token: KeyToken, mac: boolean = isMac(), layout: KeyLayout | null = null): string {
  if (token === 'Mod') return mac ? 'Cmd' : 'Ctrl'
  if (token === 'Alt') return mac ? 'Option' : 'Alt'
  if (/^(Key[A-Z]|Period|Comma|BracketLeft|BracketRight|Minus|Equal)$/.test(token)) return positionKey(token, layout)
  return token
}

/**
 * A lettered shortcut's key as written: the letter when it follows the layout; when it fell back to its position, the
 * character the layout has there, unless that is a letter of another script (a Cyrillic or Greek map), where the Latin
 * letter stays, as the fixed texts and the legends of such keyboards write it.
 */
function letteredLabel(letter: MnemonicLetter, layout: KeyLayout): string {
  const code = mnemonicCode(letter)
  if (code === `Key${letter}` && !layout.get(code)?.match(/^[ -~]$/)) return letter
  return positionKey(code, layout)
}

/**
 * The keys of a chord as written, one text per key. A letter after Alt is a lettered shortcut (#1090): it follows the
 * character of the layout, so it is written as the letter; where the layout map is known but the letter fell back to its
 * QWERTY position (`bindMnemonicKeys`), the key that acts is written as the layout names it, never the letter.
 */
export function chordLabels(chord: readonly KeyToken[], mac: boolean = isMac(), layout: KeyLayout | null = null): string[] {
  const lettered = chord.includes('Alt')
  return chord.map((token) =>
    lettered && layout && (MNEMONIC_LETTERS as readonly string[]).includes(token)
      ? letteredLabel(token as MnemonicLetter, layout)
      : keyLabel(token, mac, layout),
  )
}

/** A chord as one phrase for tooltips and screen readers: "Ctrl+Shift+Z". */
export function chordText(chord: readonly KeyToken[], mac: boolean = isMac(), layout: KeyLayout | null = null): string {
  return chordLabels(chord, mac, layout).join('+')
}

/** A tooltip or label with its shortcut: "Play (Space)". */
export function withShortcut(text: string, chord: readonly KeyToken[], mac: boolean = isMac(), layout: KeyLayout | null = null): string {
  return `${text} (${chordText(chord, mac, layout)})`
}

/** One key's spelling made comparable: `Esc` is `Escape`, `Page Up` is `PageUp`, `KeyQ` is `Q`, case aside. */
function keyId(token: KeyToken): string {
  const key = token
    .replace(/\s/g, '')
    .replace(/^Key(?=[A-Z]$)/, '')
    .toLowerCase()
  return key === 'esc' ? 'escape' : key
}

/** A chord as one comparable string: the modifiers in a fixed order, then the key. `Alt+Shift+←` and `Shift+Alt+←` are one chord, as are `Esc` and `Escape`. */
export function chordId(chord: readonly KeyToken[]): string {
  const order = ['Mod', 'Alt', 'Shift']
  const mods = order.filter((m) => chord.includes(m))
  const keys = chord.filter((token) => !order.includes(token)).map(keyId)
  return [...mods, ...keys].join('+')
}

/** Two shortcuts that press the same chord in the same scope: one key cannot do two things there. */
export interface ShortcutConflict {
  scope: string
  chord: string
  labels: MessageKey[]
}

/**
 * Every chord that two shortcuts press in the same place (#109): two lines of one scope with the same chord (the same chord
 * listed twice by one line counts too), or a line of a focus scope with the chord of a `global` line without saying it
 * `shadows` it (a global key quietly taken over). Lines of two different focus scopes (a clip and the free cursor, both
 * moved by the arrows) are never in the same place at once: they do not conflict. Empty when the registry is consistent.
 */
export function shortcutConflicts(groups: readonly ShortcutGroup[] = SHORTCUT_GROUPS): ShortcutConflict[] {
  const seen = new Map<string, ShortcutConflict>()
  const conflicts = new Map<string, ShortcutConflict>()
  const globals = new Map<string, MessageKey>()
  const lines = groups.flatMap((g) => g.shortcuts.map((shortcut) => ({ shortcut, scope: shortcut.scope ?? g.scope })))
  for (const { shortcut, scope } of lines) {
    for (const chord of shortcut.chords) {
      const id = chordId(chord)
      const key = `${scope}\u0000${id}`
      const first = seen.get(key)
      if (!first) {
        seen.set(key, { scope, chord: id, labels: [shortcut.label] })
        if (scope === 'global') globals.set(id, shortcut.label)
        continue
      }
      first.labels.push(shortcut.label)
      conflicts.set(key, first)
    }
  }
  for (const { shortcut, scope } of lines) {
    if (scope === 'global' || shortcut.shadows) continue
    for (const chord of shortcut.chords) {
      const id = chordId(chord)
      const global = globals.get(id)
      if (global !== undefined)
        conflicts.set(`shadow\u0000${scope}\u0000${id}\u0000${shortcut.label}`, { scope: `global/${scope}`, chord: id, labels: [global, shortcut.label] })
    }
  }
  return [...conflicts.values()]
}

/** The chords of one line of the registry, by its label. */
export function labelChords(label: MessageKey, groups: readonly ShortcutGroup[] = SHORTCUT_GROUPS): (readonly KeyToken[])[] {
  return groups.flatMap((g) => g.shortcuts.filter((s) => s.label === label).flatMap((s) => s.chords))
}

/** The keys of one line of the registry as the palette writes them ("Alt+Z", chords joined by " / "). */
export function labelShortcutText(
  label: MessageKey,
  mac: boolean = isMac(),
  layout: KeyLayout | null = null,
  groups: readonly ShortcutGroup[] = SHORTCUT_GROUPS,
): string {
  return labelChords(label, groups)
    .map((chord) => chordText(chord, mac, layout))
    .join(' / ')
}

/** The chords the command palette shows for a catalogue command: those of the shortcut `SHORTCUT_COMMANDS` names for it. */
export function commandChords(
  name: string,
  groups: readonly ShortcutGroup[] = SHORTCUT_GROUPS,
  commands: Readonly<Record<string, MessageKey>> = SHORTCUT_COMMANDS,
): (readonly KeyToken[])[] {
  const label = commands[name]
  return label === undefined ? [] : labelChords(label, groups)
}

/** The keys of a catalogue command as the palette writes them ("Ctrl+Z", chords joined by " / "), or an empty text when no shortcut runs it. */
export function commandShortcutText(
  name: string,
  mac: boolean = isMac(),
  layout: KeyLayout | null = null,
  groups: readonly ShortcutGroup[] = SHORTCUT_GROUPS,
  commands: Readonly<Record<string, MessageKey>> = SHORTCUT_COMMANDS,
): string {
  return commandChords(name, groups, commands)
    .map((chord) => chordText(chord, mac, layout))
    .join(' / ')
}
