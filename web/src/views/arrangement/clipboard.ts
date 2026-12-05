/**
 * What copy puts aside in the arrangement (#1094): the identifiers of the placements, with the project they belong to. It is
 * the page's, not the system clipboard, and it outlives the view, as the piano roll's notes do. A paste reads the placements as
 * they are when it runs: the board holds no copy of their content. Another project's board is never read.
 */
let held: { project: string; ids: readonly string[] } | null = null

/** The placements copied in this project, or none. */
export const boardPlacements = (project: string): readonly string[] => (held && held.project === project ? held.ids : [])
export function setBoardPlacements(project: string, ids: readonly string[]) {
  held = ids.length > 0 ? { project, ids } : null
}
