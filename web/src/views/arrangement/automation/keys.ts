/**
 * The automation lanes at the keyboard (#769), as pure functions: which key does what on a lane's head and on a point of the
 * lane (a cell of the timeline's grid), where the keyboard enters a lane, a value moved by one step, a point moved by one snap
 * step, and the one command a ramp is. Every edit stays one of the commands of `crates/commands/src/automation.rs`, kept to
 * what they accept (a tick between 0 and 2^40, one point per tick, a value in range and on the step). No DOM.
 */

import type { Point, Shape } from '../../../lib/generated/protocol'
import { SHAPES, lowerBound, type Axis, type LanePoint } from './model'

type Keys = Pick<KeyboardEvent, 'key' | 'code' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'repeat' | 'isComposing'>

/**
 * I (or Insert): a point at the playhead. By position (`code`), so the key is the same on every layout. Like Q in the piano roll
 * and R below, it plays nothing (`KEY_OFFSETS` has no I): a letter plays or it is a shortcut, never both (UI-3).
 */
export const POINT_CODE = 'KeyI'
/** R: a ramp from the playhead to a position. It plays nothing. */
export const RAMP_CODE = 'KeyR'
/** C on a point: its curve (#881), the next shape of the list, Shift+C the previous one. It plays nothing (`KEY_OFFSETS` has no C). */
export const CURVE_CODE = 'KeyC'

/** What a key does on a lane's head (any of its buttons focused). */
export type LaneAction = 'point' | 'ramp' | 'enter'

/** The keys a lane and its points share: I (or Insert) and R, with no modifier and no repeat. */
function sharedKey(event: Keys): 'point' | 'ramp' | null {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat || event.isComposing) return null
  if (event.code === POINT_CODE || event.key === 'Insert') return 'point'
  if (event.code === RAMP_CODE) return 'ramp'
  return null
}

/** The key on a lane's head: I or Insert adds a point at the playhead, R opens the ramp, Right goes into the lane's points. */
export function laneKey(event: Keys): LaneAction | null {
  const shared = sharedKey(event)
  if (shared) return shared
  if (event.key === 'ArrowRight' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) return 'enter'
  return null
}

/** What a key does on a focused point. */
export type PointAction =
  | { kind: 'go'; to: 'prev' | 'next' | 'first' | 'last' }
  | { kind: 'extend'; to: 'prev' | 'next' | 'first' | 'last' }
  | { kind: 'all' }
  | { kind: 'edit' }
  | { kind: 'delete' }
  | { kind: 'value'; direction: 1 | -1; big: boolean }
  | { kind: 'move'; direction: 1 | -1 }
  | { kind: 'curve'; direction: 1 | -1 }
  | { kind: 'point' }
  | { kind: 'ramp' }
  | { kind: 'leave' }

/**
 * The key on a point: Left and Right go to the previous and the next point, Home and End to the first and the last, Enter types
 * its value, Delete or Backspace removes it, Up and Down change its value by a step (a big one with Shift; Alt+Up and Down do the same, #1088), Alt+Left and Right
 * move it by the snap step, C gives it the next curve and Shift+C the previous one (#881), I (Insert) and R as on the lane's
 * head, Escape goes back to the head. Shift+Left and Right extend the selection to the neighbour, Shift+Home and End to the first and
 * the last point, Ctrl or Cmd+A selects the lane's points (#1138). Ctrl or Cmd belongs to the page otherwise.
 */
export function pointKey(event: Keys): PointAction | null {
  const shared = sharedKey(event)
  if (shared) return { kind: shared }
  if (event.isComposing) return null
  if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'a') return { kind: 'all' }
  if (event.ctrlKey || event.metaKey) return null
  if (event.code === CURVE_CODE && !event.altKey && !event.repeat) return { kind: 'curve', direction: event.shiftKey ? -1 : 1 }
  if (event.altKey) {
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') return { kind: 'value', direction: event.key === 'ArrowUp' ? 1 : -1, big: event.shiftKey }
    if (!event.shiftKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) return { kind: 'move', direction: event.key === 'ArrowRight' ? 1 : -1 }
    return null
  }
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') return { kind: 'value', direction: event.key === 'ArrowUp' ? 1 : -1, big: event.shiftKey }
  if (event.shiftKey) {
    switch (event.key) {
      case 'ArrowLeft':
        return { kind: 'extend', to: 'prev' }
      case 'ArrowRight':
        return { kind: 'extend', to: 'next' }
      case 'Home':
        return { kind: 'extend', to: 'first' }
      case 'End':
        return { kind: 'extend', to: 'last' }
    }
    return null
  }
  switch (event.key) {
    case 'ArrowLeft':
      return { kind: 'go', to: 'prev' }
    case 'ArrowRight':
      return { kind: 'go', to: 'next' }
    case 'Home':
      return { kind: 'go', to: 'first' }
    case 'End':
      return { kind: 'go', to: 'last' }
    case 'Enter':
      return event.repeat ? null : { kind: 'edit' }
    case 'Delete':
    case 'Backspace':
      return { kind: 'delete' }
    case 'Escape':
      return { kind: 'leave' }
  }
  return null
}

/** The point the keyboard enters a lane on: the first at or after the playhead, else the last; -1 for a lane with no point. */
export function entryIndex(points: readonly LanePoint[], tick: number): number {
  if (points.length === 0) return -1
  return Math.min(points.length - 1, lowerBound(points, tick))
}

/** The index a `go` reaches from `index`, kept to the lane (the same index at an end). */
export function goIndex(length: number, index: number, to: 'prev' | 'next' | 'first' | 'last'): number {
  if (length === 0) return -1
  if (to === 'first') return 0
  if (to === 'last') return length - 1
  return Math.max(0, Math.min(length - 1, index + (to === 'next' ? 1 : -1)))
}

/** The ticks of the points from `a` to `b` (either order), ends included: the selection a Shift+arrow grows from its anchor. */
export function rangeTicks(points: readonly LanePoint[], a: number, b: number): number[] {
  const [lo, hi] = a <= b ? [a, b] : [b, a]
  return points.filter((p) => p.tick >= lo && p.tick <= hi).map((p) => p.tick)
}

/** One step along the axis: 1 % of its travel, 10 % for a big one. */
const STEP = 0.01
const BIG_STEP = 0.1

/**
 * The value one step up or down from `value`, kept to the range and the parameter's step. A parameter whose step is coarser
 * than the move (a choice, a whole number) still moves by one of its steps; at a bound the value stays.
 */
export function stepValue(axis: Axis, value: number, direction: 1 | -1, big: boolean): number {
  const from = axis.pos(value)
  let move = big ? BIG_STEP : STEP
  for (;;) {
    const next = axis.at(Math.min(1, Math.max(0, from + direction * move)))
    if (next !== value || move >= 1) return next
    move *= 2
  }
}

/** The shift of a decibel lane's arrow keys (#1193): 0.5 dB, 3 dB with Shift. */
export const DB_STEP = 0.5
export const DB_BIG_STEP = 3

/** What `shiftInDb` makes of a selection: the points that moved, how many met a bound, and that bound. */
export interface DbShift {
  changes: { tick: number; value: number }[]
  /** Points that reached a bound (moved to it, or already there). */
  stopped: number
  bound?: number
}

/**
 * Every point of `points` shifted by the same number of decibels (#1193): the gaps between them are kept, and a point that
 * meets a bound of the lane stops there on its own. Only for an axis in decibels (`axis.db`).
 */
export function shiftInDb(axis: Axis, points: readonly LanePoint[], direction: 1 | -1, big: boolean): DbShift {
  const amount = direction * (big ? DB_BIG_STEP : DB_STEP)
  const out: DbShift = { changes: [], stopped: 0 }
  for (const p of points) {
    const r = axis.shift(p.value, amount)
    if (r.limit !== undefined) {
      out.stopped++
      out.bound = axis.clamp(r.limit)
    }
    if (r.value !== p.value) out.changes.push({ tick: p.tick, value: r.value })
  }
  return out
}

/** One end of a ramp: a tick and a value already on the axis (kept to the range and the step). */
export interface RampEnd {
  tick: number
  value: number
}

/** The one `automation.points.restore` a ramp is: the two points it writes and the ticks of the points between them it takes out. */
export interface RampPlan {
  points: Point[]
  remove: number[]
}

/** The shape after `shape` in the list (`SHAPES`), or before it for -1, round the end (#881). */
export function nextShape(shape: Shape, direction: 1 | -1, steps = false): Shape {
  // A lane of a choice or whole number only holds (#984).
  if (steps) return 'step'
  const i = Math.max(0, SHAPES.indexOf(shape))
  return SHAPES[(i + direction + SHAPES.length) % SHAPES.length]!
}

/**
 * The curve a new point on `tick` takes: the curve of a point already there, else that of the segment it lands in (the point
 * before it), else linear. A point put on a straight line or inside a held step at the lane's value there leaves the lane as
 * it was; one put inside a curve (#881) splits it into two curves of that shape, each from end to end of its half, which
 * changes the sound around the new point (an S gets a pause there): what a curve split by hand is.
 */
export function shapeAt(points: readonly LanePoint[], tick: number, steps = false): Shape {
  // A lane of a choice or whole number only holds (#984).
  if (steps) return 'step'
  const i = lowerBound(points, tick)
  if (points[i]?.tick === tick) return points[i]!.shape
  return i > 0 ? points[i - 1]!.shape : 'linear'
}

/**
 * A ramp of shape `shape` (linear by default, #881) between the playhead's point (`from`, the lane's value there) and the typed
 * one (`to`), in either order. The earlier point gets the shape (it starts the ramp); the later one keeps the curve the lane had
 * there (`shapeAt`), so that what follows the ramp sounds as before. The points strictly between are taken out, so that the
 * segment is exactly the ramp. Null when both ends are on one tick.
 */
export function rampPlan(points: readonly LanePoint[], from: RampEnd, to: RampEnd, shape: Shape = 'linear'): RampPlan | null {
  if (from.tick === to.tick) return null
  const [early, late] = from.tick < to.tick ? [from, to] : [to, from]
  const lateShape = shapeAt(points, late.tick)
  const remove: number[] = []
  for (let i = lowerBound(points, early.tick + 1); i < points.length && points[i]!.tick < late.tick; i++) remove.push(points[i]!.tick)
  return {
    points: [
      { tick: early.tick, value: early.value, shape },
      { tick: late.tick, value: late.value, shape: lateShape },
    ],
    remove,
  }
}
