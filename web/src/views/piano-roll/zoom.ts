/**
 * The zoom of the piano roll that is not the time axis's (#1102): the height of the rows, "Fit to notes" and "Whole clip". The
 * page's own view state, not project data: no command. Pure functions, no DOM: `PianoRollView.svelte` applies what they return.
 */

import { clampView, type View } from '../../lib/components/timegrid/grid'
import type { Note } from '../../lib/generated/protocol'
import { PPQ } from '../transport/time'
import { DEFAULT_ROW_HEIGHT, MAX_PITCH, MAX_ROW_HEIGHT, MIN_PITCH, MIN_ROW_HEIGHT, clampScrollY, type Layout } from './roll'

/** What one step of the buttons and keys multiplies the row height by (the time axis's own step is the same). */
export const ROW_STEP = 1.25

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))
const rowsIn = (height: number): number => Math.round(clamp(Number.isFinite(height) ? height : DEFAULT_ROW_HEIGHT, MIN_ROW_HEIGHT, MAX_ROW_HEIGHT))

/** The row height one step taller (1) or shorter (-1): whole pixels, at least one pixel apart until a bound. */
export function stepRowHeight(height: number, direction: 1 | -1): number {
  const from = rowsIn(height)
  const next = rowsIn(from * (direction > 0 ? ROW_STEP : 1 / ROW_STEP))
  if (next !== from) return next
  return rowsIn(from + direction)
}

/** A row height read back from the session's memory: a whole number between the bounds, else the default. */
export function parseRowHeight(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? rowsIn(value) : DEFAULT_ROW_HEIGHT
}

/** The row height `rowHeight` (kept between the bounds) with the scroll that keeps the row under `anchorY` where it is. */
export function zoomRowsAt(
  layout: Pick<Layout, 'rowHeight' | 'scrollY' | 'top'>,
  rowHeight: number,
  anchorY: number,
  height: number,
): { rowHeight: number; scrollY: number } {
  const next = rowsIn(rowHeight)
  const inside = anchorY - layout.top
  const content = (inside + layout.scrollY) * (next / layout.rowHeight)
  return { rowHeight: next, scrollY: clampScrollY(content - inside, height, { rowHeight: next, top: layout.top }) }
}

/**
 * The rows that show every pitch of the notes (and the keys a drum kit answers to) with a row of room above and below: the tallest
 * height that holds them, between the bounds, and the scroll that centres them. Null with nothing to frame.
 */
export function fitRows(notes: readonly Note[], sounds: readonly number[], height: number, top: number): { rowHeight: number; scrollY: number } | null {
  let low = MAX_PITCH
  let high = MIN_PITCH
  let any = false
  for (const pitch of [...sounds, ...notes.map((n) => n.pitch)]) {
    low = Math.min(low, pitch)
    high = Math.max(high, pitch)
    any = true
  }
  if (!any) return null
  const room = Math.max(0, height - top)
  const rowHeight = rowsIn(Math.floor(room / (high - low + 3)))
  const middle = ((MAX_PITCH - high) * rowHeight + (MAX_PITCH - low + 1) * rowHeight) / 2
  return { rowHeight, scrollY: clampScrollY(middle - room / 2, height, { rowHeight, top }) }
}

/** The room kept around the notes in time, as a share of their span, and at least this many ticks. */
const TIME_ROOM = 0.05
const MIN_TIME_ROOM = PPQ / 4

/** The time axis framed on the notes, with a little room on both sides; null with no note. */
export function fitTime(notes: readonly Note[], widthPx: number, totalTicks: number): View | null {
  if (notes.length === 0) return null
  let from = Infinity
  let to = -Infinity
  for (const n of notes) {
    from = Math.min(from, n.start)
    to = Math.max(to, n.start + n.length)
  }
  const room = Math.max(MIN_TIME_ROOM, (to - from) * TIME_ROOM)
  return clampView({ pxPerTick: widthPx / (to - from + 2 * room), scrollTick: from - room }, widthPx, totalTicks)
}

/** The time axis showing the clip from its start to its end. */
export function wholeClip(clipLength: number, widthPx: number, totalTicks: number): View {
  return clampView({ pxPerTick: widthPx / Math.max(1, clipLength), scrollTick: 0 }, widthPx, totalTicks)
}

/** The keys of a drum kit as one text: another instrument (or none) is another text, a renamed sound is not. For "the rows changed" (#310). */
export function soundsKey(names: ReadonlyMap<number, string> | null): string {
  return names ? [...names.keys()].sort((a, b) => a - b).join(',') : ''
}
