/**
 * The loop region typed and read in bars (#1171). The region is stored in ticks (`transport.set_loop`); a musician says it in bars
 * ("loop bars 33 to 40"). Typing follows "Go to": `33` or `33.3`. The end is the one asymmetry: a bare bar is the last bar that
 * loops (`40` ends at the end of bar 40), as the sentence says it; an end with a beat is the exact position (`40.3`). Pure: no DOM,
 * no store; the dialog, the Loop button and the arrangement's menu share it.
 */
import type { MessageKey } from './i18n'
import { DEFAULT_LOOP_BARS, PPQ, barNumberOf, barStartOf, isBarStart, parseBarBeat, positionText, type Meterish } from '../views/transport/time'

type T = (key: MessageKey, vars?: Record<string, string | number>) => string

export interface TickRegion {
  start: number
  end: number
}

/** The region the two texts mean, or the field that is wrong (`order`: the end is not after the start). */
export type ParsedRegion = ({ ok: true } & TickRegion) | { ok: false; reason: 'from' | 'to' | 'order' }

export function parseLoopRegion(from: string, to: string, m: Meterish): ParsedRegion {
  const start = parseBarBeat(from, m)
  if (start === null) return { ok: false, reason: 'from' }
  const last = /^\s*(\d+)\s*$/.exec(to)
  // A bare bar is read through its end, which is the start of the next one.
  const end = last ? (parseBarBeat(last[1]!, m) === null ? null : barStartOf(m, Number(last[1]))) : parseBarBeat(to, m)
  if (end === null) return { ok: false, reason: 'to' }
  return end > start ? { ok: true, start, end } : { ok: false, reason: 'order' }
}

/** What the two fields start on: the current region, else the bar of `tick` and the default number of bars from it. */
export function loopFieldTexts(region: TickRegion | null, m: Meterish, tick: number): { from: string; to: string } {
  if (region) {
    const to = isBarStart(m, region.end) ? String(barNumberOf(m, region.end) - 1) : positionText(region.end, m)
    return { from: isBarStart(m, region.start) ? String(barNumberOf(m, region.start)) : positionText(region.start, m), to }
  }
  const bar = barNumberOf(m, Math.max(0, tick))
  return { from: String(bar), to: String(bar + DEFAULT_LOOP_BARS - 1) }
}

/** The sixteenth note the positions the page and the history say are counted in: a region keeps to it, so they say it exactly. */
const SIXTEENTH = PPQ / 4

/**
 * The region the selected clips span, widened outward to the sixteenth (an audio clip ends where its frames fall, off the grid, and
 * the loop, the button and the history say a position down to the sixteenth), or `null` when none is selected or they span nothing.
 */
export function selectionRegion(blocks: readonly TickRegion[]): TickRegion | null {
  if (blocks.length === 0) return null
  const start = Math.floor(Math.min(...blocks.map((b) => b.start)) / SIXTEENTH) * SIXTEENTH
  const end = Math.ceil(Math.max(...blocks.map((b) => b.end)) / SIXTEENTH) * SIXTEENTH
  return end > start ? { start, end } : null
}

/**
 * "Loop, bars 33 to 40": the Loop button's name and tooltip. The bare name when there is no region, and when a bound is off the
 * sixteenth grid (a region an agent set in raw ticks): the positions are said down to the sixteenth, never rounded.
 */
export function loopLabel(region: TickRegion | null, m: Meterish, t: T): string {
  if (!region || region.start % SIXTEENTH !== 0 || region.end % SIXTEENTH !== 0) return t('transport.loop')
  if (isBarStart(m, region.start) && isBarStart(m, region.end)) {
    const from = barNumberOf(m, region.start)
    const last = barNumberOf(m, region.end) - 1
    return last <= from ? t('transport.loopBar', { from }) : t('transport.loopBars', { from, last })
  }
  return t('transport.loopSpan', { from: positionText(region.start, m), to: positionText(region.end, m) })
}
