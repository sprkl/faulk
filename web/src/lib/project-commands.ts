import type { Command } from './generated/protocol'

/** The commands of the project menu (SV-2, SV-3): the page's storage runs them (`lib/storage`); the export (#297) renders in the page in Web mode, in the helper in Boost when it holds the folder (#319). */
export const newProject = (name?: string): Command => (name === undefined ? { type: 'project.new' } : { type: 'project.new', name })
/** Renames the project (undoable): the project menu's field and the name in the top bar (#627). */
export const renameProject = (name: string): Command => ({ type: 'project.rename', name })
export const save = (): Command => ({ type: 'project.save' })
export const saveAs = (): Command => ({ type: 'project.save_as' })
export const exportPack = (): Command => ({ type: 'project.export_pack' })
export const cancelExportPack = (): Command => ({ type: 'project.cancel_export_pack' })
export const cancelImportPack = (): Command => ({ type: 'project.cancel_import_pack' })
/** Whether a command is `project.cancel_import_pack`: the page answers it with what it stopped (`runForAgent`). */
export const isCancelImportPack = (command: Command): command is Extract<Command, { type: 'project.cancel_import_pack' }> =>
  command.type === 'project.cancel_import_pack'
/** What `project.cancel_import_pack` answers: the imports the page stopped, and those it left to finish (their project was opening). */
export const cancelImportOutput = (cancelled: number, tooLate: number) => ({ type: 'project.cancel_import_pack', cancelled, too_late: tooLate }) as const
export const importPack = (): Command => ({ type: 'project.import_pack' })
/** A `.faulkpack` hosted at a link (#497): the page downloads it and opens it as a new project. */
export const openUrl = (url: string): Command => ({ type: 'project.open_url', url })
/**
 * The commands for the projects the page keeps (#323): the banner of last time, the menu's lists, the
 * ways out of a conflict, the permission. The storage asks the user before it loses anything (a deleted
 * project, a version of the folder replaced), whoever sends them.
 */
export const listStored = (): Command => ({ type: 'project.list_stored' })
/** Whether a command asks for the list of the stored projects: its answer comes from the storage, which reads first. */
export const isListStored = (command: Command): boolean => command.type === 'project.list_stored'
/** Whether a command reads the live levels (`mixer.levels`, #665): the page stages the meters it held first. */
export const isMixerLevels = (command: Command): boolean => command.type === 'mixer.levels'
/** The range of a `project.analyze_render` (#665: the page renders it offline, then the command answers); `null` for any other command. */
export const analyzeRange = (command: Command): { from_bar?: number; to_bar?: number } | null =>
  command.type === 'project.analyze_render' ? { from_bar: command.from_bar ?? undefined, to_bar: command.to_bar ?? undefined } : null
/**
 * The fields of a `project.measure_audio` (#1005: the page renders the range offline, twice with `without`, then the
 * command answers), all of them as the agent sent them, so that a field the command does not have is seen before any
 * render; `null` for any other command.
 */
export const measureFields = (command: Command): Record<string, unknown> | null => {
  if (command.type !== 'project.measure_audio') return null
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { type, ...fields } = command
  return fields
}
/** "Measure level" (#201): the level of bars `fromBar` to `toBar` (from 1, the last one included), as it plays. */
export const measureAudio = (fromBar: number, toBar: number, without?: string[]): Command => ({
  type: 'project.measure_audio',
  from_bar: fromBar,
  to_bar: toBar,
  ...(without && without.length > 0 ? { without } : {}),
})
/** Whether a command starts a new project: the storage asks first when changes would be lost, then runs it in the core. */
export const isNewProject = (command: Command): boolean => command.type === 'project.new'
/** The name a `project.new` gives the new project (an agent's), `undefined` when the page is to name it (#473). */
export const newProjectName = (command: Command): string | undefined => (command.type === 'project.new' ? (command.name ?? undefined) : undefined)
export const reopenLast = (): Command => ({ type: 'project.reopen_last' })
export const openFolder = (): Command => ({ type: 'project.open_folder' })
export const openRecent = (id: string): Command => ({ type: 'project.open_recent', id })
export const openBrowserProject = (dir: string): Command => ({ type: 'project.open_browser_project', dir })
export const deleteBrowserProject = (dir: string): Command => ({ type: 'project.delete_browser_project', dir })
export const keepMine = (): Command => ({ type: 'project.keep_mine' })
export const loadFolderVersion = (): Command => ({ type: 'project.load_folder_version' })
export const allowAccess = (): Command => ({ type: 'project.allow_access' })
/** The export dialog's settings, as the command: the project checks them, the page renders. */
export const exportAudio = (fields: Omit<Extract<Command, { type: 'project.export_audio' }>, 'type'> = {}): Command => ({
  type: 'project.export_audio',
  ...fields,
})

/** The file name the export dialog proposes again for this project (session state, #1078). */
export const setExportName = (name: string | null, bars = false): Command => ({ type: 'view.set_export_name', name, bars })

/** The range the export dialog opens on again (session state, #1083). */
export const setExportRange = (range: Extract<Command, { type: 'view.set_export_range' }>['range']): Command => ({ type: 'view.set_export_range', range })

/** Whether a command only sets the export's range: nothing the engine hears either (#1083). */
export const isSetExportRange = (command: Command): boolean => command.type === 'view.set_export_range'

/** Whether a command only sets the export's name: nothing the engine hears, so the page runs it without one. */
export const isSetExportName = (command: Command): boolean => command.type === 'view.set_export_name'

/**
 * Whether a command is about the project's folder rather than the engine: the page runs it even
 * when no engine plays (audio not started, or stopped after a refused stream).
 */
export const isSaveCommand = (command: Command): boolean =>
  command.type === 'project.save' ||
  command.type === 'project.save_as' ||
  command.type === 'project.export_pack' ||
  command.type === 'project.cancel_export_pack' ||
  command.type === 'project.cancel_import_pack' ||
  command.type === 'project.import_pack' ||
  command.type === 'project.export_audio' ||
  isStoredProjectCommand(command) ||
  command.type === 'project.keep_mine' ||
  command.type === 'project.load_folder_version' ||
  command.type === 'project.allow_access'

/**
 * Whether a command is about the projects the page keeps and can be sent before the page has a project
 * core: the banner that offers last time's project shows on a fresh page, before audio starts.
 */
export const isStoredProjectCommand = (command: Command): boolean =>
  command.type === 'project.list_stored' ||
  command.type === 'project.reopen_last' ||
  command.type === 'project.open_folder' ||
  command.type === 'project.open_recent' ||
  command.type === 'project.open_browser_project' ||
  command.type === 'project.delete_browser_project' ||
  command.type === 'project.open_url'

/**
 * Whether a command concerns the page's storage and never the engine: the helper does not take it (it
 * keeps no project folder of its own yet), so in Boost it stays in the page.
 */
export const isStorageCommand = (command: Command): boolean => isSaveCommand(command)
