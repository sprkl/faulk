/**
 * Computer keyboard as a piano. Keys are matched by physical position
 * (`KeyboardEvent.code`), so the layout is the same on QWERTY and AZERTY.
 *
 * The computer keyboard plays in every view (#361); the order in which a key is shared is `playsNote`.
 *
 * The rule between playing and shortcuts (UI-3): no shortcut fires while the keyboard plays, meaning no
 * key does both: a played key never fires a shortcut, and a shortcut never plays a note. A shortcut
 * pressed while a note is held still works (undo stays reachable); the held note goes on.
 * - A played key is a bare letter or Semicolon (the keys of `KEY_OFFSETS`, plus Z and X for the octave).
 * - An application shortcut never uses a bare letter that plays: it carries Ctrl or Cmd (`historyShortcut`, `saveShortcut`), or is
 *   a key that plays nothing (F2 to rename, Escape, Enter, the arrows, Delete, and the four letters outside `KEY_OFFSETS`
 *   that are shortcuts: Q in the piano roll, I and R on an automation lane, #769, C on an automation point, #881).
 * - So playing ignores any event with Ctrl, Cmd or Alt held (`ignoreKeyEvent`) and the shortcuts ignore
 *   bare letters; a new shortcut must keep to this, and `keyboard.test.ts` enumerates both sides.
 */

/** Semitone offset from C of each key, two rows like a piano. */
const KEY_OFFSETS: Record<string, number> = {
  KeyA: 0,
  KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyF: 5,
  KeyT: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyK: 12,
  KeyO: 13,
  KeyL: 14,
  KeyP: 15,
  Semicolon: 16,
}

export const MIN_OCTAVE = 0
export const MAX_OCTAVE = 8
export const DEFAULT_OCTAVE = 4
/** The octave that puts the drum sounds (notes 36 to 46: kick A, snare S, clap E, closed hat T, open hat U) on the key row. */
export const DRUMS_OCTAVE = 2

/** The octave the keyboard starts at for a track whose instrument is of this kind (`faulk.drums` or any other, or none). */
export function defaultOctave(instrumentKind: string | null): number {
  return instrumentKind === 'faulk.drums' ? DRUMS_OCTAVE : DEFAULT_OCTAVE
}

/**
 * The key that toggles musical typing (#470): the key left of 1 (` on QWERTY, ² on AZERTY), by position.
 * It plays nothing and no browser or page shortcut uses it bare, so it needs no modifier and is not a letter.
 */
export const TYPING_TOGGLE_CODE = 'Backquote'

/**
 * The application shortcuts that need no modifier, by `KeyboardEvent.key` (Space by `code`): F2 renames
 * a track (in its inspector), Escape cancels (a rename, the add-track menu, a tempo edit), Enter confirms a rename or a
 * tempo, the arrows step the tempo field, Space plays and stops the transport. With the time grid
 * focused, Left and Right scroll, Home goes to the start, plus and minus (and the keys that share
 * them) zoom, bare or with Ctrl or Cmd (#471: Ctrl keeps the browser's page zoom off while the grid has the focus). On the selected track's row of the arrangement (#471), Enter opens the field that types its volume (F2 renames the track, #625), and a digit, a sign or a decimal point opens it with that key typed (`views/arrangement/lane-keys.ts`); the row's height handle moves with Up and Down (Shift for a big step), Home and End, and Enter gives back the default height. Digits play nothing. With a clip of the timeline or a note of the piano roll focused (their named cells, #471, `roving.ts`), the arrows move between them, Shift+arrows extend the selection, Alt+arrows move the selection (Alt+Up and Down transpose notes, Alt+Shift+Left and Right lengthen or shorten them by the drawing step, #623), Enter opens a clip in the piano roll (on that placement: its origin, play position and entry in the clip list, #494) or selects and sounds a note (Space too; in the piano roll a bare arrow leaves the selection as it is, #771), Home and End take the piano roll's free cursor to the start and the end of the clip (on a placement of the timeline, they go to the first and the last placement of its track, #1105; Alt+Shift+Left and Right from the timeline's free cursor act on the selected placements) and Ctrl or Cmd + Left and Right move it by a bar, and Delete or Backspace removes the selection. Free cursor (#494): the timeline and the piano roll each have a cursor cell (a track and a tick; a pitch and a tick), the only cell in the tab order when they hold no clip or note; Escape on a clip or a note frees the cursor there (Escape again clears the selection); the arrows move it by the snap step, never finer than a beat, in the timeline (the drawing step in the roll) and by a track or a semitone, Shift+Left and Right by a bar (Shift+Up and Down by an octave in the roll); Enter on it creates a clip of one bar on a MIDI track (`clip.create`) or a note of the piano roll's Length field (`clip.notes.add`, #623), then focuses it, or focuses the clip or note already under it. Velocity (#494): in the piano roll, Page Up and Page Down raise and lower the velocity of the selection (or of the focused note) by 10, by 1 with Shift, kept in 1–127, as one `clip.notes.update`; the new value is said. Undo and redo (Ctrl or Cmd + Z, Shift or Y) are said in the live regions of the timeline and the piano roll ("Undone: Add notes"). With the launch grid focused, the arrows move between cells, and a scene's name is renamed with F2 (Enter confirms, Escape cancels, as for a track); on a clip, F2 renames it, Delete and Backspace remove it, and Ctrl or Cmd + C then + V copies it into an empty cell. With the piano roll focused, Delete and Backspace remove the selected notes, Escape clears the
 * selection, Ctrl or Cmd + A selects all, Ctrl or Cmd + C, X and V copy, cut and paste notes (pasted at the focused note or free cursor, #771, else at the play position of the clip), Ctrl or Cmd + D duplicates the selection right after itself, Alt+R selects the notes that start in the bar of the focused note or free cursor (again: and the next bar) and Alt+C those that start at the focused note's instant (#1098: Alt alone, by position), and Up and Down transpose it by a semitone (an octave with Shift). Q quantizes the selection (or the whole clip), by position (`isQuantizeKey`): it is a bare letter that is a shortcut, because it plays nothing and Ctrl + Q belongs to the browser. On an automation lane's head or one of its points (#769, `views/arrangement/automation/keys.ts`), I (or Insert) opens the field of a point at the playhead and R the "Ramp to…" dialog, by position: two more bare letters that are shortcuts, for the same reason (neither plays a note); on a point, the arrows go from point to point, Home and End to the first and the last (a point's cell, not the piano roll's cursor), Enter types its value, Delete or Backspace removes it, Up and Down change its value by a step (Shift: a big one; Alt+Up and Down too, #1088), Alt+Left and Right move it by the snap step, C gives it the next curve and Shift+C the previous one (#881: the fourth bare letter that is a shortcut, C plays no note either), and Escape goes back to the lane's head. With a continuous control (`Slider`) focused, the arrows (with Ctrl, Cmd on macOS, for a fine step), Page Up, Page Down, Home and End move it and Delete and Backspace put its default value back (`continuous.ts`), Enter opens a field to type its value (Enter applies, Escape cancels; the field takes every key without Ctrl or Cmd); Tab closes its menu. With the bottom panel's handle focused (a separator), Up and Down resize the panel (Shift for a big step), Home and End go to its smallest and largest size, and Enter folds or unfolds it. The key left of 1 (Backquote, `TYPING_TOGGLE_CODE`) toggles musical typing (#470): with it off, the playing keys play nothing; it is not listed here, because it must not make a mouse-focused slider keyboard-focused. None of them plays a note: the playing keys are letters and Semicolon. Step entry in the piano roll (#882, `views/piano-roll/step-entry.ts`) adds keys that play nothing and are not in this list: Period (rest) and Comma (lengthen the last step), by position, BracketLeft and BracketRight (lower and raise the writing velocity; with Shift, the previous and next step length, #1097; Shift + a letter writes an accented note), and Alt+E (the mode); its Backspace removes the last step written instead of the selection.
 */
export const BARE_SHORTCUT_CODES: readonly string[] = [
  'F2',
  'Escape',
  'Enter',
  'ArrowUp',
  'ArrowDown',
  'Space',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  '+',
  '=',
  '-',
  '_',
  'Delete',
  'Backspace',
  'PageUp',
  'PageDown',
  'End',
  'Tab',
]

/** The key that quantizes in the piano roll (#523): Q by position (`KeyQ`); no modifier, no repeat. It plays nothing (`KEY_OFFSETS` has no Q). */
export const QUANTIZE_CODE = 'KeyQ'
export function isQuantizeKey(event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat'>): boolean {
  return event.code === QUANTIZE_CODE && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !event.repeat
}

// Step entry in the piano roll (#882, `views/piano-roll/step-entry.ts`): while that mode is on the playing keys write notes at the
// roll's cursor instead of sounding live (`UiStore.stepEntry`; Z and X still move the octave). Its own keys are not in
// `KEY_OFFSETS` and not letters: Period is a rest, Comma lengthens the last step, Backspace removes it; Alt+E switches the mode.

/** Every physical key that plays a note, for the rule above. */
export const PLAYING_KEYS: readonly string[] = Object.keys(KEY_OFFSETS)

/** MIDI note for a key at an octave (C4 = 60), or null when the key plays nothing. */
export function noteForKey(code: string, octave: number): number | null {
  const offset = KEY_OFFSETS[code]
  if (offset === undefined) return null
  const note = (octave + 1) * 12 + offset
  return note >= 0 && note <= 127 ? note : null
}

/** The keys of the first octave of musical typing (C to the next C), in pitch order: what the help names. */
export const NOTE_KEY_CODES: readonly string[] = Object.entries(KEY_OFFSETS)
  .filter(([, offset]) => offset <= 12)
  .sort((a, b) => a[1] - b[1])
  .map(([code]) => code)

/** The octave keys (down, up), by physical position. */
export const OCTAVE_DOWN_CODE = 'KeyZ'
export const OCTAVE_UP_CODE = 'KeyX'

/**
 * The Alt shortcuts named by a letter follow the character, not the position (#1090). "Alt+M" is the key the user reads as M:
 * on AZERTY, the key at the position QWERTY calls `Semicolon`. The browser's layout map (`navigator.keyboard.getLayoutMap()`)
 * says which `KeyboardEvent.code` carries each character; without it (Firefox, Safari), or when the character is on no key,
 * the shortcut keeps its QWERTY position. The bare keys (musical typing, quantize, the automation lanes) and the Period and
 * Comma pair stay by position, named by the map (`positionKey`).
 */
export const MNEMONIC_LETTERS = ['A', 'B', 'C', 'E', 'G', 'K', 'L', 'M', 'N', 'P', 'R', 'T', 'Z'] as const
export type MnemonicLetter = (typeof MNEMONIC_LETTERS)[number]

/** What the layout map is asked: the character a code types, or undefined. */
export interface CodeNames {
  get(code: string): string | undefined
}

/** Where a character can sit on any layout: the letter rows, the punctuation keys and the digit row (a map has no other codes). */
const SEARCHED_CODES: readonly string[] = [
  ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => `Key${c}`),
  'Semicolon',
  'Quote',
  'BracketLeft',
  'BracketRight',
  'Backquote',
  'Backslash',
  'IntlBackslash',
  'Slash',
  'Minus',
  'Equal',
  ...'0123456789'.split('').map((d) => `Digit${d}`),
  'Comma',
  'Period',
]
/** The positions other Alt shortcuts keep for themselves: a letter that the layout puts there keeps its QWERTY position instead. */
const RESERVED_CODES: ReadonlySet<string> = new Set([
  'Period',
  'Comma',
  'BracketLeft',
  'BracketRight',
  'Minus',
  'Equal',
  'PageUp',
  'PageDown',
  ...'0123456789'.split('').map((d) => `Digit${d}`),
])

const defaultCodes = (): Record<MnemonicLetter, string> => Object.fromEntries(MNEMONIC_LETTERS.map((l) => [l, `Key${l}`])) as Record<MnemonicLetter, string>
let mnemonicCodes: Record<MnemonicLetter, string> = defaultCodes()

/** The `KeyboardEvent.code` that an Alt shortcut named by this letter listens to. */
export function mnemonicCode(letter: MnemonicLetter): string {
  return mnemonicCodes[letter]
}

/**
 * Binds the lettered Alt shortcuts to the layout: each letter to the one code that types it. A letter the map does not give,
 * gives twice, gives on a reserved position, or that would land on the same code as another letter, keeps its QWERTY
 * position (all of them, on a clash, so two shortcuts never share a key). `null` goes back to the positions.
 */
export function bindMnemonicKeys(layout: CodeNames | null): void {
  const next = defaultCodes()
  if (layout) {
    for (const letter of MNEMONIC_LETTERS) {
      const found = SEARCHED_CODES.filter((code) => layout.get(code)?.toLowerCase() === letter.toLowerCase())
      const code = found.length === 1 ? found[0] : undefined
      if (code !== undefined && !RESERVED_CODES.has(code)) next[letter] = code
    }
    if (new Set(Object.values(next)).size !== MNEMONIC_LETTERS.length) Object.assign(next, defaultCodes())
  }
  mnemonicCodes = next
}

/** Octave change for the octave keys, by physical position. */
export function octaveStep(code: string): -1 | 1 | 0 {
  if (code === OCTAVE_DOWN_CODE) return -1
  if (code === OCTAVE_UP_CODE) return 1
  return 0
}

export function clampOctave(octave: number): number {
  return Math.min(MAX_OCTAVE, Math.max(MIN_OCTAVE, octave))
}

/** Input types where the user types text: letters must not play notes there. */
const TEXT_INPUT_TYPES = new Set(['text', 'search', 'number', 'email', 'password', 'tel', 'url', 'date', 'time'])

/**
 * True when the event must not play: key repeat, modifier held, or typing text.
 * Knobs and faders (`role="slider"`), range inputs, buttons, radios and checkboxes keep the keyboard playing,
 * so a sound can be tweaked with the mouse while notes are held.
 */
export function ignoreKeyEvent(event: Pick<KeyboardEvent, 'repeat' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target'>): boolean {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return true
  return isTextTarget(event.target)
}

/** True when the event's target is a field where the user types text (the browser's own shortcuts apply there). */
export function isTextTarget(eventTarget: EventTarget | null): boolean {
  const target = eventTarget as HTMLElement | null
  if (!target || typeof target.closest !== 'function') return false
  if (target.closest('textarea, select, [contenteditable=""], [contenteditable="true"]')) return true
  return target instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(target.type)
}

/**
 * True for the `input` event of the browser's own text undo or redo (`historyUndo`, `historyRedo`). A field that applies its text
 * when it loses the focus must not count that text as the user's edit (#1175): the browser can restore an old text in a field
 * that was not being edited, and applying it would be a command nobody asked for.
 */
export function isHistoryInput(event: Event): boolean {
  const type = (event as InputEvent).inputType
  return typeof type === 'string' && type.startsWith('history')
}

/**
 * True when the event's target is a field where the user edits text: `isTextTarget` without the select. A select has no text
 * to undo, so the browser's undo there would act on the last edited field of the page (#1175).
 */
export function isTextEditTarget(eventTarget: EventTarget | null): boolean {
  const target = eventTarget as HTMLElement | null
  if (!target || typeof target.closest !== 'function') return false
  if (target.closest('select')) return false
  return isTextTarget(eventTarget)
}

/** The elements that have a Space meaning of their own: Space presses a button or a link, ticks a box, opens a select, types in a field. */
const SPACE_CONTROLS = 'button, input, select, textarea, [contenteditable], a, [role="slider"]'

/** A list row's head: a button that names its row, with no Space action of its own. It never keeps Space, whatever gave it the focus (#1223). */
const ROW_HEAD = '[data-space="transport"]'

/**
 * The element the mouse (or a touch) gave the focus to, until the focus moves. `:focus-visible` cannot tell
 * this: a browser turns it on at the first key press, Space included, on a button the mouse just clicked.
 */
let pointerFocused: Element | null = null
/** The last device the user acted with: a focus that follows a pointer press (even from a script, in a click handler, or on a window refocus) is the pointer's. */
let lastInput: 'pointer' | 'keyboard' = 'keyboard'
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'])

/**
 * Starts following where the focus came from: the last input before it was a pointer press (mouse, touch,
 * pen) or a key (Tab, arrows; Space and modifiers do not count). Returns the function that stops it.
 * `spaceTogglesTransport` reads it.
 */
export function trackFocusOrigin(doc: Document = document): () => void {
  const down = (event: Event) => {
    lastInput = 'pointer'
    // A press on the element that already has the focus gives no focus event: it is pointer-focused from now on.
    const active = doc.activeElement
    pointerFocused = active && active !== doc.body && active.contains(event.target as Node | null) ? active : null
  }
  const key = (event: KeyboardEvent) => {
    if (event.code !== 'Space' && !MODIFIER_KEYS.has(event.key)) {
      lastInput = 'keyboard'
      // A UI-shortcut key on an already-focused slider reasserts the keyboard origin even when no
      // focusin fires (e.g. after Slider.closeMenu() → root.focus() while pointer was the last input).
      // Without this, pointerFocused stays stale and Space incorrectly toggles the transport.
      // Scoped to sliders (role="slider"): other controls (buttons, links) may receive shortcut keys
      // whose side effect focuses them back (e.g. Escape on a menu returning focus to its trigger)
      // without meaning that the user switched to keyboard navigation.
      // Checked against BARE_SHORTCUT_CODES (not "!isMusicalKey"): unmapped letters (KeyV, KeyB…)
      // and digits are neither playing keys nor UI shortcuts and must not switch the origin.
      // Note: BARE_SHORTCUT_CODES is compared against event.code; '+', '=', '-', '_' in the list
      // are key values (Equal/Minus are the codes) and will never match, which is correct.
      // Only the modifier keys' own keydowns are excluded above; a chord (Alt+ArrowLeft, Ctrl+Delete) is
      // not a bare shortcut: the slider ignores it, so it must not switch the origin either.
      // Playing keys (KEY_OFFSETS, Z/X) are absent from BARE_SHORTCUT_CODES: a mouse-used knob
      // keeps playing notes even when a musical key is pressed on it.
      if (!event.altKey && !event.ctrlKey && !event.metaKey && (BARE_SHORTCUT_CODES as readonly string[]).includes(event.code)) {
        const active = doc.activeElement
        if (active && active !== doc.body && pointerFocused === active && active.getAttribute('role') === 'slider') {
          pointerFocused = null
        }
      }
    }
  }
  const focus = (event: Event) => {
    pointerFocused = lastInput === 'pointer' ? (event.target as Element) : null
  }
  doc.addEventListener('pointerdown', down, true)
  doc.addEventListener('keydown', key, true)
  doc.addEventListener('focusin', focus, true)
  return () => {
    doc.removeEventListener('pointerdown', down, true)
    doc.removeEventListener('keydown', key, true)
    doc.removeEventListener('focusin', focus, true)
    pointerFocused = null
    lastInput = 'keyboard'
  }
}

/** Whether the keyboard (or a script) put the focus on this control, as opposed to the mouse. */
function keyboardFocused(element: Element): boolean {
  return element !== pointerFocused
}

/**
 * Whether Space toggles the transport (play, or pause at the same position) for a key event aimed at
 * this target. It does everywhere, except where Space already means something:
 * - a field where text is typed, a select or a contenteditable always keeps it, however it got the focus;
 * - a row head (`data-space="transport"`) never keeps it: it has no Space action (a track's name selects it, a scene's name renames with F2);
 * - any other control (button, link, checkbox, knob, slider) keeps it only when the keyboard put the
 *   focus there (Tab, arrows), so keyboard navigation stays usable. A control the mouse clicked keeps the
 *   focus but not Space, otherwise a click on a tab or a track header would silence the space bar.
 * `focusVisible` is injectable for tests; by default it asks `trackFocusOrigin`.
 */
export function spaceTogglesTransport(target: EventTarget | null, focusVisible: (element: Element) => boolean = keyboardFocused): boolean {
  const element = target as Element | null
  if (!element || typeof element.closest !== 'function') return true
  if (isTextTarget(element)) return false
  // A row head (the name of a track, of a mixer strip or of a scene) has no use for Space: Space plays (#1223).
  if (element.closest(ROW_HEAD) !== null) return true
  const control = element.closest(SPACE_CONTROLS)
  return control === null || !focusVisible(control)
}

/** Where a key means something of its own whoever focused it: a menu (or the button that opened it), a dialog, a spin box (#361). */
const OWN_KEYS_AREAS = '[role="menu"], [role="dialog"], [role="spinbutton"], [aria-haspopup][aria-expanded="true"]'

/** The containers whose children move with the keys (roving grids, menus, radio groups, tabs, toolbars, lists, trees). */
const OWN_KEY_CONTAINERS =
  '[role="grid"], [role="treegrid"], [role="menu"], [role="menubar"], [role="radiogroup"], [role="listbox"], [role="tablist"], [role="toolbar"], [role="tree"]'

/**
 * A plain push button: a `button` with no role of its own (or `button`) outside the containers above. It uses Space and
 * Enter only, so the letters do not belong to it: the engine pill that gave the focus back after its dialog closed
 * must not silence the keyboard (#472). A radio, a tab, a menu item, a cell of a roving grid keeps its keys.
 */
export function isPlainButton(control: Element): boolean {
  if (!control.matches('button')) return false
  const role = control.getAttribute('role')
  if (role !== null && role !== 'button') return false
  return control.closest(OWN_KEY_CONTAINERS) === null
}

/**
 * Whether a key event plays a note (or steps the octave) in whatever view is shown (#361). A key is checked against these
 * owners, in this order; the first that claims it wins, and a key nobody claims plays:
 * 1. a key with Ctrl, Cmd or Alt is a shortcut, a repeat is no new note (`ignoreKeyEvent`), and a key a view's handler took
 *    (`preventDefault`) before it reached the window is that view's editing shortcut (no view reads a letter today: this guards a future one);
 * 2. a text field, a select or a contenteditable keeps every key (`ignoreKeyEvent`);
 * 3. a menu (or the button that opened it), a dialog, a spin box keeps every key, however the focus got there, and so does
 *    the whole page while a modal dialog is open;
 * 4. a control the keyboard focused (Tab, arrows: a link, checkbox, radio, knob or slider) keeps its own keys, the rule of
 *    Space (`spaceTogglesTransport`); a plain push button (`isPlainButton`) does not: it keeps Space and Enter only, so the
 *    letters play on it, whoever focused it (the focus a closed dialog gives back to its button, #472); a control the mouse clicked does not, so a sound can be tweaked with the mouse while
 *    notes are played. A control focused by a script after a key (a menu giving the focus back) counts as keyboard-focused.
 *    Exception (#415, option A): a UI-shortcut key (`BARE_SHORTCUT_CODES`: arrows, Delete, Backspace…) pressed on a
 *    mouse-focused slider reasserts keyboard origin (`trackFocusOrigin`), after which letters no longer play on that
 *    slider until the next pointer press. Musical keys (`KEY_OFFSETS`, Z/X) and unmapped letters never change the origin.
 * `focusVisible` is injectable for tests; by default it asks `trackFocusOrigin`.
 */
export function playsNote(
  event: Pick<KeyboardEvent, 'repeat' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target' | 'defaultPrevented'>,
  focusVisible: (element: Element) => boolean = keyboardFocused,
): boolean {
  if (ignoreKeyEvent(event) || event.defaultPrevented) return false
  const element = event.target as Element | null
  if (!element || typeof element.closest !== 'function') return true
  if (element.closest(OWN_KEYS_AREAS) || element.ownerDocument?.querySelector('[aria-modal="true"]')) return false
  const control = element.closest(SPACE_CONTROLS)
  return control === null || isPlainButton(control) || !focusVisible(control)
}

/**
 * Save asked by the keyboard (Ctrl or Cmd + S, with Shift for save as), or null. Unlike undo, it also
 * fires inside a text field: there the browser would offer to save the page as a file, which is
 * never what a musician means. It carries Ctrl or Cmd, so it never plays a note.
 */
export function saveShortcut(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): 'save' | 'save_as' | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== 's') return null
  return event.shiftKey ? 'save_as' : 'save'
}

/**
 * The command palette asked by the keyboard (#108): Ctrl or Cmd + K, in every view, not from a text field (so a field's own
 * Ctrl+K is left alone). It carries Ctrl or Cmd, so it never plays a note; the browser's search-bar focus is taken.
 */
export function paletteShortcut(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat' | 'target'>): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && !event.repeat && event.key.toLowerCase() === 'k' && !isTextTarget(event.target)
}

/**
 * "Go to" asked by the keyboard (#554): Ctrl or Cmd + G, in every view, not from a text field (so the open field's own
 * Ctrl+G is left alone). It carries Ctrl or Cmd, so it never plays a note; the browser's find-next is taken.
 */
export function gotoShortcut(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat' | 'target'>): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && !event.repeat && event.key.toLowerCase() === 'g' && !isTextTarget(event.target)
}

/**
 * "Loop bars" asked by the keyboard (#1171): Ctrl or Cmd + Shift + G, in every view, not from a text field. The Shift variant of "Go to":
 * the browser's find-previous is taken. It carries Ctrl or Cmd, so it never plays a note.
 */
export function loopShortcut(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat' | 'target'>): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && event.shiftKey && !event.repeat && event.key.toLowerCase() === 'g' && !isTextTarget(event.target)
}

/**
 * The chord of "Repeat until" in the arrangement (#555): Ctrl or Cmd + Shift + R. The browser reloads the page on it, so the
 * arrangement cancels it whenever it is shown, whatever has the focus (a text field and an open dialog included); it opens the
 * field only outside a text field and a dialog. In the piano roll the same chord repeats the selected notes end to end (#710):
 * the roll takes it on its root element and stops it there, so the arrangement never sees a press made in the roll.
 */
export function repeatShortcut(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): boolean {
  return (event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() === 'r'
}

/**
 * The chord of "Lengthen to" in the arrangement (#915): Ctrl or Cmd + Shift + L. Like "Repeat until" it is cancelled whenever the
 * arrangement is shown, and opens the field only outside a text field and a dialog.
 */
export function lengthenShortcut(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): boolean {
  return (event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() === 'l'
}

/**
 * The piano roll's "Generate" (#694): Alt+G, the key that types G. Alt alone (never a bare letter: G plays a note), no repeat, nothing
 * from a text field (a second press while the generator is open does nothing). Playing ignores every Alt event
 * (`ignoreKeyEvent`), so it plays nothing.
 */
export function generateShortcut(event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat' | 'target'>): boolean {
  return event.code === mnemonicCode('G') && event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.repeat && !isTextTarget(event.target)
}

/**
 * "Go to the placement" from the piano roll (#944): Alt+P, the key that types P. Alt alone (never a bare letter: P plays a note), no
 * repeat, nothing from a text field. Playing ignores every Alt event (`ignoreKeyEvent`), so it plays nothing.
 */
export function placementShortcut(event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat' | 'target'>): boolean {
  return event.code === mnemonicCode('P') && event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.repeat && !isTextTarget(event.target)
}

/**
 * Selecting notes by time in the piano roll (#1098): Alt+R selects the notes that start in the bar of the focused note or of the
 * free cursor, and adds the next bar at each press; Alt+C selects the notes that start at the same instant as the focused
 * note (the chord). The keys that type R and C (`mnemonicCode`), Alt alone (never a bare letter: R and C play notes), no repeat, nothing from a text field.
 * Playing ignores every Alt event (`ignoreKeyEvent`), so neither plays a note.
 */
const timeSelection = (event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat' | 'target'>, code: string): boolean =>
  event.code === code && event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.repeat && !isTextTarget(event.target)
export const selectBarShortcut = (event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat' | 'target'>): boolean =>
  timeSelection(event, mnemonicCode('R'))
export const selectChordShortcut = (event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat' | 'target'>): boolean =>
  timeSelection(event, mnemonicCode('C'))

/**
 * The piano roll's row height (#1102): Alt+Equal makes the rows taller, Alt+Minus shorter (1 or -1; the keys of the plus and the
 * minus signs, by position, as the arrangement's Alt+Period and Alt+Comma make its tracks taller and shorter). Alt alone (never a bare
 * key), nothing from a text field; a held key goes on, as the track height's does. Playing ignores every Alt event (`ignoreKeyEvent`).
 */
export function rowHeightShortcut(event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'target'>): 1 | -1 | null {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || isTextTarget(event.target)) return null
  return ROW_HEIGHT_CODES[event.code] ?? null
}
/** The codes of `rowHeightShortcut`, always with Alt (so not bare shortcuts). */
const ROW_HEIGHT_CODES: Readonly<Record<string, 1 | -1>> = { Equal: 1, Minus: -1 }

/**
 * Undo or redo asked by the keyboard (Ctrl or Cmd + Z, Shift for redo, Ctrl + Y), or null. Never inside a text field being
 * edited (the browser's own undo stays there); with the focus on any other control, a select included (#1175), it is Faulk's.
 */
export function historyShortcut(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'target'>): 'undo' | 'redo' | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || isTextEditTarget(event.target)) return null
  const key = event.key.toLowerCase()
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo'
  if (key === 'y' && !event.shiftKey) return 'redo'
  return null
}

/**
 * The arrangement's keys for its sections and its zoom (#473): Alt+K adds a section marker at the playhead's bar,
 * Alt+Page Up and Alt+Page Down jump to the previous and the next marker, Alt+Z shows the whole song, Alt+N creates an empty clip at the playhead on the selected track (#852). Alt+L folds or
 * unfolds the selected track, Alt+Shift+L every track, Alt+Shift+A every open automation lane or opens again the ones it folded (#1095), Alt+Shift+G loops the selected clips (#1171), Alt with the Period and Comma keys (by position) makes the selected track taller or shorter (#198), Never bare
 * letters (they play notes in musical typing); nothing from a text field.
 */
export function arrangementShortcut(event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'target'>): ArrangementAction | null {
  if (!event.altKey || event.ctrlKey || event.metaKey || isTextTarget(event.target)) return null
  if (event.shiftKey) {
    if (event.code === mnemonicCode('L')) return 'foldAll'
    if (event.code === mnemonicCode('A')) return 'foldLanes'
    return event.code === mnemonicCode('G') ? 'loopSelection' : null
  }
  return arrangementCodes()[event.code] ?? null
}

type ArrangementAction =
  'addMarker' | 'prevMarker' | 'nextMarker' | 'fitSong' | 'newClip' | 'fold' | 'foldAll' | 'foldLanes' | 'taller' | 'shorter' | 'loopSelection'
/**
 * Alt+Shift+M (#201): "Measure level", in every view (#1087: the level panel owns it, so the mixer has it too). The key that types M.
 * Alt+M alone is the bottom panel's size (`layoutShortcut`, which takes no Shift).
 */
export function measureShortcut(event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): boolean {
  return event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.code === mnemonicCode('M')
}

/** The codes of `arrangementShortcut`, always with Alt (so not bare shortcuts). */
const arrangementCodes = (): Readonly<Record<string, ArrangementAction>> => ({
  [mnemonicCode('K')]: 'addMarker',
  [mnemonicCode('N')]: 'newClip',
  PageUp: 'prevMarker',
  PageDown: 'nextMarker',
  [mnemonicCode('Z')]: 'fitSong',
  [mnemonicCode('L')]: 'fold',
  Period: 'taller',
  Comma: 'shorter',
})

/**
 * The layout shortcuts (#472), all with Alt alone (never Ctrl: the browser takes Ctrl+digit for its tabs; never a bare
 * letter: the keys play). Alt+1, Alt+2, Alt+3 show the main views in the registry's order (Arrangement, Grid, Mixer),
 * by the digit row's position; Alt+M, the key that types M, maximises the bottom panel or gives it back its size. Not in a
 * text field. Playing ignores any Alt event (`ignoreKeyEvent`), so none of these plays a note.
 */
export function layoutShortcut(
  event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat' | 'target'>,
): { view: number } | 'panel' | null {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat || isTextTarget(event.target)) return null
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code)
  if (digit) return { view: Number(digit[1]) - 1 }
  return event.code === mnemonicCode('M') ? 'panel' : null
}

/**
 * The device browser (#190): Alt+B, the key that types B. Alt alone (never a bare letter: B plays no note, but the rule is the
 * same for every shortcut), no repeat, nothing from a text field except the browser's own search field, where the
 * same key closes it. Playing ignores every Alt event (`ignoreKeyEvent`), so it plays nothing.
 */
export function browserShortcut(event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat' | 'target'>): boolean {
  if (event.code !== mnemonicCode('B') || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return false
  const target = event.target as HTMLElement | null
  return !isTextTarget(target) || (typeof target?.closest === 'function' && target.closest('[data-browser-search]') !== null)
}

/**
 * Tap tempo (#195): Alt+T, the key that types T. Alt alone (never a bare letter: T plays a note), no repeat (a held key is one tap),
 * nothing from a text field. Playing ignores every Alt event (`ignoreKeyEvent`), so it plays nothing.
 */
export function tapShortcut(event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat' | 'target'>): boolean {
  return isTapChord(event) && !event.repeat && !isTextTarget(event.target)
}

/** The tap chord itself, repeats and text fields included: what a series of taps must not mistake for another key. */
export function isTapChord(event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>): boolean {
  return event.code === mnemonicCode('T') && event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey
}
