/**
 * The rule a time view follows the play position by (#321 for the arrangement, #1093 for the piano roll), written
 * once for both: the view turns the page when the position leaves it, a hand scroll ends the following, and
 * Follow or the next Play starts it again. Pure: the views own the `follow` flag and apply what these return.
 */

import { clampView, visibleRange, type View } from './grid'

/** Share of the window kept before the position when the view turns the page. */
export const PAGE_LEAD = 0.05

/**
 * The view that turns the page onto `tick`: it lands near the left edge. `null` while `tick` is in the window (or when
 * there is nothing to show: no position, a stage without a width), so a caller leaves its view alone.
 */
export function pageTo(view: View, tick: number | null, widthPx: number, totalTicks: number, loop: Looped | null = null): View | null {
  if (tick === null || !Number.isFinite(tick) || widthPx <= 0) return null
  const [from, to] = visibleRange(view, widthPx)
  if (tick >= from && tick <= to) return null
  // A loop that fits the window, with the head in it: the page lands on the loop's start, so that the whole loop is in
  // sight and the head's wrap at each pass does not turn the page back and forth.
  const window = widthPx / view.pxPerTick
  const target = loop && loop.end > loop.start && tick >= loop.start && tick < loop.end && loop.end - loop.start <= window * (1 - PAGE_LEAD) ? loop.start : tick
  return clampView({ pxPerTick: view.pxPerTick, scrollTick: target - window * PAGE_LEAD }, widthPx, totalTicks)
}

/** A loop region, in the view's ticks. */
export interface Looped {
  start: number
  end: number
}

/** Which edge a position outside the window lies past: `before` the left edge, `after` the right one; `null` in the window or without one. */
export function sideOf(view: View, tick: number | null, widthPx: number): 'before' | 'after' | null {
  if (tick === null || !Number.isFinite(tick) || widthPx <= 0) return null
  const [from, to] = visibleRange(view, widthPx)
  return tick < from ? 'before' : tick > to ? 'after' : null
}

interface Modified {
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
}

/** A key that scrolls the time axis by hand: the left and right arrows and Home, bare (Alt, Ctrl and Cmd belong to other gestures). */
export function isScrollKey(event: Modified & { key: string }): boolean {
  return !event.altKey && !event.ctrlKey && !event.metaKey && ['ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)
}

/** A wheel that scrolls the time axis by hand: Shift + wheel or a horizontal one (Ctrl or Cmd zooms, a vertical wheel scrolls the rows). */
export function isScrollWheel(event: Modified & { deltaX: number; deltaY: number }): boolean {
  if (event.ctrlKey || event.metaKey) return false
  return event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)
}
