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
export function pageTo(view: View, tick: number | null, widthPx: number, totalTicks: number): View | null {
  if (tick === null || !Number.isFinite(tick) || widthPx <= 0) return null
  const [from, to] = visibleRange(view, widthPx)
  if (tick >= from && tick <= to) return null
  return clampView({ pxPerTick: view.pxPerTick, scrollTick: tick - (widthPx / view.pxPerTick) * PAGE_LEAD }, widthPx, totalTicks)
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
