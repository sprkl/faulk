/**
 * Why a track is silent or pumps (#1104): what a closed panel does not say. A track the launch grid holds plays from the grid and
 * not from its timeline (`off-timeline.ts`, which the page already reads from the engine's report), and a device of its chain
 * that listens to another track (a Compressor or a Sluice with a source, #952) is moved by that track, not by its own sound.
 * The page only reads: the rule (a source is another track, no loop) is the core's, `device.set_sidechain`.
 */
import type { Project } from './generated/protocol'
import { chainOf } from './project/chain'
import { sortedTracks, trackLabel, type TrackEntry } from './project/tracks'

type DefaultName = (key: 'tracks.defaultName', vars: { n: number }) => string

/** A device of a track's chain whose detection listens to another track. */
export interface Listening {
  /** The device's id. */
  device: string
  /** Its name, the one English name of its descriptor (`Compressor`, `Sluice`), or null for a device the page cannot name. */
  deviceName: string | null
  /** The track it listens to, its id and the name shown (the position is added when another track is shown alike). */
  source: string
  sourceLabel: string
}

/**
 * The devices of `entry`'s chain that listen to another track, in chain order. A source that no longer exists (the core sets the
 * listeners back to their own track when it deletes the track) or that is the track itself is not one.
 */
export function listenings(project: Pick<Project, 'tracks'>, entry: TrackEntry, t: DefaultName): Listening[] {
  const entries = sortedTracks(project)
  const labels = entries.map((e) => trackLabel(e, t))
  const count = new Map<string, number>()
  for (const l of labels) count.set(l, (count.get(l) ?? 0) + 1)
  const out: Listening[] = []
  for (const link of chainOf(entry.track)) {
    const source = link.device.sidechain
    // A bypassed device does nothing: it is not why the track pumps.
    if (!source || source === entry.id || !link.device.enabled) continue
    const at = entries.findIndex((e) => e.id === source)
    if (at < 0) continue
    const label = labels[at]!
    out.push({
      device: link.id,
      deviceName: link.descriptor?.name ?? null,
      source,
      sourceLabel: (count.get(label) ?? 0) > 1 ? `${label} (${entries[at]!.index + 1})` : label,
    })
  }
  return out
}
