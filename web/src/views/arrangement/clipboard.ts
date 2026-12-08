import type { CopiedClip, CopiedPlacement } from '../../lib/generated/protocol'

/**
 * What copy and cut put aside in the arrangement (#1094, #1157): the placements as they were copied (each with its track and
 * its row in the selection) and the content of their clips then, with the project they belong to. A paste puts down that copy,
 * whatever became of the sources since: lengthened, moved or deleted. It is the page's, not the system clipboard, and it
 * outlives the view, as the piano roll's notes do. Another project's board is never read.
 */
export interface Board {
  placements: readonly CopiedPlacement[]
  clips: readonly CopiedClip[]
}

let held: { project: string; board: Board } | null = null

/** What was copied in this project, or `null`. */
export const heldBoard = (project: string): Board | null => (held && held.project === project ? held.board : null)
export function setBoard(project: string, board: Board) {
  held = board.placements.length > 0 ? { project, board } : null
}
