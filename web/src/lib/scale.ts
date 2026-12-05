/**
 * The project's key and scale (#695) on the page: the scales in the order to list them, their pitch classes, and their
 * names in the user's language. The degrees come from the Rust crate (`SCALE_INTERVALS`, `project::ScaleMode`): the page
 * never keeps a table of its own.
 */
import { SCALE_INTERVALS, type KeyChange, type Scale, type ScaleKind } from './generated/protocol'
import type { MessageKey } from './i18n/app'

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

export type ScaleMode = Scale['mode']

/** Every scale, in the order the picker lists them. */
export const SCALE_MODES: readonly ScaleMode[] = SCALE_INTERVALS.map((s) => s.mode)

/** The twelve roots, 0 (C) to 11 (B). */
export const ROOTS: readonly number[] = Array.from({ length: 12 }, (_, i) => i)

/** The pitch classes (0 = C … 11 = B) of a scale, rising; `null` for no scale. */
export function pitchClasses(scale: Scale | null | undefined): ReadonlySet<number> | null {
  if (!scale) return null
  const entry = SCALE_INTERVALS.find((s) => s.mode === scale.mode)
  if (!entry) return null
  return new Set(entry.intervals.map((i) => (((scale.root + i) % 12) + 12) % 12))
}

/** What `project.set_scale` names for a project's scale: `chromatic` (root 0) for none. */
export function kindOf(scale: Scale | null | undefined): { root: number; mode: ScaleKind } {
  return scale ? { root: scale.root, mode: scale.mode } : { root: 0, mode: 'chromatic' }
}

const rootName = (root: number, t: T) => t(`scale.root.${((root % 12) + 12) % 12}` as MessageKey)

/** The full name, "F natural minor"; "No scale" for none. */
export function scaleName(scale: Scale | null | undefined, t: T): string {
  if (!scale) return t('scale.none')
  return t(`scale.name.${scale.mode}`, { root: rootName(scale.root, t) })
}

/** The short form the transport bar shows, "Fm", "D dor."; the word "Scale" for none. */
export function scaleShort(scale: Scale | null | undefined, t: T): string {
  if (!scale) return t('scale.noneShort')
  return t(`scale.short.${scale.mode}`, { root: rootName(scale.root, t) })
}

/** The mark of a key change on the ruler (#1084): the tonic and an abbreviated mode, "E♭ maj", "A min", "D dor" ("Mi♭ maj", "La min", "Ré dor"); the full name goes in its tooltip. */
export function scaleMark(scale: Scale | null | undefined, t: T): string {
  if (!scale) return t('scale.noneShort')
  return t(`scale.mark.${scale.mode}`, { root: rootName(scale.root, t) })
}

/** A root's name, "F", "Fa". */
export const rootLabel = rootName

/** Semitones from a scale's root up to the tonic of the major key whose signature it shares (its relative major). */
const RELATIVE_MAJOR: Readonly<Record<ScaleMode, number>> = {
  major: 0,
  natural_minor: 3,
  harmonic_minor: 3,
  melodic_minor: 3,
  dorian: 10,
  phrygian: 8,
  lydian: 7,
  mixolydian: 5,
  locrian: 1,
  major_pentatonic: 0,
  minor_pentatonic: 3,
  blues: 3,
}

/**
 * Whether the notes are written with flats (B♭, not A♯) in the project's key (#943): the key signature of the scale's
 * relative major has flats. The spelling is the picker's own labels: a relative major whose label has a flat (E♭, A♭,
 * B♭), or F; the signatures the picker spells C♯ and F♯ go to sharps. A root the picker spells with a flat reads with flats in
 * every mode (A♭ minor, B♭ minor, E♭ minor). No scale keeps the sharps.
 */
export function usesFlats(scale: Scale | null | undefined, t: T): boolean {
  if (!scale) return false
  const major = (((scale.root + RELATIVE_MAJOR[scale.mode]) % 12) + 12) % 12
  if (rootName(scale.root, t).includes('♭')) return true // a key the picker spells with a flat is read with flats, whatever its mode
  if (major === 1 || major === 6) return false
  return major === 5 || rootName(major, t).includes('♭')
}

/** The project's keys: the starting one and the changes after it (#953). */
export interface Keys {
  scale?: Scale | null
  key_changes?: readonly KeyChange[]
}

/**
 * Where the key in force at `tick` comes from: the last key change at or before it (its tick), or the project's starting key
 * (`tick` null). What a pick of the transport's key button edits.
 */
export function keyOwner(project: Keys | null | undefined, tick: number): { tick: number | null; scale: Scale | null } {
  const change = project?.key_changes?.findLast((c) => c.tick <= tick)
  return change ? { tick: change.tick, scale: change.scale ?? null } : { tick: null, scale: project?.scale ?? null }
}

/** The key and scale in force at `tick`: the last key change at or before it, else the starting key. `null` is no scale. */
export function scaleAt(project: Keys | null | undefined, tick: number): Scale | null {
  return keyOwner(project, tick).scale
}

const scaleNotes = new Map<string, readonly number[]>()

/** The MIDI pitches (0 to 127) whose pitch class is in the scale, rising; cached by key. */
function notesOf(scale: Scale): readonly number[] {
  const id = `${scale.root}:${scale.mode}`
  let notes = scaleNotes.get(id)
  if (!notes) {
    const classes = pitchClasses(scale)
    notes = Array.from({ length: 128 }, (_, p) => p).filter((p) => classes?.has(p % 12))
    scaleNotes.set(id, notes)
  }
  return notes
}

/** Whether a MIDI pitch is a note of the scale (no scale: every note is). */
export function inScale(scale: Scale | null | undefined, pitch: number): boolean {
  return !scale || (pitchClasses(scale)?.has(((pitch % 12) + 12) % 12) ?? true)
}

/**
 * Where `degrees` steps of the scale take a pitch (#1096), or `null` when the result leaves 0 to 127 (the command refuses the
 * whole batch, nothing is clamped). The same rule as `project::step_degrees`: a note of the scale goes to the scale note that
 * many places along; a note out of it keeps its distance below the nearest scale note above it (above the last one, past the
 * top) and is not snapped to the scale (it may land on a scale note); with no scale a degree is a semitone.
 */
export function stepDegrees(scale: Scale | null | undefined, pitch: number, degrees: number): number | null {
  const inRange = (p: number) => (p >= 0 && p <= 127 ? p : null)
  if (!scale) return inRange(pitch + degrees)
  const notes = notesOf(scale)
  if (notes.length === 0) return null
  const above = notes.findIndex((p) => p >= pitch)
  const index = above < 0 ? notes.length - 1 : above
  const offset = pitch - notes[index]!
  const landed = notes[index + degrees]
  return landed === undefined ? null : inRange(landed + offset)
}
