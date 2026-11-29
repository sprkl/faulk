/**
 * Time axis of the shared grid (arrangement, piano roll, automation lanes): ticks <-> pixels,
 * zoom, scroll, snapping and the ruler's marks. Pure functions, no DOM; `TimeGrid.svelte` only
 * draws what they return and forwards input to them. One tempo; the bars follow the signatures in force (`Meterish`: one
 * signature, or the project's meter with its changes, #990).
 * View state (zoom, scroll) is local to the page: it is not project data and no command. The snap is session state (`lib/snap.ts`).
 */

import {
  PPQ,
  barStartOf,
  barTicks,
  beatTicks,
  meterOf,
  sectionAt,
  sectionsOf,
  type Meterish,
  type Section,
  type Signature,
} from '../../../views/transport/time'

/** The starting signature of a meter (one signature is its own). */
const firstOf = (m: Meterish): Signature => meterOf(m)[0]!.signature

/** What the user sees of the time axis: the zoom and the tick at the left edge. */
export interface View {
  /** Pixels per tick (CSS pixels): the zoom. */
  pxPerTick: number
  /** The tick at the left edge of the grid. */
  scrollTick: number
}

/** Smallest zoom the grid accepts before the content is also bounded by its length. */
export const MIN_PX_PER_TICK = 0.001
/** Largest zoom: one tick is one pixel. */
export const MAX_PX_PER_TICK = 1
/** The zoom a grid starts at: 96 px per quarter note. */
export const DEFAULT_PX_PER_TICK = 0.1
/** The default length of a grid, in bars. */
export const DEFAULT_TOTAL_BARS = 200
/** Narrowest gap between two ruler marks, in pixels. */
export const MIN_MARK_PX = 12
/** Narrowest gap between two bar numbers, in pixels. */
export const MIN_LABEL_PX = 44

const finiteOr = (value: number, fallback: number): number => (Number.isFinite(value) ? value : fallback)

export const tickToX = (tick: number, view: View): number => (tick - view.scrollTick) * view.pxPerTick
export const xToTick = (x: number, view: View): number => x / view.pxPerTick + view.scrollTick

/** The length of a grid in ticks. */
export const totalTicksOf = (bars: number, sig: Meterish): number => Math.max(1, barStartOf(sig, Math.max(1, Math.round(bars))))

/** The least zoom for a grid `widthPx` wide: the whole content fits, and never below `MIN_PX_PER_TICK`. */
export function minPxPerTick(widthPx: number, totalTicks: number): number {
  return Math.min(MAX_PX_PER_TICK, Math.max(MIN_PX_PER_TICK, widthPx / Math.max(1, totalTicks)))
}

/**
 * The view kept inside what exists: zoom between the least zoom of the grid and `MAX_PX_PER_TICK`,
 * scroll between the start and the point where the end touches the right edge. A NaN or an
 * infinity falls back to the default instead of poisoning the view.
 */
export function clampView(view: View, widthPx: number, totalTicks: number): View {
  const width = Math.max(0, finiteOr(widthPx, 0))
  const pxPerTick = Math.min(MAX_PX_PER_TICK, Math.max(minPxPerTick(width, totalTicks), finiteOr(view.pxPerTick, DEFAULT_PX_PER_TICK)))
  const maxScroll = Math.max(0, totalTicks - width / pxPerTick)
  return { pxPerTick, scrollTick: Math.min(maxScroll, Math.max(0, finiteOr(view.scrollTick, 0))) }
}

/** Zooms by `factor` (above 1 magnifies) keeping the tick under `anchorX` where it is. */
export function zoomAt(view: View, factor: number, anchorX: number, widthPx: number, totalTicks: number): View {
  const anchored = xToTick(anchorX, view)
  const pxPerTick = view.pxPerTick * finiteOr(factor, 1)
  // The clamp may refuse part of the zoom: the scroll is solved for the zoom that was kept.
  const zoom = clampView({ pxPerTick, scrollTick: 0 }, widthPx, totalTicks).pxPerTick
  return clampView({ pxPerTick: zoom, scrollTick: anchored - anchorX / zoom }, widthPx, totalTicks)
}

/** Scrolls by `dxPx` pixels (positive moves later in time). */
export function scrollBy(view: View, dxPx: number, widthPx: number, totalTicks: number): View {
  return clampView({ pxPerTick: view.pxPerTick, scrollTick: view.scrollTick + finiteOr(dxPx, 0) / view.pxPerTick }, widthPx, totalTicks)
}

/** The tick range shown, `[from, to]`. */
export function visibleRange(view: View, widthPx: number): [number, number] {
  return [view.scrollTick, view.scrollTick + widthPx / view.pxPerTick]
}

/** The eighth-note triplet in ticks: a quarter note in three (the quantize grid's value). */
const TRIPLET_EIGHTH = PPQ / 3

/**
 * The step of the ruler at this zoom, in ticks: the finest subdivision of the beat that is whole
 * in ticks, then the beat, then 1, 2, 4... bars, whose step is at least `minPx` wide. With a
 * triplet `unit` (#711), the unit's own multiples instead (see `tripletUnit`).
 */
export function gridStep(m: Meterish, pxPerTick: number, minPx: number = MIN_MARK_PX, unit: number | null = null): number {
  const sig = firstOf(m)
  const beat = beatTicks(sig)
  const bar = barTicks(sig)
  const candidates: number[] = []
  if (unit !== null && unit > 0) {
    // A triplet unit (#711): its lines, then the eighth triplet, then only the beats and bars that hold a whole number of
    // quarter notes, so that every line drawn is a line of the unit (a binary half beat would read as a wrong grid).
    candidates.push(unit)
    if (TRIPLET_EIGHTH > unit && TRIPLET_EIGHTH % unit === 0) candidates.push(TRIPLET_EIGHTH)
    if (beat % PPQ === 0) candidates.push(beat)
    for (let bars = 1; bars <= 1024; bars *= 2) if ((bar * bars) % PPQ === 0) candidates.push(bar * bars)
  } else {
    for (let divisor = 16; divisor >= 1; divisor /= 2) if (Number.isInteger(beat / divisor)) candidates.push(beat / divisor)
    for (let bars = 1; bars <= 1024; bars *= 2) candidates.push(bar * bars)
  }
  return candidates.find((step) => step * pxPerTick >= minPx) ?? candidates[candidates.length - 1]
}

/** How the pointer snaps: not at all, to the ruler's step at this zoom, or to a fixed unit. The arrangement offers these. */
export const SNAP_SETTINGS = ['off', 'auto', 'bar', 'half-bar', 'beat', 'half-beat', 'quarter-beat'] as const
/**
 * The piano roll's snap (#711): the same, then the two triplets of the quantize grid (a quarter note in three and in six),
 * so that a note can be written and moved on a triplet position. The arrangement keeps `SNAP_SETTINGS`.
 */
export const ROLL_SNAP_SETTINGS = [...SNAP_SETTINGS, 'eighth-triplet', 'sixteenth-triplet'] as const
export type SnapSetting = (typeof ROLL_SNAP_SETTINGS)[number]

/** The unit of a triplet setting in ticks (the grid's lines follow it), `null` for any other. */
export function tripletUnit(setting: SnapSetting): number | null {
  if (setting === 'eighth-triplet') return TRIPLET_EIGHTH
  if (setting === 'sixteenth-triplet') return PPQ / 6
  return null
}

/** The snapping step in ticks, or `null` for no snapping. A fixed unit finer than one tick falls back to one tick. */
export function snapStep(setting: SnapSetting, m: Meterish, pxPerTick: number): number | null {
  const sig = firstOf(m)
  switch (setting) {
    case 'off':
      return null
    case 'auto':
      return gridStep(sig, pxPerTick)
    case 'bar':
      return barTicks(sig)
    case 'half-bar':
      return Math.max(1, barTicks(sig) / 2)
    case 'beat':
      return beatTicks(sig)
    case 'half-beat':
      return Math.max(1, beatTicks(sig) / 2)
    case 'quarter-beat':
      return Math.max(1, beatTicks(sig) / 4)
    case 'eighth-triplet':
    case 'sixteenth-triplet':
      return tripletUnit(setting)
  }
}

/**
 * The tick snapped to the nearest multiple of `step` (halfway rounds later), never before the
 * start. Without a step the tick is only rounded to a whole tick and kept at or after the start.
 */
export function snapTick(tick: number, step: number | null): number {
  const safe = finiteOr(tick, 0)
  if (step === null || !(step > 0)) return Math.max(0, Math.round(safe))
  return Math.max(0, Math.round(safe / step) * step)
}

/** How a gesture snaps: a step in ticks from tick 0, none (`null`), or a function (the meter's bars, #990). */
export type Snap = number | null | ((tick: number) => number)

/** The tick snapped by a `Snap`: never before the start, always whole. */
export function snapBy(tick: number, snap: Snap): number {
  if (typeof snap === 'function') return Math.max(0, Math.round(snap(finiteOr(tick, 0))))
  return snapTick(tick, snap)
}

/**
 * The tick snapped by `setting` under the signatures in force (#990): the bar and beat steps of the section the tick is in,
 * counted from its change, the change itself and the next one being snap points too. A triplet or free setting snaps as
 * `snapTick` does. With one signature, `snapTick(tick, snapStep(...))`.
 */
export function snapIn(tick: number, setting: SnapSetting, m: Meterish, pxPerTick: number): number {
  const safe = finiteOr(tick, 0)
  if (setting === 'off' || tripletUnit(setting) !== null) return snapTick(safe, snapStep(setting, m, pxPerTick))
  const s = sectionAt(m, safe)
  const step = snapStep(setting, s.signature, pxPerTick)
  if (step === null || !(step > 0)) return Math.max(0, Math.round(safe))
  let at = s.start + Math.round((safe - s.start) / step) * step
  if (s.end !== null && (at > s.end || s.end - safe < safe - at)) at = s.end
  return Math.max(0, at)
}

/**
 * The step of a keyboard move from `tick`, in ticks (#1000): the snap setting's step in the signature in force where the
 * move goes through, a bar of it with the snap off. Going later that is the section `tick` is in; going earlier, the
 * section of the tick before (a position on a change steps back over the bar that ends there).
 */
export function keyStepAt(m: Meterish, setting: SnapSetting, pxPerTick: number, tick: number, direction: 1 | -1, beatFloor = false): number {
  const at = direction > 0 ? tick : tick - 1
  const sig = sectionAt(m, Math.max(0, finiteOr(at, 0))).signature
  const step = snapStep(setting, sig, pxPerTick)
  const whole = step !== null && step > 0 ? step : barTicks(sig)
  // `beatFloor` (the free cursor, #1003): never finer than a beat of the signature in force, so a fine snap does not take dozens of presses per bar.
  return beatFloor ? Math.max(whole, beatTicks(sig)) : whole
}

/**
 * The grid line one step later or earlier than `tick` (#1000), on the lines of the signature in force: counted from the
 * section's change, as `snapIn` does, and stopping at a change (a line of the grid itself). Going earlier from the first
 * line of the timeline gives 0 again.
 */
export function keyTargetAt(m: Meterish, setting: SnapSetting, pxPerTick: number, tick: number, direction: 1 | -1, beatFloor = false): number {
  const safe = Math.max(0, finiteOr(tick, 0))
  const s = sectionAt(m, direction > 0 ? safe : safe - 1)
  const step = keyStepAt(m, setting, pxPerTick, safe, direction, beatFloor)
  if (direction > 0) {
    const next = s.start + (Math.floor((safe - s.start) / step) + 1) * step
    return s.end === null ? next : Math.min(next, s.end)
  }
  return Math.max(s.start, s.start + (Math.ceil((safe - s.start) / step) - 1) * step, 0)
}

export type MarkKind = 'bar' | 'beat' | 'sub'

export interface Mark {
  tick: number
  /** Position in CSS pixels from the left edge. */
  x: number
  kind: MarkKind
  /** The bar number, when this mark is a bar line the ruler names. */
  label: string | null
}

/**
 * The marks of the ruler for the visible range: one per grid step, a bar line where the step
 * meets a bar, a beat line where it meets a beat, a sub line elsewhere. Bar numbers are named
 * every 1, 2, 4... bars so that two names are always `MIN_LABEL_PX` apart. A triplet `unit`
 * (#711, the piano roll's snap) gives lines of that unit (`gridStep`), with the bar and beat lines of the ruler's own
 * step wherever the unit misses them (at most twice as many marks then). At most
 * `widthPx / MIN_MARK_PX + 2` marks.
 */
export function rulerMarks(view: View, widthPx: number, m: Meterish, totalTicks: number, unit: number | null = null): Mark[] {
  const sections = sectionsOf(m)
  if (sections.length > 1) {
    // One pass per section in view (#990): its own steps and bar numbers, counted from its change.
    const [from, to] = visibleRange(view, widthPx)
    const out: Mark[] = []
    for (const section of sections) {
      if ((section.end !== null && section.end <= from) || section.start > to) continue
      const step = gridStep(section.signature, view.pxPerTick, MIN_MARK_PX, unit)
      out.push(...marksEvery(step, view, widthPx, section.signature, totalTicks, section))
    }
    return out
  }
  const sig = firstOf(m)
  if (unit !== null && unit > 0) {
    // The unit's lines, and the bars and beats of the ruler's own step, which a signature whose beat or bar is not a whole
    // number of quarter notes (7/8, 6/8) would otherwise lose: the bar lines and numbers always show where they fall.
    const lines = marksEvery(gridStep(sig, view.pxPerTick, MIN_MARK_PX, unit), view, widthPx, sig, totalTicks)
    const ticks = new Set(lines.map((m) => m.tick))
    const frame = marksEvery(gridStep(sig, view.pxPerTick), view, widthPx, sig, totalTicks).filter((m) => m.kind !== 'sub' && !ticks.has(m.tick))
    return frame.length === 0 ? lines : [...lines, ...frame].sort((a, b) => a.tick - b.tick)
  }
  return marksEvery(gridStep(sig, view.pxPerTick), view, widthPx, sig, totalTicks)
}

/**
 * One mark per multiple of `step` in the visible range: a bar, a beat or a sub line, bars named as `rulerMarks` says. Within a
 * `section` of a meter (#990), the multiples count from its start and stop before its end, its bars named from its first.
 */
function marksEvery(step: number, view: View, widthPx: number, sig: Signature, totalTicks: number, section?: Section): Mark[] {
  const beat = beatTicks(sig)
  const bar = barTicks(sig)
  const origin = section?.start ?? 0
  const firstBar = section?.firstBar ?? 0
  let stride = 1
  while (bar * stride * view.pxPerTick < MIN_LABEL_PX && stride < 1 << 20) stride *= 2
  const [visibleFrom, visibleTo] = visibleRange(view, widthPx)
  const from = Math.max(visibleFrom, origin)
  const end = section?.end ?? null
  const to = end !== null ? Math.min(visibleTo, end - 1) : visibleTo
  const marks: Mark[] = []
  const last = Math.min(Math.floor((to - origin) / step), Math.floor((totalTicks - origin) / step))
  for (let k = Math.max(0, Math.ceil((from - origin) / step)); k <= last; k++) {
    const rel = k * step
    const tick = origin + rel
    const isBar = rel % bar === 0
    const barIndex = firstBar + rel / bar
    marks.push({
      tick,
      x: tickToX(tick, view),
      kind: isBar ? 'bar' : rel % beat === 0 ? 'beat' : 'sub',
      // Named every `stride` bars from the section's change, so that a change is always named.
      label: isBar && (rel / bar) % stride === 0 ? String(barIndex + 1) : null,
    })
  }
  return marks
}
