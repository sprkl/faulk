/**
 * The actions of a track, as the entries of a context menu (#524): the right click on a track's header in the arrangement,
 * and the inspector's actions menu, share the duplicate. Each entry is one command (`track-commands.ts`) through the
 * dispatcher; renaming asks the owner for its field, which then sends `track.rename`.
 */
import type { MenuItem } from './context-menu'
import { chordText } from './shortcuts'
import { copyName, hueKey, TRACK_COLORS, trackColor, trackLabel, type TrackEntry } from './project/tracks'
import type { Stores } from './stores'
import { abortGroup, beginGroup, deleteTrack, duplicateTrack, endGroup, foldTrack, selectTrack, setTrackColor, setTrackHeight } from './track-commands'
import { laneBase, presetHeight, presetOf, PRESETS, type HeightPreset } from '../views/arrangement/track-heights'

type TrackStores = Pick<Stores, 'project' | 'ui' | 'dispatcher'>

/** The copy sits right below the source under a free name, and is selected so the keyboard plays it. */
export function duplicateAndSelect({ project, ui, dispatcher }: TrackStores, entry: TrackEntry) {
  const t = ui.t
  const label = trackLabel(entry, t)
  const before = new Set(project.tracks.map((e) => e.id))
  // The names on screen once the copy is in: an unnamed track shows its position, which the copy shifts.
  const after = project.tracks.map((e) => trackLabel({ track: e.track, index: e.index > entry.index ? e.index + 1 : e.index }, t))
  dispatcher.run(duplicateTrack(entry.id, copyName(label, after)))
  const made = project.tracks.find((e) => !before.has(e.id))
  if (made) dispatcher.run(selectTrack(made.id))
}

/** Gives a track a height by name (#198). A folded track is unfolded: its height would change out of sight. */
export function setHeight({ project, dispatcher }: TrackStores, entry: TrackEntry, preset: HeightPreset) {
  if (project.folded.includes(entry.id)) dispatcher.run(foldTrack(entry.id, false))
  // The same height records nothing: the core says whether it is (the menu may have been open for a while).
  dispatcher.run(setTrackHeight(entry.id, presetHeight(preset)))
}

/**
 * Gives every track a height by name, as one history entry, all or nothing: when several tracks change and another author's
 * group is open (`history.begin_group` of an agent), the refusal shows and nothing is sent. The folded tracks stay folded.
 * False when nothing was done.
 */
export function setAllHeights({ project, ui, dispatcher }: TrackStores, preset: HeightPreset): boolean {
  const height = presetHeight(preset)
  const todo = project.tracks.filter((e) => (e.track.height ?? null) !== height).map((e) => setTrackHeight(e.id, height))
  if (todo.length > 1 && !dispatcher.run(beginGroup())) return false
  const done = todo.every((command) => dispatcher.run(command))
  if (todo.length > 1) dispatcher.run(done ? endGroup() : abortGroup())
  if (done) ui.announceHistory(ui.t('tracks.saidHeightAll', { height: ui.t(`tracks.height.${preset}`).toLowerCase() }))
  return done
}

/** Folds or unfolds every track (#198). */
export function foldAll({ ui, dispatcher }: TrackStores, folded: boolean) {
  if (dispatcher.run(foldTrack(null, folded))) ui.announceHistory(ui.t(folded ? 'tracks.saidFoldedAll' : 'tracks.saidUnfoldedAll'))
}

/** The three heights of every track, as the entries of a menu. */
export const allHeightItems = (stores: TrackStores): MenuItem[] =>
  PRESETS.map((preset) => ({ id: `height-all-${preset}`, label: stores.ui.t(`tracks.height.${preset}`), run: () => void setAllHeights(stores, preset) }))

/**
 * The menu of a track's header: rename, duplicate, fold, height (which opens the three heights, of the track and of all
 * of them), delete, and the colour (which opens the sixteen hues in its place, at the same spot). `at` is where the menu opened.
 */
export function trackMenuItems(stores: TrackStores, entry: TrackEntry, at: { x: number; y: number }, rename: () => void): MenuItem[] {
  const { project, ui, dispatcher } = stores
  const t = ui.t
  const current = trackColor(entry.track.color, entry.index).toLowerCase()
  const hues = (): MenuItem[] =>
    TRACK_COLORS.map((color) => {
      const key = hueKey(color)
      return {
        id: `color-${color.slice(1)}`,
        label: key ? t(key) : color,
        swatch: color,
        detail: color === current ? '✓' : undefined,
        run: () => dispatcher.run(setTrackColor(entry.id, color)),
      }
    })
  const folded = stores.project.folded.includes(entry.id)
  const heights = (): MenuItem[] => {
    const now = presetOf(entry.track.height ?? null, laneBase())
    return [
      ...PRESETS.map((preset) => ({
        id: `height-${preset}`,
        label: t(`tracks.height.${preset}`),
        detail: preset === now ? '✓' : undefined,
        run: () => setHeight(stores, entry, preset),
      })),
      {
        id: 'height-all',
        label: t('tracks.menu.heightAll'),
        separator: true,
        run: () => ui.openMenuAt(at.x, at.y, allHeightItems(stores), t('tracks.heightAll')),
      },
    ]
  }
  return [
    { id: 'rename', label: t('tracks.menu.rename'), shortcut: chordText(['F2']), run: rename },
    { id: 'duplicate', label: t('tracks.menu.duplicate'), run: () => duplicateAndSelect(stores, entry) },
    { id: 'color', label: t('tracks.menu.color'), swatch: current, run: () => ui.openMenuAt(at.x, at.y, hues(), t('tracks.colorPalette')) },
    {
      id: 'fold',
      label: t(folded ? 'tracks.menu.unfold' : 'tracks.menu.fold'),
      shortcut: project.selected?.id === entry.id ? chordText(['Alt', 'KeyL'], undefined, ui.keyLayout) : undefined,
      separator: true,
      run: () => dispatcher.run(foldTrack(entry.id, !folded)),
    },
    { id: 'height', label: t('tracks.menu.height'), run: () => ui.openMenuAt(at.x, at.y, heights(), t('tracks.heightOf', { name: trackLabel(entry, t) })) },
    { id: 'delete', label: t('tracks.menu.delete'), separator: true, run: () => dispatcher.run(deleteTrack(entry.id)) },
  ]
}
