/**
 * Sluice's own state for its card (#158). The engine's strip reduction is the largest of the strip's devices, so the
 * gate reports its own in its device readout (`Device::readout`) under an id that is not a parameter: `r` while the
 * gate lets the sound through (open or opening), `-1 - r` while it shuts it (closed or closing), `r` the reduction in
 * decibels now. The trigger decides, so the state is right through the hold, the release and the inverted mode.
 */

/** The id of the gate's readout (`sluice::STATE_READOUT`): not one of its parameters, so no control is drawn for it. */
export const SLUICE_STATE_READOUT = 100

export interface GateState {
  /** The gate lets the sound through (open or opening). */
  open: boolean
  /** The gain it takes off now, in decibels (0 or more). */
  reductionDb: number
}

/**
 * The id of the gate's second readout (`sluice::LEVEL_READOUT`, #1104): the level its thresholds see, in decibels. Not a parameter
 * either. It is the very value the gate's trigger compared at the moment of the report (#1153), so it agrees with the state read in the
 * same report: a closed gate reads under its opening threshold, an open one under its closing threshold is in its hold.
 */
export const SLUICE_LEVEL_READOUT = 101

/**
 * The id of the gate's third readout (`sluice::PEAK_READOUT`, #1153): the detection's recent peak with a slow fall, in decibels, so a
 * short hit stays visible between two reports. Only a mark: the gate never compares it with its thresholds.
 */
export const SLUICE_PEAK_READOUT = 102

/** The scale of the source meter, in decibels: the thresholds' own range (-80 to 0), where the card marks them. */
export const SOURCE_METER_MIN_DB = -80
export const SOURCE_METER_MAX_DB = 0

/** The share (0 to 1) of the meter's scale that `db` takes, clamped: a level under the scale draws nothing, over it a full bar. */
export function meterShare(db: number): number {
  if (!Number.isFinite(db)) return 0
  return Math.min(1, Math.max(0, (db - SOURCE_METER_MIN_DB) / (SOURCE_METER_MAX_DB - SOURCE_METER_MIN_DB)))
}

/**
 * The level as the card writes it, in decibels to 0.1 dB, rounded down (#1153): the number never reads a threshold the gate has not
 * reached (a closed gate at -30.04 dB reads "−30.1", not "−30.0" beside "Opens at −30.0 dB"). Under the scale it says so ("<").
 */
export function levelText(db: number): string {
  const tenths = Math.floor(db * 10 + 1e-6) / 10
  return `${db <= SOURCE_METER_MIN_DB - 0.05 ? '<' : ''}${tenths.toFixed(1).replace('-', '−')}`
}

/** The level the card shows, in decibels, or `null` when the engine reports none (the gate is bypassed, or no report yet). */
export function sourceLevel(readout: number | undefined): number | null {
  return readout === undefined || !Number.isFinite(readout) ? null : readout
}

/**
 * The two thresholds as the gate uses them: it opens at `open` and closes under `close`, and a closing threshold above the opening
 * one counts as the opening one (`close.min(threshold)` in the core), so the mark of the closing threshold never sits above the other.
 */
export function thresholdMarks(open: number, close: number): { open: number; close: number } {
  return { open, close: Math.min(close, open) }
}

/**
 * Whether the gate is in its hold (#1153): its trigger is still on while the level is under the closing threshold, so the state it shows
 * (open, or closed when inverted) does not follow from the level and the card says why. The trigger is on when the gate lets the sound
 * through, or when it turns it down in the inverted mode. False without a state or a level.
 */
export function gateHolding(state: GateState | null, levelDb: number | null, marks: { close: number }, invert: boolean): boolean {
  if (state === null || levelDb === null) return false
  return state.open !== invert && levelDb < marks.close
}

/**
 * The i18n keys of the two thresholds' labels (#1153): the normal gate opens at the opening threshold and closes under the closing one;
 * the inverted gate turns the sound down at the first and lets it back under the second, so its card says that instead and never
 * contradicts the state it shows.
 */
export function thresholdLabelKeys(invert: boolean): { open: 'why.thresholdOpen' | 'why.thresholdDown'; close: 'why.thresholdClose' | 'why.thresholdBack' } {
  return invert ? { open: 'why.thresholdDown', close: 'why.thresholdBack' } : { open: 'why.thresholdOpen', close: 'why.thresholdClose' }
}

/** The gate's state from its readout, or `null` when the engine reports none (bypassed, not playing, no report). */
export function gateState(readout: number | undefined): GateState | null {
  if (readout === undefined || !Number.isFinite(readout)) return null
  return readout >= 0 ? { open: true, reductionDb: readout } : { open: false, reductionDb: Math.max(0, -1 - readout) }
}
