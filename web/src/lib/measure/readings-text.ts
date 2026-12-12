/** The readings of the level panel as plain text, one line each (#1186), for a note, an issue or a message. */

import type { MessageKey } from '../i18n'
import { formatDb, formatDelta, type LevelReading, type ReadingState } from './level-readings.svelte'

export type Say = (key: MessageKey, vars?: Record<string, string | number>) => string

/** "Bars 9–16" or "Bar 9". */
export const barsText = (t: Say, from: number, to: number) => (from === to ? t('measure.bar', { from }) : t('measure.bars', { from, to }))

/** What a reading was measured with: the solos, mutes and left-out tracks, or "All tracks". */
export const stateText = (t: Say, r: ReadingState) =>
  [
    ...(r.soloed.length > 0 ? [t('measure.soloed', { names: r.soloed.join(', ') })] : []),
    ...(r.muted.length > 0 ? [t('measure.muted', { names: r.muted.join(', ') })] : []),
    ...(r.without.length > 0 ? [t('measure.withoutNames', { names: r.without.join(', ') })] : []),
  ].join(' · ') || t('measure.all')

/** What a gap is compared with, named: the reference's state and bars. */
export const againstText = (t: Say, r: LevelReading) =>
  r.reference ? t('measure.vs', { state: stateText(t, r.reference), bars: barsText(t, r.reference.fromBar, r.reference.toBar) }) : ''

/** One line per reading, in the list's order (newest first). */
export function readingsText(readings: readonly LevelReading[], t: Say): string {
  return readings
    .map(
      (r) =>
        t('measure.copyLine', { range: barsText(t, r.fromBar, r.toBar), state: stateText(t, r), peak: formatDb(r.peakDb), rms: formatDb(r.rmsDb) }) +
        (r.rmsDelta === null ? '' : t('measure.copyGap', { gap: formatDelta(r.rmsDelta), against: againstText(t, r) }).trimEnd()) +
        (r.limiterDb > 0.05 ? ' · ' + t('measure.limiter', { db: formatDb(r.limiterDb) }) : ''),
    )
    .join('\n')
}
