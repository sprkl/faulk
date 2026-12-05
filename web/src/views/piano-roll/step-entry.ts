/**
 * Step entry in the piano roll (#882): a mode in which the musical-typing letters write notes at the free cursor
 * (#494) instead of playing live. The pure part: which key means what, and the bookkeeping of the steps written
 * (so that Backspace and the lengthen key know what the last step was). The view sends the commands.
 *
 * Keys, all by position (`KeyboardEvent.code`) so the layout does not matter (Alt+E, the mode's switch, follows the character instead: `mnemonicCode`), none a note, none a shortcut already:
 * - the letters of musical typing write a note at the cursor, of the toolbar's length; the cursor advances by that
 *   length when the last letter held is released, so letters held together are a chord on one step;
 * - Period (".") is a rest: the cursor advances, nothing is written;
 * - Comma (",") lengthens the last step by the toolbar's note length, whatever the snap (a rest included) and puts the cursor at its end;
 * - Backspace removes the last step's note(s) and puts the cursor back where the step began;
 * - Shift + a letter writes the note accented (#1097): the writing velocity plus `ACCENT_BOOST`, between `ACCENT_FLOOR` and 127, that one note only;
 * - "[" and "]" (BracketLeft, BracketRight) lower and raise the writing velocity by `VELOCITY_STEP`; Shift + "[" and "]"
 *   (so "{" and "}") take the previous and the next length of the toolbar's "Length" list (#1097). None is a note, a
 *   shortcut, "+" or "-" (the zoom) or the help; where "+" sits on a bracket key (German layout) the mode wins over the zoom (`beforeZoom`).
 */
import type { Note } from '../../lib/generated/protocol'
import { mnemonicCode, noteForKey } from '../../lib/keyboard'
import { beatTicks, type Signature } from '../transport/time'
import { DRAW_LENGTHS, MAX_VELOCITY, MIN_VELOCITY, stepLengths, writeLength, type Change, type DrawLength } from './roll'

/** The rest key: Period by position. It is no playing key (`KEY_OFFSETS` has none) and no bare shortcut. */
export const REST_CODE = 'Period'
/** The lengthen key: Comma by position. */
export const LENGTHEN_CODE = 'Comma'

/** The velocity keys, by position: "[" lowers and "]" raises the writing velocity (with Shift: the previous and the next length). */
export const VELOCITY_DOWN_CODE = 'BracketLeft'
export const VELOCITY_UP_CODE = 'BracketRight'
/** How much the velocity keys move the writing velocity. */
export const VELOCITY_STEP = 10
/** What Shift + a letter adds to the writing velocity (kept at 127): one accent. */
export const ACCENT_BOOST = 20
/** An accent is never softer than this. */
export const ACCENT_FLOOR = 100

export type StepKey =
  | { kind: 'note'; code: string; accent: boolean }
  | { kind: 'rest' }
  | { kind: 'lengthen' }
  | { kind: 'back' }
  | { kind: 'velocity'; delta: number }
  | { kind: 'length'; direction: -1 | 1 }

type KeyFacts = Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'repeat'>

/** What a key event means while the mode is on, or null: Ctrl, Cmd or Alt make a key a shortcut, and a repeat is no new step. */
export function stepEntryKey(event: KeyFacts): StepKey | null {
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return null
  if (event.code === 'Backspace') return event.shiftKey ? null : { kind: 'back' }
  if (event.code === REST_CODE) return event.shiftKey ? null : { kind: 'rest' }
  if (event.code === LENGTHEN_CODE) return event.shiftKey ? null : { kind: 'lengthen' }
  if (event.code === VELOCITY_DOWN_CODE || event.code === VELOCITY_UP_CODE) {
    const up = event.code === VELOCITY_UP_CODE
    return event.shiftKey ? { kind: 'length', direction: up ? 1 : -1 } : { kind: 'velocity', delta: up ? VELOCITY_STEP : -VELOCITY_STEP }
  }
  return noteForKey(event.code, 4) === null ? null : { kind: 'note', code: event.code, accent: event.shiftKey }
}

/** The velocity of an accented note: the writing velocity plus `ACCENT_BOOST`, at most 127 and at least `ACCENT_FLOOR`. */
export const accentVelocity = (velocity: number): number => Math.max(ACCENT_FLOOR, Math.min(MAX_VELOCITY, velocity + ACCENT_BOOST))

/** The writing velocity moved by `delta`, kept between 1 and 127. */
export const movedVelocity = (velocity: number, delta: number): number => Math.min(MAX_VELOCITY, Math.max(MIN_VELOCITY, velocity + delta))

/**
 * The previous (-1) or next (1) value of the "Length" list by length in ticks, from the length written now (`current`, whatever
 * the setting: "Snap" counts by what it gives). Values equal in ticks to another are skipped; null at either end of the list.
 */
export function neighbourLength(current: number, bar: number, direction: -1 | 1): DrawLength | null {
  const values = DRAW_LENGTHS.filter((l) => l.id !== 'snap')
    .map((l) => ({ id: l.id, ticks: writeLength(l.id, null, null, bar) }))
    .sort((a, b) => a.ticks - b.ticks)
  const found = direction > 0 ? values.find((v) => v.ticks > current) : [...values].reverse().find((v) => v.ticks < current)
  return found?.id ?? null
}

/** Alt+E (the key that types E on the user's layout, never bare: E plays a note): the mode's switch. No repeat; the caller leaves text fields out. */
export function isStepEntryToggle(event: KeyFacts): boolean {
  return event.code === mnemonicCode('E') && event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.repeat
}

/** One step written: where it began, how far it goes, and the notes it holds (none for a rest). */
export interface EntryStep {
  start: number
  length: number
  notes: readonly Note[]
}

/** Where the cursor goes after a step that ends at `end`, or null when that is the clip's end (no room for another step). */
export function advanceTo(end: number, clipLength: number): number | null {
  return end < clipLength ? end : null
}

/** The lengthen key's result: the last step grown by one unit (the note length the toolbar chose, so the cursor stays on that grid). */
export interface Lengthened {
  /** The notes to update (none for a rest, or when the clip's end leaves no room). */
  changes: Change[]
  steps: EntryStep[]
  /** Where the cursor goes: the end of the lengthened step. */
  cursor: number
  /** The step could not grow by a whole unit: the clip ends first. */
  cut: boolean
}

/** Null when no step was written. */
export function lengthenLast(steps: readonly EntryStep[], unit: number, clipLength: number): Lengthened | null {
  const last = steps.at(-1)
  if (!last) return null
  const head = steps.slice(0, -1)
  if (last.notes.length === 0) {
    // A rest grows too: more silence.
    const length = Math.min(last.length + unit, Math.max(last.length, clipLength - last.start))
    return { changes: [], steps: [...head, { ...last, length }], cursor: last.start + length, cut: length < last.length + unit }
  }
  const { changes, cut } = stepLengths(last.notes, unit, 1, clipLength)
  const grown = changes.filter((c) => c.to.length > c.from.length)
  const notes = last.notes.map((n) => changes.find((c) => c.from === n)?.to ?? n)
  const length = Math.max(last.length, ...notes.map((n) => n.length))
  return { changes: grown, steps: [...head, { ...last, notes, length }], cursor: last.start + length, cut }
}

/** Backspace: the last step goes, its notes with it (the caller has refreshed them to what the clip holds now), and the cursor goes back to where it began. */
export function dropLast(steps: readonly EntryStep[]): { steps: EntryStep[]; notes: Note[]; cursor: number } | null {
  const last = steps.at(-1)
  if (!last) return null
  return { steps: steps.slice(0, -1), notes: [...last.notes], cursor: last.start }
}

/**
 * Whether a key is one of the mode's velocity and length keys, which the view takes before the grid's zoom sees it (#1097): the zoom
 * reads the character ("+" is on the key of "]" on a German layout), the mode reads the physical key.
 */
export function beforeZoom(event: KeyFacts): boolean {
  const key = stepEntryKey(event)
  return key?.kind === 'velocity' || key?.kind === 'length'
}

/** Bar and beat (both from 1, the beat to a hundredth) of a tick, for the words said; the beat is the signature's (6/8: an eighth note), as in the transport (#981). */
export function barBeat(tick: number, signature: Signature): { bar: number; beat: number } {
  const beat = tick / beatTicks(signature)
  const beatsPerBar = signature.numerator
  return { bar: Math.floor(beat / beatsPerBar) + 1, beat: Number(((beat % beatsPerBar) + 1).toFixed(2)) }
}
