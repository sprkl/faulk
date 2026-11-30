/**
 * The snapping of the arrangement and of the piano roll (#194): session state of the project (`.faulk/session.json`), each
 * view its own, set by the live command `view.set_snap`. The steps themselves are `components/timegrid/grid.ts`.
 */
import { ROLL_SNAP_SETTINGS, SNAP_SETTINGS, type SnapSetting } from './components/timegrid/grid'
import type { Command, SnapView } from './generated/protocol'

/** Sets how the gestures of a view snap. Session state: never undone. */
export const setSnap = (view: SnapView, snap: SnapSetting): Command => ({ type: 'view.set_snap', view, snap })

/** Whether a command changes the snapping only: nothing the engine hears, so the page runs it before audio starts too. */
export const isSetSnap = (command: Command): boolean => command.type === 'view.set_snap'

/** A view's snapping as it reads: `auto` when none, an unknown one, or one the view does not offer. */
export function parseSnap(view: SnapView, value: unknown): SnapSetting {
  const offered: readonly SnapSetting[] = view === 'arrangement' ? SNAP_SETTINGS : ROLL_SNAP_SETTINGS
  return offered.find((s) => s === value) ?? 'auto'
}

/** Where the page kept the snapping before it was the session's: the browser's layout of the project. */
const LAYOUT_KEYS = [
  ['arrangement', 'arrangement-snap'],
  ['piano_roll', 'piano-roll-snap'],
] as const

/** What adopting the old settings needs of the stores. */
export interface SnapHost {
  /** The open project's identity. */
  project: string
  /** The snapping now, as the session holds it. */
  snap: Record<SnapView, SnapSetting>
  recall(id: string): unknown
  forget(id: string): void
  run(command: Command): boolean
}

/**
 * A project whose snapping was kept in the browser's layout (before #194) keeps it: when the project opens, each value becomes
 * the session's, unless the session already has one that is not `auto` (an `auto` set elsewhere before then reads as none). The
 * value leaves the layout when the session of a later opening has its own (so it is not lost to a session that never reached
 * the disk), or as soon as the setting is changed. The function returned is called at every opening and change of the setting.
 */
export function layoutSnapAdopter(): (host: SnapHost) => void {
  let project: string | null = null
  let adopted: SnapView[] = []
  return (host) => {
    const opened = host.project !== project
    if (opened) {
      project = host.project
      adopted = []
    }
    for (const [view, key] of LAYOUT_KEYS) {
      const kept = host.recall(key)
      if (kept === undefined) continue
      const old = parseSnap(view, kept)
      const now = host.snap[view]
      if (old === 'auto') host.forget(key)
      else if (adopted.includes(view)) {
        // Changed since: what the layout held is over.
        if (now !== old) host.forget(key)
      } else if (now !== 'auto') host.forget(key)
      else if (host.run(setSnap(view, old))) adopted.push(view)
    }
  }
}
