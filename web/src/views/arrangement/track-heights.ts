/**
 * The heights a track's row is given by name (#198), as pure functions: compact (the `lane-compact` token), normal (the
 * density's default, which is no height of its own) and large. The handle holds at each while it is dragged.
 */

import { CLIP_ROW_MIN, clampClipRow } from './automation/layout'

/** The height of a large row, in CSS pixels: room for the notes or the waveform of the track being worked on. */
export const LARGE_ROW = 96
/** How near the handle must come to a preset to stop on it. */
export const DETENT_PX = 3

/** The density's default height of a row: the `lane` token of the stylesheet. */
export const laneBase = (): number => clampClipRow(parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fk-lane')))

export const PRESETS = ['compact', 'normal', 'large'] as const
export type HeightPreset = (typeof PRESETS)[number]

/** The height a preset stores, `null` for the default of the density. */
export const presetHeight = (preset: HeightPreset): number | null => (preset === 'compact' ? CLIP_ROW_MIN : preset === 'large' ? LARGE_ROW : null)
/** The height a preset shows, `base` being the density's default. */
const shownHeight = (preset: HeightPreset, base: number): number => presetHeight(preset) ?? base

/** The preset a track's height is, `null` for a height of its own. In the compact density the default is the compact height: it is normal. */
export function presetOf(height: number | null, base: number): HeightPreset | null {
  const shown = height ?? base
  if (shown === base) return 'normal'
  return PRESETS.find((preset) => shownHeight(preset, base) === shown) ?? null
}

/** The next preset that is taller (1) or shorter (-1) than the height, `null` past the last one. */
export function stepPreset(height: number | null, base: number, direction: 1 | -1): HeightPreset | null {
  const shown = height ?? base
  // Normal first, so that it wins over a preset of the same height (the sort is stable).
  const found = (['normal', 'compact', 'large'] as const)
    .filter((preset) => (shownHeight(preset, base) - shown) * direction > 0)
    .sort((a, b) => (shownHeight(a, base) - shownHeight(b, base)) * direction)
  return found[0] ?? null
}

/**
 * The height a drag of the handle by `dy` pixels gives a row of height `from`. A press that barely moves leaves it as it is,
 * also near a preset (#198): a jitter writes no height.
 */
export const draggedHeight = (from: number, dy: number, base: number): number => (Math.abs(dy) < DETENT_PX ? from : atDetent(clampClipRow(from + dy), base))

/** A dragged height, held on a preset within `DETENT_PX`. */
export const atDetent = (height: number, base: number): number =>
  [base, ...PRESETS.map((preset) => shownHeight(preset, base))].find((stop) => Math.abs(stop - height) <= DETENT_PX) ?? height
