/**
 * The DAW's state, split as § 2.6 of the MVP breakdown says: the project store, the engine store,
 * the page's own state (language, view) and the dispatcher, the only writer of the first two. The
 * shell creates them once and hands them to the views through Svelte's context.
 */

import { getContext, setContext } from 'svelte'
import type { Command } from '../generated/protocol'
import type { MainViewId, PanelViewId } from '../../views/registry'
import { AudioImport, browserAudioPicker, browserCanAsk } from '../audio/import/audio-import.svelte'
import { downloadAudio } from '../audio/import/from-url'
import { runHelperImport } from '../audio/import/helper-import'
import { PeaksCache } from '../audio/peaks/peaks.svelte'
import { AudioExport, type ExportDeps } from '../export/audio-export.svelte'
import { browserExportDeps } from '../export/browser'
import { RenderAnalyzer } from '../agents/levels'
import { LevelReadings } from '../measure/level-readings.svelte'
import { sortedTracks, trackLabel } from '../project/tracks'
import { songEndOf } from '../../views/arrangement/arrangement'
import { browserDeps } from '../storage/browser'
import { ProjectStorage, type StorageDeps } from '../storage/storage.svelte'
import { AutomatedValues } from './automated.svelte'
import { Dispatcher } from './dispatcher'
import { PresetLibrary } from '../storage/presets'
import { draftName } from '../project/draft-name'
import { EngineStore } from './engine.svelte'
import { KeyboardPlayer } from './keyboard-player.svelte'
import { MeterStore } from './meters.svelte'
import { ProjectStore } from './project.svelte'
import { Recorder } from './recorder.svelte'
import { UiStore } from './ui.svelte'

export { Dispatcher } from './dispatcher'
export { EngineStore, type HelperState } from './engine.svelte'
export { AutomatedValues } from './automated.svelte'
export { KeyboardPlayer } from './keyboard-player.svelte'
export { MASTER_METER, MeterStore } from './meters.svelte'
export { ProjectStore } from './project.svelte'
export { Recorder } from './recorder.svelte'
export { ProjectStorage } from '../storage/storage.svelte'
export { UiStore } from './ui.svelte'

export interface Stores {
  project: ProjectStore
  engine: EngineStore
  ui: UiStore
  dispatcher: Dispatcher
  /** The project's folder: saved, saving or not, and the dialogs of opening and saving. */
  storage: ProjectStorage
  /** Exporting the song as a WAV file (#297): the dialog and the render. */
  audioExport: AudioExport
  /** Importing audio files into an audio track (AU-1): the dialog, the progress, the failures. */
  audioImport: AudioImport
  /** The waveform peaks of the project's audio files (AU-2), read from its place as views ask. */
  peaks: PeaksCache
  /** The computer keyboard as a piano, in every view (#361). */
  keys: KeyboardPlayer
  /** What the lanes drive at the play position (AM-4): the controls show it while the transport runs. */
  automated: AutomatedValues
  /** The levels every meter of the page shows, and the latched CLIP of each. */
  meters: MeterStore
  /** MIDI recording (#470): the take in progress and its notes. */
  recorder: Recorder
  /** "Measure level" (#201): the levels of ranges of bars measured offline, and the panel that lists them. */
  levelReadings: LevelReadings
}

/** `deps` is for tests: the browser seams of the project storage (`lib/storage`). */
export function createStores(view: MainViewId, panel: PanelViewId, deps: StorageDeps = browserDeps, exportDeps: ExportDeps = browserExportDeps): Stores {
  const project = new ProjectStore()
  const engine = new EngineStore()
  const dispatcher = new Dispatcher(project, engine)
  // The page's own Save as asks the project's name in a dialog (`ui` is made below, before any click can ask); a test's deps keep theirs.
  const storageDeps: StorageDeps = deps === browserDeps ? { ...deps, askName: (initial) => ui.askProjectName(initial) } : deps
  const storage = new ProjectStorage(dispatcher.host, storageDeps)
  dispatcher.storage = storage
  // The tracks a mute or a solo leaves out of the file, named as the track list names them (#1083).
  const mixState = () => {
    const view = project.view
    if (!view) return { muted: [], soloed: [] }
    const tracks = sortedTracks(view.project)
    return {
      muted: tracks.filter((entry) => entry.track.mixer.mute).map((entry) => trackLabel(entry, ui.t)),
      soloed: tracks.filter((entry) => view.session.solo.includes(entry.id)).map((entry) => trackLabel(entry, ui.t)),
    }
  }
  const audioExport = new AudioExport({ ...dispatcher.exportHost, mixState }, exportDeps)
  dispatcher.audioExport = audioExport
  dispatcher.analyzer = new RenderAnalyzer(exportDeps)
  const audioImport = new AudioImport({
    canAsk: browserCanAsk,
    pick: browserAudioPicker,
    importFile: (file, onProgress, signal) => storage.importAudio(file, onProgress, signal),
    stage: (media) => dispatcher.stageMedia(media),
    run: (command) => dispatcher.run(command),
    // An agent's file from a link (#664): fetched as the storage fetches a pack's link.
    pageHostname: () => storageDeps.pageHostname(),
    download: (url, name, onProgress, signal) =>
      downloadAudio(url, name, { fetch: storageDeps.fetch, pageHostname: storageDeps.pageHostname(), onProgress, signal }),
    // In Boost with the project's folder open in the helper (#778): the helper imports, in the storage's queue.
    helper: () => dispatcher.helperImportPort(),
    importWithHelper: (port, source, onProgress, signal) => storage.importWithHelper(() => runHelperImport(port, source, onProgress, signal), signal),
  })
  dispatcher.audioImport = audioImport
  const peaks = new PeaksCache({
    read: (hash) => storage.readPeaks(hash),
    settled: () => storage.audioCacheDone,
    make: (media) => storage.makePeaks(media),
    epoch: () => storage.peaksEpoch,
  })
  const recorder = new Recorder({
    run: (command) => dispatcher.run(command),
    mode: () => engine.mode,
    slots: () => project.view?.slots ?? null,
    now: () => performance.now(),
  })
  dispatcher.recorder = recorder
  // The user's preset library (#191): the browser's storage, read again when another tab changed it or the page comes back.
  dispatcher.presetLibrary = new PresetLibrary()
  if (typeof window !== 'undefined') {
    const reload = () => {
      dispatcher.retryPresets()
      void dispatcher.loadLibrary().catch((error: unknown) => console.error(error))
    }
    if (typeof BroadcastChannel !== 'undefined') {
      dispatcher.presetChannel = new BroadcastChannel('faulk.presets')
      dispatcher.presetChannel.onmessage = reload
    }
    window.addEventListener('focus', reload)
  }
  // Dev server only: lets the browser checks send a command through the one entry point
  // (`Dispatcher.run`) while a view for it (the transport, TR-4) does not exist yet, and read
  // the project back (the ids of what they made, for the next command).
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    Object.assign(window, {
      // `author` runs the command as that author (`agent:<name>`), as the agents' relay will (AG-1).
      __faulkRun: (command: Command, author?: string) => dispatcher.run(command, { author }),
      __faulkView: () => project.view,
      // A command run as an agent's call, with its answer (`mixer.levels` reads the meters, #665; `audio-clips.spec.ts`).
      __faulkAgent: (command: Command, author = 'agent:check') => dispatcher.runForAgent(command, author),
      // The history's entries (done, undone): a check counts that one gesture or key is one entry.
      __faulkHistory: () => dispatcher.history(),
      // The answer of `project.list_stored` (`storage-commands.spec.ts`).
      __faulkStored: () => dispatcher.listStored(),
      // The storage's notice, whether or not a banner shows it: a banner of higher priority (the permission's) hides it (`storage-commands.spec.ts`).
      __faulkNotice: () => storage.notice,
      // The Web engine's clock (`recording.spec.ts`, #733): its last report's playhead (tick, frame, and the context frame it
      // sits at) and the context frame the output played at page instants, to place a recorded note against its stamp.
      __faulkClock: () => {
        const clock = dispatcher.webClock()
        const report = engine.feedback
        return {
          sampleRate: clock?.sampleRate ?? null,
          playheadTick: report?.playheadTick ?? null,
          playheadFrame: report?.playheadFrame ?? null,
          hostFrame: report?.hostFrame ?? null,
          heard: (times: number[]) => times.map((t) => clock?.heardFrameAt(t) ?? null),
        }
      },
      // What the last write of the project cost (`project-save.spec.ts`).
      __faulkWrite: () => storage.lastWrite,
      // The PCM caches the last opening made again (AU-1), once that background work is over (`audio-import.spec.ts`).
      // Imports files into an audio track as the dialog would (AU-1): a check builds a file too big for the file chooser in the page.
      __faulkImportAudio: (track: string, files: File[]) => audioImport.importFiles(track, files),
      __faulkAudioCache: async () => {
        await storage.audioCacheDone
        return storage.audioCache
      },
      // The folder store of SV-2 does not exist yet: a check hands the folder's files over (bytes as numbers).
      __faulkOpen: (name: string, files: { path: string; bytes?: number[]; size?: number }[]) =>
        dispatcher.openProject(
          name,
          files.map((f) => (f.bytes ? { path: f.path, bytes: Uint8Array.from(f.bytes) } : { path: f.path, size: f.size ?? 0 })),
        ),
    })
  }
  const ui = new UiStore(view, panel)
  dispatcher.theme = ui.theme
  // `view.show_device` (#1141): the devices panel on the selected track's chain, the card taking the focus.
  dispatcher.deviceShown = (device) => {
    ui.requestDevice(device)
    ui.showDevices(false)
  }
  // A new project is named in the page's language, when it starts (#473).
  dispatcher.nameNew = () => draftName(ui.lang, new Date())
  dispatcher.onIdentityCopied = (id) => ui.carryLayout(id)
  const levelReadings = new LevelReadings({
    measure: (fromBar, toBar, signal, without) => dispatcher.measureLevel(fromBar, toBar, signal, without),
    busy: () => dispatcher.renderBusy(),
    ready: () => engine.started && project.view !== null,
    context: () => {
      const view = project.view
      return view ? { meter: view.project.meter, loop: view.project.transport.loop_region ?? null, songEnd: songEndOf(view.project) } : null
    },
    // Named as the track list names them (a track with no name of its own is "Track 2").
    mixState,
    tracks: () => {
      const view = project.view
      return view ? sortedTracks(view.project).map((entry) => ({ id: entry.id, name: trackLabel(entry, ui.t) })) : []
    },
  })
  return {
    project,
    engine,
    ui,
    dispatcher,
    storage,
    audioExport,
    audioImport,
    peaks,
    keys: new KeyboardPlayer(project, engine, ui, dispatcher),
    automated: new AutomatedValues(project, engine, ui),
    meters: new MeterStore(project, engine),
    recorder,
    levelReadings,
  }
}

const KEY = Symbol('faulk.stores')

/** Call from the shell's script, before its children render. */
export function provideStores(stores: Stores): Stores {
  return setContext(KEY, stores)
}

/** The context a component test passes to `render` (`svelte/server`) to render a view outside the shell. */
export const storesContext = (stores: Stores): Map<symbol, Stores> => new Map([[KEY, stores]])

/** Call from a view's script: the stores the shell provided. */
export function useStores(): Stores {
  const stores = getContext<Stores | undefined>(KEY)
  if (!stores) throw new Error('useStores: no stores in context; render the view inside the shell')
  return stores
}
