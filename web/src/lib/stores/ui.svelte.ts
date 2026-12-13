import type { Snippet } from 'svelte'
import type { Note } from '../generated/protocol'
import { defaultLang, LANG_STORAGE_KEY, type Lang, type MessageKey, translate } from '../i18n/index'
import type { MainViewId, PanelViewId } from '../../views/registry'
import { COLLAPSED_KEY, HEIGHTS_KEY, parseHeights } from '../../views/shell/panel-size'
import { storage } from './storage'
import { theme, type Theme } from '../theme.svelte'
import { readLayout, writeLayout, type Layout } from './layout'
import type { KeyLayout } from '../shortcuts'
import type { BrowserItem } from '../browser/catalog'
import { keepsBrowserMenu, type MenuItem, type OpenMenu } from '../context-menu'

/** A preference of the page; a browser that refuses storage (private window, quota) just forgets it. */
function read(key: string): string | null {
  try {
    return storage()?.getItem(key) ?? null
  } catch {
    return null
  }
}
function write(key: string, value: string) {
  try {
    storage()?.setItem(key, value)
  } catch {
    // Not kept; the layout still follows the session.
  }
}

/** How long a gesture asked by the palette waits for its view (ms). */
export const GESTURE_TTL_MS = 3000

/** localStorage key of the density (the page's preference, #490). */
export const DENSITY_KEY = 'faulk.density'

/** The density of the rows: comfortable (the default) or compact (the `lane` and `row` tokens of `[data-density='compact']`). */
export type Density = 'comfortable' | 'compact'

/** localStorage key of the main view shown last (the page's preference, not the project). */
export const VIEW_KEY = 'faulk.view'

/**
 * State of the page itself, not of the project or the engine: language and the views shown.
 * Switching views is not a command for now; whether the view shown becomes one is CT-4's call
 * (§ 2.4 of the MVP breakdown).
 */
export class UiStore {
  lang = $state<Lang>(defaultLang(storage()?.getItem(LANG_STORAGE_KEY) ?? null, globalThis.navigator?.language))
  /** The density of the rows, kept in the browser and set as `data-density` on the document (#490). */
  density = $state<Density>(storage()?.getItem(DENSITY_KEY) === 'compact' ? 'compact' : 'comfortable')
  /** The theme (#687), the page's one: chosen through `view.set_theme`, kept in the browser. */
  readonly theme: Theme = theme()
  /** The registry's view shown in the main area. */
  view: MainViewId
  /** The registry's view shown in the bottom panel. */
  panel: PanelViewId
  /**
   * The clip the piano roll is pointed at (the launch grid sets it): view state, not project data.
   * The roll uses it when it belongs to the selected track and still exists, else its first clip.
   */
  editedClip = $state<string | null>(null)
  /**
   * The placement of that clip the piano roll shows (#494): its origin, its play position and its entry in the clip list.
   * Null for the clip's first placement. The roll ignores it when it no longer places the edited clip.
   */
  editedPlacement = $state<string | null>(null)
  /** Points the piano roll at a clip, and at one of its placements (null: its first one). */
  editClip(clip: string, placement: string | null = null) {
    this.editedClip = clip
    this.editedPlacement = placement
  }
  /**
   * What undo or redo just did, in words (#494), or an action on every track from a menu (#198), for the live regions of the
   * timeline and the piano roll; `n` counts the messages so that the same words twice are said twice. Set by `announceHistory`.
   */
  historySaid = $state<{ text: string; n: number }>({ text: '', n: 0 })
  announceHistory(text: string) {
    this.historySaid = { text, n: this.historySaid.n + 1 }
  }
  /**
   * Musical typing (#470): whether the bare letters of the computer keyboard play notes ('notes') or are left to
   * the shortcuts ('shortcuts'). View state of the session, not project data; one key toggles it (`TYPING_TOGGLE_CODE`).
   */
  typing = $state<'notes' | 'shortcuts'>('notes')
  /**
   * Step entry (#882) is armed: a mode of the session like musical typing, on from clip to clip and from track to track (#916); only
   * Alt+E, its button, Escape or musical typing switched off end it. Whether the letters then write or play is `stepWriting`.
   */
  stepEntry = $state(false)
  /**
   * The piano roll has a clip open and writes the letters as notes at its free cursor (#916): the keyboard player (`KeyboardPlayer`)
   * plays none live then. Set by the roll, cleared when its clip or the roll goes: step entry armed with no clip to write into
   * (`stepEntry` and not `stepWriting`) lets the letters play.
   */
  stepWriting = $state(false)
  /**
   * A take is recording, count-in included (#1192): step entry stays armed but writes nothing, so the letters play and the take
   * records them, and the open clip is left as it is. Set by the roll (the one that writes), cleared when the take ends or the roll goes.
   */
  stepSuspended = $state(false)

  /** Height the user gave the bottom panel, per view (px): a preference of the page, kept in `localStorage`, not in the project. Missing: the layout's default. */
  panelHeights = $state<Partial<Record<PanelViewId, number>>>(parseHeights(read(HEIGHTS_KEY)))
  /**
   * Height (px) the piano roll's toolbar takes beyond the two rows the panel's minimum has room for (#887): it wraps by width and by font,
   * so the roll reports it and the panel's minimum grows by it, which keeps an octave of rows whatever the font. 0 when the roll is not shown.
   */
  rollToolbarExtra = $state(0)
  /**
   * What the view shown in the bottom panel puts in the panel's tab bar (#1102): the piano roll's zoom, which would otherwise wrap its
   * toolbar onto another row and take it from the notes. Set by the view while it is shown, null otherwise.
   */
  panelTools = $state.raw<Snippet | null>(null)
  /** The bottom panel is folded to its tabs. */
  panelCollapsed = $state(read(COLLAPSED_KEY) === '1')
  /** The bottom panel takes all the room it may (session state, not kept): one key toggles it. */
  panelMaximized = $state(false)
  /** The mixer folds the panel to its tabs; the user unfolded it for this visit (session state, cleared when the view changes). */
  panelRevealed = $state(false)
  /** Bumped when an action targets the panel: it takes the focus (`BottomPanel` reads it). */
  panelFocus = $state(0)
  /** The engine dialog (audio, helper, MIDI, keyboard) is open. Page state, not project state. */
  engineOpen = $state(false)
  /** What the keyboard layout calls the keys by position (`readKeyLayout`), null until known or where the browser cannot say. */
  keyLayout = $state.raw<KeyLayout | null>(null)
  /** The shortcut list is open (#474). Page state, not project state. */
  helpOpen = $state(false)
  /** The key and scale panel of the transport bar (#695) is open: from its button, or from the bar's "more" menu when the bar folded the button. */
  scaleOpen = $state(false)
  /** The command palette (#108) is open: every command, found by typing. Page state, not project state. */
  paletteOpen = $state(false)
  /**
   * A gesture the command palette asked a view to do (#926), like the shortcut that does it: one slot, the last request. The view
   * that owns the gesture takes it (`takeGesture`), which empties the slot; a request nobody took within `GESTURE_TTL_MS` (the view
   * never mounted: no project, no audio) is dropped, so that it cannot fire later by surprise. Page state, not project state.
   */
  gesture = $state.raw<{ id: string; at: number } | null>(null)
  requestGesture(id: string) {
    this.gesture = { id, at: Date.now() }
  }
  /** Takes the pending request when it is one of `ids` and still fresh; any other request is left for its owner (a stale one is dropped). */
  takeGesture(ids: readonly string[], now: number = Date.now()): string | null {
    const g = this.gesture
    if (!g) return null
    if (now - g.at > GESTURE_TTL_MS) {
      this.gesture = null
      return null
    }
    if (!ids.includes(g.id)) return null
    this.gesture = null
    return g.id
  }
  /**
   * The device a chip of the mixer or of a track header asked the devices panel to show (#1104): one slot, the last request.
   * The card of that device takes it when it mounts or when the request lands (`takeDeviceRequest`), scrolls to itself and takes the
   * focus; a request no card took within `GESTURE_TTL_MS` (the device is gone, the panel never opened) is dropped, so that it
   * cannot steal the focus later. Page state, not project state.
   */
  deviceRequest = $state.raw<{ device: string; at: number } | null>(null)
  requestDevice(device: string) {
    this.deviceRequest = { device, at: Date.now() }
  }
  /** Takes the pending request when it is for `device` and still fresh; another device's request is left for its card (a stale one is dropped). */
  takeDeviceRequest(device: string, now: number = Date.now()): boolean {
    const r = this.deviceRequest
    if (!r) return false
    if (now - r.at > GESTURE_TTL_MS) {
      this.deviceRequest = null
      return false
    }
    if (r.device !== device) return false
    this.deviceRequest = null
    return true
  }
  /** The clips selected in the arrangement (#926), published by the timeline for the command palette: a placement and the clip it plays. */
  pickedPlacements = $state.raw<readonly { id: string; clip: string }[]>([])
  /**
   * The placements a scene just sent from the grid made (#987): a one-shot request that the timeline selects them
   * (and brings the first into view) when it shows them. `ArrangementView` takes it with its own effect; a request
   * for placements that no longer exist (an undo before the timeline opened) selects nothing and waits: identifiers are never reused.
   */
  pendingPick = $state.raw<readonly string[] | null>(null)
  /** The clip open in the piano roll and its selected notes (#926), published by the roll for the command palette. */
  rollSelection = $state.raw<{ clip: string | null; notes: readonly Note[] }>({ clip: null, notes: [] })
  /** The "Go to" field (#554) is open: a bar, or a bar and a beat, to put the playhead on. Page state, not project state. */
  gotoOpen = $state(false)
  /** The "Loop bars" dialog (#1171) is open: the first and the last bar of the loop region. Page state, not project state. */
  loopOpen = $state(false)
  /** Where the last "Go to" put the playhead (#852): the arrangement's free cursor follows it. `n` tells two jumps to one tick apart. */
  gotoTarget = $state.raw<{ tick: number; n: number } | null>(null)
  /** The device browser (#190) is open: a column beside the track list. Page state, not project state, not kept. */
  browserOpen = $state(false)
  /** Bumped when the browser is asked for (its key): it takes the focus on its search field. */
  browserFocus = $state(0)
  /** The device or preset being dragged out of the browser, for the drop targets (a drag's data cannot be read before the drop). */
  dragged = $state.raw<BrowserItem | null>(null)
  /** What the last drop or insertion did, for the browser's live region (said once, then replaced). */
  browserSaid = $state.raw<{ n: number; key: MessageKey; vars: Record<string, string | number> } | null>(null)
  /** Opens the browser and puts the focus in its search field. */
  showBrowser() {
    this.browserOpen = true
    this.browserFocus++
  }
  /** Closes the browser; what it last said goes with it. */
  hideBrowser() {
    this.browserOpen = false
    this.browserSaid = null
  }
  /** Says what a drop did; the browser's live region reads it. */
  sayBrowser(key: MessageKey, vars: Record<string, string | number> = {}) {
    this.browserSaid = { n: (this.browserSaid?.n ?? 0) + 1, key, vars }
  }
  /** Save as is asking for the project's name (#627): the dialog shows it; `settle` answers (null when cancelled). Page state, not project state. */
  saveAsPrompt = $state.raw<{ initial: string; settle(name: string | null): void } | null>(null)

  /** Asks the user for the project's name before Save as picks a folder; `null` when cancelled (or another ask replaced this one). */
  askProjectName(initial: string): Promise<string | null> {
    this.saveAsPrompt?.settle(null)
    return new Promise((resolve) => {
      const prompt = {
        initial,
        settle: (name: string | null) => {
          if (this.saveAsPrompt === prompt) this.saveAsPrompt = null
          resolve(name)
        },
      }
      this.saveAsPrompt = prompt
    })
  }

  /** The context menu that is open (#524): one at a time, drawn by the shell. Page state, not project state. */
  contextMenu = $state.raw<OpenMenu | null>(null)

  /**
   * Opens the menu of a right click (or Shift+F10, the Menu key) on a target, at the pointer. The event is taken: the
   * browser's menu does not open and no other handler sees it. With no entry it opens nothing, and still cancels the
   * browser's menu, so a target without action stays silent.
   */
  openMenu(event: Pick<MouseEvent, 'clientX' | 'clientY' | 'target' | 'preventDefault' | 'stopPropagation'>, items: readonly MenuItem[], label?: string) {
    // A field where text is typed keeps the browser's menu (copy, paste, spelling), whatever the area around it does.
    if (keepsBrowserMenu(event.target)) return
    event.preventDefault()
    event.stopPropagation()
    this.openMenuAt(event.clientX, event.clientY, items, label)
  }
  /** Opens a menu at a point, in place of the one that is open (a menu whose entry leads to a second list). */
  openMenuAt(x: number, y: number, items: readonly MenuItem[], label?: string, options?: { typeahead?: boolean }) {
    this.contextMenu = items.length === 0 ? null : { x, y, items, label, typeahead: options?.typeahead }
  }
  closeMenu() {
    this.contextMenu = null
  }

  /**
   * Where a take of MIDI recording goes (#470, spec § 4.1): the last of the grid and the arrangement the user showed.
   * The grid records into the scene of its last focused cell (`recordScene`, else the first scene), the arrangement
   * at the play position. View state, not project data.
   */
  recordView = $state<'grid' | 'arrangement'>('arrangement')
  /** The scene of the grid cell the user last focused or clicked: the grid's target for recording. */
  recordScene = $state<string | null>(null)

  constructor(view: MainViewId, panel: PanelViewId) {
    this.view = $state(view)
    this.panel = $state(panel)
    if (view === 'grid' || view === 'arrangement') this.recordView = view
    this.applyDensity()
  }

  t = (key: MessageKey, vars?: Record<string, string | number>) => translate(this.lang, key, vars)

  setLang(lang: Lang) {
    this.lang = lang
    storage()?.setItem(LANG_STORAGE_KEY, lang)
  }

  setDensity(density: Density) {
    this.density = density
    write(DENSITY_KEY, density)
    this.applyDensity()
  }

  /** Puts the density on the document, where the stylesheet reads it. Comfortable is the absence of the attribute. */
  applyDensity() {
    if (typeof document === 'undefined') return
    if (this.density === 'compact') document.documentElement.dataset.density = 'compact'
    else delete document.documentElement.dataset.density
  }

  show(view: MainViewId) {
    if (view !== this.view) this.panelRevealed = false
    this.view = view
    if (view === 'grid' || view === 'arrangement') this.recordView = view
    write(VIEW_KEY, view)
    this.keepSoon()
  }

  /**
   * Whether the panel is shown as its tabs only: folded by the user, or by the mixer, which needs the whole height
   * (the stored fold is not touched, so leaving the mixer brings the panel back as it was).
   */
  get panelFolded(): boolean {
    return this.view === 'mixer' ? !this.panelRevealed || this.panelCollapsed : this.panelCollapsed
  }

  /** Folds or unfolds the panel (in the mixer: for this visit only, unless the user had folded it). */
  toggleFold() {
    if (this.panelFolded) this.unfoldPanel()
    else if (this.view === 'mixer') this.panelRevealed = false
    else this.setPanelCollapsed(true)
  }

  /** Unfolds the panel, whoever folded it. */
  unfoldPanel() {
    if (this.panelCollapsed) this.setPanelCollapsed(false)
    this.panelRevealed = true
  }

  toggleMaximized() {
    if (!this.panelMaximized) this.unfoldPanel()
    this.panelMaximized = !this.panelMaximized
  }

  /**
   * Each view's zoom and scroll, kept while another view is shown (a view is torn down when it is left).
   * Not reactive and not stored: the session's memory, so the view reads it once when it opens.
   */
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- not reactive on purpose: read once when a view opens
  private readonly memory = new Map<string, unknown>()

  /**
   * A view hands its zoom and scroll over when it closes, and while they change (kept with the project's layout).
   * `rev` is the {@link layoutRev} the view opened with: a view closing because another project's layout came
   * (the shell renders it again) must not write its old state into the new one.
   */
  remember<T>(id: string, state: T, rev?: number) {
    if (rev !== undefined && rev !== this.layoutRev) return
    this.memory.set(id, state)
    this.keepSoon()
  }

  /** Drops what was kept under `id`: it lives elsewhere now. */
  forget(id: string) {
    if (this.memory.delete(id)) this.keepSoon()
  }

  // --- each project's layout (#473) -------------------------------------------------------------------
  /** The project whose layout the memory and the view are; `null` before one is known. */
  private project: string | null = null
  private keepTimer: ReturnType<typeof setTimeout> | null = null
  /**
   * Bumped when another project's layout replaces the one shown: the shell renders the main view again, so that
   * it reads its zoom and scroll from the new layout.
   */
  layoutRev = $state(0)

  /**
   * The project now open (its identity): its layout comes back (the view, each view's zoom and scroll, the open
   * lanes), or the defaults when it has none. The same project again changes nothing. `isView`
   * says whether a stored view still exists.
   */
  useProject(project: string | null, isView: (view: string) => view is MainViewId) {
    if (project === this.project) return
    this.keepNow()
    this.project = project
    const layout: Layout | null = project ? readLayout(project) : null
    this.memory.clear()
    for (const [id, state] of Object.entries(layout?.memory ?? {})) this.memory.set(id, state)
    if (layout?.view && isView(layout.view) && layout.view !== this.view) {
      this.panelRevealed = false
      this.view = layout.view
    }
    this.layoutRev++
  }

  /** The project took a new identity and is the same work (a copy saved as another folder): its layout goes with it. */
  carryLayout(project: string) {
    this.project = project
    this.keepNow()
  }

  /** Keeps the layout a moment after the last change: a scroll changes it every frame. */
  private keepSoon() {
    if (this.project === null || this.keepTimer !== null) return
    this.keepTimer = setTimeout(() => this.keepNow(), 400)
  }

  /** Keeps the layout now (the page hides, another project opens). */
  keepNow() {
    if (this.keepTimer !== null) clearTimeout(this.keepTimer)
    this.keepTimer = null
    if (this.project === null) return
    writeLayout(this.project, { view: this.view, memory: Object.fromEntries(this.memory) })
  }

  /** What the view left when it closed, or `undefined` on its first opening. */
  recall<T>(id: string): T | undefined {
    return this.memory.get(id) as T | undefined
  }

  /** Shows a panel view: unfolds the bottom panel and moves the focus into it. */
  showPanel(panel: PanelViewId) {
    this.panel = panel
    this.unfoldPanel()
    this.panelFocus++
  }

  /**
   * Set when the devices panel shows the master's chain instead of the selected track's: it holds
   * the id of the track selected then (`''` for none), so that any other selection ends it, whether
   * or not the panel is open.
   */
  masterSelection = $state<string | null>(null)

  /** Shows the devices panel on the master's chain (`master`, with the id of the selected track) or on the selected track's. */
  showDevices(master: boolean, selected?: string) {
    this.masterSelection = master ? (selected ?? '') : null
    this.showPanel('devices')
  }

  /**
   * A one-shot request from the mixer or the devices panel to unfold the automation lanes of an owner
   * (a track id, or `'master'`) in the arrangement view. `ArrangementView` consumes it with
   * `takeLanesRequest()` and adds the owner to its `open` set once; it is not a sticky flag, so folding
   * the owner and navigating back does not reopen it. A second request before the first is consumed
   * replaces it.
   */
  openLanes = $state<string | null>(null)

  /** Navigates to the arrangement and requests, once, that the lanes of `owner` be unfolded. */
  showLanes(owner: string) {
    this.openLanes = owner
    this.panelRevealed = false
    this.view = 'arrangement'
    this.recordView = 'arrangement'
  }

  /** The master's lanes (`showLanes` for the master). */
  showMasterLanes() {
    this.showLanes('master')
  }

  /**
   * A one-shot request from the Clips panel (#624) that the arrangement select the placements it just made and give the
   * first one the keyboard focus, so that the next key (Ctrl+Shift+R, Ctrl+D, Delete) applies to them. `ArrangementView`
   * consumes it with `takePlacedRequest()`; a second request before the first is consumed replaces it.
   */
  placedRequest = $state<string[] | null>(null)

  /**
   * The clip last picked in the grid, the timeline or the Clips panel (#1008), for the command palette's audio clip commands:
   * an audio clip is open in no editor. It may be a MIDI clip, or one the project no longer has: the reader checks.
   */
  pickedAudioClip = $state.raw<string | null>(null)
  /** A one-shot request that the Clips panel bring the row of a clip into view and give it the focus (#1008). */
  audioClipRequest = $state.raw<string | null>(null)

  /** Shows an audio clip where its gain and its loop are set: its row of the Clips panel (its track is the selected one). */
  showAudioClip(clip: string) {
    this.pickedAudioClip = clip
    this.audioClipRequest = clip
    this.showPanel('clips')
  }

  /** Reads and clears the pending clip request: its id, or `null` when none was pending. */
  takeAudioClipRequest(): string | null {
    const clip = this.audioClipRequest
    this.audioClipRequest = null
    return clip
  }

  /** Asks the arrangement to select and focus these placements, once. */
  showPlaced(ids: string[]) {
    this.placedRequest = ids.length > 0 ? ids : null
  }

  /** Reads and clears the pending placements request: their ids, or `null` when none was pending. */
  takePlacedRequest(): string[] | null {
    const ids = this.placedRequest
    this.placedRequest = null
    return ids
  }

  /** Reads and clears the pending lanes request: the owner to unfold, or `null` when none was pending. */
  takeLanesRequest(): string | null {
    const owner = this.openLanes
    this.openLanes = null
    return owner
  }

  /**
   * The height a row is being dragged to (px), while the pointer moves (#471, #490): the header and the timeline both
   * draw it, and nothing is sent until the release, which runs one `track.set_height`. The height itself is the
   * project's (`Track.height`), not the page's.
   */
  laneHeightPreview = $state<{ track: string; height: number } | null>(null)

  setPanelHeight(panel: PanelViewId, height: number) {
    this.panelMaximized = false
    this.panelHeights = { ...this.panelHeights, [panel]: height }
    write(HEIGHTS_KEY, JSON.stringify(this.panelHeights))
  }

  setPanelCollapsed(collapsed: boolean) {
    this.panelCollapsed = collapsed
    write(COLLAPSED_KEY, collapsed ? '1' : '0')
  }
}
