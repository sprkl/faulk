import type { Command, CopiedClip, CopiedPlacement, IfOccupied, ScaleKind, Tick } from './generated/protocol'

/**
 * The commands of the arrangement view: every gesture of the timeline is one of them, sent once when the
 * gesture ends (a drag is one command, so one history entry and one undo). They are the same commands
 * an agent calls (`crates/commands/src/arrangement.rs`).
 */

/** Moves placements to other MIDI tracks, each to its own, and optionally in time too (`arrangement.move_to_track`, one history entry). */
export const moveToTrack = (moves: { placement: string; track: string }[], by?: Tick, ifOccupied: IfOccupied = 'replace'): Command => ({
  type: 'arrangement.move_to_track',
  moves,
  ...(by === undefined || by === 0 ? {} : { by }),
  ...(ifOccupied === 'replace' ? {} : { if_occupied: ifOccupied }),
})

/** Lays linked copies of a placement end to end up to the tick `until` (`arrangement.repeat`, one history entry). */
export const repeatPlacement = (placement: string, until: Tick, ifOccupied: IfOccupied = 'replace'): Command => ({
  type: 'arrangement.repeat',
  placement,
  until,
  ...(ifOccupied === 'replace' ? {} : { if_occupied: ifOccupied }),
})

/** Moves placements in time, all by the same number of ticks (negative is earlier). */
export const movePlacements = (placements: string[], by: Tick, ifOccupied: IfOccupied = 'replace'): Command => ({
  type: 'arrangement.move',
  placements,
  by,
  ...(ifOccupied === 'replace' ? {} : { if_occupied: ifOccupied }),
})
/** Moves one edge of a placement to a timeline tick. */
export const resizePlacement = (placement: string, edge: 'start' | 'end', to: Tick, ifOccupied: IfOccupied = 'replace'): Command => ({
  type: 'arrangement.resize',
  placement,
  edge,
  to,
  ...(ifOccupied === 'replace' ? {} : { if_occupied: ifOccupied }),
})
/**
 * Sets an audio placement's fades (#1237), in ticks: the one given (both, or one alone, which pushes the other back so that
 * they never overlap) to its length; one command, so one history entry per handle gesture or dialog.
 */
export const setFades = (placement: string, fadeIn?: Tick, fadeOut?: Tick): Command => ({
  type: 'arrangement.set_fades',
  placement,
  ...(fadeIn === undefined ? {} : { fade_in: fadeIn }),
  ...(fadeOut === undefined ? {} : { fade_out: fadeOut }),
})
/** Splits a placement in two at a timeline tick strictly inside it. */
export const splitPlacement = (placement: string, at: Tick): Command => ({ type: 'arrangement.split', placement, at })
export const deletePlacements = (placements: string[]): Command => ({ type: 'arrangement.delete', placements })
/** Copies placements `by` ticks later: independent clips by default, the same clips (linked) with `linked`. */
export const duplicatePlacements = (placements: string[], linked: boolean, by?: Tick, ifOccupied: IfOccupied = 'replace'): Command => ({
  type: 'arrangement.duplicate',
  placements,
  linked,
  ...(by === undefined ? {} : { by }),
  ...(ifOccupied === 'replace' ? {} : { if_occupied: ifOccupied }),
})
/**
 * Puts copied placements down at a tick (`arrangement.paste`, #1094), as they were copied (#1157): the earliest one at `at`, the
 * others keeping their distance; on their own tracks, or with `track` for the highest copied row and the same gaps of rows for the
 * others. An independent paste carries the copied clips' content; a linked one plays the clips themselves, so it carries none.
 */
export const pastePlacements = (
  board: { placements: readonly CopiedPlacement[]; clips: readonly CopiedClip[] },
  at: Tick,
  linked: boolean,
  track?: string,
  ifOccupied: IfOccupied = 'replace',
): Command => ({
  type: 'arrangement.paste',
  placements: [...board.placements],
  ...(linked ? {} : { clips: [...board.clips] }),
  at,
  linked,
  ...(track === undefined ? {} : { track }),
  ...(ifOccupied === 'replace' ? {} : { if_occupied: ifOccupied }),
})
/** Puts a clip of the launch grid in the arrangement from a tick: an independent copy by default, the grid clip itself (linked) with `linked`. */
export const placeFromSlot = (clip: string, start: Tick, linked: boolean, ifOccupied: IfOccupied = 'replace'): Command => ({
  type: 'arrangement.place_from_slot',
  clip,
  start,
  linked,
  ...(ifOccupied === 'replace' ? {} : { if_occupied: ifOccupied }),
})
/** The same for every clip of a scene, each on its own track: one command, one history entry. */
export const placeScene = (scene: string, start: Tick, linked: boolean, ifOccupied: IfOccupied = 'replace', length?: Tick): Command => ({
  type: 'arrangement.place_scene',
  scene,
  start,
  linked,
  ...(ifOccupied === 'replace' ? {} : { if_occupied: ifOccupied }),
  ...(length === undefined ? {} : { length }),
})
/** Opens `length` ticks of empty time at a tick, in every track and the master (#396): one command, one history entry. */
export const insertTime = (at: Tick, length: Tick): Command => ({ type: 'arrangement.insert_time', at, length })
/** Deletes the time `[from, to)` from every track and the master and closes the gap (#396). */
export const deleteTime = (from: Tick, to: Tick): Command => ({ type: 'arrangement.delete_time', from, to })
/** Section markers (#473): add one (a name, or the next "Section n"), rename, move, delete. */
export const addMarker = (tick: Tick, name?: string): Command =>
  name === undefined ? { type: 'arrangement.marker.add', tick } : { type: 'arrangement.marker.add', tick, name }
export const renameMarker = (marker: string, name: string): Command => ({ type: 'arrangement.marker.rename', marker, name })
export const moveMarker = (marker: string, tick: Tick): Command => ({ type: 'arrangement.marker.move', marker, tick })
export const setMarkerColor = (marker: string, color: string | null): Command => ({ type: 'arrangement.marker.set_color', marker, color })
export const deleteMarker = (marker: string): Command => ({ type: 'arrangement.marker.delete', marker })
/** The start of the bar a tick lies in: where a clip sent from the grid is put. */
export const barStart = (tick: number, bar: number): number => (bar > 0 ? Math.floor(Math.max(0, tick) / bar) * bar : 0)
/** A one-bar clip put in the arrangement of a track, from a tick. */
export const createClipAt = (track: string, start: Tick, length: Tick): Command => ({ type: 'clip.create', track, at: { at: 'arrangement', start }, length })

/** Key changes (#953): put one at a bar start (replacing the one there), move it to another bar, remove it. */
export const setKeyChange = (tick: Tick, root: number, mode: ScaleKind): Command => ({ type: 'arrangement.key_change.set', tick, root, mode })
export const moveKeyChange = (fromTick: Tick, toTick: Tick): Command => ({ type: 'arrangement.key_change.move', from_tick: fromTick, to_tick: toTick })
export const removeKeyChange = (tick: Tick): Command => ({ type: 'arrangement.key_change.remove', tick })
