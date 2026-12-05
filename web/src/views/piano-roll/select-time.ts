/**
 * Selecting notes by time in the piano roll (#1098), the pure part: the notes that start in a bar, the notes that start
 * at one instant (a chord), the growth of a bar selection by one bar at each repeat, and the notes an undo or a redo
 * brought back (so that they become the selection again, #253). The view reads the keys and sends nothing: a selection
 * is view state, not a project change.
 */
import type { Note } from '../../lib/generated/protocol'
import { noteKey } from './roll'

/** The bars a selection by time covers, as indexes from 0: `first` to `last`, both included. */
export interface BarSpan {
  first: number
  last: number
}

/** What the last selection by bar left, to know whether the next press extends it. */
export interface BarPick {
  span: BarSpan
  keys: ReadonlySet<string>
}

export interface BarResult {
  pick: BarPick
  /** The keys of the notes that start in the bars of the span. */
  keys: string[]
}

/** The notes that start in the bars `first` to `last` (a note that starts before and rings into the bar is not one). */
export function startingInBars(notes: readonly Note[], bar: number, span: BarSpan): Note[] {
  return notes.filter((n) => n.start >= span.first * bar && n.start < (span.last + 1) * bar)
}

/** The notes that start exactly at `tick`: the chord, whatever the pitches and lengths. */
export const startingAt = (notes: readonly Note[], tick: number): Note[] => notes.filter((n) => n.start === tick)

const sameKeys = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => a.size === b.size && [...a].every((k) => b.has(k))

/**
 * The selection of the bar where `tick` is, or, when the selection is still what the last press left and `tick` is in
 * its bars, the same bars and the next one. The next bar is never one past the clip's end: there the selection stays.
 * `last` is null for a first press.
 */
export function selectBars(notes: readonly Note[], bar: number, totalBars: number, tick: number, picked: ReadonlySet<string>, last: BarPick | null): BarResult {
  const lastBar = Math.max(0, totalBars - 1)
  const index = Math.min(Math.max(0, Math.floor(tick / bar)), lastBar)
  const grows = last !== null && sameKeys(last.keys, picked) && index >= last.span.first && index <= last.span.last
  const span: BarSpan = grows ? { first: last.span.first, last: Math.min(last.span.last + 1, lastBar) } : { first: index, last: index }
  const keys = startingInBars(notes, bar, span).map(noteKey)
  return { pick: { span, keys: new Set(keys) }, keys }
}

/**
 * The notes an undo or a redo brought back: those of `after` that `before` did not have (a note has no identity but its
 * values, so a note moved back is a note that was not there). Empty when the step only took notes away.
 */
export function cameBack(before: readonly Note[], after: readonly Note[]): Note[] {
  const had = new Set(before.map(noteKey))
  return after.filter((n) => !had.has(noteKey(n)))
}
