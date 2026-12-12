import type { Command, TrackKind } from './generated/protocol'

/**
 * The commands of the track list: each action of a track header is one of them. Colours and
 * names are the user's; a track created without a name is named by the command after its instrument ("Drums", "Drums 2") or "Audio n" (#1100)
 * and one saved without a name before shows the page's default name (`trackLabel`). Without `color`, the command stores the next free hue of
 * the palette with the track (the same for the UI and for an agent), so a colour never follows the order.
 */
export const createTrack = (kind: TrackKind, instrument: string | null, color?: string): Command =>
  kind === 'midi' ? { type: 'track.create', kind, instrument, color } : { type: 'track.create', kind, color }

export const deleteTrack = (track: string): Command => ({ type: 'track.delete', track })
/** Puts a track at `index` in the list, 0 first: one command, one history entry, whatever the distance. */
export const moveTrack = (track: string, index: number): Command => ({ type: 'track.move', track, index })
/** Copies a track right below the source; `name` is the copy's (the command keeps the source's name without it). */
export const duplicateTrack = (track: string, name: string): Command => ({ type: 'track.duplicate', track, name })
export const renameTrack = (track: string, name: string): Command => ({ type: 'track.rename', track, name })
export const setTrackColor = (track: string, color: string): Command => ({ type: 'track.set_color', track, color })
/** The height of a track's row in the arrangement, in px (28 to 176); `null` is the default of the density. Kept with the project. */
export const setTrackHeight = (track: string, height: number | null): Command => ({ type: 'track.set_height', track, height })
/** Folds a track to one line in the arrangement, or unfolds it; `null` is every track (#198). Session state, never undone. */
export const foldTrack = (track: string | null, folded: boolean): Command => ({ type: 'view.fold_track', track, folded })
export const selectTrack = (track: string): Command => ({ type: 'view.select_track', track })
/** Shows a device to the user (#1141): selects its track, opens the devices panel and gives the card the focus. Session state, never undone. */
export const showDevice = (track: string, device: string): Command => ({ type: 'view.show_device', track, device })
/** Whether a command is `view.show_device`: the page opens a panel for it, which needs no engine. */
export const isShowDevice = (command: Command): boolean => command.type === 'view.show_device'
export const setVolume = (track: string, gainDb: number | null): Command => ({ type: 'mixer.set_volume', track, gain_db: gainDb })
export const setPan = (track: string, pan: number): Command => ({ type: 'mixer.set_pan', track, pan })
export const setMute = (track: string, mute: boolean): Command => ({ type: 'mixer.set_mute', track, mute })
export const setSolo = (track: string, solo: boolean): Command => ({ type: 'mixer.set_solo', track, solo })
/** Arming and monitoring are session state: live input reaches the armed tracks, never undone. */
export const armTrack = (track: string, armed: boolean): Command => ({ type: 'track.arm', track, armed })
export const setMonitor = (track: string, monitor: boolean): Command => ({ type: 'track.set_monitor', track, monitor })
export const undo = (): Command => ({ type: 'history.undo' })
export const redo = (): Command => ({ type: 'history.redo' })
/** A fader or pan gesture is one history group: one undo takes the whole drag back. */
export const beginGroup = (): Command => ({ type: 'history.begin_group' })
export const endGroup = (): Command => ({ type: 'history.end_group' })
/** Closes the open group and takes back what it recorded: no history entry is left (#867). */
export const abortGroup = (): Command => ({ type: 'history.abort_group' })
/** The master's volume in dB (`null` is silence). There is no master mute command. */
export const setMasterVolume = (gainDb: number | null): Command => ({ type: 'mixer.set_master_volume', gain_db: gainDb })
/** The master's pan, from -1 (left) to 1 (right). */
export const setMasterPan = (pan: number): Command => ({ type: 'mixer.set_master_pan', pan })
