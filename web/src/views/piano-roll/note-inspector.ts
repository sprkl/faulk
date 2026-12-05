/**
 * The note inspector (#192): what its fields show for the selected notes and what a typed text does to them. Pure. A field
 * shows one value, or a dash when the notes differ; a text that starts with a sign moves every note by that much, any other
 * one gives every note that value. Positions count in the bars of the roll's ruler, from 1; lengths and moves in time are
 * in beats of the same signature. The result is the one batch of `clip.notes.update`.
 */

import type { Note } from '../../lib/generated/protocol'
import { PPQ, barPositionOf, beatTicks, parseBarBeat, type Signature } from '../transport/time'
import { parsePitch } from './euclidean'
import { MAX_VELOCITY, MIN_VELOCITY, acceptable, moveNotes, stepVelocity, transposeChanges, type Change } from './roll'

export const NOTE_FIELDS = ['start', 'length', 'pitch', 'velocity'] as const
export type NoteField = (typeof NOTE_FIELDS)[number]

/** What the field shows when the notes differ. */
/** Whether the inspector's row shows: notes are selected, a text is being typed, or a message is being said (#1086). */
export const inspectorShown = (selected: number, typing: boolean, saying: boolean): boolean => selected > 0 || typing || saying

export const MIXED = '—'

const SIXTEENTH = PPQ / 4

/** The value the notes share, `null` when they differ or when there is none. */
export function sharedValue(notes: readonly Note[], field: NoteField): number | null {
  const first = notes[0]?.[field]
  if (first === undefined) return null
  return notes.every((n) => n[field] === first) ? first : null
}

/**
 * A position as the field takes it back, exactly: bar.beat, then the sixteenth of the beat and the ticks past it when there
 * are some ("2.3", "2.3.2", "2.3.2.80"). Bars, beats and sixteenths count from 1 as in "Go to", ticks from 0.
 */
export function startText(tick: number, sig: Signature): string {
  const p = barPositionOf(sig, tick)
  const sixteenth = Math.floor(p.ticks / SIXTEENTH)
  const rest = p.ticks % SIXTEENTH
  const base = `${p.bar + 1}.${p.beat + 1}`
  if (rest > 0) return `${base}.${sixteenth + 1}.${rest}`
  return sixteenth > 0 ? `${base}.${sixteenth + 1}` : base
}

/** The position a text means, or null: a "Go to" position, with the ticks past the sixteenth as a fourth number. */
export function parseStart(text: string, sig: Signature): number | null {
  const parts = text.trim().split(/[.,:]/)
  if (parts.length < 4) return parseBarBeat(text, sig)
  const ticks = parts[3]!
  if (parts.length > 4 || !/^\d{1,3}$/.test(ticks)) return null
  const base = parseBarBeat(parts.slice(0, 3).join('.'), sig)
  // The ticks stay inside the sixteenth, and inside the beat where it is shorter (a 32nd-note beat).
  const room = Math.min(SIXTEENTH, beatTicks(sig) - (Number(parts[2]) - 1) * SIXTEENTH)
  return base === null || Number(ticks) >= room ? null : base + Number(ticks)
}

/** A span in beats; four decimals bring every whole number of ticks back. */
export const beatsText = (ticks: number, sig: Signature): string => String(Number((ticks / beatTicks(sig)).toFixed(4)))

/** The text of a field's value; a pitch is named by the roll (a note, or a drum kit's sound). */
export function fieldText(field: NoteField, value: number, sig: Signature, nameOf: (pitch: number) => string): string {
  if (field === 'start') return startText(value, sig)
  if (field === 'length') return beatsText(value, sig)
  return field === 'pitch' ? nameOf(value) : String(value)
}

/** What a text asks: every note at `value`, or every note moved `by`. */
export type Entry = { value: number } | { by: number }

/** A number of beats in ticks, or null; a comma is taken as the decimal point. */
function parseBeats(text: string, sig: Signature): number | null {
  if (!/^(?:\d{1,7}(?:[.,]\d{0,6})?|[.,]\d{1,6})$/.test(text)) return null
  return Math.round(Number(text.replace(',', '.')) * beatTicks(sig))
}

const whole = (text: string): number | null => (/^\d{1,4}$/.test(text) ? Number(text) : null)

/** What a text typed in a field asks, or null when it means nothing there. `sounds` are a drum kit's names by key. */
export function parseEntry(field: NoteField, text: string, sig: Signature, sounds: ReadonlyMap<number, string> | null): Entry | null {
  const t = text.trim()
  const signed = /^([+\-−–])\s*(.+)$/.exec(t)
  if (signed) {
    const amount = field === 'start' || field === 'length' ? parseBeats(signed[2]!, sig) : whole(signed[2]!)
    return amount === null ? null : { by: signed[1] === '+' ? amount : 0 - amount }
  }
  if (field === 'pitch') {
    const named = [...(sounds ?? [])].find(([, name]) => name.toLowerCase() === t.toLowerCase())
    const pitch = named ? named[0] : parsePitch(t)
    return pitch === null ? null : { value: pitch }
  }
  const value = field === 'start' ? parseStart(t, sig) : field === 'length' ? parseBeats(t, sig) : whole(t)
  return value === null || (field === 'length' && value < 1) ? null : { value }
}

/** Why an entry changes nothing: a note would leave the keyboard, get shorter than a tick, or become the same as another. */
export type EntryRefusal = 'keyboard' | 'short' | 'doubled'

export type EntryResult = { ok: true; changes: Change[]; limited: boolean } | { ok: false; why: EntryRefusal }

/** Every note moved by `by` in `field`, or why none is. */
function shifted(all: readonly Note[], selected: readonly Note[], field: NoteField, by: number, clipLength: number): Change[] | EntryRefusal {
  if (by === 0) return []
  switch (field) {
    case 'start':
      return moveNotes(selected, by, 0, clipLength)
    case 'length':
      if (selected.some((n) => n.length + by < 1)) return 'short'
      return selected.map((from) => ({ from, to: { ...from, length: Math.min(from.length + by, clipLength - from.start) } }))
    case 'pitch':
      return transposeChanges(selected, by) ?? 'keyboard'
    case 'velocity': {
      const changes = stepVelocity(all, selected, by)
      // Nothing while a note still had room: the clip would refuse the step, a note would become another.
      const room = selected.some((n) => (by > 0 ? n.velocity < MAX_VELOCITY : n.velocity > MIN_VELOCITY))
      return changes.length === 0 && room ? 'doubled' : changes
    }
  }
}

/** A value kept to what a note takes: inside the clip for a start or a length, 1 to 127 for a velocity. */
function kept(note: Note, field: NoteField, value: number, clipLength: number): number {
  if (field === 'start') return Math.min(value, clipLength - note.length)
  if (field === 'length') return Math.min(value, clipLength - note.start)
  return field === 'velocity' ? Math.min(MAX_VELOCITY, Math.max(MIN_VELOCITY, value)) : value
}

/**
 * The changes an entry makes to `selected`, notes of `all`: only those that change. `limited` says a note stopped at the
 * clip's end or start, or at 1 or 127 for a velocity. A move in time keeps the notes' spacing: the group stops as one.
 */
export function entryChanges(all: readonly Note[], selected: readonly Note[], field: NoteField, entry: Entry, clipLength: number): EntryResult {
  let changes: Change[]
  let limited: boolean
  if ('by' in entry) {
    const moved = shifted(all, selected, field, entry.by, clipLength)
    if (typeof moved === 'string') return { ok: false, why: moved }
    changes = moved
    limited = entry.by !== 0 && (moved.length < selected.length || moved.some((c) => c.to[field] - c.from[field] !== entry.by))
  } else {
    changes = selected.map((from) => ({ from, to: { ...from, [field]: kept(from, field, entry.value, clipLength) } }))
    limited = changes.some((c) => c.to[field] !== entry.value)
  }
  const ok = acceptable(all, changes)
  return ok ? { ok: true, changes: ok, limited } : { ok: false, why: 'doubled' }
}
