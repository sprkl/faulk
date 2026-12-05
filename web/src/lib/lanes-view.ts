/**
 * The automation lanes open in the arrangement (#1114): session state of the project (`.faulk/session.json`), set by the live
 * commands `view.set_lanes_open`, `view.fold_all_lanes` and `view.reopen_lanes`, and no longer kept in the browser's layout.
 * The page names an owner (a track, or the master) by one string: the track's id, or {@link MASTER}.
 */
import type { Command, LaneOwner } from './generated/protocol'
import { MASTER } from './stores/automated.svelte'

/** The string the page names an owner by. */
export const ownerKey = (owner: LaneOwner): string => (owner === 'master' ? MASTER : owner.track)

/** The owner a string names. */
export const ownerOf = (key: string): LaneOwner => (key === MASTER ? 'master' : { track: key })

/** Opens the lanes of an owner (a track's id, or the master), or closes them. Session state: never undone. */
export const setLanesOpen = (key: string, open: boolean): Command => ({ type: 'view.set_lanes_open', owner: ownerOf(key), open })

/** Closes every open lane at once; {@link reopenLanes} opens again the ones this closed. */
export const foldAllLanes = (): Command => ({ type: 'view.fold_all_lanes' })

export const reopenLanes = (): Command => ({ type: 'view.reopen_lanes' })

/** Whether a command changes the open lanes only: nothing the engine hears, so the page runs it before audio starts too. */
export const isLanesCommand = (command: Command): boolean =>
  command.type === 'view.set_lanes_open' || command.type === 'view.fold_all_lanes' || command.type === 'view.reopen_lanes'

/** What the browser's layout held of the lanes before they were the session's (the memory of the arrangement view). */
interface OldLanes {
  open?: unknown
  closed?: unknown
}

const strings = (value: unknown, known: ReadonlySet<string>): string[] =>
  Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string' && known.has(id)))] : []

/**
 * The commands that give the session the lanes a layout held: the owners the last "fold all" closed are opened, folded all at
 * once (nothing else is open then), and the others opened after. `known` is the owners the project has (the master included).
 * Empty when the layout held nothing for a project that still has the owners.
 */
export function replayOldLanes(old: OldLanes, known: ReadonlySet<string>): Command[] {
  const closed = strings(old.closed, known)
  const open = strings(old.open, known).filter((id) => !closed.includes(id))
  return [...closed.map((id) => setLanesOpen(id, true)), ...(closed.length > 0 ? [foldAllLanes()] : []), ...open.map((id) => setLanesOpen(id, true))]
}

/** What adopting the old lanes needs of the stores. */
export interface LanesHost {
  /** The open project's identity. */
  project: string
  /** The owners the project has now, the master included. */
  known: ReadonlySet<string>
  /** Whether the session holds lane state already (it wins over the layout). */
  held: boolean
  /** The memory of the arrangement view, as the layout has it. */
  recall(): Record<string, unknown> | undefined
  /** Writes it back, without the lanes. */
  replace(memory: Record<string, unknown>): void
  run(command: Command): boolean
}

/**
 * A project whose open lanes were kept in the browser's layout (before #1114) keeps them: when the project opens, they become the
 * session's once, unless the session already holds some, and they leave the layout in both cases. The function returned is
 * called at every opening and change of the stores; it acts once for each project opened.
 */
export function layoutLanesAdopter(): (host: LanesHost) => void {
  let done: string | null = null
  return (host) => {
    if (done === host.project) return
    const memory = host.recall()
    if (!memory || (!('open' in memory) && !('closed' in memory))) {
      done = host.project
      return
    }
    // A command the page refused leaves the layout as it was: the lanes are not lost, and the next call tries again.
    if (!host.held && !replayOldLanes(memory, host.known).every((command) => host.run(command))) return
    done = host.project
    const rest = { ...memory }
    delete rest.open
    delete rest.closed
    host.replace(rest)
  }
}
