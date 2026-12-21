<script lang="ts">
  /**
   * The arrangement (AR-4): the clips placed on the tracks along the shared time grid. A gesture is previewed
   * locally and sent as ONE command when it ends, so a drag is one history entry and one undo, and no command
   * goes while the pointer moves. The selection, the snap, the zoom and the scroll are the page's view state,
   * not project data.
   */
  import { onDestroy, onMount, tick, untrack } from 'svelte'
  import {
    createClipAt,
    deletePlacements,
    deleteTime,
    duplicatePlacements,
    insertTime,
    movePlacements,
    moveToTrack,
    pastePlacements,
    repeatPlacement,
    resizePlacement,
    setFades,
    splitPlacement,
  } from '../../lib/arrangement-commands'
  import { foldAllLanes, reopenLanes, setLanesOpen } from '../../lib/lanes-view'
  import { addPoints, createLane, createMasterLane, deleteLane, removePoints, restorePoints, updatePoints } from '../../lib/automation-commands'
  import type { Command, Point, Shape } from '../../lib/generated/protocol'
  import { keepsBrowserMenu, type MenuItem } from '../../lib/context-menu'
  import { DRAG_SLOP_PX, fineKey } from '../../lib/continuous'
  import { chordText, positionKey, withShortcut } from '../../lib/shortcuts'
  import TimeGrid from '../../lib/components/timegrid/TimeGrid.svelte'
  import ValueField from '../../lib/components/ValueField.svelte'
  import GestureLabel from '../../lib/components/GestureLabel.svelte'
  import { lengthText, positionText, snapText } from '../../lib/gesture-label'
  import { deviceText, labelKey } from '../../lib/devices'
  import {
    DEFAULT_PX_PER_TICK,
    SNAP_SETTINGS,
    clampView,
    snapBy,
    snapIn,
    snapStep,
    keyStepAt,
    keyTargetAt,
    type Snap,
    tickToX,
    totalTicksOf,
    visibleRange,
    xToTick,
    zoomAt,
    type View,
  } from '../../lib/components/timegrid/grid'
  import { PAGE_LEAD, isScrollKey, isScrollWheel, pageTo } from '../../lib/components/timegrid/follow'
  import { RULER_HEIGHT, type BodyFrame } from '../../lib/components/timegrid/render'
  import { arrangementShortcut, isTextTarget, lengthenShortcut, repeatShortcut } from '../../lib/keyboard'
  import { ARRANGEMENT_GESTURES } from '../../lib/palette-gestures'
  import { MASTER_COLOR, MIN_GAIN_DB, TRACK_COLORS, hueKey, isMidi, trackColor, trackLabel, type DragHooks } from '../../lib/project/tracks'
  import { offTimeline } from '../../lib/off-timeline'
  import { backTrackToArrangement } from '../../lib/scene-commands'
  import { useStores } from '../../lib/stores'
  import { MASTER } from '../../lib/stores/automated.svelte'
  import { MASTER_METER } from '../../lib/stores'
  import { inGroup as inHistoryGroup, runAll } from '../../lib/history-group'
  import { foldTrack, moveTrack, selectTrack, setTrackHeight } from '../../lib/track-commands'
  import { allHeightItems, foldAll } from '../../lib/track-menu'
  import LevelMeter from '../../lib/components/LevelMeter.svelte'
  import { seek, setLoopRegion } from '../../lib/transport-commands'
  import { selectionRegion } from '../../lib/loop-region'
  import { liveTick, settle } from '../piano-roll/playhead'
  import { parseSnap, setSnap } from '../../lib/snap'
  import {
    MAX_GOTO_BAR,
    lastPlayedBeat,
    parseEndAt,
    barCeilOf,
    barFloorOf,
    barNumberOf,
    barPositionOf,
    barStartOf,
    barTicks,
    barsUntil,
    beatTicks,
    hasChanges,
    isBarStart,
    parseSignature,
    signatureAt,
    signatureBefore,
  } from '../transport/time'
  import { addChangeAt, changesOf, editSignatureAt, moveChange, nextBarOf, removeChange } from '../../lib/signature-changes'
  import { cursorJumpKey, itemAt, moveCursor, rovingKey, step as stepItem, zoomKey, type Cursor, type Direction, type RovingKey } from '../../lib/roving'
  import { CLIP_DRAG_TYPE, clipTrackType, newClipAt, placeCommand, poolOf } from '../../lib/clip-pool'
  import {
    addMarker,
    deleteMarker,
    moveKeyChange,
    moveMarker,
    removeKeyChange,
    renameMarker,
    setKeyChange,
    setMarkerColor,
  } from '../../lib/arrangement-commands'
  import { keyOwner, kindOf, scaleMark, scaleName } from '../../lib/scale'
  import {
    blocksOf,
    clampScrollY,
    maxScrollY,
    copyBlocked,
    copyShift,
    boardBlocks,
    boardOf,
    pasteBlocker,
    pasteFits,
    pasteShift,
    stillPlays,
    withRowsNow,
    landingOn,
    repeatCovers,
    loops,
    freeRows,
    hitBlock,
    isFree,
    lastEnd,
    viewBars,
    moveDelta,
    moved,
    clampRows,
    trackTargets,
    passRun,
    startBeat,
    audioPassCount,
    audioLastPassCut,
    followsPlacement,
    markerJump,
    openingView,
    wholeSongView,
    type MarkerView,
    resizeTo,
    resized,
    laneHeight,
    laneTop,
    BLOCK_INSET,
    blocksInBox,
    drawnSpan,
    rowAt,
    splittable,
    MAX_TICK,
    fadeTo,
    fadesOf,
    type Block,
  } from './arrangement'
  import { heldBoard, setBoard } from './clipboard'
  import { drawArrangement } from './draw'
  import { drawAutomation, type LaneScene } from './automation/draw'
  import {
    asPoint,
    dragDelta,
    hitPoint,
    moveSelection,
    newPoint,
    planMove,
    pointsInBox,
    posOfY,
    previewPoints,
    yOfPos,
    type Delta,
  } from './automation/gestures'
  import { laneBase as readLaneBase, presetHeight, stepPreset } from './track-heights'
  import { CLIP_ROW, CLIP_ROW_MIN, layoutOf, rowsBetween, type Row } from './automation/layout'
  import LaneHeader from './LaneHeader.svelte'
  import { dragsFiles, dropTarget } from '../../lib/browser/dnd'
  import { isAudioFile, placeOnLane } from '../../lib/browser/audio-drop'
  import { framesToTicks } from '../../lib/audio/time'
  import { createsTrack } from '../../lib/browser/drop'
  import { putItem } from '../../lib/browser/put'
  import BarDialog from './BarDialog.svelte'
  import FadeDialog from './FadeDialog.svelte'
  import RampDialog from './automation/RampDialog.svelte'
  import {
    CURVE_CODE,
    DB_BIG_STEP,
    DB_STEP,
    POINT_CODE,
    RAMP_CODE,
    entryIndex,
    goIndex,
    laneKey,
    nextShape,
    pointKey,
    rampPlan,
    rangeTicks,
    shapeAt,
    shiftInDb,
    stepValue,
  } from './automation/keys'
  import { refusedValue } from './automation/hint'
  import { SHAPE_NAMES } from './automation/shapes'
  import { shiftAmount } from '../../lib/value-entry'
  import {
    lanesOf,
    laneName,
    ownerNames,
    lowerBound,
    optionsOf,
    pointAtTick,
    SHAPES,
    pointsOf,
    targetKey,
    valueAt,
    type AxisEntry,
    type LaneInfo,
    type LanePoint,
    type Labels,
  } from './automation/model'

  const stores = useStores()
  const { project, engine, ui, dispatcher, meters, peaks } = stores
  const t = ui.t
  const run = (command: Command) => dispatcher.run(command)
  const group = <T,>(body: () => T) => inHistoryGroup((command, options) => dispatcher.run(command, options), body)

  type Gesture =
    | {
        kind: 'move' | 'copy'
        grabbed: Block
        ids: string[]
        snapshot: Block[]
        grabTick: number
        delta: number
        /** Tracks down from the grabbed clip's own (negative is up): a move only, a copy stays on its track. */
        rows: number
        moved: boolean
        linked: boolean
        startX: number
        startY: number
      }
    | { kind: 'resize'; grabbed: Block; edge: 'start' | 'end'; to: number | null; moved: boolean; startX: number }
    /** A fade handle of an audio clip being dragged (#1237): the fades it would give. */
    | { kind: 'fade'; grabbed: Block; side: 'in' | 'out'; to: { fadeIn: number; fadeOut: number } | null; moved: boolean; startX: number }
    | { kind: 'ruler'; from: number; to: number; moved: boolean; startX: number; select: boolean }
    | {
        // A point of a lane (and the points selected with it) being dragged.
        kind: 'point'
        lane: string
        trackId: string
        grabbed: LanePoint
        /** The selected points when the drag started, earliest first, and the whole lane then. */
        snapshot: LanePoint[]
        all: readonly LanePoint[]
        grabTick: number
        grabPos: number
        delta: Delta
        vertical: boolean
        moved: boolean
        startX: number
        startY: number
      }
    | {
        // A press on an empty part of a lane: a click adds a point, a drag draws a box.
        kind: 'box'
        lane: string
        trackId: string
        startX: number
        startY: number
        x: number
        y: number
        moved: boolean
        add: boolean
      }
    | {
        // A press on the free ground of a MIDI track in Draw mode (#615): a drag draws a clip, rightwards or leftwards.
        kind: 'draw'
        trackId: string
        row: number
        pressTick: number
        /** The pointer's tick at the last move, and whether the snap was set aside by the key then. */
        to: number
        free: boolean
        moved: boolean
        startX: number
      }
    | {
        // A press on the free ground in Select mode (#615): a drag draws a box, the clips it touches are selected.
        kind: 'clipbox'
        startX: number
        startY: number
        x: number
        y: number
        moved: boolean
        add: boolean
      }

  const entries = $derived(project.tracks)
  /** The master as a pseudo-entry at the bottom of the layout, with the sentinel id `MASTER`. */
  const masterEntry = $derived({
    id: MASTER,
    track: {
      devices: project.view?.project.master_devices ?? {},
      automation: project.view?.project.master_automation ?? {},
    },
  })
  /** All entries for the layout: the real tracks, then the master row pinned at the bottom. */
  const allEntries = $derived([...entries, masterEntry])
  const entryById = $derived(new Map(allEntries.map((e) => [e.id, e])))
  const trackHeightOf = (id: string) => (entryById.get(id)?.track as { height?: number | null } | undefined)?.height
  // The tracks the launch grid holds: their timeline is silent until they are given back.
  const detached = $derived(engine.started ? offTimeline(engine.feedback, project.view?.slots) : new Set<string>())
  // An audio placement's ticks are its frames at the project's tempo (AU-6).
  const blocks = $derived(blocksOf(entries, project.view?.project.tempo[0]?.bpm ?? 120))
  /** Whether the peaks of each audio block's media are in: the grid draws again when some arrive. */
  const waveforms = $derived(blocks.map((b) => (b.audio ? peaks.of(b.audio.media).state : '')).join())
  /** The tracks that make no sound: muted, or silenced by another track's solo. */
  const silent = $derived(new Set(entries.filter((e) => e.track.mixer.mute || project.silencedBySolo(e.id)).map((e) => e.id)))
  /** The meter (#990): the starting signature and the changes after it; the ruler, the snap and every bar said follow it. */
  const meter = $derived(project.view?.project.meter ?? [])
  const signature = $derived(project.view?.project.meter[0]?.signature ?? { numerator: 4, denominator: 4 })
  /** The starting signature's bar: a size for fitting the view, not a place in the song, nor a keyboard step (those follow the signature in force: `keyTargetAt`, `signatureAt`). */
  const bar = $derived(barTicks(signature))
  /** The tick of the last point of any lane: a lane may reach further than the clips (an agent, a fade-out), and must stay in reach. */
  const lastPoint = $derived.by(() => {
    let last = 0
    for (const e of allEntries) {
      for (const lane of Object.values(e.track.automation)) {
        if (lane) for (const tick in lane.points) last = Math.max(last, Number(tick))
      }
    }
    return last
  })
  const transport = $derived(project.view?.project.transport ?? null)
  /** The section markers (#473), in timeline order. */
  const markers = $derived<MarkerView[]>(
    Object.entries(project.view?.project.markers ?? {})
      .flatMap(([id, m]) => (m ? [{ id, tick: m.tick, name: m.name, color: m.color ?? null }] : []))
      .sort((a, b) => a.tick - b.tick || (a.id < b.id ? -1 : 1)),
  )
  /** The key changes (#953), in timeline order, each with its ruler mark ("D min", "F maj", #1084). */
  const keyChanges = $derived(
    (project.view?.project.key_changes ?? []).map((c) => ({ tick: c.tick, scale: c.scale ?? null, name: scaleMark(c.scale ?? null, t) })),
  )
  /** The time-signature changes (#990), in timeline order, each with its bar and its short name ("6/8"). */
  const sigChanges = $derived(changesOf(meter).map((c) => ({ ...c, name: `${c.signature.numerator}/${c.signature.denominator}` })))
  /** Where the song ends: its last clip, automation point, marker, key or time-signature change. */
  const songEnd = $derived(Math.max(lastEnd(blocks), lastPoint, markers.at(-1)?.tick ?? 0, keyChanges.at(-1)?.tick ?? 0, sigChanges.at(-1)?.tick ?? 0))
  /** The view's length covers the whole song, markers and changes included (#1067), so that each stays in reach. */
  const totalBars = $derived(viewBars(meter, songEnd))

  // View state.
  // The snap is the project's session's (#194): it stays across every view change (#925) and comes back with the project,
  // "Auto" for a new one; an agent sets it like the user.
  const snap = $derived(project.snap.arrangement)
  // Zoom and scroll come back as the view was left (it is torn down when another view is shown),
  // and with the project's layout when it is opened again (#473).
  const layoutRev = ui.layoutRev
  const left = ui.recall<{ view?: View; scrollY?: number; revealed?: string; mode?: Mode }>('arrangement')
  /** The tool (#615), as the piano roll has: Draw makes a drag on the free ground of a MIDI track draw a clip, Select makes it draw a box. Grabbing a clip and a double click work the same in both. */
  type Mode = 'draw' | 'select'
  let mode = $state<Mode>(left?.mode === 'draw' ? 'draw' : 'select')
  let view = $state<View>(validView(left?.view) ?? { pxPerTick: DEFAULT_PX_PER_TICK, scrollTick: 0 })
  /** No remembered view: the arrangement opens on 16 to 32 bars as soon as it knows its width (#473). */
  let openToFit = !validView(left?.view)
  let scrollY = $state(typeof left?.scrollY === 'number' && Number.isFinite(left.scrollY) ? left.scrollY : 0)
  const keep = () => ui.remember('arrangement', { view, scrollY, revealed, mode }, layoutRev)
  onDestroy(keep)
  $effect(keep)

  /** A remembered view that still reads as one (it may come from an older layout). */
  function validView(v: View | undefined): View | null {
    return v && Number.isFinite(v.pxPerTick) && v.pxPerTick > 0 && Number.isFinite(v.scrollTick) ? v : null
  }
  let stageW = $state(0)
  let stageH = $state(0)
  let picked = $state.raw<ReadonlySet<string>>(new Set())
  let gesture = $state.raw<Gesture | null>(null)
  let cursor = $state<'default' | 'move' | 'resize' | 'add'>('default')
  /** The clip under the pointer (no gesture) and the part of it, for its resize handles (#612); `null` zone: on the body. */
  let edgeHover = $state.raw<{ id: string; zone: 'start' | 'end' | 'fadeIn' | 'fadeOut' | null } | null>(null)
  /** The pointer during a move or a resize, with whether the snap was set aside by the key at the last move (#612). */
  let pointer = $state.raw<{ x: number; y: number; free: boolean } | null>(null)
  /** Whether the view follows the play position while the transport runs. A hand scroll ends it; Follow or the next Play restores it. */
  let follow = $state(true)

  const shown = $derived(clampView(view, stageW, totalTicksOf(totalBars, meter)))
  const step = $derived(snapStep(snap, signature, shown.pxPerTick))
  /** How the gestures snap (#990): the step of tick 0 without a change, else the bars and beats of the section in force. */
  const snapper = $derived<Snap>(!hasChanges(meter) || step === null ? step : (tick: number) => snapIn(tick, snap, meter, shown.pxPerTick))
  // --- the automation lanes (AM-4) -----------------------------------------------------------------
  // Which owners show their lanes is the session's (#1114: `view.set_lanes_open`, `view.fold_all_lanes`, `view.reopen_lanes`, so an agent
  // drives it like the user); the lanes themselves are in the project.
  /** The owners whose lanes are open (a track's id, or the master's), kept to the tracks the project still has. */
  const open = $derived(new Set(project.lanesOpen.filter((id) => allEntries.some((e) => e.id === id))))
  /** The owners whose lanes "Fold all automation lanes" closed (#1095), for "Open them again"; kept to the tracks the project still has. */
  const closedLanes = $derived(new Set(project.lanesClosed.filter((id) => allEntries.some((e) => e.id === id))))
  /** The selected points: one lane's, by tick (kept to the points the lane still has). */
  let autoPick = $state.raw<{ lane: string; ticks: ReadonlySet<number> } | null>(null)
  /** The point under the pointer, for its readout. */
  let hover = $state.raw<{ lane: string; tick: number } | null>(null)
  /**
   * The point whose value is being typed. `fresh`: no point yet, Enter adds one there (a point at the playhead, a double click on an
   * empty part, #769) with `initial` as the text. `back`: what takes the keyboard back when the field closes by a key (the lane's
   * head or point it was opened from); absent, the grid takes it.
   */
  let editing = $state.raw<{
    lane: string
    tick: number
    x: number
    y: number
    fresh?: boolean
    initial?: string
    exact?: number
    back?: HTMLElement | null
    /** Several selected points (#1075): the field takes them all, a shift moves each one; absent, the point at `tick` alone. */
    ticks?: readonly number[]
  } | null>(null)
  /** The point added or changed by the field that just closed: it takes the keyboard when the field was opened from the keyboard. */
  let editedTick: number | null = null
  /** The lane whose "Ramp to…" dialog is open, with what opened it (the focus goes back there). */
  let ramping = $state.raw<{ lane: string; back: HTMLElement | null; head: number; from: number } | null>(null)
  /** The point of a lane that holds the keyboard (a cell of the grid, #769). */
  let focusPoint = $state.raw<{ lane: string; tick: number } | null>(null)
  let editAnchor: HTMLDivElement | undefined = $state()

  const labels = $derived<Labels>({
    mixer: t('automation.mixer'),
    mixerParam: (param) => t(param === 'gain' ? 'automation.volume' : 'automation.pan'),
    param: (d, p) => deviceText(ui.lang, labelKey(d, p.key)) ?? p.key,
    choice: (d, key) => deviceText(ui.lang, labelKey(d, key)) ?? key,
  })
  /** The tracks folded to one line (#198, session state): their lanes are out of reach; `open` keeps them for the unfolding. The master has no fold. */
  const folded = $derived(new Set<string>(project.folded))
  /** The lanes each unfolded track (and the master) shows. */
  const shownLanes = $derived(new Map(allEntries.map((e) => [e.id, open.has(e.id) && !folded.has(e.id) ? lanesOf(e.track, labels) : ([] as LaneInfo[])])))
  /** The master row's height: the `row` token (28 px), the lowest a track's row goes. */
  const MASTER_ROW = CLIP_ROW_MIN
  // The rows' height: the `lane` token of the stylesheet (44 px, 28 px in the compact density), else each track's own, kept in the project (#471, #490).
  let laneBase = $state(CLIP_ROW)
  const layout = $derived(
    layoutOf(
      allEntries,
      open,
      (id) => (shownLanes.get(id) ?? []).map((l) => l.id),
      // The master holds no clips: its row stays at the control line's height, so that 16 tracks and the master fit at 1080p.
      (id) => (id === MASTER ? MASTER_ROW : ui.laneHeightPreview?.track === id ? ui.laneHeightPreview.height : (trackHeightOf(id) ?? undefined)),
      laneBase,
      folded,
    ),
  )
  // Read again when the density changes (`data-density` on the page's root or body), so that the compact rows follow.
  $effect(() => {
    const read = () => (laneBase = readLaneBase())
    read()
    const observer = new MutationObserver(read)
    for (const node of [document.documentElement, document.body]) observer.observe(node, { attributes: true, attributeFilter: ['data-density'] })
    return () => observer.disconnect()
  })

  // --- reordering by drag: a row's colour bar picks it up, dropping it on another row puts it at that row's place
  // (one `track.move` on release; nothing is sent while the pointer moves). The inspector's Move up and Move down are the keyboard's way.
  let dragId = $state<string | null>(null)
  let overId = $state<string | null>(null)
  const drag: DragHooks = {
    start: (id) => (dragId = id),
    over: (id) => {
      if (dragId) overId = id
    },
    drop: (id) => {
      const moving = dragId
      dragId = overId = null
      const to = entries.find((entry) => entry.id === id)
      if (moving && to && moving !== id) run(moveTrack(moving, to.index))
    },
    end: () => (dragId = overId = null),
  }
  /** A lane shown, by its id, with its track (or the master). */
  const laneRefs = $derived.by(() => {
    // A new map each time the lanes change: the derived value is what is reactive.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const refs = new Map<string, { trackId: string; info: LaneInfo; color: string; name: ReturnType<typeof laneName> }>()
    const owners = ownerNames(
      allEntries.map((e) => {
        const real = entries.find((x) => x.id === e.id)
        return e.id === MASTER || !real ? t('mixer.master') : trackLabel(real, t)
      }),
    )
    for (const [i, e] of allEntries.entries()) {
      const color =
        e.id === MASTER
          ? MASTER_COLOR
          : trackColor('color' in e.track ? (e.track.color as string | null | undefined) : null, 'index' in e ? (e.index as number) : 0)
      const owner = owners[i]!
      for (const info of shownLanes.get(e.id) ?? []) refs.set(info.id, { trackId: e.id, info, color, name: laneName(owner.name, info, owner.rank) })
    }
    return refs
  })

  const y0 = $derived(clampScrollY(scrollY, layout.total, stageH))
  // The selection is kept to the placements the project still has (an undo, an agent).
  const selection = $derived(blocks.filter((b) => picked.has(b.id)))
  // What the command palette fills its forms with (#926): the clips selected here.
  $effect(() => {
    ui.pickedPlacements = selection.map((b) => ({ id: b.id, clip: b.clip }))
    return () => (ui.pickedPlacements = [])
  })
  // The palette's audio clip commands act on the clip last picked (#1008): a selection that changes picks its one clip, or none.
  let pickedIds = ''
  $effect(() => {
    const ids = selection.map((b) => b.id).join(' ')
    if (ids === pickedIds) return
    pickedIds = ids
    if (selection.length > 0) ui.pickedAudioClip = selection.length === 1 ? selection[0]!.clip : null
  })
  const selectedIds = $derived(new Set(selection.map((b) => b.id)))
  // The placements a scene just sent from the grid made (#987): selected as soon as the timeline holds them, the first brought
  // into view. A request none of whose placements exist (an undo before the timeline opened) waits: identifiers are never reused.
  $effect(() => {
    const wanted = ui.pendingPick
    if (!wanted) return
    const found = blocks.filter((b) => wanted.includes(b.id))
    // Kept until some of them show: the project may be read a moment after the send, and identifiers are never reused.
    if (found.length === 0) return
    ui.pendingPick = null
    picked = new Set(found.map((b) => b.id))
    const first = [...found].sort((x, y) => x.start - y.start || x.row - y.row)[0]
    if (first) void focusItem(first.id)
  })
  /** The selected points, kept to the points the lane still has, earliest first. */
  const autoSel = $derived.by(() => {
    const pick = autoPick
    const ref = pick ? laneRefs.get(pick.lane) : undefined
    if (!pick || !ref) return null
    const points = pointsOf(ref.info.lane)
    const chosen: LanePoint[] = []
    for (const tick of pick.ticks) {
      const p = pointAtTick(points, tick)
      if (p) chosen.push(p)
    }
    chosen.sort((a, b) => a.tick - b.tick)
    return chosen.length > 0 ? { lane: pick.lane, ref, points: chosen } : null
  })

  /** A drag of points, as it would leave the lane. */
  const pointPreview = $derived.by(() => {
    const g = gesture
    if (!g || g.kind !== 'point' || !g.moved) return null
    const ref = laneRefs.get(g.lane)
    if (!ref) return null
    const next = moveSelection(g.snapshot, g.delta, ref.info.axis)
    const at = g.snapshot.findIndex((p) => p.tick === g.grabbed.tick)
    return {
      lane: g.lane,
      plan: planMove(g.all, g.snapshot, next),
      points: previewPoints(g.all, new Set(g.snapshot.map((p) => p.tick)), next),
      selected: new Set(next.map((p) => p.tick)),
      grabbed: next[at] ?? null,
    }
  })

  /** The clip a Draw drag would create now (#615): the span on the step in force, as a block for the preview. */
  const drawnNow = $derived.by<{ span: { start: number; length: number }; ghost: Block } | null>(() => {
    const g = gesture
    if (g?.kind !== 'draw' || !g.moved) return null
    const span = drawnSpan(blocks, g.row, g.pressTick, g.to, g.free ? null : snapper)
    const entry = entries[g.row]
    if (!span || !entry) return null
    const ghost: Block = {
      id: '~draw',
      track: g.trackId,
      row: g.row,
      clip: '',
      start: span.start,
      length: span.length,
      offset: 0,
      end: span.start + span.length,
      name: '',
      color: trackColor(entry.track.color, entry.index),
      clipLength: span.length,
      looping: null,
      notes: [],
      uses: 1,
      audio: null,
      fadeIn: 0,
      fadeOut: 0,
    }
    return { span, ghost }
  })
  const drawn = $derived(drawnNow?.ghost ?? null)

  const ghosts = $derived.by<Block[]>(() => {
    const g = gesture
    if (!g || !g.moved) return []
    if (g.kind === 'resize') return g.to === null ? [] : [resized(g.grabbed, g.edge, g.to)]
    if (g.kind === 'fade') return g.to === null ? [] : [{ ...g.grabbed, ...g.to }]
    if (g.kind === 'draw') return drawn ? [drawn] : []
    if (g.kind !== 'move' && g.kind !== 'copy') return []
    return moved(
      blocks.filter((b) => g.ids.includes(b.id)),
      g.delta,
      g.rows,
    )
  })
  const hidden = $derived.by<ReadonlySet<string>>(() => {
    const g = gesture
    if (!g || !g.moved) return new Set()
    if (g.kind === 'move') return new Set(g.ids)
    if ((g.kind === 'resize' || g.kind === 'fade') && g.to !== null) return new Set([g.grabbed.id])
    return new Set()
  })
  /** The names of the steps the labels near the pointer say. */
  const snapNames = $derived({ bar: t('pianoRoll.snap.bar'), halfBar: t('pianoRoll.snap.half-bar'), beat: t('pianoRoll.snap.beat') })
  /** The label near the pointer during a move or a resize (#612): the position or the length, the snap, the key that frees it. */
  const gestureLines = $derived.by<string[] | null>(() => {
    const g = gesture
    const names = snapNames
    // A clip being drawn (#615): its length, the snap, the key that frees it.
    if (g?.kind === 'draw' && g.moved && pointer && drawnNow) {
      const here = signatureAt(meter, drawnNow.span.start)
      const lines = [lengthText(t, here, drawnNow.span.length), snapText(t, here, g.free ? null : stepAt(drawnNow.span.start), names)]
      if (!g.free) lines.push(t('gesture.ctrlFree', { key: chordText(['Mod']) }))
      return lines
    }
    // A fade being dragged (#1237): its length, the snap, the key that frees it.
    if (g?.kind === 'fade' && g.moved && pointer && g.to) {
      const here = signatureAt(meter, g.grabbed.start)
      const length = g.side === 'in' ? g.to.fadeIn : g.to.fadeOut
      const lines = [
        t(g.side === 'in' ? 'arrangement.fadeInLength' : 'arrangement.fadeOutLength', { length: beatsText(length, here) }),
        snapText(t, here, pointer.free ? null : stepAt(g.grabbed.start), names),
      ]
      if (!pointer.free) lines.push(t('gesture.ctrlFree', { key: chordText(['Mod']) }))
      return lines
    }
    if (!g || !g.moved || !pointer || (g.kind !== 'resize' && g.kind !== 'move' && g.kind !== 'copy')) return null
    const first = g.kind === 'resize' ? ghosts[0] : ghosts.find((b) => b.id === g.grabbed.id)
    if (!first) return null
    const lines = [
      g.kind === 'resize' ? lengthText(t, signatureAt(meter, first.start), first.end - first.start) : positionText(t, meter, first.start),
      snapText(t, signatureAt(meter, first.start), pointer.free ? null : stepAt(first.start), names),
    ]
    if (!pointer.free) lines.push(t('gesture.ctrlFree', { key: chordText(['Mod']) }))
    return lines
  })
  const loopNow = $derived.by(() => {
    const g = gesture
    if (g?.kind === 'ruler' && !g.select && g.moved && g.from !== g.to) return { start: Math.min(g.from, g.to), end: Math.max(g.from, g.to) }
    return transport?.loop_region ?? null
  })
  // The time selection (#396): Shift+drag on the ruler. Insert and Delete bars act on it.
  let timeSel = $state.raw<{ start: number; end: number } | null>(null)
  let barCount = $state(4)
  // A project opened or started replaces the one the range was chosen on: drop it (#445). Undo and redo keep it shown (#435).
  $effect(() => {
    void project.openedRev
    timeSel = null
  })
  const timeNow = $derived.by(() => {
    const g = gesture
    if (g?.kind === 'ruler' && g.select && g.moved && g.from !== g.to) return { start: Math.min(g.from, g.to), end: Math.max(g.from, g.to) }
    return timeSel
  })
  /** What the bar says about the arrangement and the selection; also its tooltip, since the bar cuts it rather than wrap. */
  const countText = $derived(
    [
      t('arrangement.count', { n: blocks.length }),
      ...(selection.length > 0 ? [t('arrangement.selected', { n: selection.length })] : []),
      ...(autoSel ? [t(autoSel.points.length === 1 ? 'automation.selectedPoint' : 'automation.selectedPoints', { n: autoSel.points.length })] : []),
    ].join(' · '),
  )
  const MAX_INSERT_BARS = 9999
  /** The "Insert bars" field is open (#575): the count is asked there, since the toolbar no longer holds a number field. */
  let inserting = $state(false)
  function insertBarsFromDialog(count: number) {
    inserting = false
    barCount = count
    const at = timeSel ? timeSel.start : barFloorOf(meter, position ?? 0)
    timeSel = null
    // `count` bars of the section that grows: a change at `at` or after it moves with the time (#962).
    run(insertTime(at, count * barTicks(signatureBefore(meter, at))))
  }
  // The level panel's fields follow the time selection (#1087); the arrangement leaving gives them back to the loop and the song.
  $effect(() => {
    const sel = timeSel
    untrack(() => stores.levelReadings.select(sel))
  })
  onDestroy(() => stores.levelReadings.release())
  /** "Measure level" (#201): the bars of the level panel's fields (the time selection, else the loop, else the song, until typed over). */
  function measureLevel() {
    void stores.levelReadings.measureChosen()
  }
  /** "Loop the selection" (#1171): the loop over the bars the selected clips span, turned on; nothing selected is said. */
  function loopSelection() {
    const region = selectionRegion(selection)
    if (!region) return announce(t('arrangement.loopNoSelection'))
    run(setLoopRegion(region.start, region.end, true))
  }
  function deleteSelectedTime() {
    const sel = timeSel
    if (!sel) return
    timeSel = null
    run(deleteTime(sel.start, sel.end))
  }
  const loopOn = $derived(transport?.loop_enabled ?? false)

  // --- the play position ---------------------------------------------------------------------------
  // As in the piano roll: the engine reports about 30 times a second, and while the transport runs the tick is carried on
  // at each animation frame, so that the bar moves at the screen's pace. Here it is the transport's own position.
  const report = $derived(engine.started ? engine.feedback : null)
  const running = $derived(report?.transport === 'playing' || report?.transport === 'recording')
  const bpm = $derived(project.view?.project.tempo[0]?.bpm ?? null)
  const transportLoop = $derived(transport?.loop_enabled ? (transport.loop_region ?? null) : null)
  let reportAt = 0
  let shownTick = $state<number | null>(null)
  function advance() {
    if (!report) {
      shownTick = null
      return
    }
    const target = liveTick(report.playheadTick, running, performance.now() - reportAt, bpm, transportLoop)
    shownTick = running ? settle(shownTick, target, bpm, transportLoop) : target
  }
  $effect(() => {
    void engine.feedback
    reportAt = performance.now()
    untrack(advance)
  })
  $effect(() => {
    if (!running) return
    let id = 0
    const frame = () => {
      advance()
      id = requestAnimationFrame(frame)
    }
    id = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(id)
  })

  // --- following the play position, the scrollbar and the zoom -----------------------------------------
  const totalTicks = $derived(totalTicksOf(totalBars, meter))
  const ZOOM_STEP = 1.25

  /** Brings the play position into the window, as a page: it lands near the left edge. Does nothing while it is visible. */
  function showPosition() {
    const next = pageTo(shown, shownTick, stageW, totalTicks)
    if (next) view = next
  }
  $effect(() => {
    void shownTick
    // Stop, Back to start and a seek bring the view to the position too (#395); a resize does only while it runs,
    // or until the stage has its first width (a view mounted while stopped).
    if (running || untrack(() => stageW) === 0) void stageW
    if (follow) untrack(showPosition)
  })
  // A new Play follows again.
  $effect(() => {
    if (running) untrack(() => (follow = true))
  })
  function followAgain() {
    follow = true
    showPosition()
  }
  const zoomBy = (factor: number) => {
    view = zoomAt(shown, factor, stageW / 2, stageW, totalTicks)
  }
  /** The whole song in the window (#473): bar 1 to its end and a bar more. */
  function fitSong() {
    const fit = wholeSongView(songEnd, bar, stageW)
    if (!fit) return
    follow = false
    view = clampView(fit, stageW, totalTicks)
  }
  // The first opening in a project: 16 to 32 bars, once the stage has its width.
  $effect(() => {
    if (!openToFit || stageW <= 0) return
    const opening = untrack(() => openingView(songEnd, bar, stageW))
    if (!opening) return
    openToFit = false
    view = clampView(
      opening,
      stageW,
      untrack(() => totalTicks),
    )
  })

  // --- the section markers (#473) --------------------------------------------------------------------
  /**
   * The marker a jump just went to, until the engine's report shows the playhead there: two quick presses go on to the
   * next marker instead of finding the old position again.
   */
  let jumpedTo = $state<number | null>(null)
  /** The marker jumped to last: two markers on one tick are reached one after the other. */
  let lastMarker: string | null = null
  let jumpTimer: ReturnType<typeof setTimeout> | undefined
  /** Where the report stood when the last jump was made: a report that still says so is the old one, not the jump's. */
  let jumpFrom: number | null = null
  $effect(() => {
    const tick = shownTick
    if (tick !== null && jumpedTo !== null && tick !== jumpFrom && Math.abs(tick - jumpedTo) < bar / 4) untrack(() => (jumpedTo = null))
  })
  onDestroy(() => clearTimeout(jumpTimer))
  /** The tick the playhead stands on: a jump not reported yet, else the report's, else the start. */
  const headTick = () => Math.max(0, jumpedTo ?? shownTick ?? 0)
  function addMarkerHere() {
    void placeMarker(barFloorOf(meter, headTick()))
  }
  /** Adds a marker at a tick, says its name and where it stands (#1082). Returns the new marker's id (the caller puts the keyboard on it), or null when refused. */
  function placeMarker(at: number): string | null {
    const before = new Set(markers.map((m) => m.id))
    if (!run(addMarker(at))) return null
    const added = markers.find((m) => !before.has(m.id))
    const where = barBeat(at)
    if (added) announce(t(where.beat === 1 ? 'arrangement.saidMarkerPlaced' : 'arrangement.saidMarkerPlacedBeat', { name: added.name, ...where }))
    return added?.id ?? null
  }
  /** Puts the playhead on a tick (`transport.seek`); the next marker jump starts from there even before the engine reports it. */
  function placeHead(tick: number) {
    run(seek(tick))
    jumpFrom = shownTick
    jumpedTo = tick
    // A seek the engine does not report (stopped elsewhere, refused) must not hold the next jump for ever.
    clearTimeout(jumpTimer)
    jumpTimer = setTimeout(() => (jumpedTo = null), 1000)
  }
  /** Bar and beat (from 1) of a tick, for what the live region says. */
  const barBeat = (tick: number) => {
    const p = barPositionOf(meter, tick)
    return { bar: p.bar + 1, beat: Number((p.beat + 1 + p.ticks / beatTicks(signatureAt(meter, tick))).toFixed(2)) }
  }
  function jumpMarker(direction: 1 | -1) {
    const from = headTick()
    const to = markerJump(markers, from, direction, lastMarker)
    if (!to) return
    placeHead(to.tick)
    lastMarker = to.id
    if (stageW > 0) view = clampView({ pxPerTick: shown.pxPerTick, scrollTick: to.tick - (stageW / shown.pxPerTick) * PAGE_LEAD }, stageW, totalTicks)
    announce(t('arrangement.markerSaid', { name: to.name, bar: barNumberOf(meter, to.tick) }))
  }
  /**
   * A Delete or Backspace was just taken by a ruler item (a marker, a key or a time-signature change): the repeats of the held key
   * that reach the grid, where the focus goes after the removal, must not remove the selection (#1055). A new press clears it.
   */
  let rulerDelete = false
  /** The marker being renamed, and the text typed. */
  let renaming = $state<{ id: string; text: string } | null>(null)
  /** Ends the rename: the name is kept (Enter, a click elsewhere) or dropped; with `refocus` (Enter, Escape) the keyboard goes back to the marker (#1051). */
  function finishRename(keep: boolean, refocus: boolean) {
    const r = renaming
    renaming = null
    if (!r) return
    const marker = markers.find((m) => m.id === r.id)
    if (keep && marker && r.text.trim() && r.text.trim() !== marker.name) run(renameMarker(r.id, r.text))
    if (refocus) void focusMarker(r.id)
  }
  const commitRename = () => finishRename(true, false)
  /** Moves a marker by the snap step, earlier or later (Alt+Left and Alt+Right, #554, and the marker's menu), so a section can be placed without the mouse. */
  function nudgeMarker(marker: MarkerView, direction: 1 | -1) {
    const to = Math.max(0, marker.tick + direction * nudgeAt(marker.tick, direction))
    if (to === marker.tick) return announce(t('arrangement.saidCannotMove'))
    run(moveMarker(marker.id, to))
    // Out of sight, the view follows it: the button would be removed with the focus on it.
    const [from, end] = visibleRange(shown, stageW)
    if (stageW > 0 && (to < from || to > end)) {
      follow = false
      view = clampView({ pxPerTick: shown.pxPerTick, scrollTick: to - (stageW / shown.pxPerTick) * PAGE_LEAD }, stageW, totalTicks)
    }
    announce(t('arrangement.saidMarkerMoved', { name: marker.name, ...barBeat(to) }))
    void focusMarker(marker.id)
  }
  /**
   * The keyboard goes to the marker `id` once it is drawn (the view scrolls to it first), else to the time grid, the ruler's own
   * stop (#1051). A menu gives the focus back to the element that opened it, and a rename or a removal rebuilds the button: without
   * this the focus fell to the page and no key acted until the next click (the same family as #964).
   */
  async function focusMarker(id: string | null) {
    const target = id === null ? undefined : markers.find((m) => m.id === id)
    if (target) revealTick(target.tick)
    await tick()
    const button = id === null ? null : stage?.querySelector<HTMLElement>(`[data-testid="arr-marker"][data-marker="${id}"]`)
    if (button) button.focus()
    else stage?.querySelector<HTMLElement>('[data-testid="timegrid"]')?.focus()
  }
  /** The id of the marker nearest to `marker` among the others (the next one first), or `null` when it is alone. */
  function neighbourMarker(marker: MarkerView): string | null {
    const others = markers.filter((m) => m.id !== marker.id)
    return (others.find((m) => m.tick > marker.tick || (m.tick === marker.tick && m.id > marker.id)) ?? others[others.length - 1])?.id ?? null
  }
  /** Removes a marker from its key or its menu: the keyboard goes to the neighbouring marker, else to the time grid. */
  function removeMarkerFocused(marker: MarkerView) {
    const next = neighbourMarker(marker)
    if (!run(deleteMarker(marker.id))) return
    announce(t('arrangement.saidMarkerRemoved', { name: marker.name }))
    void focusMarker(next)
  }
  /** Puts the playhead on a marker, as a click on it does. */
  function goToMarker(marker: MarkerView) {
    lastMarker = marker.id
    jumpedTo = null
    run(seek(marker.tick))
  }
  /** The same, from a menu entry: the keyboard follows the playhead onto the marker. */
  function goToMarkerFocused(marker: MarkerView) {
    goToMarker(marker)
    void focusMarker(marker.id)
  }
  /** The right click on a marker (#530): the same actions as its keys, each one a command. */
  function onMarkerContext(event: MouseEvent, marker: MarkerView) {
    markerDrag = null
    const { clientX, clientY } = event
    // The sixteen hues of the tracks and "No colour": the current one ticked. Read again from the project at each opening.
    const hues = (): MenuItem[] => [
      {
        id: 'marker-color-none',
        label: t('palette.noColor'),
        detail: marker.color === null ? '✓' : undefined,
        run: () => {
          run(setMarkerColor(marker.id, null))
          void focusMarker(marker.id)
        },
      },
      ...TRACK_COLORS.map((color) => {
        const key = hueKey(color)
        return {
          id: `marker-color-${color.slice(1)}`,
          label: key ? t(key) : color,
          swatch: color,
          detail: color === marker.color?.toLowerCase() ? '✓' : undefined,
          run: () => {
            run(setMarkerColor(marker.id, color))
            void focusMarker(marker.id)
          },
        }
      }),
    ]
    ui.openMenu(
      event,
      [
        { id: 'marker-jump', label: t('arrangement.markerJump'), run: () => goToMarkerFocused(marker) },
        { id: 'marker-rename', label: t('arrangement.markerEdit'), shortcut: chordText(['F2']), run: () => (renaming = { id: marker.id, text: marker.name }) },
        {
          id: 'marker-color',
          label: t('tracks.menu.color'),
          swatch: marker.color ?? undefined,
          run: () => ui.openMenuAt(clientX, clientY, hues(), t('arrangement.markerColorTitle')),
        },
        { id: 'marker-earlier', label: t('arrangement.markerEarlier'), shortcut: chordText(['Alt', '←']), separator: true, run: () => nudgeMarker(marker, -1) },
        { id: 'marker-later', label: t('arrangement.markerLater'), shortcut: chordText(['Alt', '→']), run: () => nudgeMarker(marker, 1) },
        {
          id: 'marker-delete',
          label: t('arrangement.markerRemove'),
          shortcut: chordText(['Delete']),
          separator: true,
          run: () => removeMarkerFocused(marker),
        },
      ],
      t('arrangement.markerMenu', { name: marker.name }),
    )
  }
  // --- a marker dragged on the ruler (#194) ---
  /**
   * The marker under a press: the tick it stood on, the pointer's tick at the press, and where it would land (the arrangement's
   * snap; Ctrl free). `moved` past the drag threshold: before it, the press is a click.
   */
  let markerDrag = $state.raw<{
    id: string
    tick: number
    grab: number
    startX: number
    x: number
    y: number
    to: number
    free: boolean
    moved: boolean
  } | null>(null)
  /** The markers as drawn: the dragged one where it would land. */
  const shownMarkers = $derived.by(() => {
    const d = markerDrag
    return d?.moved ? markers.map((m) => (m.id === d.id ? { ...m, tick: d.to } : m)) : markers
  })
  // --- the ruler is one Tab stop (#1060): the roving tabindex over its markers, time-signature changes and key changes ---
  type RulerItem = { id: string; kind: 'marker' | 'sig' | 'key'; tick: number }
  const RULER_RANK = { marker: 0, sig: 1, key: 2 }
  /** Every item of the ruler in timeline order (at one tick: a marker, a signature change, a key change), drawn or not. */
  const rulerItems = $derived<RulerItem[]>(
    [
      ...markers.map((m) => ({ id: `marker:${m.id}`, kind: 'marker' as const, tick: m.tick })),
      ...sigChanges.map((c) => ({ id: `sig:${c.tick}`, kind: 'sig' as const, tick: c.tick })),
      ...keyChanges.map((c) => ({ id: `key:${c.tick}`, kind: 'key' as const, tick: c.tick })),
    ].sort((a, b) => a.tick - b.tick || RULER_RANK[a.kind] - RULER_RANK[b.kind] || (a.id < b.id ? -1 : 1)),
  )
  /** The item the keyboard was last on: the ruler's one Tab stop while it is drawn. */
  let rulerStop = $state<string | null>(null)
  /** Whether the item is drawn: inside the window (a little beyond it), or being dragged. The same test as the template's. */
  function rulerDrawn(item: RulerItem): boolean {
    const inWindow = (x: number) => x >= -200 && x <= stageW
    const x = tickToX(item.tick, shown)
    if (item.kind === 'marker') return markerDrag?.id === item.id.slice('marker:'.length) || inWindow(x)
    if (item.kind === 'sig') return inWindow(x + (sigDrag?.tick === item.tick ? sigDrag.dx : 0))
    return inWindow(x + (keyDrag?.tick === item.tick ? keyDrag.dx : 0) + (sigChanges.some((c) => c.tick === item.tick) ? 36 : 0))
  }
  /**
   * The ruler's Tab stop: the item last focused if it is still drawn, else the one nearest the playhead (the earlier on a tie),
   * among the items in sight when there are some (the drawn band reaches 200 px beyond the window: Tab must not land out of sight).
   */
  const rulerTab = $derived.by(() => {
    const drawn = rulerItems.filter(rulerDrawn)
    const last = drawn.find((i) => i.id === rulerStop)
    if (last) return last.id
    const inSight = drawn.filter((i) => tickToX(i.tick, shown) >= 0)
    const head = headTick()
    return (inSight.length ? inSight : drawn).reduce<RulerItem | undefined>(
      (best, i) => (!best || Math.abs(i.tick - head) < Math.abs(best.tick - head) ? i : best),
      undefined,
    )?.id
  })
  /** The keyboard goes to a ruler item, the view scrolling to it first when it is out of the window. */
  async function focusRuler(item: RulerItem) {
    // A key change on the tick of a signature change is drawn 36 px further right: the reveal covers it too.
    revealTick(item.tick + (item.kind === 'key' && sigChanges.some((c) => c.tick === item.tick) ? 36 / shown.pxPerTick : 0))
    await tick()
    const button = [...(stage?.querySelectorAll<HTMLElement>('[data-ruler]') ?? [])].find((el) => el.dataset.ruler === item.id)
    button?.focus()
  }
  /**
   * Left and Right (no modifier) give the focus to the neighbouring item of the ruler, Home and End to its first and last one
   * (the ends stay put), whichever group it is in. Returns whether the key was taken. Alt+arrows are the item's own (they move it).
   */
  function rulerArrow(event: KeyboardEvent, id: string): boolean {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false
    // No key walks the ruler while one of its items is held by the pointer.
    if (markerDrag || sigDrag || keyDrag) return false
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return false
    const at = rulerItems.findIndex((i) => i.id === id)
    if (at < 0) return false
    event.preventDefault()
    event.stopPropagation()
    const last = rulerItems.length - 1
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? last : Math.min(last, Math.max(0, at + (event.key === 'ArrowLeft' ? -1 : 1)))
    void focusRuler(rulerItems[to])
    return true
  }
  /** The label near the pointer while a marker is dragged: its place, the snap, the key that frees it. */
  const markerLines = $derived.by(() => {
    const d = markerDrag
    if (!d?.moved) return null
    const lines = [positionText(t, meter, d.to), snapText(t, signatureAt(meter, d.to), d.free ? null : stepAt(d.to), snapNames)]
    if (!d.free) lines.push(t('gesture.ctrlFree', { key: chordText(['Mod']) }))
    return lines
  })
  // A change of the marker under the drag (undo, an agent, another project) ends it.
  $effect(() => {
    const d = markerDrag
    if (d && markers.find((m) => m.id === d.id)?.tick !== d.tick) markerDrag = null
  })
  function onMarkerDown(event: PointerEvent, marker: MarkerView) {
    event.stopPropagation()
    if (event.button !== 0 || gesture || !stage) return
    const button = event.currentTarget as HTMLElement
    button.setPointerCapture(event.pointerId)
    // Not every browser focuses a pressed button: Escape must reach it.
    button.focus({ preventScroll: true })
    const { x, y } = local(event)
    markerDrag = { id: marker.id, tick: marker.tick, grab: xToTick(x, shown), startX: x, x, y, to: marker.tick, free: false, moved: false }
  }
  function onMarkerMove(event: PointerEvent) {
    const d = markerDrag
    if (!d) return
    // The button went up without a word (another window, a replaced element): the drag is over.
    if (!(event.buttons & 1)) return void (markerDrag = null)
    const { x, y } = local(event)
    const free = fineKey(event)
    const to = Math.min(MAX_TICK, snapAt(d.tick + xToTick(x, shown) - d.grab, stepOf(event)))
    markerDrag = { ...d, x, y, to, free, moved: d.moved || Math.abs(x - d.startX) >= DRAG_SLOP_PX }
  }
  /** A press that stayed under the threshold is a click (the playhead goes there); a longer one drops the marker. */
  function onMarkerUp(event: PointerEvent, marker: MarkerView) {
    if (event.button !== 0) return
    const d = markerDrag
    markerDrag = null
    if (!d || d.id !== marker.id) return
    if (!d.moved) return goToMarker(marker)
    if (d.to === d.tick || !run(moveMarker(d.id, d.to))) return
    announce(t('arrangement.saidMarkerMoved', { name: marker.name, ...barBeat(d.to) }))
  }
  /** The entries of the list of markers: each puts the playhead on one and shows it. */
  const markerItems = (): MenuItem[] =>
    markers.map((m) => ({
      id: `marker-go-${m.id}`,
      testid: 'ctx-marker-go',
      label: m.name,
      swatch: m.color ?? undefined,
      detail: positionText(t, meter, m.tick),
      run: () => {
        goToMarkerFocused(m)
        announce(t('arrangement.markerSaid', { name: m.name, bar: barNumberOf(meter, m.tick) }))
      },
    }))
  /** The right click on the free part of the ruler: a marker at the pointer, on the snap (Ctrl free), or going to one. */
  function rulerContext(event: MouseEvent, x: number) {
    const at = Math.min(MAX_TICK, snapAt(xToTick(x, shown), stepOf(event)))
    const { clientX, clientY } = event
    ui.openMenu(
      event,
      [
        {
          id: 'ruler-marker',
          label: t('arrangement.addMarkerHere'),
          detail: positionText(t, meter, at),
          run: () => {
            const id = placeMarker(at)
            if (id !== null) void focusMarker(id)
          },
        },
        {
          id: 'ruler-markers',
          label: t('arrangement.goToMarker'),
          disabled: markers.length === 0,
          run: () => ui.openMenuAt(clientX, clientY, markerItems(), t('arrangement.markers')),
        },
      ],
      t('arrangement.rulerMenu'),
    )
  }
  function onMarkerKey(event: KeyboardEvent, marker: MarkerView) {
    if (markerDrag) {
      // During a drag Escape cancels it; no other key renames, moves or removes the marker under the pointer.
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') markerDrag = null
      return
    }
    if (rulerArrow(event, `marker:${marker.id}`)) return
    if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault()
      event.stopPropagation()
      nudgeMarker(marker, event.key === 'ArrowLeft' ? -1 : 1)
      return
    }
    if (event.key === 'F2') {
      event.preventDefault()
      renaming = { id: marker.id, text: marker.name }
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      // The key is the marker's alone: the stage's own Delete would remove the selected clips or points too (#1055).
      event.stopPropagation()
      rulerDelete = true
      // A held key removes one marker, not the ones after it: the focus moves to the next one.
      if (event.repeat) return
      removeMarkerFocused(marker)
    }
  }
  // --- the key changes (#953) ----------------------------------------------------------------------
  type KeyChangeView = (typeof keyChanges)[number]
  /** The key change being dragged on the ruler: where it started and the pointer's start and offset in pixels. */
  let keyDrag = $state<{ tick: number; startX: number; dx: number } | null>(null)
  const barOf = (tick: number) => barNumberOf(meter, tick)
  /** A key change at the bar the playhead is in, in the key in force there (the ruler's menu and the palette). */
  function addKeyChangeHere() {
    const at = barFloorOf(meter, headTick())
    if (at <= 0) return announce(t('scale.keyChange.saidFirstBar'))
    if (keyChanges.some((c) => c.tick === at)) return announce(t('scale.keyChange.saidThere'))
    const key = kindOf(keyOwner(project.view?.project, at).scale)
    run(setKeyChange(at, key.root, key.mode))
    announce(t('scale.keyChange.saidAdded', { bar: barOf(at) }))
  }
  function goToKeyChange(change: KeyChangeView) {
    jumpedTo = null
    run(seek(change.tick))
  }
  /** Moves a key change to another bar start; refused (said) at the first bar or onto another change. */
  function moveKey(change: KeyChangeView, to: number): boolean {
    if (to === change.tick) return false
    if (to <= 0 || !isBarStart(meter, to) || keyChanges.some((c) => c.tick === to)) return (announce(t('scale.keyChange.saidCannotMove')), false)
    if (!run(moveKeyChange(change.tick, to))) return false
    revealTick(to)
    announce(t('scale.keyChange.saidMoved', { bar: barOf(to) }))
    return true
  }
  function removeKey(change: KeyChangeView): boolean {
    if (!run(removeKeyChange(change.tick))) return false
    announce(t('scale.keyChange.saidRemoved'))
    return true
  }
  /** Scrolls the view to `at` when it lies outside the window (the ruler's buttons are only drawn inside it). */
  function revealTick(at: number) {
    const [from, end] = visibleRange(shown, stageW)
    if (stageW > 0 && (at < from || at > end)) {
      follow = false
      view = clampView({ pxPerTick: shown.pxPerTick, scrollTick: at - (stageW / shown.pxPerTick) * PAGE_LEAD }, stageW, totalTicks)
    }
  }
  /**
   * The ruler's buttons are keyed by their tick: a change that moves or goes is a new button, and the focus would fall to the
   * page (#964). The focus goes to the button at `at` once it is drawn, else to the time grid, the ruler's own stop.
   */
  async function focusRulerButton(testid: string, at: number | null) {
    if (at !== null) revealTick(at)
    await tick()
    const button = at === null ? null : stage?.querySelector<HTMLElement>(`[data-testid="${testid}"][data-tick="${at}"]`)
    if (button) button.focus()
    else stage?.querySelector<HTMLElement>('[data-testid="timegrid"]')?.focus()
  }
  /** The tick of the change nearest to `change` among `all` but itself (the next one first), or `null` when it is alone. */
  function neighbourTick(all: readonly { tick: number }[], change: { tick: number }): number | null {
    const others = all.filter((c) => c.tick !== change.tick)
    return (others.find((c) => c.tick > change.tick) ?? others[others.length - 1])?.tick ?? null
  }
  /** A move or a removal from the keyboard or the menu: the focus follows the marker, which is a new button (#964). */
  function moveKeyFocused(change: KeyChangeView, to: number) {
    if (moveKey(change, to)) void focusRulerButton('arr-key-change', to)
  }
  function removeKeyFocused(change: KeyChangeView) {
    const next = neighbourTick(keyChanges, change)
    if (removeKey(change)) void focusRulerButton('arr-key-change', next)
  }
  function onKeyChangeContext(event: MouseEvent, change: KeyChangeView) {
    ui.openMenu(
      event,
      [
        { id: 'key-jump', label: t('scale.keyChange.jump'), run: () => goToKeyChange(change) },
        {
          id: 'key-earlier',
          label: t('scale.keyChange.earlier'),
          shortcut: chordText(['Alt', '←']),
          separator: true,
          run: () => moveKeyFocused(change, barStartOf(meter, barPositionOf(meter, change.tick).bar - 1)),
        },
        {
          id: 'key-later',
          label: t('scale.keyChange.later'),
          shortcut: chordText(['Alt', '→']),
          run: () => moveKeyFocused(change, barStartOf(meter, barPositionOf(meter, change.tick).bar + 1)),
        },
        { id: 'key-delete', label: t('scale.keyChange.delete'), shortcut: chordText(['Delete']), separator: true, run: () => removeKeyFocused(change) },
      ],
      t('scale.keyChange.menu', { name: change.name }),
    )
  }
  function onKeyChangeKey(event: KeyboardEvent, change: KeyChangeView) {
    if (rulerArrow(event, `key:${change.tick}`)) return
    if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault()
      event.stopPropagation()
      const to = barStartOf(meter, barPositionOf(meter, change.tick).bar + (event.key === 'ArrowLeft' ? -1 : 1))
      moveKeyFocused(change, to)
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      // The key is the change's alone: the stage's own Delete would remove the selected clips or points too (#1055).
      event.stopPropagation()
      rulerDelete = true
      // A held key removes one change, not the ones after it.
      if (event.repeat) return
      removeKeyFocused(change)
    }
  }
  function onKeyChangeDown(event: PointerEvent, change: KeyChangeView) {
    event.stopPropagation()
    if (event.button !== 0) return
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    keyDrag = { tick: change.tick, startX: event.clientX, dx: 0 }
  }
  function onKeyChangeMove(event: PointerEvent) {
    if (keyDrag) keyDrag = { ...keyDrag, dx: event.clientX - keyDrag.startX }
  }
  /** A press that moved under 4 px is a click (the playhead goes there); a longer one drops the change on the nearest bar. */
  function onKeyChangeUp(_event: PointerEvent, change: KeyChangeView) {
    const drag = keyDrag
    keyDrag = null
    if (!drag || drag.tick !== change.tick) return
    if (Math.abs(drag.dx) < 4) return goToKeyChange(change)
    moveKey(change, nearestBar(change.tick + drag.dx / shown.pxPerTick))
  }
  /** The bar start nearest to `tick` (a drop on the ruler). */
  function nearestBar(tick: number): number {
    const t0 = Math.max(0, tick)
    const floor = barFloorOf(meter, t0)
    const ceil = barCeilOf(meter, t0)
    return ceil - t0 < t0 - floor ? ceil : floor
  }
  // --- the time-signature changes (#990) ----------------------------------------------------------------------------
  type SigChangeView = (typeof sigChanges)[number]
  let sigDrag = $state<{ tick: number; startX: number; dx: number } | null>(null)
  /** What an edit says when the page refuses it: a later change it would leave inside a bar, named by its bar. */
  function sigEdit(edit: ReturnType<typeof removeChange> | { reason: 'cannot' }, said: string): boolean {
    if (!edit) return false
    if ('reason' in edit) return (announce(t('signature.saidCannotMove')), false)
    // A change it would leave inside a bar: the command is sent all the same, and the core's refusal names the bar in the
    // page's toast (the dispatcher's `signatureRefusal`), where everyone sees it.
    if (!run(edit.command)) return false
    announce(said)
    return true
  }
  /** A time-signature change at the bar the playhead is in, in the signature in force there (the ruler's menu). */
  function addSigChangeHere() {
    const made = addChangeAt(meter, headTick())
    if ('reason' in made) return announce(t(made.reason === 'first' ? 'signature.saidFirstBar' : 'signature.saidThere'))
    if (run(made.command)) announce(t('signature.saidAdded', { bar: made.bar }))
  }
  /** The signature change being edited from its mark (#1084), with the text typed; `invalid` once Enter found it no signature. */
  let sigEditing = $state<{ tick: number; text: string; invalid: boolean } | null>(null)
  // The change under the field went (removed, moved or re-keyed by another writer): the field goes with it.
  $effect(() => {
    const e = sigEditing
    if (e && !sigChanges.some((c) => c.tick === e.tick)) sigEditing = null
  })
  const startSigEdit = (change: SigChangeView) => (sigEditing = { tick: change.tick, text: change.name, invalid: false })
  /**
   * Ends the edit: with `keep`, the text becomes the change's signature through the command of a change of signature, which
   * refuses what the core refuses (a later change left inside a bar: the toast names it). A text that is no signature keeps
   * the field open on Enter, and closes it when the focus leaves. `refocus` (Enter, Escape) gives the keyboard back to the mark.
   */
  function finishSigEdit(keep: boolean, refocus: boolean) {
    const e = sigEditing
    if (!e) return
    const change = sigChanges.find((c) => c.tick === e.tick)
    if (keep && change) {
      const sig = parseSignature(e.text)
      if (!sig) {
        if (!refocus) return void (sigEditing = null)
        sigEditing = { ...e, invalid: true }
        return announce(t('signature.saidInvalid'))
      }
      sigEditing = null
      const edit = editSignatureAt(meter, change.tick, sig)
      if (edit) sigEdit(edit, t('signature.saidEdited', { sig: `${sig.numerator}/${sig.denominator}`, bar: change.bar }))
    } else sigEditing = null
    if (refocus) void focusRulerButton('arr-signature-change', e.tick)
  }
  function moveSig(change: SigChangeView, to: number): boolean {
    if (to === change.tick || !sigEdit(moveChange(meter, change.tick, to), '')) return false
    announce(t('signature.saidMoved', { bar: barNumberOf(meter, to) }))
    return true
  }
  function removeSig(change: SigChangeView): boolean {
    return sigEdit(removeChange(meter, change.tick), t('signature.saidRemoved'))
  }
  function moveSigFocused(change: SigChangeView, to: number) {
    if (moveSig(change, to)) void focusRulerButton('arr-signature-change', to)
  }
  function removeSigFocused(change: SigChangeView) {
    const next = neighbourTick(sigChanges, change)
    if (removeSig(change)) void focusRulerButton('arr-signature-change', next)
  }
  function onSigContext(event: MouseEvent, change: SigChangeView) {
    ui.openMenu(
      event,
      [
        { id: 'sig-jump', label: t('signature.jump'), run: () => goToTick(change.tick) },
        { id: 'sig-edit', label: t('signature.edit'), shortcut: chordText(['F2']), run: () => startSigEdit(change) },
        {
          id: 'sig-earlier',
          label: t('signature.earlier'),
          shortcut: chordText(['Alt', '←']),
          separator: true,
          run: () => moveSigFocused(change, nextBarOf(meter, change.tick, -1)),
        },
        {
          id: 'sig-later',
          label: t('signature.later'),
          shortcut: chordText(['Alt', '→']),
          run: () => moveSigFocused(change, nextBarOf(meter, change.tick, 1)),
        },
        { id: 'sig-delete', label: t('signature.delete'), shortcut: chordText(['Delete']), separator: true, run: () => removeSigFocused(change) },
      ],
      t('signature.menu', { sig: change.name }),
    )
  }
  function goToTick(tick: number) {
    jumpedTo = null
    run(seek(tick))
  }
  function onSigKey(event: KeyboardEvent, change: SigChangeView) {
    if (rulerArrow(event, `sig:${change.tick}`)) return
    if (event.key === 'F2' && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      event.preventDefault()
      event.stopPropagation()
      startSigEdit(change)
    } else if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault()
      event.stopPropagation()
      const to = nextBarOf(meter, change.tick, event.key === 'ArrowLeft' ? -1 : 1)
      moveSigFocused(change, to)
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      // The key is the change's alone: the stage's own Delete would remove the selected clips or points too (#1055).
      event.stopPropagation()
      rulerDelete = true
      if (event.repeat) return
      removeSigFocused(change)
    }
  }
  function onSigDown(event: PointerEvent, change: SigChangeView) {
    event.stopPropagation()
    if (event.button !== 0) return
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    sigDrag = { tick: change.tick, startX: event.clientX, dx: 0 }
  }
  function onSigMove(event: PointerEvent) {
    if (sigDrag) sigDrag = { ...sigDrag, dx: event.clientX - sigDrag.startX }
  }
  /** A press that moved under 4 px is a click (the playhead goes there); a longer one drops the change on the nearest bar of the meter without it. */
  function onSigUp(_event: PointerEvent, change: SigChangeView) {
    const drag = sigDrag
    sigDrag = null
    if (!drag || drag.tick !== change.tick) return
    if (Math.abs(drag.dx) < 4) return goToTick(change.tick)
    const rest = meter.filter((p, i) => i === 0 || p.tick !== change.tick)
    const to = Math.max(0, change.tick + drag.dx / shown.pxPerTick)
    const floor = barFloorOf(rest, to)
    const ceil = barCeilOf(rest, to)
    moveSig(change, ceil - to < to - floor ? ceil : floor)
  }
  // Alt+K, Alt+Page Up/Down and Alt+Z, wherever the focus is in the page (the arrangement is shown).
  onMount(() => {
    const onKey = (event: KeyboardEvent) => {
      const modal = !!document.querySelector('[aria-modal="true"]')
      // Ctrl+Shift+R (#555): cancelled wherever the focus is (a field and an open dialog included), or the browser would reload
      // the page; it opens the field once per press, outside a text field and a dialog.
      if (repeatShortcut(event)) {
        event.preventDefault()
        if (!modal && !event.repeat && !isTextTarget(event.target)) openRepeat()
        return
      }
      // Ctrl+Shift+L (#915): the same, for "Lengthen to".
      if (lengthenShortcut(event)) {
        event.preventDefault()
        if (!modal && !event.repeat && !isTextTarget(event.target)) openLengthen()
        return
      }
      if (modal) return
      const action = arrangementShortcut(event)
      if (!action) return
      event.preventDefault()
      if (action === 'fold' || action === 'foldAll') {
        // A held key does not fold and unfold again and again.
        if (event.repeat) return
        if (action === 'fold') foldSelected()
        else foldEvery()
      } else if (action === 'foldLanes') {
        if (!event.repeat) foldLanesAll()
      } else if (action === 'taller') stepHeightOf(1)
      else if (action === 'shorter') stepHeightOf(-1)
      else if (action === 'newClip') newClipAtHead()
      else if (action === 'loopSelection') loopSelection()
      else if (action === 'addMarker') addMarkerHere()
      else if (action === 'prevMarker') jumpMarker(-1)
      else if (action === 'nextMarker') jumpMarker(1)
      else fitSong()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  // What the command palette asked for (#926): the same functions as the keys above, on the selection as it is. A request the view
  // cannot satisfy (no clip selected, no lane) is said by the function itself, as for the key.
  $effect(() => {
    const id = ui.takeGesture(ARRANGEMENT_GESTURES)
    if (!id) return
    untrack(() => {
      if (id === 'fitSong') fitSong()
      else if (id === 'measureLevel') measureLevel()
      else if (id === 'loopSelection') loopSelection()
      else if (id === 'clipNew') newClipAtHead()
      else if (id === 'clipRepeat') openRepeat()
      else if (id === 'clipLengthen') openLengthen()
      else if (id === 'markerAdd') addMarkerHere()
      else if (id === 'laneRamp') rampFromPalette()
      else if (id === 'trackFold') foldSelected()
      else if (id === 'trackFoldAll') foldEvery()
      else if (id === 'laneFoldAll') foldLanesAll()
      else if (id === 'trackTaller') stepHeightOf(1)
      else if (id === 'trackShorter') stepHeightOf(-1)
    })
  })
  /** "Ramp to…" asked from the palette: the lane that has the focus, else the only lane there is. */
  function rampFromPalette() {
    const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-lane]')
    const lanes = [...laneRefs.keys()]
    const lane = focused?.dataset.lane ?? (lanes.length === 1 ? lanes[0] : undefined)
    if (!lane) return announce(t('automation.saidRampLane'))
    openRamp(lane, focused ?? null)
  }
  const canZoomIn = $derived(zoomAt(shown, ZOOM_STEP, stageW / 2, stageW, totalTicks).pxPerTick > shown.pxPerTick)
  const canZoomOut = $derived(zoomAt(shown, 1 / ZOOM_STEP, stageW / 2, stageW, totalTicks).pxPerTick < shown.pxPerTick)

  // The scrollbar is a native one under the grid, so that it is visible and draggable: its width is the whole timeline.
  let scrollbar: HTMLDivElement | undefined = $state()
  const SYNC_PX = 1.5
  $effect(() => {
    const element = scrollbar
    if (!element) return
    const left = shown.scrollTick * shown.pxPerTick
    if (Math.abs(element.scrollLeft - left) > SYNC_PX) element.scrollLeft = left
  })
  function onBarScroll() {
    const element = scrollbar
    if (!element) return
    // The echo of the view's own scroll lands within a pixel of it; anything else is the hand.
    // (the browser clamps the bar when the timeline shrinks under it: that is not the hand either)
    const expected = Math.min(shown.scrollTick * shown.pxPerTick, element.scrollWidth - element.clientWidth)
    if (Math.abs(element.scrollLeft - expected) <= SYNC_PX) return
    follow = false
    view = clampView({ pxPerTick: shown.pxPerTick, scrollTick: element.scrollLeft / shown.pxPerTick }, stageW, totalTicks)
  }
  /** A scroll by the wheel or the keys, in the grid, is a hand scroll. */
  function handScroll(event: WheelEvent | KeyboardEvent) {
    if ('key' in event) {
      // The arrows on a clip's cell move between clips: the view moves only when the clip is out of sight (`focusItem`).
      // The same on the ruler's items: they walk between items, and the view moves only to reveal one (`focusRuler`).
      if ((event.target as Element | null)?.closest?.('[data-block],[data-ruler]')) return
      if (isScrollKey(event)) follow = false
      return
    }
    if (isScrollWheel(event)) follow = false
  }

  let grid: ReturnType<typeof TimeGrid> | undefined = $state()
  let stage: HTMLDivElement | undefined = $state()

  /** Where a lane's row is in the stage. */
  const geoOf = (row: Row) => ({ top: RULER_HEIGHT + row.top - y0, height: row.height })
  const NO_TICKS: ReadonlySet<number> = new Set()

  /** The block whose resize handles are drawn: the hovered one, or the one being resized (as it would be), with the end that is in use. */
  const handlesNow = $derived.by(() => {
    const g = gesture
    if (g) {
      if (g.kind !== 'resize') return null
      return { block: ghosts[0] ?? g.grabbed, strong: g.edge }
    }
    const over = edgeHover ? blocks.find((b) => b.id === edgeHover!.id) : undefined
    const zone = edgeHover?.zone
    return over && edgeHover ? { block: over, strong: zone === 'start' || zone === 'end' ? zone : null } : null
  })
  /** The audio clips whose fade handles are drawn (#1237): the hovered one and the selected ones, and the handle in use. */
  const fadeHandlesNow = $derived.by(() => {
    const g = gesture
    if (g && g.kind !== 'fade') return null
    const ids: ReadonlySet<string> = new Set([...blocks.filter((b) => b.audio && selectedIds.has(b.id)).map((b) => b.id), ...(edgeHover ? [edgeHover.id] : [])])
    if (g?.kind === 'fade') return { ids: new Set([g.grabbed.id]), strong: { id: g.grabbed.id, side: g.side } }
    const zone = edgeHover?.zone
    const strong =
      edgeHover && (zone === 'fadeIn' || zone === 'fadeOut') ? { id: edgeHover.id, side: zone === 'fadeIn' ? ('in' as const) : ('out' as const) } : null
    return ids.size > 0 ? { ids, strong } : null
  })

  const body = (ctx: CanvasRenderingContext2D, frame: BodyFrame) => {
    const drawn = drawArrangement(ctx, frame, {
      layout,
      scrollY: y0,
      blocks,
      hidden,
      selected: selectedIds,
      ghosts,
      loop: loopNow,
      loopOn,
      timeSel: timeNow,
      fallbackName: t('arrangement.clipDefault'),
      silent,
      markers: shownMarkers,
      keyChanges,
      sigChanges,
      handles: handlesNow,
      fadeHandles: fadeHandlesNow,
      peaksOf: (media) => peaks.of(media).peaks,
    })
    const lanes: LaneScene[] = []
    for (const row of rowsBetween(layout, y0, y0 + frame.height)) {
      const ref = row.kind === 'lane' && row.lane ? laneRefs.get(row.lane) : undefined
      if (!ref || !row.lane) continue
      const preview = pointPreview?.lane === row.lane ? pointPreview : null
      const points = preview ? preview.points : pointsOf(ref.info.lane)
      const pointed = hover?.lane === row.lane ? pointAtTick(points, hover.tick) : null
      lanes.push({
        ...geoOf(row),
        axis: ref.info.axis,
        target: ref.info.lane.target,
        points,
        selected: preview ? preview.selected : autoPick?.lane === row.lane ? autoPick.ticks : NO_TICKS,
        color: ref.color,
        readout: preview ? preview.grabbed : pointed,
      })
    }
    const g = gesture
    const box =
      (g?.kind === 'box' || g?.kind === 'clipbox') && g.moved
        ? { x0: Math.min(g.startX, g.x), y0: Math.min(g.startY, g.y), x1: Math.max(g.startX, g.x), y1: Math.max(g.startY, g.y) }
        : null
    const stats = drawAutomation(ctx, frame, { lanes, box })
    // For the e2e measure: how many points the last frame looked at, and whether it drew them as columns.
    if (stage) {
      // The audio placements drawn with their waveform (AU-6).
      stage.dataset.waveforms = String(drawn.waveforms)
      // The marks where a looped audio placement plays its loop again (#996).
      stage.dataset.loopMarks = String(drawn.loopMarks)
      // The audio placements drawn with their fades, and with their fade handles (#1237).
      stage.dataset.fades = String(drawn.fades)
      stage.dataset.fadeHandles = String(drawn.fadeHandles)
      stage.dataset.lanePoints = String(stats.visible)
      stage.dataset.laneDense = String(stats.dense)
    }
  }

  // The grid draws in its own frame and cannot see this state: tell it when something it draws changed.
  $effect(() => {
    void [
      blocks,
      waveforms,
      silent,
      selectedIds,
      ghosts,
      hidden,
      loopNow,
      loopOn,
      timeNow,
      y0,
      layout,
      laneRefs,
      autoPick,
      hover,
      pointPreview,
      gesture,
      handlesNow,
      fadeHandlesNow,
      shownMarkers,
    ]
    grid?.invalidate()
  })

  // --- gestures ------------------------------------------------------------------------------------

  const local = (event: { clientX: number; clientY: number }) => {
    const box = stage!.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }
  /** The step of this event: Ctrl (Cmd on a Mac) puts the snap aside while it is held. */
  const stepOf = (event: Pick<MouseEvent, 'ctrlKey' | 'metaKey'>): Snap => (fineKey(event) ? null : snapper)
  /** The snap step at `tick`: the setting's step in the signature in force there (#990). */
  const stepAt = (tick: number) => snapStep(snap, signatureAt(meter, tick), shown.pxPerTick)
  /** A tick snapped by the setting under the meter (#990); `null` step: no snap. */
  const snapAt = (tick: number, by: Snap) => snapBy(tick, by)

  /**
   * Runs several commands as one history entry, all or nothing (#867): the first one the core refuses (its own message
   * shows) stops the batch and takes back what was applied, so a multi-clip action never changes only part of the selection.
   */
  function inGroup(commands: Command[]) {
    return runAll((command, options) => dispatcher.run(command, options), commands)
  }

  const cancel = () => {
    gesture = null
    pointer = null
  }

  /** The blocks of the project that the id names, as they are now. */
  const current = (id: string) => blocks.find((b) => b.id === id)
  /** Whether the project still holds the block as the gesture grabbed it. */
  const unchanged = (b: Block) => {
    const now = current(b.id)
    return !!now && now.start === b.start && now.end === b.end && now.offset === b.offset
  }

  function select(trackId: string) {
    // Picking a track ends the devices panel's master view, even when it is already the selected one (#806).
    ui.masterSelection = null
    if (project.selected?.id !== trackId) run(selectTrack(trackId))
  }

  /** The piano roll follows the MIDI clip a gesture picks (#470); an audio clip has no editor there (AU-6). */
  function followClip(block: Block) {
    // The palette's audio clip commands follow it too, a clip that was selected already included (#1008).
    ui.pickedAudioClip = block.clip
    if (!block.audio) ui.editClip(block.clip, block.id)
  }

  /** Opens a clip below: a MIDI clip in the piano roll, an audio clip in its track's Clips panel (its gain, its file). */
  function openBlock(block: Block) {
    followClip(block)
    select(block.track)
    if (block.audio) ui.showAudioClip(block.clip)
    else ui.showPanel('piano-roll')
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 || gesture || !stage) return
    const { x, y } = local(event)
    stage.setPointerCapture(event.pointerId)
    if (y < RULER_HEIGHT) {
      const tick = snapAt(xToTick(x, shown), stepOf(event))
      gesture = { kind: 'ruler', from: tick, to: tick, moved: false, startX: x, select: event.shiftKey }
      return
    }
    // A press on the clips or the lanes takes the keyboard focus off a clip cell (the ruler keeps it): the selection it makes
    // is then what Ctrl+D copies (#528).
    if ((document.activeElement as HTMLElement | null)?.dataset?.block !== undefined) focusGrid()
    const where = rowAt(layout, y, y0)
    if (where && where.kind === 'lane') return laneDown(event, where, x, y)
    if (where?.kind === 'add') {
      if (where.trackId !== MASTER) select(where.trackId)
      return
    }
    autoPick = null
    const hit = hitBlock(blocks, layout, x, y, shown, y0)
    if (!hit) {
      if (where && where.trackId !== MASTER) select(where.trackId)
      if (!event.shiftKey) picked = new Set()
      const entry = where?.kind === 'track' ? entries[where.track] : undefined
      if (mode === 'draw') {
        // The free ground of a MIDI track: a drag draws a clip (#615); elsewhere (an audio track, the master) nothing is drawn.
        if (entry && isMidi(entry.track) && where) {
          const tick = xToTick(x, shown)
          gesture = { kind: 'draw', trackId: entry.id, row: where.track, pressTick: tick, to: tick, free: fineKey(event), moved: false, startX: x }
        }
      } else gesture = { kind: 'clipbox', startX: x, startY: y, x, y, moved: false, add: event.shiftKey }
      return
    }
    const { block, zone } = hit
    select(block.track)
    const copy = event.altKey && zone === 'body'
    if (event.shiftKey && !copy) {
      const on = !picked.has(block.id)
      picked = new Set(on ? [...picked, block.id] : [...picked].filter((id) => id !== block.id))
      // A shift-click on a selected clip takes it out of the selection and starts nothing.
      if (!on) return
    } else if (!picked.has(block.id)) picked = new Set([block.id])
    // The piano roll follows the clip selected here (#470); a double click still brings the panel up.
    followClip(block)
    if (zone === 'body') {
      const ids = blocks.filter((b) => picked.has(b.id)).map((b) => b.id)
      gesture = {
        kind: copy ? 'copy' : 'move',
        grabbed: block,
        ids,
        snapshot: blocks.filter((b) => picked.has(b.id)),
        grabTick: xToTick(x, shown),
        delta: 0,
        rows: 0,
        moved: false,
        linked: copy && event.shiftKey,
        startX: x,
        startY: y,
      }
    } else if (zone === 'fadeIn' || zone === 'fadeOut') {
      gesture = { kind: 'fade', grabbed: block, side: zone === 'fadeIn' ? 'in' : 'out', to: null, moved: false, startX: x }
    } else {
      gesture = { kind: 'resize', grabbed: block, edge: zone, to: null, moved: false, startX: x }
    }
  }

  function onPointerMove(event: PointerEvent) {
    const { x, y } = local(event)
    const g = gesture
    if (!g) {
      const where = y >= RULER_HEIGHT ? rowAt(layout, y, y0) : null
      if (where?.kind === 'lane' && where.lane) {
        const ref = laneRefs.get(where.lane)
        const found = ref ? hitPoint(pointsOf(ref.info.lane), ref.info.axis, x, y, shown, geoOf(where)) : null
        const next = found ? { lane: where.lane, tick: found.tick } : null
        if (next?.lane !== hover?.lane || next?.tick !== hover?.tick) hover = next
        cursor = found ? 'move' : 'add'
        return
      }
      if (hover) hover = null
      const hit = y >= RULER_HEIGHT ? hitBlock(blocks, layout, x, y, shown, y0) : null
      const free = !hit && mode === 'draw' && where?.kind === 'track' && entries[where.track] && isMidi(entries[where.track]!.track)
      cursor = hit ? (hit.zone === 'body' ? 'move' : 'resize') : free ? 'add' : 'default'
      const next = hit ? { id: hit.block.id, zone: hit.zone === 'body' ? null : hit.zone } : null
      if (next?.id !== edgeHover?.id || next?.zone !== edgeHover?.zone) edgeHover = next
      return
    }
    if (g.kind === 'ruler') {
      const to = snapAt(xToTick(x, shown), stepOf(event))
      gesture = { ...g, to, moved: g.moved || Math.abs(x - g.startX) >= DRAG_SLOP_PX }
      return
    }
    if (g.kind === 'draw') {
      pointer = { x, y, free: fineKey(event) }
      gesture = { ...g, to: xToTick(x, shown), free: fineKey(event), moved: g.moved || Math.abs(x - g.startX) >= DRAG_SLOP_PX }
      return
    }
    if (g.kind === 'clipbox') {
      gesture = { ...g, x, y, moved: g.moved || Math.abs(x - g.startX) >= DRAG_SLOP_PX || Math.abs(y - g.startY) >= DRAG_SLOP_PX }
      return
    }
    if (g.kind === 'box') {
      gesture = { ...g, x, y, moved: g.moved || Math.abs(x - g.startX) >= DRAG_SLOP_PX || Math.abs(y - g.startY) >= DRAG_SLOP_PX }
      return
    }
    if (g.kind === 'point') {
      const ref = laneRefs.get(g.lane)
      const row = layout.rows.find((r) => r.kind === 'lane' && r.lane === g.lane)
      // The lane read again at each move: a change of it under the drag (undo, an agent) ends the drag.
      if (!ref || !row || !sameLane(pointsOf(ref.info.lane), g.all)) return cancel()
      const dragged = g.moved || Math.abs(x - g.startX) >= DRAG_SLOP_PX || Math.abs(y - g.startY) >= DRAG_SLOP_PX
      if (!dragged) return
      const vertical = g.vertical || Math.abs(y - g.startY) >= DRAG_SLOP_PX
      const delta = dragDelta(g.snapshot, g.grabbed, xToTick(x, shown), g.grabTick, posOfY(y, geoOf(row)), g.grabPos, stepOf(event), vertical ? 1 : 0)
      gesture = { ...g, moved: true, vertical, delta }
      return
    }
    // The blocks are read again at each move: a change of the arrangement under the drag (undo, an agent) ends it.
    pointer = { x, y, free: fineKey(event) }
    if (g.kind === 'fade') {
      if (!unchanged(g.grabbed)) return cancel()
      if (!g.moved && Math.abs(x - g.startX) < DRAG_SLOP_PX) return
      gesture = { ...g, moved: true, to: fadeTo(g.grabbed, g.side, xToTick(x, shown), stepOf(event)) }
      return
    }
    if (!unchanged(g.grabbed) || (g.kind !== 'resize' && !g.snapshot.every(unchanged))) return cancel()
    const dragged = g.moved || Math.abs(x - g.startX) >= DRAG_SLOP_PX || (g.kind !== 'resize' && Math.abs(y - g.startY) >= DRAG_SLOP_PX)
    if (!dragged) return
    if (g.kind === 'resize') {
      gesture = { ...g, moved: true, to: resizeTo(g.grabbed, g.edge, xToTick(x, shown), stepOf(event)) }
    } else {
      const chosen = blocks.filter((b) => g.ids.includes(b.id))
      // A move follows the pointer from track to track (the master and the free ground below keep the last track).
      const under = g.kind === 'move' ? rowAt(layout, y, y0) : null
      const rows = g.kind === 'move' ? clampRows(chosen, under ? under.track - g.grabbed.row : g.rows, entries.length) : 0
      gesture = { ...g, moved: true, rows, delta: moveDelta(chosen, g.grabbed, xToTick(x, shown), g.grabTick, stepOf(event)) }
    }
  }

  function onPointerUp(event: PointerEvent) {
    finish(true, event)
  }

  /** Ends the gesture: its one command is sent when `commit` and the arrangement is still what the gesture started on. */
  function finish(commit: boolean, event?: Pick<MouseEvent, 'ctrlKey' | 'metaKey'>) {
    const g = gesture
    gesture = null
    pointer = null
    edgeHover = null
    if (!g || !commit) return
    if (g.kind === 'ruler') {
      if (g.select) {
        if (g.moved && g.from !== g.to) timeSel = { start: Math.min(g.from, g.to), end: Math.max(g.from, g.to) }
        else timeSel = null
        return
      }
      if (!g.moved || g.from === g.to) return run(seek(g.to))
      // A region needs the loop on to be heard: setting it and turning the loop on is one step to undo.
      const start = Math.min(g.from, g.to)
      const end = Math.max(g.from, g.to)
      run(setLoopRegion(start, end, true))
      return
    }
    if (g.kind === 'draw') return finishDraw(g)
    if (g.kind === 'clipbox') return finishClipBox(g)
    if (g.kind === 'box') return finishBox(g, event ? stepOf(event) : snapper)
    if (g.kind === 'point') return finishPoint(g)
    if (g.kind === 'fade') return finishFade(g)
    if (!g.moved || !unchanged(g.grabbed)) return
    if (g.kind !== 'resize' && !g.snapshot.every(unchanged)) return
    if (g.kind === 'resize') {
      if (g.to !== null) run(resizePlacement(g.grabbed.id, g.edge, g.to))
      return
    }
    const ids = blocks.filter((b) => g.ids.includes(b.id)).map((b) => b.id)
    if (ids.length !== g.ids.length || (g.delta === 0 && g.rows === 0)) return
    if (g.kind === 'move' && g.rows !== 0) {
      sendToTracks(
        blocks.filter((b) => g.ids.includes(b.id)),
        g.rows,
        g.delta,
        g.grabbed.id,
      )
    } else if (g.kind === 'move') {
      run(movePlacements(ids, g.delta))
      const moved = blocks.find((b) => b.id === g.grabbed.id)
      if (moved) announce(t('arrangement.saidMoved', { n: ids.length, bar: barsOf(moved).from }))
    } else copyAndSelect(ids, g.linked, g.delta)
  }

  /**
   * The end of a fade handle's drag (#1237): one `arrangement.set_fades` of the dragged fade (the command pushes the other one
   * as the preview did), so one undo; nothing when the fades did not change or the clip changed under the drag.
   */
  function finishFade(g: Extract<Gesture, { kind: 'fade' }>) {
    if (!g.moved || !g.to || !unchanged(g.grabbed)) return
    const before = fadesOf(g.grabbed)
    if (g.to.fadeIn === before.fadeIn && g.to.fadeOut === before.fadeOut) return
    if (run(g.side === 'in' ? setFades(g.grabbed.id, g.to.fadeIn) : setFades(g.grabbed.id, undefined, g.to.fadeOut))) announceFades(g.grabbed.id)
  }

  /** The end of a Draw drag (#615): one `clip.create` of the previewed span, so one undo; the new clip becomes the selection. */
  function finishDraw(g: Extract<Gesture, { kind: 'draw' }>) {
    if (!g.moved) return
    const span = drawnSpan(blocks, g.row, g.pressTick, g.to, g.free ? null : snapper)
    if (!span || !entries[g.row] || entries[g.row]!.id !== g.trackId) return
    const before = new Set(blocks.map((b) => b.id))
    select(g.trackId)
    run(createClipAt(g.trackId, span.start, span.length))
    const made = blocks.find((b) => !before.has(b.id) && b.row === g.row)
    if (!made) return
    picked = new Set([made.id])
    followClip(made)
    announce(t('arrangement.saidDrawn', { bar: barsOf(made).from }))
  }

  /** The end of a box in Select mode (#615): the clips it touches become the selection (Shift adds them to it). */
  function finishClipBox(g: Extract<Gesture, { kind: 'clipbox' }>) {
    if (!g.moved) return
    const found = blocksInBox(blocks, layout, shown, y0, { x0: g.startX, y0: g.startY, x1: g.x, y1: g.y })
    picked = new Set([...(g.add ? picked : []), ...found.map((b) => b.id)])
    if (found.length === 1) followClip(found[0]!)
  }

  /** The tracks a clip may move to, in track order: a MIDI clip only goes to a MIDI track. */
  const trackList = $derived(entries.map((e) => ({ id: e.id, midi: isMidi(e.track) })))

  /**
   * Moves clips `rows` tracks (negative is up) and `delta` ticks, in one `arrangement.move_to_track`; refused out loud at the first
   * or last track and for a target that is not a MIDI track. The moved clips become the selection (they get new identifiers in
   * their new track). Returns where each landed, by the identifier it had, or `null` when nothing moved.
   */
  function sendToTracks(
    chosen: readonly Block[],
    rows: number,
    delta: number,
    follow?: string,
    ifOccupied: 'replace' | 'skip' = 'replace',
  ): Record<string, Block> | null {
    const asked = trackTargets(chosen, rows, trackList)
    // From the keyboard and the menu a move never replaces a clip (#805): it goes on to the next free track, or says why not.
    let landing = rows
    if (ifOccupied === 'skip' && !('refused' in asked && asked.refused === 'edge')) {
      const free = freeRows(chosen, rows, delta, trackList, blocks)
      // Nowhere free: the first refusal (a track of the other kind says so) stands, else the move says there is no free track.
      if (free === null && !('refused' in asked)) {
        announce(t('arrangement.saidNoFreeTrack'))
        return null
      }
      if (free !== null) landing = free
    }
    const targets = landing === rows ? asked : trackTargets(chosen, landing, trackList)
    if ('refused' in targets) {
      if (targets.refused === 'edge') announce(t('arrangement.saidNoTrack'))
      else {
        const entry = entries.find((e) => e.id === targets.track)
        const track = entry ? trackLabel(entry, t) : ''
        // A MIDI clip only goes to a MIDI track, an audio clip to an audio track (AU-6).
        announce(entry && isMidi(entry.track) ? t('audio.saidNotAudioTrack', { track }) : t('arrangement.saidNotMidiTrack', { track }))
      }
      return null
    }
    const before = new Set(blocks.map((b) => b.id))
    // A refusal here is not about a taken place (the page checked): the dispatcher shows its own reason.
    if (!run(moveToTrack(targets.moves, delta, ifOccupied))) return null
    const landed: Record<string, Block> = {}
    for (const b of chosen) {
      const now = blocks.find(
        (n) => !before.has(n.id) && n.row === b.row + landing && n.start === b.start + delta && n.end === b.end + delta && n.offset === b.offset,
      )
      if (now) landed[b.id] = now
    }
    const all = Object.values(landed)
    if (all.length === 0) return null
    picked = new Set(all.map((b) => b.id))
    const lead = (follow ? landed[follow] : undefined) ?? all[0]!
    const entry = entries[lead.row]
    select(lead.track)
    followClip(lead)
    const track = entry ? trackLabel(entry, t) : ''
    const from = chosen.find((b) => b.id === follow) ?? chosen[0]
    const busy = from ? entries[from.row + rows] : undefined
    if (landing !== rows && busy) announce(t('arrangement.saidSkippedTrack', { busy: trackLabel(busy, t), track, bar: barsOf(lead).from }))
    else announce(t('arrangement.saidMovedTrack', { n: all.length, track, bar: barsOf(lead).from }))
    return landed
  }

  /** Copies, then selects the copies (the placements that were not there before). */
  function copyAndSelect(ids: string[], linked: boolean, by?: number, ifOccupied: 'replace' | 'refuse' = 'replace'): boolean {
    const before = new Set(blocks.map((b) => b.id))
    run(duplicatePlacements(ids, linked, by, ifOccupied))
    const fresh = blocks.filter((b) => !before.has(b.id)).map((b) => b.id)
    if (fresh.length > 0) picked = new Set(fresh)
    if (fresh.length > 0) announce(t('arrangement.saidCopied', { n: fresh.length }))
    return fresh.length > 0
  }

  // --- the lanes' gestures ---------------------------------------------------------------------------

  /** Whether the lane holds the points a gesture started on. */
  function sameLane(now: readonly LanePoint[], then: readonly LanePoint[]): boolean {
    if (now === then) return true
    return now.length === then.length && now.every((p, i) => p.tick === then[i]!.tick && p.value === then[i]!.value && p.shape === then[i]!.shape)
  }

  /** A press in a lane's row: on a point it selects it and starts to move it, elsewhere it adds a point (a click of the Draw tool) or draws a box (a drag). */
  function laneDown(event: PointerEvent, row: Row, x: number, y: number) {
    const ref = row.lane ? laneRefs.get(row.lane) : undefined
    if (!ref || !row.lane) return
    if (row.trackId !== MASTER) select(row.trackId)
    picked = new Set()
    const points = pointsOf(ref.info.lane)
    const geo = geoOf(row)
    const hit = hitPoint(points, ref.info.axis, x, y, shown, geo)
    const same = autoPick?.lane === row.lane
    if (!hit) {
      if (!event.shiftKey) autoPick = null
      gesture = { kind: 'box', lane: row.lane, trackId: row.trackId, startX: x, startY: y, x, y, moved: false, add: event.shiftKey }
      return
    }
    let ticks: ReadonlySet<number> = same ? autoPick!.ticks : NO_TICKS
    if (event.shiftKey) {
      const on = !ticks.has(hit.tick)
      ticks = new Set(on ? [...ticks, hit.tick] : [...ticks].filter((t) => t !== hit.tick))
      autoPick = ticks.size > 0 ? { lane: row.lane, ticks } : null
      // A shift-click on a selected point takes it out of the selection and starts nothing.
      if (!on) return
    } else if (!ticks.has(hit.tick)) {
      ticks = new Set([hit.tick])
      autoPick = { lane: row.lane, ticks }
    }
    const snapshot = [...ticks].map((t) => pointAtTick(points, t)).filter((p): p is LanePoint => p !== null)
    snapshot.sort((a, b) => a.tick - b.tick)
    gesture = {
      kind: 'point',
      lane: row.lane,
      trackId: row.trackId,
      grabbed: hit,
      snapshot,
      all: points,
      grabTick: xToTick(x, shown),
      grabPos: posOfY(y, geo),
      delta: { ticks: 0, position: 0 },
      vertical: false,
      moved: false,
      startX: x,
      startY: y,
    }
  }

  /** The end of a press on an empty part: a click of the Draw tool adds a point (the Select tool's selects only, #769), a drag selects the points in its box. */
  function finishBox(g: Extract<Gesture, { kind: 'box' }>, tickStep: Snap) {
    const ref = laneRefs.get(g.lane)
    const row = layout.rows.find((r) => r.kind === 'lane' && r.lane === g.lane)
    if (!ref || !row) return
    const points = pointsOf(ref.info.lane)
    const geo = geoOf(row)
    if (g.moved) {
      const inside = pointsInBox(points, ref.info.axis, g.startX, g.startY, g.x, g.y, shown, geo)
      const before = g.add && autoPick?.lane === g.lane ? autoPick.ticks : NO_TICKS
      const ticks = new Set([...before, ...inside])
      autoPick = ticks.size > 0 ? { lane: g.lane, ticks } : null
      return
    }
    // With the Select tool a click only selects (it cleared the selection on the press) and gives the timeline the keyboard: it adds
    // no point, so that a click meant to focus the timeline leaves the lane as it was (#769). The Draw tool and a double click add.
    if (mode !== 'draw') return
    const fresh = newPoint(ref.info.axis, shown, geo, g.startX, g.startY, tickStep)
    // A tick that already holds a point (the grab zone is smaller than a snap step): that point is the one pointed at.
    if (pointAtTick(points, fresh.tick)) {
      autoPick = { lane: g.lane, ticks: new Set([fresh.tick]) }
      return
    }
    // The new point takes the curve of the segment it lands in (`shapeAt`), as one added at the keyboard does.
    if (run(addPoints(g.lane, [asPoint({ ...fresh, shape: shapeAt(points, fresh.tick, ref.info.axis.steps) })])))
      announce(t('automation.saidAdded', { value: ref.info.axis.format(fresh.value), at: atText(fresh.tick) }))
    autoPick = { lane: g.lane, ticks: new Set([fresh.tick]) }
  }

  /** The end of the drag of points: one update when only values moved, else the old points out and the new ones in, as one history group. */
  function finishPoint(g: Extract<Gesture, { kind: 'point' }>) {
    const ref = laneRefs.get(g.lane)
    if (!g.moved || !ref || !sameLane(pointsOf(ref.info.lane), g.all)) return
    const next = moveSelection(g.snapshot, g.delta, ref.info.axis)
    const plan = planMove(g.all, g.snapshot, next)
    if (!plan) return
    if (plan.kind === 'update') run(updatePoints(g.lane, plan.points))
    else inGroup([removePoints(g.lane, plan.remove), addPoints(g.lane, plan.add)])
    autoPick = { lane: g.lane, ticks: new Set(next.map((p) => p.tick)) }
  }

  /** The curves a lane offers: a choice or whole-number parameter only holds (#984), so only the step. */
  const shapesOf = (lane: string | undefined): readonly Shape[] => (lane !== undefined && laneRefs.get(lane)?.info.axis.steps ? ['step'] : SHAPES)

  /** Sets the curve of the selected points. */
  function setCurve(shape: Shape) {
    const sel = autoSel
    if (!sel) return
    const changed = sel.points.filter((p) => p.shape !== shape).map((p) => asPoint({ ...p, shape }))
    if (changed.length > 0) run(updatePoints(sel.lane, changed))
  }

  /** Deletes the selected points. */
  function removePicked() {
    const sel = autoSel
    if (!sel) return
    run(
      removePoints(
        sel.lane,
        sel.points.map((p) => p.tick),
      ),
    )
    autoPick = null
  }

  function onContextMenu(event: MouseEvent) {
    // The field that types a point's value keeps the browser's menu.
    if (keepsBrowserMenu(event.target) || event.defaultPrevented) return
    const { x, y } = local(event)
    if (y < RULER_HEIGHT) return rulerContext(event, x)
    const row = rowAt(layout, y, y0)
    const ref = row?.kind === 'lane' && row.lane ? laneRefs.get(row.lane) : undefined
    if (row && !(ref && row.lane)) return clipContext(event, row, x, y)
    if (!row || !ref || !row.lane) return
    event.preventDefault()
    const hit = hitPoint(pointsOf(ref.info.lane), ref.info.axis, x, y, shown, geoOf(row))
    // Off a point nothing opens (and the browser's menu stays shut).
    if (!hit) return ui.openMenu(event, [])
    if (!(autoPick?.lane === row.lane && autoPick.ticks.has(hit.tick))) autoPick = { lane: row.lane, ticks: new Set([hit.tick]) }
    // The focus goes back to the grid when the menu closes, so that Delete and the shortcuts keep working.
    focusGrid()
    ui.openMenu(
      event,
      [
        ...shapesOf(row.lane).map((shape) => ({
          id: `point-${shape}`,
          label: t(SHAPE_NAMES[shape].menu),
          testid: `point-menu-${shape}`,
          run: () => setCurve(shape),
        })),
        { id: 'point-delete', label: t('automation.menuDelete'), testid: 'point-menu-delete', separator: true, run: removePicked },
      ],
      t('automation.menu'),
    )
  }

  /**
   * The right click on a clip (#524): the clip joins the selection when it is not part of it, and its actions open. On the
   * free part of a track's row: creating a clip there (MIDI track) and pasting the copied clips (any track, #1094). On the ruler, `rulerContext`.
   */
  function clipContext(event: MouseEvent, where: Row, x: number, y: number) {
    autoPick = null
    const cell = (event.target as Element | null)?.closest?.<HTMLElement>('[data-block]')
    const block = cell?.dataset.block ? current(cell.dataset.block) : hitBlock(blocks, layout, x, y, shown, y0)?.block
    const items: MenuItem[] = []
    if (block) {
      if (!picked.has(block.id)) picked = new Set([block.id])
      select(block.track)
      followClip(block)
      const mod = (key: string[]) => chordText(['Mod', ...key])
      items.push(
        {
          id: 'open',
          label: block.audio ? t('audio.openInClips') : t('arrangement.openInRoll'),
          shortcut: chordText(['Enter']),
          run: () => openBlock(block),
        },
        { id: 'copy', label: t('arrangement.copy'), shortcut: mod(['C']), separator: true, run: () => copyToBoard() },
        { id: 'cut', label: t('arrangement.cut'), shortcut: mod(['X']), run: () => cutToBoard() },
        { id: 'duplicate', label: t('arrangement.duplicate'), shortcut: mod(['D']), run: () => duplicate(false) },
        { id: 'duplicate-linked', label: t('arrangement.duplicateLinked'), shortcut: mod(['Shift', 'D']), run: () => duplicate(true) },
        { id: 'repeat', label: t('arrangement.repeatUntil'), shortcut: mod(['Shift', 'R']), disabled: picked.size !== 1, run: openRepeat },
        { id: 'lengthen', label: t('arrangement.lengthenUntil'), shortcut: mod(['Shift', 'L']), disabled: picked.size === 0, run: openLengthen },
        { id: 'split', label: t('arrangement.split'), shortcut: mod(['E']), disabled: cuts.length === 0, run: () => splitSelected() },
        ...(block.audio ? [{ id: 'fades', label: t('arrangement.fades'), run: () => openFades(block) }] : []),
        {
          id: 'move-up',
          label: t('arrangement.moveUp'),
          shortcut: chordText(['Alt', '↑']),
          separator: true,
          disabled: !('moves' in trackTargets(selection, -1, trackList)),
          run: () => sendToTracks(selection, -1, 0, block.id, 'skip'),
        },
        {
          id: 'move-down',
          label: t('arrangement.moveDown'),
          shortcut: chordText(['Alt', '↓']),
          disabled: !('moves' in trackTargets(selection, 1, trackList)),
          run: () => sendToTracks(selection, 1, 0, block.id, 'skip'),
        },
        { id: 'delete', label: t('arrangement.delete'), shortcut: chordText(['Delete']), separator: true, run: removeSelected },
      )
    } else {
      const entry = where.kind === 'track' ? entries[where.track] : undefined
      const start = barFloorOf(meter, snapAt(xToTick(x, shown), stepOf(event)))
      const length = barCeilOf(meter, start + 1) - start
      if (entry && isMidi(entry.track) && isFree(blocks, where.track, start, start + length)) {
        items.push({
          id: 'create',
          label: t('pianoRoll.createClip'),
          run: () => {
            select(entry.id)
            run(createClipAt(entry.id, start, length))
          },
        })
      }
      // The copied clips can be pasted on any free part of a track: the highest goes on this row, at this bar (#1094).
      const projectId = project.view?.project.id
      if (entry && projectId && heldBoard(projectId)) {
        const spot = { row: where.track, tick: start }
        items.push(
          { id: 'paste', label: t('arrangement.pasteHere'), shortcut: chordText(['Mod', 'V']), run: () => pasteFromBoard(false, spot) },
          { id: 'paste-linked', label: t('arrangement.pasteLinkedHere'), shortcut: chordText(['Mod', 'Shift', 'V']), run: () => pasteFromBoard(true, spot) },
        )
      }
    }
    ui.openMenu(event, items, t('arrangement.menu'))
  }

  /**
   * Opens the field to type the value of the point under a double click; on an empty part, the field of a new point there (the tick
   * snapped as a click of the Draw tool, the value under the pointer): Enter adds it, Escape leaves the lane as it was (#769).
   */
  function editPoint(row: Row, x: number, y: number, tickStep: Snap): boolean {
    const ref = row.lane ? laneRefs.get(row.lane) : undefined
    if (!ref || !row.lane) return false
    const geo = geoOf(row)
    let hit = hitPoint(pointsOf(ref.info.lane), ref.info.axis, x, y, shown, geo)
    if (!hit) {
      const fresh = newPoint(ref.info.axis, shown, geo, x, y, tickStep)
      hit = pointAtTick(pointsOf(ref.info.lane), fresh.tick)
      if (!hit) {
        limitNote = null
        autoPick = null
        editing = {
          lane: row.lane,
          tick: fresh.tick,
          x: tickToX(fresh.tick, shown),
          y: yOfPos(ref.info.axis.pos(fresh.value), geo),
          fresh: true,
          initial: ref.info.axis.format(fresh.value),
        }
        return true
      }
    }
    limitNote = null
    // A point of the selection: the field takes the whole selection (#1075); any other point is the selection.
    const group = autoPick?.lane === row.lane && autoPick.ticks.has(hit.tick) && autoPick.ticks.size > 1 ? [...autoPick.ticks].sort((a, b) => a - b) : undefined
    if (!group) autoPick = { lane: row.lane, ticks: new Set([hit.tick]) }
    editing = {
      lane: row.lane,
      tick: hit.tick,
      x: tickToX(hit.tick, shown),
      y: yOfPos(ref.info.axis.pos(hit.value), geoOf(row)),
      ...(group ? { ticks: group } : {}),
    }
    return true
  }

  /**
   * What the field of a typed value does with its text: one `automation.points.update` for the point, or for every selected point
   * (one history entry, #1075), or nothing when the value is the same. On a parameter that never goes negative (a hertz, a percent), a
   * text that starts with a sign and has no unit is a shift of each point's value (`shiftAmount`: "+1.5", "-3"); on one that can
   * (`axis.signed`: a volume, a pan) and for any other text, it is a value for each point (#1088; the arrow keys shift). A fresh field adds its point
   * (`automation.points.add`), or updates the point found on its tick meanwhile: one history entry; it has no value to shift, so
   * its text is always a value.
   */
  function commitValue(text: string): boolean {
    const e = editing
    const ref = e ? laneRefs.get(e.lane) : undefined
    if (!e || !ref) return true
    const axis = ref.info.axis
    const all = pointsOf(ref.info.lane)
    const group = (e.ticks ?? [e.tick]).map((tk) => pointAtTick(all, tk)).filter((p): p is LanePoint => p !== null)
    if (group.length === 0 && !e.fresh) return true
    const amount = e.fresh || axis.signed ? undefined : shiftAmount(text)
    // A fresh field applied as it opened keeps the lane's exact value (the text is rounded for display).
    const parsed: AxisEntry | null =
      amount !== undefined ? null : e.fresh && text === e.initial && e.exact !== undefined ? { value: e.exact } : axis.parse(text)
    if (amount === undefined && parsed === null) return false
    const at = atText(e.tick)
    let limit: number | undefined
    if (group.length === 0) {
      const value = axis.clamp(parsed!.value)
      limit = parsed!.limit
      // The curve of the segment it lands in: a point inside a held step keeps the hold after it.
      if (run(addPoints(e.lane, [{ tick: e.tick, value, shape: shapeAt(all, e.tick, axis.steps) }]))) {
        announce(t('automation.saidAdded', { value: axis.format(value), at }))
        editedTick = e.tick
      }
      autoPick = { lane: e.lane, ticks: new Set([e.tick]) }
    } else {
      const results = group.map((p) => ({ p, r: parsed ?? axis.shift(p.value, amount!) }))
      const changed: Point[] = []
      for (const { p, r } of results) {
        const value = axis.clamp(r.value)
        if (value !== p.value) changed.push(asPoint({ ...p, value }))
        limit ??= r.limit
      }
      if (changed.length > 0 && run(updatePoints(e.lane, changed))) {
        const value = axis.format(axis.clamp(results[0]!.r.value))
        // One point changed among several selected (the others already at the value or the bound): said in the singular (#1138).
        if (group.length === 1) announce(t('automation.saidSet', { value, at }))
        else if (changed.length === 1) announce(t('automation.saidSet', { value: axis.format(changed[0]!.value), at: atText(changed[0]!.tick) }))
        else if (amount !== undefined) announce(t('automation.saidShiftedMany', { n: changed.length, by: text.trim() }))
        else announce(t('automation.saidSetMany', { n: changed.length, value }))
      }
      editedTick = e.tick
    }
    // A text past the range is brought back to the bound, and the editor says so once the field has closed (#421, as #410 for the controls).
    limitNote = null
    if (limit !== undefined) sayLimited(axis.format(axis.clamp(limit)), e.x, e.y)
    return true
  }

  /** What the open field of a point shows and says: its text, its name, and how to write what it takes (#1075). */
  const pointField = $derived.by(() => {
    const e = editing
    const ref = e ? laneRefs.get(e.lane) : undefined
    if (!e || !ref) return null
    const axis = ref.info.axis
    const all = pointsOf(ref.info.lane)
    const group = (e.ticks ?? [e.tick]).map((tk) => pointAtTick(all, tk)).filter((p): p is LanePoint => p !== null)
    // Several points that differ open an empty field: Enter on it changes nothing, the text is a value for all of them (a shift too, on a parameter that never goes negative).
    const shared = group.length > 0 && group.every((p) => p.value === group[0]!.value) ? group[0]!.value : null
    const initial = e.fresh ? (e.initial ?? '') : shared !== null ? axis.format(shared) : ''
    const example = axis.format(group[0]?.value ?? axis.clamp(axis.min))
    return {
      initial,
      hint:
        e.fresh || !(axis.signed || axis.db)
          ? undefined
          : axis.db
            ? t(group.length > 1 ? 'automation.pointsHintDb' : 'automation.pointHintDb', { step: dbText(DB_STEP), big: dbText(DB_BIG_STEP) })
            : t(group.length > 1 ? 'automation.pointsHint' : 'automation.pointHint'),
      label: group.length > 1 ? t('automation.pointsField', { n: group.length }) : t('automation.pointField'),
      howTo:
        axis.signed && !axis.options && !axis.steps && !e.fresh
          ? t(group.length > 1 ? 'automation.pointsInvalidSigned' : 'automation.pointInvalidSigned', { example })
          : refusedValue(axis, t, example, !e.fresh && !axis.signed),
    }
  })

  /** The note an entry limited to the range leaves where the field was, for about two seconds. */
  let limitNote = $state.raw<{ text: string; x: number; y: number } | null>(null)
  let limitTimer: ReturnType<typeof setTimeout> | undefined
  function sayLimited(value: string, x: number, y: number) {
    limitNote = { text: t('controls.limited', { value }), x, y }
    clearTimeout(limitTimer)
    limitTimer = setTimeout(() => (limitNote = null), 2000)
  }
  onDestroy(() => clearTimeout(limitTimer))

  /** Copies the given clips (the selection by default), one bar group right after them. */
  function duplicate(linked: boolean, from: readonly Block[] = selection) {
    const by = copyShift(from)
    if (by === null) return
    // A copy never replaces the clip that follows (#805): it says so and changes nothing.
    if (copyBlocked(from, by, blocks)) return announce(t('arrangement.saidCopyBlocked'))
    const keyboard = (document.activeElement as HTMLElement | null)?.dataset?.block !== undefined
    const copied = copyAndSelect(
      from.map((b) => b.id),
      linked,
      by,
      'refuse',
    )
    // From the keyboard the focus follows the copies, which are the selection: a repeated Ctrl+D copies them again and
    // Shift+arrow starts from them, never from the original left behind (#528).
    const first = [...picked]
      .map((id) => blocks.find((b) => b.id === id))
      .filter((b): b is Block => !!b)
      .sort((x, y) => x.start - y.start)[0]
    if (copied && keyboard && first) void focusItem(first.id)
  }

  // --- copy, cut and paste (#1094, #1157) --------------------------------------------------------------------------
  /**
   * Ctrl+C: the clips (the selection by default) are put aside on the page's board as they are now, placements and clips' content,
   * to be pasted anywhere, whatever becomes of them afterwards. Returns how many were copied.
   */
  function copyToBoard(from: readonly Block[] = selection, said = true): number {
    const view = project.view
    const board = view && from.length > 0 ? boardOf(from, view.project.tracks) : null
    if (!view || !board || board.placements.length === 0) {
      announce(t('arrangement.saidCopyNone'))
      return 0
    }
    setBoard(view.project.id, board)
    const n = board.placements.length
    if (said) announce(n === 1 ? t('arrangement.saidBoardOne') : t('arrangement.saidBoard', { n }))
    return n
  }

  /** Ctrl+X: the clips are copied to the board, then removed from the timeline in one step (one Undo brings them back). */
  function cutToBoard(from: readonly Block[] = selection) {
    const n = copyToBoard(from, false)
    if (n === 0) return
    const active = document.activeElement as HTMLElement | null
    const lost = !active || active === document.body || from.some((b) => b.id === active.dataset?.block)
    if (!run(deletePlacements(from.map((b) => b.id)))) return
    picked = new Set()
    announce(n === 1 ? t('arrangement.saidCutOne') : t('arrangement.saidCut', { n }))
    // The focus was on a clip that went (or nowhere, after the menu): the cursor takes it where the earliest cut clip began, so
    // the keyboard stays in the grid and Ctrl+V pastes there (or wherever the cursor is moved to).
    if (lost) {
      const first = [...from].sort((x, y) => x.row - y.row || x.start - y.start)[0]!
      cursorAt = { row: first.row, tick: first.start }
      void focusCursor()
    }
  }

  /** Whether the free cursor has the keyboard on a track's row: a paste then goes where it stands. */
  const cursorHasKeyboard = () => (document.activeElement as HTMLElement | null)?.dataset?.testid === 'arr-cursor' && cursorPos !== null && cursorPos.row >= 0

  /**
   * Ctrl+V (Ctrl+Shift+V linked): the copied clips at the free cursor when it has the keyboard, else at the playhead on the
   * selected track; `where` says another place (the menu of an empty part). The highest copied track goes there and the others
   * keep the gaps they had when copied. Ctrl+V puts down independent copies of what was copied, even when the sources changed or
   * are gone; Ctrl+Shift+V new placements of the copied clips themselves, on their own tracks, while they exist (#1157).
   * Everything or nothing: a taken place, a track that does not fit, or a linked copy whose clip is gone or changed is said and
   * nothing changes (the rule of #805, the clip in the way is named).
   */
  function pasteFromBoard(linked: boolean, where?: { row: number; tick: number }, takeFocus = false) {
    const view = project.view
    const held = view ? heldBoard(view.project.id) : null
    if (!view || !held) return announce(t('arrangement.saidPasteNone'))
    // Tracks reordered since the copy carry their copies; a copied track that is gone leaves the gaps as they were copied.
    const board = withRowsNow(
      held,
      entries.map((e) => e.id),
    )
    const copied = boardBlocks(board, view.project.tempo[0]?.bpm ?? 120)
    if (copied.length === 0) return announce(t('arrangement.saidPasteNone'))
    const keyboard = (document.activeElement as HTMLElement | null)?.dataset?.block !== undefined
    let at = where
    if (!at) {
      if (cursorHasKeyboard()) at = { row: cursorPos!.row, tick: cursorPos!.tick }
      else {
        const row = entries.findIndex((e) => e.id === project.selected?.id)
        if (row < 0) return announce(t('tracks.saidSelect'))
        at = { row, tick: headTick() }
      }
    }
    const target = entries[at.row]
    if (!target) return announce(t('arrangement.saidNoTrack'))
    // The copied rows start at 0: the highest copied track lands on `at.row`, the others keep their gaps.
    const landing = pasteShift(copied, at.row, trackList)
    if ('refused' in landing) {
      if (landing.refused === 'edge') return announce(t('arrangement.saidNoTrack'))
      const entry = entries.find((e) => e.id === landing.track)
      const track = entry ? trackLabel(entry, t) : ''
      return announce(entry && isMidi(entry.track) ? t('audio.saidNotAudioTrack', { track }) : t('arrangement.saidNotMidiTrack', { track }))
    }
    if (linked) {
      // A linked copy plays the clip itself: it needs the clip (its track gone, the clip went with it), as it can still play the
      // copy, and it stays on the track it was copied from.
      for (const c of board.placements) {
        const clip = view.project.tracks[c.track]?.clips[c.placement.clip]
        const name = board.clips.find((k) => k.id === c.placement.clip)?.clip.name.trim() || t('arrangement.clipDefault')
        if (!clip) return announce(t('arrangement.saidPasteLinkedGone', { clip: name }))
        if (!stillPlays(c.placement, clip)) return announce(t('arrangement.saidPasteLinkedChanged', { clip: name }))
      }
      if (copied.some((b) => entries[b.row + landing.shift]?.id !== b.track)) return announce(t('arrangement.saidPasteLinked'))
    }
    if (!pasteFits(copied, at.tick)) return announce(t('arrangement.saidPasteEnd'))
    const blocker = pasteBlocker(copied, at.tick, landing.shift, blocks)
    if (blocker)
      return announce(t('arrangement.saidPasteBlocked', { clip: blocker.name || t('arrangement.clipDefault'), bar: barNumberOf(meter, blocker.start) }))
    const before = new Set(blocks.map((b) => b.id))
    const top = entries[landing.shift]!.id
    if (!run(pastePlacements(board, at.tick, linked, top, 'refuse'))) return
    const fresh = blocks.filter((b) => !before.has(b.id))
    if (fresh.length === 0) return
    picked = new Set(fresh.map((b) => b.id))
    select(top)
    const said_ = { n: fresh.length, bar: barNumberOf(meter, at.tick) }
    announce(fresh.length === 1 ? t('arrangement.saidPastedOne', said_) : t('arrangement.saidPasted', said_))
    const first = [...fresh].sort((x, y) => x.start - y.start)[0]
    if (first && (keyboard || takeFocus)) void focusItem(first.id)
  }

  /**
   * Ctrl+V (Ctrl+Shift+V linked) with the keyboard on a track's header (#1137): the same paste as from the timeline, at the playhead
   * on the selected track, as the shortcut list says. A field of a header (a name, a volume) keeps its own paste.
   */
  function onHeadsKey(event: KeyboardEvent) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing || event.key.toLowerCase() !== 'v') return
    const target = event.target as HTMLElement
    if (target.closest('input, textarea, select, [contenteditable]')) return
    event.preventDefault()
    // Points selected in a lane: the timeline does nothing for Ctrl+V then, nor does a header.
    if (event.repeat || autoSel) return
    pasteFromBoard(event.shiftKey, undefined, true)
  }

  // --- repeat until (#555) ------------------------------------------------------------------------------------------
  /** The clip being repeated, and the first bar the field accepts (the one after the clip's end). */
  // --- fades (#1237) ------------------------------------------------------------------------------------------------
  /** A number of beats of the signature `sig` for `ticks`, as the labels write it ("1 beat", "0.5 beats", "0.001 beats"). */
  function beatsText(ticks: number, sig: ReturnType<typeof signatureAt>): string {
    // Three decimals, and never 0 for a fade that exists (one tick is 0.001 of a beat).
    const exact = Math.max(0, ticks) / beatTicks(sig)
    const beats = exact > 0 ? Math.max(0.001, Number(exact.toFixed(3))) : 0
    return t(beats === 1 ? 'gesture.beat' : 'gesture.beats', { n: beats })
  }
  /** What a clip's name says of its fades: each one that is not zero, in beats of the signature where the clip starts. */
  function fadeParts(b: Block): string[] {
    if (!b.audio) return []
    const { fadeIn, fadeOut } = fadesOf(b)
    const sig = signatureAt(meter, b.start)
    const parts: string[] = []
    if (fadeIn > 0) parts.push(t('arrangement.clipFadeIn', { length: beatsText(fadeIn, sig) }))
    if (fadeOut > 0) parts.push(t('arrangement.clipFadeOut', { length: beatsText(fadeOut, sig) }))
    return parts
  }
  /** Says a clip's fades after they changed. */
  function announceFades(id: string) {
    const now = blocks.find((b) => b.id === id)
    if (!now) return
    const parts = fadeParts(now)
    announce(parts.length > 0 ? parts.join(', ') : t('arrangement.saidNoFades'))
  }
  /** The audio clip whose fades the field sets, its length and its beat, in ticks (`null`: the field is closed). */
  let fading = $state<{ id: string; length: number; beat: number; fadeIn: number; fadeOut: number } | null>(null)
  /** Opens the fades field of an audio clip: the menu's "Fades…", the keyboard's way to the fades. */
  function openFades(block: Block) {
    if (!block.audio) return
    // The focus goes back to the clip's cell when the field closes.
    returnFocus = itemsEl?.querySelector<HTMLElement>(`[data-block="${block.id}"]`) ?? (document.activeElement as HTMLElement | null)
    fading = { id: block.id, length: block.length, beat: beatTicks(signatureAt(meter, block.start)), ...fadesOf(block) }
  }
  /** The field's two fades, in ticks: one `arrangement.set_fades` with both, one history entry. */
  function submitFades(fadeIn: number, fadeOut: number) {
    const f = fading
    fading = null
    giveFocusBack()
    if (!f || !blocks.some((b) => b.id === f.id)) return
    if (fadeIn === f.fadeIn && fadeOut === f.fadeOut) return
    if (run(setFades(f.id, fadeIn, fadeOut))) announceFades(f.id)
  }

  let repeating = $state<{ id: string; min: number } | null>(null)
  /** Opens the field for the clip the keyboard focus is on when it is not selected (#805), else for the one clip selected. */
  function openRepeat() {
    const focusedId = (document.activeElement as HTMLElement | null)?.dataset?.block
    const focused = focusedId && !selectedIds.has(focusedId) ? blocks.find((b) => b.id === focusedId) : undefined
    const block = focused ?? (selection.length === 1 ? selection[0] : undefined)
    if (!block) return announce(t('arrangement.saidRepeatOne'))
    repeating = { id: block.id, min: barNumberOf(meter, block.end) }
  }
  // --- lengthen to (#915) -----------------------------------------------------------------------------------------
  /**
   * The clips being lengthened or shortened (#1105), the first tick the field accepts (just after the start of the clip that
   * starts last: a clip is never emptied) and the bar it offers (the one that holds the end of the clip that ends last).
   */
  let lengthening = $state<{ id: string; ids: string[]; min: number; initial: number } | null>(null)
  /**
   * Opens the field for the clip the keyboard focus is on when it is not selected (#805), else for the whole selection (#987:
   * a section sent from the grid is selected whole, and lengthens whole). It offers the end of the bar that holds the end of
   * the clip that ends last; a bar or a beat before that shortens (#1105).
   */
  function openLengthen() {
    const focusedId = (document.activeElement as HTMLElement | null)?.dataset?.block
    const focused = focusedId && !selectedIds.has(focusedId) ? blocks.find((b) => b.id === focusedId) : undefined
    const targets = focused ? [focused] : [...selection]
    if (targets.length === 0) return announce(t('arrangement.saidLengthenOne'))
    const min = Math.max(...targets.map((b) => b.start)) + 1
    const initial = Math.max(...targets.map((b) => barNumberOf(meter, b.end)))
    lengthening = { id: targets[0]!.id, ids: targets.map((b) => b.id), min, initial }
  }
  /** Where a clip ends, said as the field reads it (#1105): the end of a bar, else the bar and beat it stops at, as "Go to" says them. */
  function endText(tick: number): string {
    if (isBarStart(meter, tick)) return t('arrangement.endAtBar', { bar: barsUntil(meter, tick) })
    return t(barPositionOf(meter, tick).ticks === 0 ? 'arrangement.endAtBeat' : 'arrangement.endAtPart', lastPlayedBeat(meter, tick))
  }
  /**
   * The end of the clip goes to `to` (the end of a bar or of a beat, #1105), in one `arrangement.resize`: later, its content
   * repeats and no other clip is carved; earlier, it is cut.
   */
  function lengthenTo(to: number) {
    const target = lengthening
    lengthening = null
    if (!target) return
    // The clip may have gone while the field was open.
    const source = blocks.find((b) => b.id === target.id)
    if (!source) return
    if (target.ids.length > 1) return lengthenMany(target.ids, to)
    if (to === source.end) return announce(t('arrangement.saidAlreadyEnds', { at: endText(to) }))
    const shortening = to < source.end
    // Never over another clip (#863): the page names the one in the way and sends nothing. An audio end without a loop stops at
    // its clip's last frame, so the page cannot tell where it lands: the core decides (refusal toast). A looped one goes on.
    const inTheWay = shortening || (source.audio && !loops(source.audio)) ? null : repeatCovers(source, to, blocks)
    if (inTheWay) return announce(t('arrangement.saidLengthenBlocked', blockerVars(inTheWay)))
    // Whether an empty clip takes the length with its placement, decided before the resize (#898).
    const withClip = followsPlacement(source)
    if (!run(resizePlacement(source.id, 'end', to, 'refuse'))) return
    const now = blocks.find((b) => b.id === source.id)
    if (!now || now.end === source.end) return announce(t('arrangement.saidCannotResize'))
    // The end actually reached: an audio clip stops at its file's last frame.
    const key = shortening ? 'saidShortened' : 'saidLengthened'
    announce(t(withClip ? `arrangement.${key}WithClip` : `arrangement.${key}`, { at: endText(now.end) }))
  }
  /**
   * "Lengthen to" for several clips (#987): one `arrangement.resize` each, in one history entry, all or nothing. Nothing is
   * sent when a clip of the selection would run over another clip that is not part of it (#863), the one in the way is named.
   */
  function lengthenMany(ids: string[], to: number) {
    const sources = ids.map((id) => blocks.find((b) => b.id === id)).filter((b): b is Block => !!b)
    if (sources.length === 0) return
    const at = endText(to)
    if (sources.every((b) => b.end === to)) return announce(t('arrangement.saidAlreadyEnds', { at }))
    const rest = blocks.filter((b) => !ids.includes(b.id))
    for (const source of sources) {
      const inTheWay = to <= source.end || (source.audio && !loops(source.audio)) ? null : repeatCovers(source, to, rest)
      if (inTheWay) return announce(t('arrangement.saidLengthenBlocked', blockerVars(inTheWay)))
    }
    const done = inGroup(sources.map((b) => resizePlacement(b.id, 'end', to, 'refuse')))
    if (!done.ok) return
    // An audio clip without a loop stops at the end of its file: only the clips that reached the end are counted.
    const reached = sources.filter((b) => (current(b.id)?.end ?? 0) >= to).length
    announce(
      reached < sources.length
        ? t('arrangement.saidLengthenedSome', { n: reached, total: sources.length, at })
        : sources.some((b) => b.end > to)
          ? t('arrangement.saidEndedMany', { n: reached, at })
          : t('arrangement.saidLengthenedMany', { n: reached, at }),
    )
  }
  /**
   * The "More" menu of the toolbar (#575): the actions that are not needed at every step of making a track, with their
   * shortcuts. It opens under its button (also from the keyboard, where the click has no position) in the shared menu.
   */
  function openMore(event: MouseEvent) {
    const button = event.currentTarget as HTMLElement
    const box = button.getBoundingClientRect()
    const mod = (key: string[]) => chordText(['Mod', ...key])
    ui.openMenuAt(
      box.left,
      box.bottom + 2,
      [
        {
          id: 'more-duplicate-linked',
          label: t('arrangement.duplicateLinked'),
          shortcut: mod(['Shift', 'D']),
          disabled: selection.length === 0,
          run: () => duplicate(true),
        },
        {
          id: 'more-repeat',
          label: t('arrangement.repeatUntil'),
          shortcut: mod(['Shift', 'R']),
          disabled: selection.length !== 1,
          run: () => {
            returnFocus = button
            openRepeat()
          },
        },
        {
          id: 'more-lengthen',
          label: t('arrangement.lengthenUntil'),
          shortcut: mod(['Shift', 'L']),
          disabled: selection.length === 0,
          run: () => {
            returnFocus = button
            openLengthen()
          },
        },
        {
          id: 'more-insert-bars',
          label: t('arrangement.insertBars'),
          separator: true,
          run: () => {
            returnFocus = button
            inserting = true
          },
        },
        { id: 'more-delete-bars', label: t('arrangement.deleteBars'), disabled: !timeSel, run: deleteSelectedTime },
        {
          id: 'more-loop-bars',
          label: t('arrangement.loopBars'),
          shortcut: chordText(['Mod', 'Shift', 'G'], undefined, ui.keyLayout),
          separator: true,
          run: () => (ui.loopOpen = true),
        },
        {
          id: 'more-loop-selection',
          label: t('arrangement.loopSelection'),
          shortcut: chordText(['Alt', 'Shift', 'G'], undefined, ui.keyLayout),
          disabled: selection.length === 0,
          run: loopSelection,
        },
        { id: 'more-measure', label: t('measure.menu'), shortcut: chordText(['Alt', 'Shift', 'M'], undefined, ui.keyLayout), run: measureLevel },
        { id: 'more-marker', label: t('arrangement.addMarker'), shortcut: chordText(['Alt', 'K']), separator: true, run: addMarkerHere },
        {
          id: 'more-markers',
          label: t('arrangement.goToMarker'),
          disabled: markers.length === 0,
          run: () => ui.openMenuAt(box.left, box.bottom + 2, markerItems(), t('arrangement.markers')),
        },
        { id: 'more-key-change', label: t('scale.keyChange.addHere'), run: addKeyChangeHere },
        { id: 'more-signature-change', label: t('signature.addHere'), run: addSigChangeHere },
        // Every automation lane at once (#1095).
        {
          id: 'more-fold-lanes',
          label: t('automation.menu.foldAll'),
          shortcut: shownOwners.length > 0 ? chordText(['Alt', 'Shift', 'A'], undefined, ui.keyLayout) : undefined,
          disabled: shownOwners.length === 0,
          separator: true,
          run: foldLanesAll,
        },
        {
          id: 'more-open-lanes',
          label: t('automation.menu.openAll'),
          shortcut: shownOwners.length === 0 && closedLanes.size > 0 ? chordText(['Alt', 'Shift', 'A'], undefined, ui.keyLayout) : undefined,
          disabled: shownOwners.length > 0 || closedLanes.size === 0,
          run: openLanesAgain,
        },
        // Every track at once (#198).
        {
          id: 'more-fold-all',
          label: t('tracks.menu.foldAll'),
          shortcut: entries.some((e) => !folded.has(e.id)) ? chordText(['Alt', 'Shift', 'L'], undefined, ui.keyLayout) : undefined,
          disabled: entries.every((e) => folded.has(e.id)),
          run: () => foldAll(stores, true),
        },
        {
          id: 'more-unfold-all',
          label: t('tracks.menu.unfoldAll'),
          shortcut: entries.length > 0 && entries.every((e) => folded.has(e.id)) ? chordText(['Alt', 'Shift', 'L'], undefined, ui.keyLayout) : undefined,
          disabled: !entries.some((e) => folded.has(e.id)),
          run: () => foldAll(stores, false),
        },
        {
          id: 'more-heights',
          label: t('tracks.menu.heightAll'),
          disabled: entries.length === 0,
          run: () => ui.openMenuAt(box.left, box.bottom + 2, allHeightItems(stores), t('tracks.heightAll')),
        },
        ...shapesOf(autoSel?.lane).map((shape, i) => ({
          id: `more-curve-${shape}`,
          label: t(SHAPE_NAMES[shape].more),
          disabled: !autoSel,
          separator: i === 0,
          run: () => setCurve(shape),
        })),
      ],
      t('arrangement.more'),
    )
  }
  /**
   * Where the focus goes when a field opened from the menu closes: the menu entry that had it is gone and the browser
   * cannot give it back to an element that left the page, so the toolbar button that opened the menu takes it.
   */
  let returnFocus: HTMLElement | null = null
  function giveFocusBack() {
    const target = returnFocus
    returnFocus = null
    if (target) void tick().then(() => target.isConnected && target.focus())
  }
  function repeatUpTo(barNumber: number) {
    const target = repeating
    repeating = null
    if (!target) return
    // The copies never cover a clip (#805): the page names the one in the way and sends nothing.
    const source = blocks.find((b) => b.id === target.id)
    const inTheWay = source ? repeatCovers(source, barStartOf(meter, barNumber), blocks) : null
    if (inTheWay) return announce(t('arrangement.saidRepeatBlocked', blockerVars(inTheWay)))
    // A refusal (an audio clip, the limit, no audio started) shows in the page's own banner; only a success is said here.
    if (run(repeatPlacement(target.id, barStartOf(meter, barNumber), 'refuse'))) announce(t('arrangement.saidRepeated', { bar: barNumber }))
  }

  function removeSelected() {
    if (selection.length === 0) return
    const n = selection.length
    run(deletePlacements(selection.map((b) => b.id)))
    picked = new Set()
    announce(t('arrangement.saidDeleted', { n }))
  }

  /** The tick of the play position, whole. */
  const position = $derived(shownTick === null ? null : Math.round(shownTick))
  const cuts = $derived(position === null ? [] : splittable(selection, position))

  function splitSelected(from: readonly Block[] = selection) {
    if (position === null) return
    const targets = splittable(from, position)
    if (targets.length === 0) return
    // The count is taken before the cut: it is the placements the cut acts on, not what the selection holds afterwards (#772).
    const n = targets.length
    const done = inGroup(targets.map((b) => splitPlacement(b.id, position)))
    announce(done.ok ? t('arrangement.saidSplit', { n }) : t(done.rolledBack ? 'arrangement.saidNoneSplit' : 'arrangement.saidCannotSplit'))
  }

  function onDoubleClick(event: MouseEvent) {
    const { x, y } = local(event)
    if (y < RULER_HEIGHT) return
    const where = rowAt(layout, y, y0)
    // In a lane, a double click on a point opens the field to type its value (the clicks before it added or selected it).
    if (where?.kind === 'lane') {
      editPoint(where, x, y, stepOf(event))
      return
    }
    if (where?.kind === 'add') return
    const hit = hitBlock(blocks, layout, x, y, shown, y0)
    if (hit) {
      // The clip opens below: in the piano roll, or an audio clip in the Clips panel.
      openBlock(hit.block)
      return
    }
    const row = where ? where.track : null
    // The master row has no clips and is not a real track: skip it.
    const entry = row === null ? null : entries[row]
    if (!entry || row === null || !isMidi(entry.track)) return
    const start = barFloorOf(meter, snapAt(xToTick(x, shown), stepOf(event)))
    const length = barCeilOf(meter, start + 1) - start
    if (!isFree(blocks, row, start, start + length)) return
    select(entry.id)
    const before = new Set(blocks.map((b) => b.id))
    run(createClipAt(entry.id, start, length))
    // The new clip opens below, as a double click on an existing one does (PN-3, #84).
    const made = blocks.find((b) => !before.has(b.id) && b.row === row)
    if (!made) return
    picked = new Set([made.id])
    openBlock(made)
  }

  // --- a clip dropped from the Clips panel (#473) ----------------------------------------------------------------
  /** The clip a drag from the pool carries, when it is one; only its own track's lane takes it. */
  function poolDrag(event: DragEvent): { clip: string; track: string } | null {
    const raw = event.dataTransfer?.getData(CLIP_DRAG_TYPE)
    if (!raw) return null
    try {
      const v = JSON.parse(raw) as { clip?: unknown; track?: unknown }
      return typeof v.clip === 'string' && typeof v.track === 'string' ? { clip: v.clip, track: v.track } : null
    } catch {
      return null
    }
  }
  /** The track of the clip row under a drop (the master's row is none), and its row. */
  function dropEntry(event: DragEvent): { id: string; row: number; audio: boolean } | null {
    const { y } = local(event)
    if (y < RULER_HEIGHT) return null
    const where = rowAt(layout, y, y0)
    if (!where || where.kind !== 'track') return null
    const entry = entries[where.track]
    return entry ? { id: entry.id, row: where.track, audio: !isMidi(entry.track) } : null
  }
  const dropRow = (event: DragEvent): string | null => dropEntry(event)?.id ?? null
  function onDragOver(event: DragEvent) {
    if (!event.dataTransfer) return
    // Audio files from the desktop: an audio track's lane takes them (AU-6).
    if (dragsFiles(event)) {
      if (!dropEntry(event)?.audio) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
      return
    }
    // The data is hidden until the drop, its types are not: only the clip's own track takes it.
    const track = dropRow(event)
    if (track === null || !event.dataTransfer.types.includes(clipTrackType(track))) return
    event.preventDefault()
    event.dataTransfer.dropEffect = event.altKey ? 'link' : 'copy'
  }
  /**
   * Audio files dropped on an audio track's lane (AU-6): imported into the track and placed from the drop point (on the
   * snap; Ctrl free), one after the other. Each file is one history entry once it is read: its clip is made in the
   * arrangement where the span is free, else made in the pool and placed (carving what it covers) in one group.
   */
  function dropFiles(event: DragEvent, target: { id: string; row: number }) {
    const files = Array.from(event.dataTransfer?.files ?? []).filter(isAudioFile)
    if (files.length === 0) return announce(t('audio.noAudioFile'))
    const { x } = local(event)
    const start = Math.max(0, snapAt(xToTick(x, shown), stepOf(event)))
    select(target.id)
    const placer = placeOnLane(
      {
        run,
        group,
        clipsOf: (track) => Object.keys(project.view?.project.tracks[track]?.clips ?? {}),
        // Read when each file's clip is made, by the track (its row may have moved meanwhile).
        free: (from, to) => from >= 0 && !blocks.some((b) => b.track === target.id && b.start < to && from < b.end),
        ticksOf: (media) => framesToTicks(media.frames, media.sample_rate, project.view?.project.tempo[0]?.bpm ?? 120),
      },
      target.id,
      start,
    )
    const entry = entries.find((e) => e.id === target.id)
    announce(t('audio.importingHere', { track: entry ? trackLabel(entry, t) : '' }))
    void stores.audioImport.importFiles(target.id, files, placer).catch(() => undefined)
  }
  function onDrop(event: DragEvent) {
    const target = dropEntry(event)
    if (dragsFiles(event)) {
      if (!target?.audio) return
      event.preventDefault()
      return dropFiles(event, target)
    }
    const dragged = poolDrag(event)
    const track = target?.id ?? null
    if (!dragged || track === null || dragged.track !== track || !project.view) return
    event.preventDefault()
    const entry = poolOf(project.view.project, track).find((c) => c.id === dragged.clip)
    if (!entry) return
    const { x } = local(event)
    const start = Math.max(0, snapAt(xToTick(x, shown), stepOf(event)))
    const command = placeCommand(entry, start, event.altKey)
    if (command) {
      select(track)
      run(command)
    }
  }

  /** The clip a key was pressed on when it is not selected: that clip, not the selection behind it, is what the key acts on (#805). */
  function focusedOutsideSelection(event: KeyboardEvent): Block | undefined {
    const id = (event.target as HTMLElement | null)?.dataset?.block
    return id && !selectedIds.has(id) ? blocks.find((b) => b.id === id) : undefined
  }

  function onKeyDown(event: KeyboardEvent) {
    if (isTextTarget(event.target)) return
    // A point's cell handles its own keys (#769); the ones it leaves (Shift+Delete, Ctrl+D) must not act on the selection behind it.
    if ((event.target as HTMLElement | null)?.dataset?.pointLane !== undefined) return
    const mod = (event.ctrlKey || event.metaKey) && !event.altKey
    if (!event.repeat) rulerDelete = false
    if (event.key === 'Delete' || event.key === 'Backspace') {
      // A key held after a ruler item was removed (the focus then went to the grid) is that item's, not the selection's (#1055).
      if (event.repeat && rulerDelete) return event.preventDefault()
      if (autoSel) removePicked()
      else removeSelected()
    } else if (
      event.key === 'Enter' &&
      autoSel &&
      !mod &&
      !event.altKey &&
      !event.shiftKey &&
      !event.repeat &&
      (event.target as HTMLElement).dataset?.testid === 'timegrid'
    ) {
      // Enter on the selected points types their value, or a shift for all of them (#1075).
      const first = autoSel.points[0]!
      const row = laneRow(autoSel.lane)
      if (!row) return
      limitNote = null
      editing = {
        lane: autoSel.lane,
        tick: first.tick,
        x: tickToX(first.tick, shown),
        y: yOfPos(autoSel.ref.info.axis.pos(first.value), geoOf(row)),
        ...(autoSel.points.length > 1 ? { ticks: autoSel.points.map((p) => p.tick) } : {}),
      }
    } else if (event.key === 'Escape') {
      if (gesture) cancel()
      else {
        picked = new Set()
        autoPick = null
      }
    } else if (mod && event.key.toLowerCase() === 'a') {
      // With points selected, or a lane pointed at, all of that lane's points; else all the clips.
      const lane = autoPick?.lane ?? hover?.lane
      const ref = lane ? laneRefs.get(lane) : undefined
      if (lane && ref) autoPick = { lane, ticks: new Set(pointsOf(ref.info.lane).map((p) => p.tick)) }
      else picked = new Set(blocks.map((b) => b.id))
    } else if (mod && !event.shiftKey && event.key.toLowerCase() === 'c') {
      // The clip the keyboard focus is on is the one copied, unless it is part of the selection (the rule of Ctrl+D, #805).
      if (autoSel) return
      const focused = focusedOutsideSelection(event)
      copyToBoard(focused ? [focused] : selection)
    } else if (mod && !event.shiftKey && event.key.toLowerCase() === 'x') {
      // As Ctrl+C, then the clips go: one history entry (#1157).
      if (autoSel || event.repeat) return
      const focused = focusedOutsideSelection(event)
      cutToBoard(focused ? [focused] : selection)
    } else if (mod && event.key.toLowerCase() === 'v') {
      if (autoSel || event.repeat) return
      pasteFromBoard(event.shiftKey)
    } else if (mod && event.key.toLowerCase() === 'd') {
      // The clip the keyboard focus is on is the one copied, on its own track, unless it is part of the selection: then the
      // selection is copied whole, as the Duplicate button's count says (#528). A selection left on another track (a clip made
      // earlier from the free cursor) never takes the copy elsewhere (#805).
      const focused = focusedOutsideSelection(event)
      if (focused) picked = new Set([focused.id])
      duplicate(event.shiftKey, focused ? [focused] : selection)
    } else if (mod && !event.shiftKey && event.key.toLowerCase() === 'e') {
      // As Ctrl+D: the clip the keyboard focus is on is the one cut, unless it is part of the selection (#772, #805).
      const focused = focusedOutsideSelection(event)
      if (focused) picked = new Set([focused.id])
      splitSelected(focused ? [focused] : selection)
    } else return
    event.preventDefault()
  }

  /** Gives the keyboard back to the grid (after a menu or a field closed), so that Delete and the shortcuts keep working. */
  function focusGrid() {
    stage?.querySelector<HTMLElement>('[data-testid="timegrid"]')?.focus()
  }

  function toggleOpen(id: string) {
    const next = !open.has(id)
    if (!run(setLanesOpen(id, next))) return
    // The lanes of a folded track are out of reach: their points are no longer selected.
    if (!next && autoPick && laneRefs.get(autoPick.lane)?.trackId === id) autoPick = null
  }

  /** The parameters of a track (or the master) that have no lane yet, for the menu that adds one. */
  function freeOptions(trackId: string) {
    const entry = allEntries.find((e) => e.id === trackId)
    if (!entry) return []
    const taken = new Set(shownLanes.get(trackId)?.map((l) => targetKey(l.lane.target)) ?? [])
    return optionsOf(entry.track, labels).filter((o) => !taken.has(o.key))
  }
  function addLane(trackId: string, key: string) {
    const option = freeOptions(trackId).find((o) => o.key === key)
    if (!option) return
    if (trackId === MASTER) run(createMasterLane(option.target))
    else run(createLane(trackId, option.target))
  }

  // The mixer or the devices panel requests, once, that an owner's lanes be unfolded (`ui.showLanes()`).
  // The request is a one-shot value: this effect reads and clears it, adding the owner to `open` exactly once
  // (an owner that no longer exists, a deleted track, is ignored and the request is cleared all the same).
  // It fires both when the request arrives while the view is alive and when the view mounts with a pending
  // request (Automate clicked elsewhere, then navigation brought the user here). Because the request is
  // consumed, a user who folds the owner and comes back is not overridden.
  $effect(() => {
    if (ui.openLanes === null) return
    const owner = untrack(() => ui.takeLanesRequest())
    if (owner === null || !untrack(() => allEntries.some((e) => e.id === owner))) return
    // A folded track shows no lane: the request unfolds it (the master has no fold).
    if (untrack(() => folded.has(owner))) run(foldTrack(owner, false))
    if (!open.has(owner)) run(setLanesOpen(owner, true))
  })

  // --- folding and heights from the keys and the palette (#198): the selected track's, or every track's ---------
  function foldSelected() {
    const entry = project.selected
    if (!entry) return announce(t('tracks.saidSelect'))
    const fold = !folded.has(entry.id)
    if (run(foldTrack(entry.id, fold))) announce(t(fold ? 'tracks.saidFolded' : 'tracks.saidUnfolded', { name: trackLabel(entry, t) }))
  }
  /** Folds every track, or unfolds them when all are folded already. */
  function foldEvery() {
    if (entries.length > 0)
      foldAll(
        stores,
        entries.some((e) => !folded.has(e.id)),
      )
  }
  /** The lanes shown by the owners in `owners`, counted (the number the announcement gives). */
  const laneCount = (owners: Iterable<string>) => [...owners].reduce((n, id) => n + lanesIn(id), 0)
  /** The lanes an owner shows when it is open: the ones the page can draw (a lane whose parameter is gone is in the project, not on screen). */
  const lanesIn = (id: string) => {
    const entry = allEntries.find((e) => e.id === id)
    return entry ? lanesOf(entry.track, labels).length : 0
  }
  /** The owners whose lanes are on screen: open, not folded, with at least one lane to show. */
  const shownOwners = $derived([...open].filter((id) => !folded.has(id) && lanesIn(id) > 0))
  /**
   * Folds every open automation lane (#1095), so that the tracks stay in reach whatever the number of lanes, or opens again
   * the ones that fold closed when none is open. Session state (`view.fold_all_lanes`), like the chevron of a track: nothing is written to the project.
   */
  function foldLanesAll() {
    if (shownOwners.length > 0) {
      const n = laneCount(shownOwners)
      // The lanes of a folded track are not on screen: they stay open for its unfolding.
      if (!run(foldAllLanes())) return
      autoPick = null
      announce(t('automation.saidFoldedAll', { n }))
    } else if (closedLanes.size > 0) openLanesAgain()
    else announce(t('automation.saidNoneOpen'))
  }
  /** Opens again the lanes that "Fold all automation lanes" closed (the owners that are gone are let go). */
  function openLanesAgain() {
    const back = [...closedLanes]
    // What is said is what appears: a folded track keeps its lanes hidden.
    const seen = back.filter((id) => !folded.has(id))
    if (!run(reopenLanes())) return
    if (back.length === 0) return announce(t('automation.saidNoneToOpen'))
    announce(t('automation.saidOpenedAll', { n: laneCount(seen) }))
  }
  function stepHeightOf(direction: 1 | -1) {
    const entry = project.selected
    if (!entry) return announce(t('tracks.saidSelect'))
    const name = trackLabel(entry, t)
    if (folded.has(entry.id)) {
      if (direction < 0) return announce(t('tracks.saidIsFolded', { name }))
      return foldSelected()
    }
    const preset = stepPreset(entry.track.height ?? null, laneBase, direction)
    if (!preset) return announce(t(direction > 0 ? 'tracks.saidTallest' : 'tracks.saidShortest', { name }))
    if (run(setTrackHeight(entry.id, presetHeight(preset)))) announce(t('tracks.saidHeight', { name, height: t(`tracks.height.${preset}`).toLowerCase() }))
  }

  // The Clips panel placed clips and asks (once) that they be the selection and hold the keyboard focus (#624). The
  // request is consumed once the placements are in `blocks`; ids the project does not have are dropped.
  $effect(() => {
    if (ui.placedRequest === null) return
    const wanted = new Set(ui.placedRequest)
    const found = blocks.filter((b) => wanted.has(b.id))
    // Consumed at once, found or not: a request that matches nothing now must not select a placement that comes back later.
    untrack(() => ui.takePlacedRequest())
    if (found.length === 0) return
    picked = new Set(found.map((b) => b.id))
    const first = [...found].sort((x, y) => x.start - y.start)[0]!
    followClip(first)
    void focusItem(first.id)
  })

  // --- the clips from the keyboard and for assistive technology (#471) ---------------------------------------------
  // The canvas has no children: a layer of named cells lies over it, one per clip in sight (and the focused one), in a
  // grid whose rows are the tracks. One cell is in the tab order (roving focus); the arrows move it (the selection
  // follows), Shift+arrows extend the selection, Alt+Left and Alt+Right move the selected clips by the snap step, Enter
  // opens the clip in the piano roll, Delete removes the selection. Every edit is a command; a polite live region says
  // what it did.
  let focusId = $state<string | null>(null)
  let itemsEl: HTMLDivElement | undefined = $state()
  /** What the live region says; a counter makes a repeated message a new one. */
  let said = $state({ text: '', n: 0 })
  function announce(text: string) {
    // The same words twice are still a new message: an invisible space every other time changes the text.
    said = { text: said.n % 2 === 0 ? `${text}\u200b` : text, n: said.n + 1 }
  }

  const items = $derived(blocks.map((b) => ({ id: b.id, row: b.row, start: b.start, end: b.end })))
  /** The cell in the tab order: the focused clip when it still exists, else the first selected, else the first clip. */
  const tabId = $derived((focusId && blocks.some((b) => b.id === focusId) ? focusId : null) ?? selection[0]?.id ?? blocks[0]?.id ?? null)
  const barsOf = (b: Block) => ({ from: barNumberOf(meter, b.start), to: Math.max(barNumberOf(meter, b.start), barsUntil(meter, b.end)) })
  /** What a message names of a clip in the way: its name and its bars (#805). */
  const blockerVars = (b: Block) => ({ name: b.name || t('arrangement.clipDefault'), from: barsOf(b).from, to: barsOf(b).to })
  /** Where a clip starts and ends, said in bars when both fall on a bar line, else with the beats (#805): two clips never read alike. */
  function whereText(b: Block): string {
    if (isBarStart(meter, b.start) && isBarStart(meter, b.end)) return t('arrangement.clipBars', { from: barsOf(b).from, to: barsOf(b).to })
    // The end is the last bar and beat played, as "bars 45 to 48" names the last bar played, not the next one (#1105); an end
    // inside a beat says so, so that it never reads like the end of that beat.
    const onBeat = barPositionOf(meter, b.end).ticks === 0
    const [from, to] = [barBeat(b.start), lastPlayedBeat(meter, b.end)]
    return t(onBeat ? 'arrangement.clipBeats' : 'arrangement.clipBeatsPart', { fromBar: from.bar, fromBeat: from.beat, toBar: to.bar, toBeat: to.beat })
  }
  function clipText(b: Block): string {
    const entry = entries[b.row]
    const name = b.name || t('arrangement.clipDefault')
    const parts = [t('arrangement.clipItem', { name, track: entry ? trackLabel(entry, t) : '', where: whereText(b) })]
    if (b.audio) parts.push(t('audio.clipAudio'))
    // Its fades (#1237), when it has some: "fade in 1 beat, fade out 2 beats".
    parts.push(...fadeParts(b))
    // A linked clip and a repeated content are said (#473), as they are drawn.
    if (b.uses > 1) parts.push(t('arrangement.clipLinked'))
    // The last pass may stop short of its content: "3 times, then part of it again", not "4 times" (#1105). A looped audio
    // clip says it of its loop, as a MIDI clip does of its content (#1085). An empty clip has no content to play again (#898).
    if (b.audio) {
      const loopPasses = audioPassCount(b.audio)
      if (loopPasses > 1)
        parts.push(
          audioLastPassCut(b.audio)
            ? loopPasses === 2
              ? t('arrangement.clipLoopPassesCutOne')
              : t('arrangement.clipLoopPassesCut', { n: loopPasses - 1 })
            : t('arrangement.clipLoopPasses', { n: loopPasses }),
        )
    } else {
      // Whole passes, then the part left; a start inside the content is named, and is not a pass (#1212).
      if (b.notes.length > 0) {
        const run = passRun(b)
        if (run.from > 0) {
          const { beat, onBeat } = startBeat(run.from, beatTicks(signatureAt(meter, b.start)))
          const key = b.looping
            ? onBeat
              ? 'arrangement.clipStartLoop'
              : 'arrangement.clipStartLoopPart'
            : onBeat
              ? 'arrangement.clipStart'
              : 'arrangement.clipStartPart'
          parts.push(t(key, { beat }))
        }
        if (run.whole >= 2 || (run.whole === 1 && run.rest > 0))
          parts.push(
            run.rest > 0
              ? run.whole === 1
                ? t('arrangement.clipPassesCutOne')
                : t('arrangement.clipPassesCut', { n: run.whole })
              : t('arrangement.clipPasses', { n: run.whole }),
          )
      }
    }
    if (selectedIds.has(b.id)) parts.push(t('arrangement.clipSelected'))
    return parts.join(', ')
  }
  /** The cells drawn: the clips in sight, and the one in the tab order wherever it is (so that Tab still finds it). */
  const shownItems = $derived.by(() => {
    if (stageW === 0) return []
    const [from, to] = visibleRange(shown, stageW)
    return blocks
      .filter((b) => b.id === tabId || (b.end >= from && b.start <= to))
      .map((b) => {
        const top = laneTop(layout, b.row, y0) + BLOCK_INSET
        const height = Math.max(4, laneHeight(layout, b.row) - 2 * BLOCK_INSET)
        const left = tickToX(b.start, shown)
        return { block: b, left, top, width: Math.max(4, tickToX(b.end, shown) - left), height }
      })
  })

  /** Brings a clip into the window (time and rows), then focuses its cell. */
  async function focusItem(id: string) {
    const b = blocks.find((x) => x.id === id)
    if (!b) return
    focusId = id
    onCursor = false
    const [from, to] = visibleRange(shown, stageW)
    if (b.start < from || b.start > to) {
      follow = false
      view = clampView({ pxPerTick: shown.pxPerTick, scrollTick: b.start - (stageW / shown.pxPerTick) * PAGE_LEAD }, stageW, totalTicks)
    }
    const top = layout.trackTop[b.row] ?? 0
    const height = laneHeight(layout, b.row)
    const room = stageH - RULER_HEIGHT
    if (top < y0) scrollY = clampScrollY(top, layout.total, stageH)
    else if (top + height > y0 + room) scrollY = clampScrollY(top + height - room, layout.total, stageH)
    await tick()
    itemsEl?.querySelector<HTMLElement>(`[data-block="${id}"]`)?.focus()
  }

  /** The step of a keyboard move from `tick` (#1000): the snap step, else a bar, of the signature in force where the move goes. */
  const nudgeAt = (tick: number, direction: 1 | -1) => keyStepAt(meter, snap, shown.pxPerTick, tick, direction)

  /**
   * Alt+Shift+Left and Right (#612): the end of the clips, earlier or later, to the next step of the snap (a bar with the snap
   * off). From a placement (`current`) it acts on the selection it is in, or on it alone; from the free cursor (`current` null)
   * on the selection (#1105), and says why when there is none. A group is said as a group.
   */
  function resizeEnds(chosen: Block[], sign: 1 | -1, current: Block | null) {
    const back = () => (current ? void focusItem(current.id) : void focusCursor())
    if (chosen.length === 0) return announce(t('arrangement.saidResizeNoSelection'))
    // A placement never gets shorter than one step of the snap (#973): a group is all or nothing (#867), so the first
    // placement that would go under is named and nothing changes.
    if (sign < 0) {
      const tooShort = chosen.find((b) => keyTargetAt(meter, snap, shown.pxPerTick, b.end, -1) < b.start + keyStepAt(meter, snap, shown.pxPerTick, b.start, 1))
      if (tooShort) return announce(t('arrangement.saidResizeTooShort', blockerVars(tooShort)))
    }
    const ends = chosen.flatMap((b) => {
      const wanted = keyTargetAt(meter, snap, shown.pxPerTick, b.end, sign)
      const to = resizeTo(b, 'end', wanted, null)
      return to === null ? [] : [{ id: b.id, to }]
    })
    if (ends.length === 0) return announce(t('arrangement.saidCannotResize'))
    // A longer clip never carves the next one (#863): the page names the clip in the way and sends nothing.
    for (const e of ends) {
      const from = blocks.find((b) => b.id === e.id)
      // An audio end stops at its clip's last frame, so the page cannot tell where it lands: the core decides (refusal toast).
      const inTheWay = from && !from.audio ? repeatCovers(from, e.to, blocks) : null
      if (inTheWay) return announce(t('arrangement.saidResizeBlocked', blockerVars(inTheWay)))
    }
    // The core can still refuse one (an audio end stops at its clip's last frame): then all of them stay as they were (#867).
    // Whether the focused clip (or the first) takes its placement's length with it, decided before the resize (#898).
    const wasEmpty = (() => {
      const e = ends.find((x) => x.id === current?.id) ?? ends[0]!
      const b = blocks.find((x) => x.id === e.id)
      return !!b && followsPlacement(b)
    })()
    const done = inGroup(ends.map((e) => resizePlacement(e.id, 'end', e.to, 'refuse')))
    if (!done.ok) return announce(t(done.rolledBack ? 'arrangement.saidNoneResized' : 'arrangement.saidResizePartial'))
    // The length of the focused clip when it moved, else of the first that did.
    const said = blocks.find((b) => b.id === (current && ends.some((e) => e.id === current.id) ? current.id : ends[0]!.id))
    if (said) {
      const length = lengthText(t, signatureAt(meter, said.start), said.length)
      const text = wasEmpty ? t('arrangement.saidLengthWithClip', { length }) : length
      announce(ends.length > 1 ? t('arrangement.saidResizeGroup', { n: ends.length, length: text }) : text)
    }
    back()
  }

  function onItemKey(event: KeyboardEvent) {
    const id = (event.target as HTMLElement).dataset.block
    const current = id ? blocks.find((b) => b.id === id) : undefined
    // Ctrl or Cmd with plus or minus zooms the timeline from a cell too (the page's zoom would take it otherwise).
    const zoom = zoomKey(event)
    if (zoom !== null) {
      event.preventDefault()
      event.stopPropagation()
      zoomBy(zoom > 0 ? ZOOM_STEP : 1 / ZOOM_STEP)
      if (current) void focusItem(current.id)
      else if ((event.target as HTMLElement).dataset.cursor !== undefined) void focusCursor()
      return
    }
    // Shift+Enter on the free cursor puts the playhead there (#554); the roving keys have no Shift+Enter.
    if (
      event.key === 'Enter' &&
      event.shiftKey &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      (event.target as HTMLElement).dataset.cursor !== undefined
    ) {
      event.preventDefault()
      event.stopPropagation()
      return putHeadAtCursor()
    }
    // Home brings the free cursor back to bar 1 (#852); the playhead stays.
    if (cursorJumpKey(event) === 'start' && (event.target as HTMLElement).dataset.cursor !== undefined && cursorPos) {
      event.preventDefault()
      event.stopPropagation()
      cursorAt = { row: cursorPos.row, tick: 0 }
      void focusCursor()
      return
    }
    // Home and End on a placement go to the first and the last placement of its track (#1105), as on a ruler item or a point.
    const ends = cursorJumpKey(event)
    if (current && (ends === 'start' || ends === 'end')) {
      event.preventDefault()
      event.stopPropagation()
      const row = blocks.filter((b) => b.row === current.row)
      const goal = row.reduce((a, b) => (ends === 'start' ? (b.start < a.start ? b : a) : b.start > a.start ? b : a))
      if (goal.id === current.id) return announce(t(ends === 'start' ? 'arrangement.saidFirstPlacement' : 'arrangement.saidLastPlacement'))
      picked = new Set([goal.id])
      select(goal.track)
      followClip(goal)
      void focusItem(goal.id)
      return
    }
    const key = rovingKey(event)
    if (key && (event.target as HTMLElement).dataset.cursor !== undefined) return onCursorKey(event, key)
    // Page Up and Page Down mean a velocity: a clip has none.
    if (!current || !key || key.kind === 'velocity') return
    event.preventDefault()
    event.stopPropagation()
    if (key.kind === 'free') {
      // Escape frees the cursor at the clip's start on its track (#494); the selection stays (Escape again on the cursor clears it).
      cursorAt = { row: current.row, tick: current.start }
      void focusCursor()
      return
    }
    if (key.kind === 'open') {
      openBlock(current)
      // An audio clip has no piano roll: it is shown in the Clips tab (#1205).
      announce(t(current.audio ? 'arrangement.saidShownInClips' : 'arrangement.saidOpened', { name: current.name || t('arrangement.clipDefault') }))
      return
    }
    if (key.kind === 'delete') {
      const chosen = selection.length > 0 && selectedIds.has(current.id) ? selection : [current]
      // The neighbour that stays: the clips deleted with this one are skipped.
      const gone = new Set(chosen.map((b) => b.id))
      const left = items.filter((i) => i.id === current.id || !gone.has(i.id))
      const next = stepItem(left, current, 'right') ?? stepItem(left, current, 'left') ?? stepItem(left, current, 'down') ?? stepItem(left, current, 'up')
      run(deletePlacements(chosen.map((b) => b.id)))
      picked = new Set()
      announce(t('arrangement.saidDeleted', { n: chosen.length }))
      if (next && blocks.some((b) => b.id === next.id)) void focusItem(next.id)
      else {
        // No clip left to go to: the cursor takes the focus where this one was, so the keyboard stays in the grid.
        cursorAt = { row: current.row, tick: current.start }
        void focusCursor()
      }
      return
    }
    if (key.kind === 'move') {
      const chosen = selectedIds.has(current.id) ? selection : [current]
      if (!selectedIds.has(current.id)) picked = new Set([current.id])
      // Up and Down move the clips to the track above or below (`arrangement.move_to_track`).
      if (key.direction === 'up' || key.direction === 'down') {
        const landed = sendToTracks(chosen, key.direction === 'up' ? -1 : 1, 0, current.id, 'skip')
        const now = landed?.[current.id]
        if (now) void focusItem(now.id)
        return
      }
      const sign = key.direction === 'left' ? -1 : 1
      // Alt+Shift+Left and Right (#612): the end of the clips, earlier or later, to the next step of the snap (a bar with the snap off).
      if (event.shiftKey) return resizeEnds(chosen, sign, current)
      const delta = moveDelta(chosen, current, current.start + sign * nudgeAt(current.start, sign), current.start, null)
      if (delta === 0) return announce(t('arrangement.saidCannotMove'))
      // A move from the keyboard never carves a clip (#805): it says which one is in the way and changes nothing.
      const ids = new Set(chosen.map((b) => b.id))
      const inTheWay = landingOn(chosen, delta, blocks)
      if (inTheWay) return announce(t('arrangement.saidMoveBlocked', blockerVars(inTheWay)))
      if (!run(movePlacements([...ids], delta, 'refuse'))) return
      const moved = blocks.find((b) => b.id === current.id)
      if (moved) announce(t('arrangement.saidMoved', { n: chosen.length, bar: barsOf(moved).from }))
      void focusItem(current.id)
      return
    }
    const target = stepItem(items, current, key.direction as Direction)
    if (!target) {
      // Shift+arrow with no neighbour that way still selects the focused clip, so a lone clip is reachable (#553).
      if (key.kind === 'extend' && !selectedIds.has(current.id)) {
        picked = new Set([current.id])
        select(current.track)
        followClip(current)
        announce(t('arrangement.saidSelected', { name: current.name || t('arrangement.clipDefault') }))
      }
      return
    }
    const block = blocks.find((b) => b.id === target.id)!
    // Shift+arrow extends the selection the focused clip is in; from a clip outside it (after a copy, a click elsewhere) it
    // starts a new one from that clip, so the old selection is never added to (#528).
    if (key.kind === 'extend') picked = new Set(selectedIds.has(current.id) ? [...selectedIds, target.id] : [current.id, target.id])
    else picked = new Set([target.id])
    select(block.track)
    followClip(block)
    void focusItem(target.id)
  }

  function onItemsFocus(event: FocusEvent) {
    itemsHadFocus = true
    const target = event.target as HTMLElement
    if (target.dataset.block) {
      focusId = target.dataset.block
      onCursor = false
    } else if (target.dataset.cursor !== undefined && cursorPos) {
      // Pinned where it was found: it no longer follows the view.
      cursorAt ??= cursorPos
      onCursor = true
    }
  }

  // --- the free cursor (#494) -----------------------------------------------------------------------------------------
  // A track and a tick where no clip needs to be: the only cell in the tab order of an empty timeline, and where Escape on a
  // clip leaves the focus. The arrows move it by the snap step (a beat at least) and a track (Shift+Left and Right: a bar); Enter creates a
  // clip of one bar there (`clip.create`, placed), or goes to the clip already under it.
  /** Where the cursor was left; null until it is first used (it then stands on the selected track, where the view looks). */
  let cursorAt = $state<Cursor | null>(null)
  /** Whether the cursor holds the tab stop rather than a clip. */
  let onCursor = $state(false)
  const cursorTab = $derived(entries.length > 0 && (onCursor || blocks.length === 0))
  const cursorPos = $derived.by<Cursor | null>(() => {
    if (entries.length === 0) return null
    const last = Math.max(0, totalTicks - 1)
    // Row -1 is the ruler (#554): where Enter puts the playhead.
    if (cursorAt) return { row: Math.max(-1, Math.min(cursorAt.row, entries.length - 1)), tick: Math.min(cursorAt.tick, last) }
    const row = Math.max(
      0,
      entries.findIndex((e) => e.id === project.selected?.id),
    )
    return { row, tick: Math.min(barCeilOf(meter, Math.max(0, shown.scrollTick)), last) }
  })
  /** The cursor's cell: one bar wide (the clip Enter would create), on its track's row. */
  const cursorCell = $derived.by(() => {
    if (!cursorPos || cursorPos.row < 0) return null
    const top = laneTop(layout, cursorPos.row, y0) + BLOCK_INSET
    const height = Math.max(4, laneHeight(layout, cursorPos.row) - 2 * BLOCK_INSET)
    const left = tickToX(cursorPos.tick, shown)
    return { left, top, width: Math.max(4, tickToX(cursorPos.tick + barTicks(signatureAt(meter, cursorPos.tick)), shown) - left), height }
  })
  /** The ruler's cell (#554): the cursor's tick, over the ruler, one bar wide. */
  const rulerCell = $derived.by(() => {
    if (cursorPos?.row !== -1 || stageW === 0) return null
    const left = tickToX(cursorPos.tick, shown)
    return { left, width: Math.max(4, tickToX(cursorPos.tick + barTicks(signatureAt(meter, cursorPos.tick)), shown) - left) }
  })
  /** Whether a tick is the first of a bar of the signatures in force (#1003), not of the starting signature's. */
  const atBarStart = (tick: number) => barFloorOf(meter, tick) === tick
  const cursorText = $derived.by(() => {
    if (cursorPos?.row === -1) {
      const { bar: at, beat } = barBeat(cursorPos.tick)
      return atBarStart(cursorPos.tick) ? t('arrangement.rulerBar', { bar: at }) : t('arrangement.rulerBeat', { bar: at, beat })
    }
    const entry = cursorPos ? entries[cursorPos.row] : undefined
    if (!cursorPos || !entry) return ''
    const vars = { track: trackLabel(entry, t), ...barBeat(cursorPos.tick) }
    return atBarStart(cursorPos.tick) ? t('arrangement.cursorBar', vars) : t('arrangement.cursorBeat', vars)
  })

  /** Brings the cursor into the window (time and rows), then gives it the focus. */
  async function focusCursor() {
    const at = cursorPos
    if (!at) return
    onCursor = true
    const [from, to] = visibleRange(shown, stageW)
    if (at.tick < from || at.tick > to) {
      follow = false
      view = clampView({ pxPerTick: shown.pxPerTick, scrollTick: at.tick - (stageW / shown.pxPerTick) * PAGE_LEAD }, stageW, totalTicks)
    }
    // The ruler row does not scroll with the tracks.
    if (at.row >= 0) {
      const top = layout.trackTop[at.row] ?? 0
      const height = laneHeight(layout, at.row)
      const room = stageH - RULER_HEIGHT
      if (top < y0) scrollY = clampScrollY(top, layout.total, stageH)
      else if (top + height > y0 + room) scrollY = clampScrollY(top + height - room, layout.total, stageH)
    }
    await tick()
    stage?.querySelector<HTMLElement>('[data-testid="arr-cursor"]')?.focus()
  }

  // "Go to" (Ctrl+G) puts the free cursor on the playhead's new bar too, on the selected track, or on its own track when the keyboard stands on it (#852, #973). The focus stays where it is.
  let seenGoto = untrack(() => ui.gotoTarget?.n ?? 0)
  $effect(() => {
    const target = ui.gotoTarget
    if (!target || target.n === seenGoto) return
    seenGoto = target.n
    untrack(() => {
      if (entries.length === 0) return
      // A cursor the keyboard stands on keeps its row, the ruler's included (#973): changing row would destroy its cell and the focus with it.
      const row =
        onCursor && cursorPos
          ? cursorPos.row
          : Math.max(
              0,
              entries.findIndex((e) => e.id === project.selected?.id),
            )
      cursorAt = { row, tick: Math.min(Math.max(0, target.tick), Math.max(0, totalTicks - 1)) }
    })
  })

  /**
   * Alt+N, on the selected track, empty or not (#852): an empty clip of one bar in the playhead's bar. It never replaces a
   * placement (a taken bar is refused and said), and the new clip takes the focus (Enter opens it).
   */
  function newClipAtHead() {
    // The row is taken before the command: the entries are made again once the project changed.
    const row = entries.findIndex((e) => e.id === project.selected?.id)
    const entry = entries[row]
    const view = project.view
    if (!entry || !view) return
    const start = barFloorOf(meter, headTick())
    const made = newClipAt(view.project, entry.id, start, barCeilOf(meter, start + 1) - start)
    if ('refused' in made)
      return announce(t(made.refused === 'notMidi' ? 'arrangement.saidNotMidi' : 'arrangement.saidNoRoomAt', { bar: barNumberOf(meter, start) }))
    if (!run(made.command)) return
    cursorAt = { row, tick: start }
    const block = blocks.find((b) => b.row === row && b.start === start)
    announce(t('arrangement.saidClipAtHead', { track: trackLabel(entry, t), bar: barNumberOf(meter, start) }))
    if (!block) return
    picked = new Set([block.id])
    followClip(block)
    void focusItem(block.id)
  }

  /** The playhead goes to the free cursor's tick (`transport.seek`), and the live region says where. */
  function putHeadAtCursor() {
    const at = cursorPos
    if (!at) return
    placeHead(at.tick)
    announce(t('arrangement.saidPlayhead', barBeat(at.tick)))
  }

  function onCursorKey(event: KeyboardEvent, key: NonNullable<RovingKey>) {
    const at = cursorPos
    // Delete and Escape go on to the timeline (they remove or clear the selection); a velocity means nothing here.
    if (!at || key.kind === 'delete' || key.kind === 'free' || key.kind === 'velocity') return
    event.preventDefault()
    event.stopPropagation()
    if (key.kind === 'focus' || key.kind === 'extend') {
      // Up from the first track reaches the ruler row, Down from it comes back (#554).
      if (key.direction === 'up' && at.row <= 0 && key.kind === 'focus') {
        cursorAt = { row: -1, tick: at.tick }
        void focusCursor()
        return
      }
      if (key.direction === 'down' && at.row === -1) {
        cursorAt = { row: 0, tick: at.tick }
        void focusCursor()
        return
      }
      if (at.row === -1 && (key.direction === 'up' || key.direction === 'down')) return
      if (key.direction === 'up' || key.direction === 'down') {
        cursorAt = moveCursor(at, key.direction, { tick: 1, row: 1 }, entries.length, totalTicks)
      } else {
        // Along time, by the signature in force at the cursor (#1003): the snap step, never finer than a beat (a bar with
        // Shift), counted from the section's change.
        const sign = key.direction === 'left' ? -1 : 1
        const to =
          key.kind === 'extend' ? keyTargetAt(meter, 'off', shown.pxPerTick, at.tick, sign) : keyTargetAt(meter, snap, shown.pxPerTick, at.tick, sign, true)
        // The cursor stays inside the song: a target past its last tick leaves it where it is.
        cursorAt = to > Math.max(0, totalTicks - 1) ? at : { row: at.row, tick: to }
      }
      void focusCursor()
      return
    }
    // Alt+Shift+Left and Right on the cursor act on the selection, as on a placement (#1105).
    if (key.kind === 'move' && event.shiftKey && (key.direction === 'left' || key.direction === 'right')) {
      return resizeEnds([...selection], key.direction === 'left' ? -1 : 1, null)
    }
    if (key.kind !== 'open') return
    // Enter on the ruler row puts the playhead at the cursor's tick (#554); Shift+Enter does it on a track's row (`onItemKey`).
    if (at.row === -1) return putHeadAtCursor()
    const under = itemAt(items, at)
    const entry = entries[at.row]
    if (under) {
      const block = blocks.find((b) => b.id === under.id)!
      picked = new Set([block.id])
      select(block.track)
      followClip(block)
      void focusItem(block.id)
      return
    }
    if (!entry) return
    if (!isMidi(entry.track)) return announce(t('arrangement.saidNotMidi'))
    // One bar of the signature in force there (#990), from the cursor (which may stand inside a bar).
    const length = barTicks(signatureAt(meter, at.tick))
    if (!isFree(blocks, at.row, at.tick, at.tick + length)) return announce(t('arrangement.saidNoRoom'))
    select(entry.id)
    run(createClipAt(entry.id, at.tick, length))
    const made = blocks.find((b) => b.row === at.row && b.start === at.tick)
    if (!made) return
    picked = new Set([made.id])
    followClip(made)
    announce(t('arrangement.saidCreated', { bar: barNumberOf(meter, at.tick) }))
    void focusItem(made.id)
  }

  // --- the automation lanes at the keyboard (#769) ---------------------------------------------------------------------
  // A lane's head takes I or Insert (a point at the playhead: the field of its value opens there, Enter adds it), R ("Ramp to…": one
  // `automation.points.restore`, a straight line from the lane's value at the playhead) and Right (into its points). The points
  // are cells of the grid above, one row per lane shown: the arrows go from point to point, Enter types a value, Delete removes,
  // Alt+arrows change the value or the position by a step. Every edit is a command, and the live region says what it did.

  /** Whether a lane shown holds a point on a tick. */
  const hasPoint = (lane: string, at: number) => {
    const ref = laneRefs.get(lane)
    return !!ref && pointAtTick(pointsOf(ref.info.lane), at) !== null
  }
  /** "at bar 5", "at bar 5, beat 2.5": where a point is, for the live region and the cells. */
  function atText(at: number): string {
    const where = barBeat(at)
    return where.beat === 1 ? t('automation.atBar', { bar: where.bar }) : t('automation.atBeat', where)
  }
  /** The value a lane's parameter has before the lane holds a point: the project's (a device's parameter, the owner's volume or pan). */
  function paramValue(trackId: string, info: LaneInfo): number {
    const target = info.lane.target
    const axis = info.axis
    const view = project.view?.project
    if ('mixer' in target) {
      const mixer = trackId === MASTER ? view?.master : view?.tracks[trackId]?.mixer
      if (!mixer) return axis.at(axis.home)
      return axis.clamp(target.mixer.param === 'gain' ? (mixer.gain_db ?? MIN_GAIN_DB) : mixer.pan)
    }
    const devices = trackId === MASTER ? view?.master_devices : view?.tracks[trackId]?.devices
    const value = devices?.[target.device.device]?.params[target.device.param]
    return value === undefined ? axis.at(axis.home) : axis.clamp(value)
  }
  /** A lane's value on a tick, kept to the parameter's step: what its points give there, else the parameter's own. */
  function laneValue(lane: string, at: number): number | null {
    const ref = laneRefs.get(lane)
    if (!ref) return null
    const value = valueAt(pointsOf(ref.info.lane), at, ref.info.lane.target, ref.info.axis.log, ref.info.axis.steps)
    return value === null ? paramValue(ref.trackId, ref.info) : ref.info.axis.clamp(value)
  }
  /** The keys of a point and of a ramp as written on the user's keyboard (they work by position). */
  const pointKeyLabel = $derived(positionKey(POINT_CODE, ui.keyLayout))
  const rampKeyLabel = $derived(positionKey(RAMP_CODE, ui.keyLayout))
  const curveKeyLabel = $derived(positionKey(CURVE_CODE, ui.keyLayout))
  /** The tick of the playhead, whole and on the timeline. */
  const headAt = () => Math.min(MAX_TICK, Math.round(headTick()))
  const laneRow = (lane: string) => layout.rows.find((r) => r.kind === 'lane' && r.lane === lane)

  /** Brings a tick and a lane's row into the window. */
  function bringIntoView(at: number, lane: string) {
    const [from, to] = visibleRange(shown, stageW)
    if (at < from || at > to) {
      follow = false
      view = clampView({ pxPerTick: shown.pxPerTick, scrollTick: at - (stageW / shown.pxPerTick) * PAGE_LEAD }, stageW, totalTicks)
    }
    const row = laneRow(lane)
    if (!row) return
    const room = stageH - RULER_HEIGHT
    if (row.top < y0) scrollY = clampScrollY(row.top, layout.total, stageH)
    else if (row.top + row.height > y0 + room) scrollY = clampScrollY(row.top + row.height - room, layout.total, stageH)
  }

  /** The point a Shift+arrow grows the selection from (#1138): the last point focused without Shift, or where Ctrl+A was pressed. */
  let pointAnchor: { lane: string; tick: number; focus: number } | null = null
  /** The ticks selected on a lane when the point at `at` is one of several selected, else null (the key then acts on that point alone). */
  function selectedGroup(lane: string, at: number): number[] | null {
    const pick = autoPick
    if (!pick || pick.lane !== lane || pick.ticks.size < 2 || !pick.ticks.has(at)) return null
    return [...pick.ticks].sort((a, b) => a - b)
  }
  /** Says how many points are selected, with the plural (#1138). */
  const sayPointsSelected = (n: number) => announce(t(n === 1 ? 'automation.selectedPoint' : 'automation.selectedPoints', { n }))

  /** Gives the keyboard to a point of a lane (its cell), in sight, and selects it. */
  async function focusPointCell(lane: string, at: number, anchor?: number) {
    if (!hasPoint(lane, at)) return
    focusPoint = { lane, tick: at }
    // With an anchor (Shift+arrow, #1138) the selection is the points from the anchor to this one; else this one alone, and the anchor.
    const ref = laneRefs.get(lane)
    if (anchor !== undefined && ref) {
      autoPick = { lane, ticks: new Set(rangeTicks(pointsOf(ref.info.lane), anchor, at)) }
      pointAnchor = { lane, tick: anchor, focus: at }
    } else {
      autoPick = { lane, ticks: new Set([at]) }
      pointAnchor = { lane, tick: at, focus: at }
    }
    bringIntoView(at, lane)
    await tick()
    itemsEl?.querySelector<HTMLElement>(`[data-point-lane="${CSS.escape(lane)}"][data-tick="${at}"]`)?.focus()
  }
  /** Gives the keyboard back to a lane's head (its button that adds a point at the playhead). */
  function focusLaneHead(lane: string) {
    focusPoint = null
    document.querySelector<HTMLElement>(`[data-testid="arr-lane"][data-lane="${CSS.escape(lane)}"] [data-testid="arr-lane-point"]`)?.focus()
  }

  /** I: the field of a new point at the playhead, on the lane's value there; Enter adds it (or sets the point already on that tick). */
  async function pointAtHead(lane: string, back: HTMLElement | null) {
    const ref = laneRefs.get(lane)
    const at = headAt()
    const value = laneValue(lane, at)
    if (!ref || value === null) return
    bringIntoView(at, lane)
    await tick()
    const row = laneRow(lane)
    if (!row) return
    limitNote = null
    editing = {
      lane,
      tick: at,
      x: tickToX(at, shown),
      y: yOfPos(ref.info.axis.pos(value), geoOf(row)),
      fresh: true,
      initial: ref.info.axis.format(value),
      exact: value,
      back,
    }
  }

  /** R: the "Ramp to…" dialog, from the lane's value at the playhead as it is now. */
  function openRamp(lane: string, back: HTMLElement | null) {
    const at = headAt()
    const from = laneValue(lane, at)
    if (from === null) return
    ramping = { lane, back, head: at, from }
  }
  /** The curve of the last ramp drawn, offered again by the dialog (#918). */
  let rampShape = $state<Shape>('linear')
  const rampRef = $derived(ramping ? laneRefs.get(ramping.lane) : undefined)
  /** The ramp asked: one `automation.points.restore` (the two ends, the points between taken out), one history entry. */
  function submitRamp(at: number, entry: AxisEntry, shape: Shape) {
    const r = ramping
    const ref = r ? laneRefs.get(r.lane) : undefined
    ramping = null
    if (!r || !ref) return
    const axis = ref.info.axis
    const value = axis.clamp(entry.value)
    // A lane of a choice or whole number only holds: its ramp is a step, and the dialog's curve is not kept (#984).
    if (axis.steps) shape = 'step'
    const plan = rampPlan(pointsOf(ref.info.lane), { tick: r.head, value: r.from }, { tick: at, value }, shape)
    if (!plan || !run(restorePoints(r.lane, plan.points, plan.remove))) {
      r.back?.focus()
      return
    }
    // The curve is kept for the next ramp, and the playhead goes to the end point: the next segment starts from there (#918).
    if (!axis.steps) rampShape = shape
    // Not while it plays: playback would jump away from what is heard.
    if (!running) placeHead(at)
    const said = [
      t('automation.saidRamp', {
        from: axis.format(r.from),
        fromAt: atText(r.head),
        to: axis.format(value),
        toAt: atText(at),
        curve: t(SHAPE_NAMES[shape].word),
      }),
    ]
    if (entry.limit !== undefined) said.push(t('controls.limited', { value: axis.format(axis.clamp(entry.limit)) }))
    if (plan.remove.length > 0) said.push(t('automation.saidReplaced', { n: plan.remove.length }))
    announce(said.join('. '))
    void focusPointCell(r.lane, at)
  }
  function closeRamp() {
    const r = ramping
    ramping = null
    if (r?.back?.isConnected) r.back.focus()
  }

  /** The keys of a lane's head (any of its buttons). */
  function onLaneHeadKey(event: KeyboardEvent, lane: string) {
    if (isTextTarget(event.target)) return
    const action = laneKey(event)
    if (!action) return
    // Taken here, so that the timeline's keys do not see it (I and R play no note).
    event.preventDefault()
    event.stopPropagation()
    const back = event.target as HTMLElement
    if (action === 'point') return void pointAtHead(lane, back)
    if (action === 'ramp') return openRamp(lane, back)
    const ref = laneRefs.get(lane)
    const points = ref ? pointsOf(ref.info.lane) : []
    const index = entryIndex(points, headTick())
    if (index < 0) return announce(t('automation.saidNoPoint', { point: pointKeyLabel }))
    void focusPointCell(lane, points[index]!.tick)
  }

  /** The keys of a point's cell. */
  function onPointKey(event: KeyboardEvent, lane: string, at: number) {
    const action = pointKey(event)
    const ref = laneRefs.get(lane)
    if (!action || !ref) return
    event.preventDefault()
    event.stopPropagation()
    const cell = event.currentTarget as HTMLElement
    const axis = ref.info.axis
    const points = pointsOf(ref.info.lane)
    const index = lowerBound(points, at)
    const point = points[index]?.tick === at ? points[index]! : null
    if (!point) return focusLaneHead(lane)
    if (action.kind === 'point') return void pointAtHead(lane, cell)
    if (action.kind === 'ramp') return openRamp(lane, cell)
    if (action.kind === 'leave') return focusLaneHead(lane)
    if (action.kind === 'go') return void focusPointCell(lane, points[goIndex(points.length, index, action.to)]!.tick)
    if (action.kind === 'all') {
      // Ctrl+A on a point: every point of its lane, not the clips (#1138); the focus stays where it is.
      autoPick = { lane, ticks: new Set(points.map((p) => p.tick)) }
      pointAnchor = { lane, tick: at, focus: at }
      return sayPointsSelected(points.length)
    }
    if (action.kind === 'extend') {
      // Shift+arrow: the selection grows (or shrinks) from the anchor to the neighbour, and the focus goes there.
      // An anchor set where the keyboard was is stale once the focus came here another way (a click): this point is then the anchor.
      const kept =
        pointAnchor?.lane === lane &&
        pointAnchor.focus === at &&
        autoPick?.lane === lane &&
        autoPick.ticks.has(pointAnchor.tick) &&
        hasPoint(lane, pointAnchor.tick)
      const anchor = kept ? pointAnchor!.tick : at
      const to = points[goIndex(points.length, index, action.to)]!.tick
      const n = rangeTicks(points, anchor, to).length
      void focusPointCell(lane, to, anchor)
      return sayPointsSelected(n)
    }
    if (action.kind === 'edit') {
      const row = laneRow(lane)
      if (!row) return
      limitNote = null
      // On one of several selected points the field takes the whole selection (#1075, #1138).
      const group = selectedGroup(lane, at)
      editing = { lane, tick: at, x: tickToX(at, shown), y: yOfPos(axis.pos(point.value), geoOf(row)), back: cell, ...(group ? { ticks: group } : {}) }
      return
    }
    if (action.kind === 'delete') {
      // On one of several selected points Delete removes them all, one history entry (#1138).
      const group = selectedGroup(lane, at) ?? [at]
      const gone = new Set(group)
      const next =
        points.slice(index + 1).find((p) => !gone.has(p.tick)) ??
        points
          .slice(0, index)
          .reverse()
          .find((p) => !gone.has(p.tick))
      if (!run(removePoints(lane, group))) return
      announce(group.length > 1 ? t('automation.saidRemovedMany', { n: group.length }) : t('automation.saidRemoved', { at: atText(at) }))
      autoPick = null
      if (next) void focusPointCell(lane, next.tick)
      else focusLaneHead(lane)
      return
    }
    if (action.kind === 'curve') {
      // C and Shift+C: the next or the previous curve of the list (#881), one `points.update`.
      if (axis.steps) return announce(t('automation.saidStepsOnly'))
      const shape = nextShape(point.shape, action.direction)
      if (run(updatePoints(lane, [asPoint({ ...point, shape })]))) announce(t('automation.saidCurve', { shape: t(SHAPE_NAMES[shape].word), at: atText(at) }))
      return
    }
    if (action.kind === 'value') {
      // On a point of the selection the step moves every selected point (#1088), one `points.update`, one undo.
      const sel = autoSel && autoSel.lane === lane && autoSel.points.some((p) => p.tick === at) ? autoSel.points : [point]
      // A decibel lane shifts every selected point by the same decibels, 0.5 or 3 with Shift (#1193).
      const db = axis.db ? shiftInDb(axis, sel, action.direction, action.big) : null
      const moved = db
        ? db.changes.map((c) => ({ p: sel.find((q) => q.tick === c.tick)!, value: c.value }))
        : sel.map((p) => ({ p, value: stepValue(axis, p.value, action.direction, action.big) })).filter((m) => m.value !== m.p.value)
      const value = stepValue(axis, point.value, action.direction, action.big)
      const setOf = (m: (typeof moved)[number]) => t('automation.saidSet', { value: axis.format(m.value), at: atText(m.p.tick) })
      const said = db
        ? [
            moved.length === 0
              ? sel.length > 1
                ? t('automation.saidNoneShifted', { n: sel.length })
                : t('automation.saidSet', { value: axis.format(point.value), at: atText(at) })
              : moved.length === 1
                ? setOf(moved[0]!)
                : t(action.direction === 1 ? 'automation.saidRaisedDb' : 'automation.saidLoweredDb', {
                    n: moved.length,
                    by: dbText(action.big ? DB_BIG_STEP : DB_STEP),
                  }),
            // Every point that met a bound is named, whoever else moved (#1193).
            ...(db.stopped > 0 ? [t('automation.saidStoppedAt', { n: db.stopped, bound: axis.format(db.bound ?? axis.clamp(axis.max)) })] : []),
          ].join(', ')
        : moved.length === 1
          ? setOf(moved[0]!)
          : sel.length > 1
            ? moved.length === 0
              ? t('automation.saidNoneShifted', { n: sel.length })
              : t('automation.saidShiftedPoints', { n: moved.length })
            : t('automation.saidSet', { value: axis.format(value), at: atText(at) })
      if (moved.length === 0) return announce(said)
      if (
        run(
          updatePoints(
            lane,
            moved.map((m) => asPoint({ ...m.p, value: m.value })),
          ),
        )
      )
        announce(said)
      return
    }
    // Alt+Left and Right: one snap step, as a drag does it (the old point out, the new one in, one history group).
    const target = keyTargetAt(meter, snap, shown.pxPerTick, at, action.direction)
    const to = target === at || target > MAX_TICK ? null : target
    if (to === null) return announce(t('automation.saidCannotMove'))
    // A key never removes a point it was not on: another point on the target tick stops the move (a pointer drag replaces it, as seen).
    if (hasPoint(lane, to)) return announce(t('automation.saidOccupied', { at: atText(to) }))
    const plan = planMove(points, [point], [{ ...point, tick: to }])
    if (plan?.kind === 'move') inGroup([removePoints(lane, plan.remove), addPoints(lane, plan.add)])
    // Nothing to do, or the project refused it: said, so that a key is never silent.
    if (!hasPoint(lane, to)) return announce(t('automation.saidCannotMove'))
    announce(t('automation.saidMovedPoint', { at: atText(to) }))
    void focusPointCell(lane, to)
  }

  /** The most cells of points a lane shows at once: a denser view keeps the focused one only (the keyboard still reaches every point). */
  const MAX_POINT_CELLS = 256
  /** The size of a point's cell, in CSS pixels. */
  const POINT_CELL = 14
  /** The rows of the grid: each track's clips, and one row per lane shown (a track's or the master's) for its points. */
  const gridRows = $derived(layout.rows.filter((r) => (r.kind === 'track' && r.trackId !== MASTER) || (r.kind === 'lane' && !!r.lane && laneRefs.has(r.lane))))
  /**
   * The words of a point's cell, kept by lane object (the project replaces a lane when it changes) and by index, so that a scroll or
   * the playback, which move the cells, never rebuild them; a new language or meter starts a new cache.
   */
  const labelCache = $derived.by(() => {
    void ui.lang
    void signature
    return new WeakMap<object, string[]>()
  })
  /** A number of decibels as the page's language writes it (0.5, 0,5). */
  const dbText = (n: number) => new Intl.NumberFormat(ui.lang).format(n)
  function pointLabel(info: LaneInfo, i: number): string {
    let labels = labelCache.get(info.lane)
    if (!labels) {
      labels = []
      labelCache.set(info.lane, labels)
    }
    const points = pointsOf(info.lane)
    const p = points[i]!
    labels[i] ??= t('automation.pointCell', {
      value: info.axis.format(p.value),
      at: atText(p.tick),
      // A lane of a choice or whole number plays every point as a step, whatever curve an older project stored (#984).
      curve: t(SHAPE_NAMES[info.axis.steps ? 'step' : p.shape].word),
      i: i + 1,
      n: points.length,
    })
    return labels[i]
  }
  /** The cells of a lane's points: those in sight (up to the cap), and the focused one wherever it is. */
  function pointCells(row: Row) {
    const ref = row.lane ? laneRefs.get(row.lane) : undefined
    if (!ref || stageW === 0) return []
    const points = pointsOf(ref.info.lane)
    const geo = geoOf(row)
    const inRows = geo.top + geo.height >= RULER_HEIGHT && geo.top <= stageH
    const [from, to] = visibleRange(shown, stageW)
    const lo = lowerBound(points, from)
    const hi = lowerBound(points, to + 1)
    // A local set, built and read in this call: no reactivity to give it.
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    const chosen = new Set<number>()
    if (inRows && hi - lo <= MAX_POINT_CELLS) for (let i = lo; i < hi; i++) chosen.add(i)
    const focused = focusPoint
    if (focused && focused.lane === row.lane) {
      const i = lowerBound(points, focused.tick)
      if (points[i]?.tick === focused.tick) chosen.add(i)
    }
    const pick = autoPick
    const selected = pick && pick.lane === row.lane ? pick.ticks : NO_TICKS
    return [...chosen]
      .sort((a, b) => a - b)
      .map((i) => {
        const p = points[i]!
        return {
          tick: p.tick,
          left: tickToX(p.tick, shown) - POINT_CELL / 2,
          top: yOfPos(ref.info.axis.pos(p.value), geo) - POINT_CELL / 2,
          selected: selected.has(p.tick),
          label: selected.has(p.tick) ? t('automation.pointSelectedName', { label: pointLabel(ref.info, i) }) : pointLabel(ref.info, i),
        }
      })
  }

  // Undo and redo say what they did here too (#494), from wherever they were asked; what was said before the view opened is not said again.
  let heardHistory = untrack(() => ui.historySaid.n)
  $effect(() => {
    const message = ui.historySaid
    if (message.n === heardHistory) return
    heardHistory = message.n
    untrack(() => {
      announce(message.text)
      if (itemsHadFocus) void keepItemsFocus()
    })
  })
  /** Whether the keyboard was last in the clips' grid (a focus that leaves it for another element clears it; a removed cell does not). */
  let itemsHadFocus = false
  function onItemsFocusOut(event: FocusEvent) {
    const to = event.relatedTarget as Node | null
    if (to && !itemsEl?.contains(to)) itemsHadFocus = false
  }
  /** An undo or a redo can take away the focused clip: the focus goes back to the grid's tab stop. */
  async function keepItemsFocus() {
    await tick()
    const active = document.activeElement
    if (active && active !== document.body) return
    itemsEl?.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
  }

  // The window loses the pointer: nothing may stay half done.
  const silence = () => cancel()

  // A plain vertical wheel scrolls the lanes, over the grid or over the track headers; the grid keeps Shift and Ctrl for time and zoom.
  $effect(() => {
    const elements = [stage, heads].filter((e): e is HTMLDivElement => !!e)
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
      event.preventDefault()
      const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stageH : 1
      scrollY = clampScrollY(y0 + event.deltaY * scale, layout.total, stageH)
    }
    for (const element of elements) element.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      for (const element of elements) element.removeEventListener('wheel', onWheel)
    }
  })

  // The track that takes the selection (a key, a click, the mixer, an agent) is brought into the window whatever the lanes open above
  // and below it (#1095): the view scrolls to its row, never past what it needs. Only a change of selection scrolls, so a wheel or
  // a lane that opens does not pull the view back.
  // The selection the view was last brought to is kept with the view's memory: coming back to the arrangement leaves the scroll where it was left.
  // A selection made by a press in the stage (or in a header) is not brought into view: the gesture it starts reads the rows at the scroll it began with.
  let pressing = false
  $effect(() => {
    const down = (event: PointerEvent) => (pressing = event.target instanceof Node && !!(stage?.contains(event.target) || heads?.contains(event.target)))
    const up = () => (pressing = false)
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointerup', up, true)
    window.addEventListener('pointercancel', up, true)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointerup', up, true)
      window.removeEventListener('pointercancel', up, true)
    }
  })
  let revealed: string | undefined = typeof left?.revealed === 'string' ? left.revealed : undefined
  $effect(() => {
    const id = project.selected?.id
    const room = stageH - RULER_HEIGHT
    // Not measured yet: the next run, when the stage has its height, does it.
    if (id === revealed || room <= 0) return
    revealed = id
    if (!id || pressing) return
    untrack(() => {
      const row = layout.rows.find((r) => r.kind === 'track' && r.trackId === id)
      if (!row) return
      if (row.top < y0) scrollY = clampScrollY(row.top, layout.total, stageH)
      else if (row.top + row.height > y0 + room) scrollY = clampScrollY(row.top + row.height - room, layout.total, stageH)
    })
  })

  // The headers column scrolls like the vertical bar, by its own `scrollTop` (#1095): the one vertical scroll of the view is `scrollY`, the
  // column follows it, and a scroll the browser does by itself (a focus, `scrollIntoView`, a click on a row out of the window, up as well as
  // down) is turned into `scrollY`, so that the rows, the clips and the bar stay level.
  let heads: HTMLDivElement | undefined = $state()
  $effect(() => {
    const element = heads
    if (!element) return
    // To the pixel: the rows are 44 px high (#471), so a focus can land a pixel off.
    if (Math.abs(element.scrollTop - y0) >= 0.5) element.scrollTop = y0
  })
  function onHeadsScroll() {
    const element = heads
    if (!element) return
    // The echo of the view's own scroll lands within a pixel of it; anything else is the browser's.
    const expected = Math.min(y0, element.scrollHeight - element.clientHeight)
    if (Math.abs(element.scrollTop - expected) <= SYNC_PX) return
    scrollY = clampScrollY(element.scrollTop, layout.total, stageH)
  }

  // A focus in the headers brings its row into view, up as well as down (the column scrolls by its own `scrollTop`, which `onHeadsScroll` turns into the view's scroll).
  function onHeadsFocus(event: FocusEvent) {
    const target = event.target
    if (!(target instanceof HTMLElement)) return
    // After the frame: the column's own scroll (a focus below the window) has been folded into `scrollY` by then.
    requestAnimationFrame(() => {
      const column = heads
      if (!column || !target.isConnected) return
      const row = target.closest('.row, .lane-head, .add-head') ?? target
      const box = row.getBoundingClientRect()
      const area = column.getBoundingClientRect()
      const top = area.top + RULER_HEIGHT
      // Whole pixels: the scrollbar beside the rows holds whole pixels, and the rows must stay level with it.
      if (box.top < top) scrollY = clampScrollY(Math.floor(y0 - (top - box.top)), layout.total, stageH)
      else if (box.bottom > area.bottom) scrollY = clampScrollY(Math.ceil(y0 + (box.bottom - area.bottom)), layout.total, stageH)
    })
  }

  // A track folds while its lanes are in use (the chevron, the key, an agent's `view.fold_track`, #198): what was selected,
  // typed or dragged there is let go, as out of reach; the keyboard goes to the track's name.
  $effect.pre(() => {
    // The lanes of a track that folds, or whose lanes close (the chevron, Fold all automation lanes), are out of reach (#1095).
    const folds = folded
    const opened = open
    const hidden = (id: string) => folds.has(id) || !opened.has(id)
    untrack(() => {
      const trackOf = (lane: string) => allEntries.find((e) => lane in e.track.automation)?.id ?? ''
      const gone = (at: { lane: string } | null) => at !== null && hidden(trackOf(at.lane))
      if (gone(autoPick)) autoPick = null
      if (gone(hover)) hover = null
      // A field or a dialog that closes with the lane held the keyboard, outside of the rows: it goes to the same name.
      const closed = [editing, ramping].find(gone)
      const typed = closed ? trackOf(closed.lane) : undefined
      if (gone(editing)) editing = null
      if (gone(ramping)) ramping = null
      if (gone(focusPoint)) focusPoint = null
      if (gesture && 'lane' in gesture && gone(gesture)) cancel()
      const active = document.activeElement
      if (!(active instanceof HTMLElement) || !(typed || stage?.contains(active) || heads?.contains(active))) return
      const lane = active.dataset.pointLane ?? active.closest<HTMLElement>('[data-lane]')?.dataset.lane
      const owner = typed ?? (lane !== undefined ? trackOf(lane) : active.closest<HTMLElement>('[data-track]')?.dataset.track)
      if (!owner || !hidden(owner)) return
      const back = () => {
        // Only when the keyboard is nowhere: on the page, or in a dialog that closed.
        const now = document.activeElement
        if (now && now !== document.body && !now.closest('dialog:not([open])')) return
        heads?.querySelector<HTMLElement>(`[data-testid="track-header"][data-track="${CSS.escape(owner)}"] [data-testid="arr-track"]`)?.focus()
      }
      void tick().then(() => {
        back()
        // A dialog is closed by its own effect: its focus is let go with the next frame.
        requestAnimationFrame(back)
      })
    })
  })

  // The vertical scrollbar is a native one beside the grid; its content is the rows, so its range is the view's.
  let vbar: HTMLDivElement | undefined = $state()
  const overflowing = $derived(layout.total > stageH - RULER_HEIGHT)
  $effect(() => {
    const element = vbar
    if (!element) return
    // To the pixel: the rows are 44 px high (#471), so a focus can land a pixel off, which the bar must still show.
    if (Math.abs(element.scrollTop - y0) >= 0.5) element.scrollTop = y0
  })
  function onVBarScroll() {
    const element = vbar
    if (!element) return
    const expected = Math.min(y0, element.scrollHeight - element.clientHeight)
    if (Math.abs(element.scrollTop - expected) <= SYNC_PX) return
    scrollY = clampScrollY(element.scrollTop, layout.total, stageH)
  }
</script>

{#snippet fold(id: string, lanes: number, label: string)}
  <button
    class="fold"
    class:has={lanes > 0}
    aria-expanded={open.has(id)}
    aria-label={label}
    title={lanes > 0 ? `${label} · ${t('automation.lanes', { n: lanes })}` : undefined}
    data-testid="arr-automation-toggle"
    onclick={() => toggleOpen(id)}
  >
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"
      ><path
        d={open.has(id) ? 'M2 4 L 6 8 L 10 4' : 'M4 2 L 8 6 L 4 10'}
        fill="none"
        stroke="currentColor"
        stroke-width="1.6"
        stroke-linecap="round"
        stroke-linejoin="round"
      /></svg
    >
    {#if lanes > 0}<span class="n">{lanes}</span>{/if}
  </button>
{/snippet}

<svelte:window onblur={silence} />
<svelte:document onvisibilitychange={silence} />

<div
  class="arr"
  data-testid="arrangement"
  data-block-count={blocks.length}
  data-selected-count={selection.length}
  data-blocks={blocks.length <= 48
    ? JSON.stringify(blocks.map(({ id, track, row, clip, start, length, offset }) => ({ id, track, row, clip, start, length, offset })))
    : undefined}
  data-selection={JSON.stringify(selection.map((b) => b.id))}
  data-loop={transport?.loop_region ? `${transport.loop_region.start}-${transport.loop_region.end}` : ''}
  data-loop-on={loopOn}
  data-position={position ?? ''}
  data-follow={follow}
  data-mode={mode}
>
  <div class="toolbar" role="toolbar" aria-label={t('arrangement.tools')}>
    <div class="group" role="radiogroup" aria-label={t('pianoRoll.tools')}>
      <button role="radio" aria-checked={mode === 'draw'} title={t('arrangement.drawHint')} data-testid="arr-tool-draw" onclick={() => (mode = 'draw')}
        >{t('pianoRoll.draw')}</button
      >
      <button role="radio" aria-checked={mode === 'select'} title={t('arrangement.selectHint')} data-testid="arr-tool-select" onclick={() => (mode = 'select')}
        >{t('pianoRoll.select')}</button
      >
    </div>
    <label class="field">
      <span>{t('pianoRoll.snap')}</span>
      <select
        aria-label={t('pianoRoll.snap')}
        data-testid="arr-snap"
        value={snap}
        disabled={!project.view}
        onchange={(e) => {
          // Refused, the field shows the setting in force again.
          if (!run(setSnap('arrangement', parseSnap('arrangement', e.currentTarget.value)))) e.currentTarget.value = snap
        }}
      >
        {#each SNAP_SETTINGS as setting (setting)}
          <option value={setting}>{t(`pianoRoll.snap.${setting}`)}</option>
        {/each}
      </select>
    </label>
    <button title={t('arrangement.splitHint')} disabled={cuts.length === 0} data-testid="arr-split" onclick={() => splitSelected()}
      >{t('arrangement.split')}</button
    >
    <button title={t('arrangement.duplicateHint')} disabled={selection.length === 0} data-testid="arr-duplicate" onclick={() => duplicate(false)}
      >{t('arrangement.duplicate')}{#if selection.length > 1}
        ({selection.length}){/if}</button
    >
    <button disabled={selection.length === 0 && !autoSel} data-testid="arr-delete" onclick={() => (autoSel ? removePicked() : removeSelected())}
      >{t('arrangement.delete')}</button
    >
    <span class="zoom" role="group" aria-label={t('arrangement.zoom')}>
      <button
        title={t('arrangement.zoomOut')}
        aria-label={t('arrangement.zoomOut')}
        disabled={!canZoomOut}
        data-testid="arr-zoom-out"
        onclick={() => zoomBy(1 / ZOOM_STEP)}>−</button
      >
      <button
        title={t('arrangement.zoomIn')}
        aria-label={t('arrangement.zoomIn')}
        disabled={!canZoomIn}
        data-testid="arr-zoom-in"
        onclick={() => zoomBy(ZOOM_STEP)}>+</button
      >
      <button title={t('arrangement.fitSongHint')} aria-label={t('arrangement.fitSong')} data-testid="arr-fit-song" onclick={fitSong}
        >{t('arrangement.fitSongShort')}</button
      >
    </span>
    <button class="follow" title={t('arrangement.followHint')} aria-pressed={follow} data-testid="arr-follow" onclick={followAgain}
      >{t('arrangement.follow')}</button
    >
    <button
      class="more"
      title={t('arrangement.moreHint')}
      aria-label={t('arrangement.more')}
      aria-haspopup="menu"
      aria-expanded={ui.contextMenu?.label === t('arrangement.more')}
      data-testid="arr-more"
      onclick={openMore}>⋯</button
    >
    <span class="count" data-testid="arr-count" title={countText}>{countText}</span>
  </div>

  <div class="board" class:scrolls={overflowing} style:--head="276px" style:--ruler="{RULER_HEIGHT}px">
    {#if blocks.length === 0}
      <!-- Nothing to arrange yet. No track: the master row stays visible and the welcome message sits in the empty tracks area below it.
           A track and no clip: the same guide, one step shorter (#474). Under the last row, out of the lanes' way. -->
      <div
        class="empty"
        data-testid={entries.length === 0 ? 'arrangement-empty' : 'arrangement-no-clips'}
        style:top="{Math.min(RULER_HEIGHT + layout.total - y0, Math.max(RULER_HEIGHT, stageH - 140))}px"
      >
        <p class="lead">{t(entries.length === 0 ? 'arrangement.empty' : 'timeline.guide.noClips')}</p>
        <ol class="guide">
          {#if !engine.started}<li>{t('timeline.guide.step0')}</li>{/if}
          {#if entries.length === 0}<li>{t('timeline.guide.step1')}</li>{/if}
          <li>{t('timeline.guide.step2')}</li>
          <li>{t('timeline.guide.step3')}</li>
        </ol>
        <button type="button" class="guide-keys" data-testid="guide-shortcuts" onclick={() => (ui.helpOpen = true)}>{t('timeline.guide.shortcuts')}</button>
      </div>
    {/if}
    <div
      class="heads"
      role="presentation"
      bind:this={heads}
      onscroll={onHeadsScroll}
      onfocusin={onHeadsFocus}
      onkeydown={onHeadsKey}
      data-testid="arr-heads"
      use:dropTarget={{ ui, accepts: createsTrack, drop: (item) => putItem(stores, item, { type: 'new-track' }) }}
    >
      <div class="slide">
        {#each layout.rows as row (row.kind === 'lane' ? `lane:${row.lane}` : `${row.kind}:${row.trackId}`)}
          {#if row.kind === 'track'}
            {@const entry = allEntries[row.track]!}
            {@const isMaster = entry.id === MASTER}
            {@const lanes = Object.keys(entry.track.automation).length}
            {#if isMaster}
              <!-- The master row: pinned at the bottom, no back-track button, no colour swatch, cannot be deleted or moved. -->
              <div class="row master-row" style:height="{row.height}px" data-testid="arr-master-row">
                <div class="head master-head">
                  <span class="swatch" style:background="var(--fk-text-muted)"></span>
                  <span class="label">{t('mixer.master')}</span>
                </div>
                <div class="lane-meter">
                  <LevelMeter
                    snap={meters.snap(MASTER_METER)}
                    orientation="horizontal"
                    label={t('meter.master')}
                    clipLabel={t('meter.clip')}
                    resetLabel={t('meter.reset', { name: t('mixer.master') })}
                    onreset={() => meters.reset(MASTER_METER)}
                    testid="arr-master-meter"
                  />
                </div>
                {@render fold(MASTER, lanes, t(open.has(MASTER) ? 'automation.hideMaster' : 'automation.showMaster'))}
              </div>
            {:else}
              {@const trackEntry = entries[row.track]!}
              <LaneHeader
                entry={trackEntry}
                height={row.height}
                base={laneBase}
                folded={folded.has(trackEntry.id)}
                selected={project.selected?.id === trackEntry.id}
                soloed={project.soloed.includes(trackEntry.id)}
                armed={project.armed.includes(trackEntry.id)}
                implied={project.silencedBySolo(trackEntry.id)}
                detached={detached.has(trackEntry.id)}
                {drag}
                dragging={dragId === trackEntry.id}
                dropTarget={dragId !== null && overId === trackEntry.id && dragId !== trackEntry.id}
              >
                {#if detached.has(trackEntry.id)}
                  <button
                    class="back"
                    title={t('arrangement.backTrackHint', { name: trackLabel(trackEntry, t) })}
                    aria-label={t('arrangement.backTrack') + ' · ' + trackLabel(trackEntry, t)}
                    data-testid="arr-back-track"
                    onclick={() => run(backTrackToArrangement(trackEntry.id))}
                  >
                    <span aria-hidden="true">↩</span>
                  </button>
                {/if}
                {#if !folded.has(trackEntry.id)}{@render fold(
                    trackEntry.id,
                    lanes,
                    t(open.has(trackEntry.id) ? 'automation.hide' : 'automation.show', { name: trackLabel(trackEntry, t) }),
                  )}{/if}
              </LaneHeader>
            {/if}
          {:else if row.kind === 'lane'}
            {@const ref = laneRefs.get(row.lane ?? '')}
            {#if ref}
              {@const live =
                shownTick === null ? null : valueAt(pointsOf(ref.info.lane), shownTick, ref.info.lane.target, ref.info.axis.log, ref.info.axis.steps)}
              {@const count = pointsOf(ref.info.lane).length}
              <!-- The group relays the keys of its buttons: I (Insert), R and Right (#769). -->
              <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
              <div
                class="lane-head"
                style:height="{row.height}px"
                style:--swatch={ref.color}
                role="group"
                aria-label={t('automation.lane', { title: ref.name.full })}
                title={t('automation.laneHint', { point: pointKeyLabel, ramp: rampKeyLabel, curve: curveKeyLabel })}
                data-testid="arr-lane"
                data-lane={row.lane}
                data-target={ref.info.title}
                data-points={count}
                onkeydown={(e) => onLaneHeadKey(e, row.lane!)}
              >
                <span class="swatch"></span>
                <span class="lane-name" title={ref.name.full}
                  ><span class="group" data-testid="arr-lane-owner"
                    ><span class="owner">{ref.name.owner}</span>{#if ref.name.rank}<span class="rank">{ref.name.rank}</span
                      >{/if}{#if ref.name.group !== null}<span class="sep" aria-hidden="true"> › </span><span class="dev">{ref.name.group}</span>{/if}</span
                  ><span class="param">{ref.name.label}</span><span class="count" data-testid="arr-lane-count">{t('automation.pointCount', { n: count })}</span
                  ></span
                >
                <span class="lane-value" title={t('automation.valueNow')} data-testid="arr-lane-value"
                  >{live === null ? '' : ref.info.axis.format(ref.info.axis.steps ? ref.info.axis.clamp(live) : live)}</span
                >
                <button
                  class="lane-tool"
                  aria-label={t('automation.addPointFor', { title: ref.name.full })}
                  aria-keyshortcuts="{pointKeyLabel} Insert"
                  title={withShortcut(t('automation.addPoint'), [pointKeyLabel])}
                  data-testid="arr-lane-point"
                  onclick={(e) => pointAtHead(row.lane!, e.currentTarget)}
                >
                  <svg width="10" height="10" viewBox="0 0 14 14" aria-hidden="true"
                    ><path d="M7 2 V 12 M2 7 H 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg
                  >
                </button>
                <button
                  class="lane-tool"
                  aria-label={t('automation.rampFor', { title: ref.name.full })}
                  aria-keyshortcuts={rampKeyLabel}
                  title={withShortcut(t('automation.ramp'), [rampKeyLabel])}
                  data-testid="arr-lane-ramp"
                  onclick={(e) => openRamp(row.lane!, e.currentTarget)}
                >
                  <svg width="10" height="10" viewBox="0 0 14 14" aria-hidden="true"
                    ><path d="M2 12 L 12 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg
                  >
                </button>
                <button
                  class="lane-delete"
                  aria-label={t('automation.deleteLane', { title: ref.name.full })}
                  title={t('automation.deleteLane', { title: ref.name.full })}
                  data-testid="arr-lane-delete"
                  onclick={() => {
                    // Read before the command: the lane is gone from the page once it ran.
                    const said = t('automation.saidLaneDeleted', { title: ref.name.full, n: count })
                    if (run(deleteLane(row.lane!))) announce(said)
                  }}
                >
                  <svg width="10" height="10" viewBox="0 0 14 14" aria-hidden="true"
                    ><path d="M3 3 L 11 11 M11 3 L 3 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg
                  >
                </button>
              </div>
            {/if}
          {:else}
            {@const entry = allEntries[row.track]!}
            {@const realEntry = entries[row.track]}
            {@const free = freeOptions(entry.id)}
            <div class="add-head" style:height="{row.height}px" data-track={row.trackId}>
              <select
                aria-label={entry.id === MASTER
                  ? t('automation.addLaneForMaster')
                  : t('automation.addLaneFor', { name: realEntry ? trackLabel(realEntry, t) : '' })}
                disabled={free.length === 0}
                data-testid="arr-add-lane"
                value=""
                onchange={(e) => {
                  addLane(entry.id, e.currentTarget.value)
                  e.currentTarget.value = ''
                }}
              >
                <option value="" disabled selected>{t('automation.addLane')}</option>
                {#each [...new Set(free.map((o) => o.group))] as group (group)}
                  <optgroup label={group}>
                    {#each free.filter((o) => o.group === group) as option (option.key)}
                      <option value={option.key}>{option.label}</option>
                    {/each}
                  </optgroup>
                {/each}
              </select>
            </div>
          {/if}
        {/each}
      </div>
    </div>
    <div
      class="stage"
      bind:this={stage}
      bind:clientWidth={stageW}
      bind:clientHeight={stageH}
      role="presentation"
      data-testid="arr-stage"
      id="arr-stage-grid"
      data-scroll-y={y0}
      data-cursor={gesture ? undefined : cursor}
      data-handle={handlesNow ? (handlesNow.strong ?? 'body') : undefined}
      data-fade-handle={fadeHandlesNow?.strong?.side}
      data-gesture={gesture ? gesture.kind + (gesture.moved ? ' moved' : '') : undefined}
      onpointerdown={onPointerDown}
      onpointermove={onPointerMove}
      onpointerup={onPointerUp}
      onpointercancel={() => finish(false)}
      onpointerleave={() => {
        if (!gesture) edgeHover = null
      }}
      onlostpointercapture={() => gesture && finish(false)}
      ondblclick={onDoubleClick}
      ondragover={onDragOver}
      ondrop={onDrop}
      oncontextmenu={onContextMenu}
      onkeydown={onKeyDown}
      onkeydowncapture={handScroll}
      onwheelcapture={handScroll}
    >
      <TimeGrid bind:this={grid} signature={meter} {totalBars} bind:view {snap} playhead={position} drawBody={body} label={t('arrangement.grid')} />
      {#if gestureLines && pointer}
        <GestureLabel x={pointer.x} y={pointer.y} width={stageW} height={stageH} lines={gestureLines} />
      {/if}
      {#if markerLines && markerDrag}
        <GestureLabel x={markerDrag.x} y={markerDrag.y} width={stageW} height={stageH} lines={markerLines} />
      {/if}
      <!-- The section markers on the ruler (#473): named buttons; a click puts the playhead there. -->
      <div class="markers" role="group" aria-label={t('arrangement.markers')} data-testid="arr-markers">
        {#each shownMarkers as marker (marker.id)}
          {@const x = tickToX(marker.tick, shown)}
          {@const dragged = markerDrag?.id === marker.id}
          {#if dragged || (x >= -200 && x <= stageW)}
            {#if renaming?.id === marker.id}
              <input
                class="marker-field"
                style:left="{Math.max(0, x)}px"
                aria-label={t('arrangement.markerRename')}
                data-testid="arr-marker-field"
                onpointerdown={(e) => e.stopPropagation()}
                bind:value={renaming.text}
                onkeydown={(e) => {
                  // The focus goes to the marker's button: Enter's own action must not press it (that would seek).
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    finishRename(true, true)
                  } else if (e.key === 'Escape') {
                    e.preventDefault()
                    finishRename(false, true)
                  }
                  e.stopPropagation()
                }}
                onblur={commitRename}
                {@attach (el) => el.focus()}
              />
            {:else}
              <button
                class="marker"
                class:dragging={dragged && markerDrag?.moved}
                class:colored={marker.color}
                type="button"
                style:left="{x}px"
                style:--marker-color={marker.color}
                title={t('arrangement.markerHint')}
                aria-label={t('arrangement.markerSaid', { name: marker.name, bar: barNumberOf(meter, marker.tick) })}
                data-testid="arr-marker"
                data-space="transport"
                data-marker={marker.id}
                data-ruler={`marker:${marker.id}`}
                tabindex={`marker:${marker.id}` === rulerTab ? 0 : -1}
                onfocus={() => (rulerStop = `marker:${marker.id}`)}
                onpointerdown={(e) => onMarkerDown(e, marker)}
                onpointermove={onMarkerMove}
                onpointerup={(e) => onMarkerUp(e, marker)}
                onpointercancel={() => (markerDrag = null)}
                onlostpointercapture={() => (markerDrag = null)}
                onclick={(e) => {
                  // A keyboard activation (no pointer): a pointer's click was handled on release.
                  if (e.detail === 0) goToMarker(marker)
                }}
                oncontextmenu={(e) => onMarkerContext(e, marker)}
                ondblclick={(e) => {
                  e.stopPropagation()
                  renaming = { id: marker.id, text: marker.name }
                }}
                onkeydown={(e) => onMarkerKey(e, marker)}>{marker.name}</button
              >
            {/if}
          {/if}
        {/each}
      </div>
      <!-- The key changes on the ruler (#953): the key from that bar on; a click puts the playhead there, a drag moves it by bars. -->
      <!-- The time-signature changes on the ruler (#990): the signature from that bar on; a click puts the playhead there, a drag moves it by bars. -->
      <div class="sig-changes" role="group" aria-label={t('signature.group')} data-testid="arr-signature-changes">
        {#each sigChanges as change (change.tick)}
          {@const dragging = sigDrag?.tick === change.tick ? sigDrag.dx : 0}
          {@const x = tickToX(change.tick, shown) + dragging}
          {#if sigEditing?.tick === change.tick}
            <input
              class="sig-field"
              style:left="{Math.max(0, x)}px"
              aria-label={t('signature.field', { bar: change.bar })}
              aria-invalid={sigEditing.invalid ? 'true' : undefined}
              data-testid="arr-signature-field"
              onpointerdown={(e) => e.stopPropagation()}
              bind:value={sigEditing.text}
              oninput={() => sigEditing && (sigEditing.invalid = false)}
              onkeydown={(e) => {
                // The focus goes back to the mark: Enter's own action must not press it (that would seek).
                if (e.key === 'Enter') {
                  e.preventDefault()
                  finishSigEdit(true, true)
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  finishSigEdit(false, true)
                }
                e.stopPropagation()
              }}
              onblur={() => finishSigEdit(true, false)}
              {@attach (el) => {
                el.focus()
                el.select()
              }}
            />
          {:else if x >= -200 && x <= stageW}
            <button
              class="sig-change"
              class:dragging={dragging !== 0}
              type="button"
              style:left="{x}px"
              title={t('signature.hint')}
              aria-label={t('signature.title', { sig: change.name, bar: change.bar })}
              data-testid="arr-signature-change"
              data-space="transport"
              data-tick={change.tick}
              data-ruler={`sig:${change.tick}`}
              tabindex={`sig:${change.tick}` === rulerTab ? 0 : -1}
              onfocus={() => (rulerStop = `sig:${change.tick}`)}
              onpointerdown={(e) => onSigDown(e, change)}
              onpointermove={onSigMove}
              onpointerup={(e) => onSigUp(e, change)}
              onpointercancel={() => (sigDrag = null)}
              onlostpointercapture={() => (sigDrag = null)}
              oncontextmenu={(e) => onSigContext(e, change)}
              onkeydown={(e) => onSigKey(e, change)}
              ondblclick={(e) => {
                e.stopPropagation()
                startSigEdit(change)
              }}
              onclick={(e) => {
                if (e.detail === 0) goToTick(change.tick)
              }}>{change.name}</button
            >
          {/if}
        {/each}
      </div>
      <div class="key-changes" role="group" aria-label={t('scale.keyChange.group')} data-testid="arr-key-changes">
        {#each keyChanges as change (change.tick)}
          {@const dragging = keyDrag?.tick === change.tick ? keyDrag.dx : 0}
          {@const x = tickToX(change.tick, shown) + dragging + (sigChanges.some((c) => c.tick === change.tick) ? 36 : 0)}
          {#if x >= -200 && x <= stageW}
            <button
              class="key-change"
              class:dragging={dragging !== 0}
              type="button"
              style:left="{x}px"
              title={`${scaleName(change.scale, t)}
${t('scale.keyChange.hint')}`}
              aria-label={t('scale.keyChange.title', { bar: barOf(change.tick), name: scaleName(change.scale, t) })}
              data-testid="arr-key-change"
              data-space="transport"
              data-tick={change.tick}
              data-ruler={`key:${change.tick}`}
              tabindex={`key:${change.tick}` === rulerTab ? 0 : -1}
              onfocus={() => (rulerStop = `key:${change.tick}`)}
              onpointerdown={(e) => onKeyChangeDown(e, change)}
              onpointermove={onKeyChangeMove}
              onpointerup={(e) => onKeyChangeUp(e, change)}
              onpointercancel={() => (keyDrag = null)}
              onlostpointercapture={() => (keyDrag = null)}
              oncontextmenu={(e) => onKeyChangeContext(e, change)}
              onkeydown={(e) => onKeyChangeKey(e, change)}
              onclick={(e) => {
                // A keyboard activation (no pointer): the playhead goes there; a pointer click was handled on release.
                if (e.detail === 0) goToKeyChange(change)
              }}>{change.name}</button
            >
          {/if}
        {/each}
      </div>
      <!-- The clips as named cells over the canvas (#471): the keyboard's and the screen reader's way to them. The pointer goes through to the canvas. -->
      <!-- The cells are the focusable parts of the grid (roving tabindex), as in the launch grid; the grid only listens for their keys. -->
      <!-- svelte-ignore a11y_interactive_supports_focus -->
      <div
        class="items"
        bind:this={itemsEl}
        role="grid"
        aria-label={t('arrangement.clipsGrid')}
        aria-rowcount={gridRows.length}
        aria-multiselectable="true"
        style:top="{RULER_HEIGHT}px"
        data-testid="arr-items"
        onkeydown={onItemKey}
        onfocusin={onItemsFocus}
        onfocusout={onItemsFocusOut}
      >
        {#each gridRows as gridRow, index (gridRow.kind === 'lane' ? `lane:${gridRow.lane}` : `track:${gridRow.trackId}`)}
          {#if gridRow.kind === 'lane'}
            {@const ref = laneRefs.get(gridRow.lane ?? '')}
            {@const points = pointCells(gridRow)}
            {#if ref && points.length > 0}
              <!-- The points of a lane (#769): one cell each, reached from the lane's head; the cell takes its own keys. -->
              <div role="row" aria-rowindex={index + 1} aria-label={t('automation.pointsRow', { title: ref.name.full })} data-testid="arr-point-row">
                {#each points as cell (cell.tick)}
                  <div
                    class="item point"
                    role="gridcell"
                    tabindex="-1"
                    aria-selected={cell.selected}
                    aria-label={cell.label}
                    data-point-lane={gridRow.lane}
                    data-tick={cell.tick}
                    data-testid="arr-point"
                    style:left="{cell.left}px"
                    style:top="{cell.top - RULER_HEIGHT}px"
                    style:width="{POINT_CELL}px"
                    style:height="{POINT_CELL}px"
                    onkeydown={(e) => onPointKey(e, gridRow.lane!, cell.tick)}
                  ></div>
                {/each}
              </div>
            {/if}
          {:else}
            {@const entry = entries[gridRow.track]!}
            {@const row = gridRow.track}
            {@const cells = shownItems.filter((i) => i.block.track === entry.id)}
            {@const here = cursorPos?.row === row && cursorCell && stageW > 0 ? cursorCell : null}
            {#if cells.length > 0 || here}
              <div role="row" aria-rowindex={index + 1} aria-label={trackLabel(entry, t)}>
                {#if here}
                  <div
                    class="item cursor"
                    role="gridcell"
                    tabindex={cursorTab ? 0 : -1}
                    aria-selected="false"
                    aria-label={cursorText}
                    data-cursor=""
                    data-testid="arr-cursor"
                    data-row={cursorPos?.row}
                    data-tick={cursorPos?.tick}
                    style:left="{here.left}px"
                    style:top="{here.top - RULER_HEIGHT}px"
                    style:width="{here.width}px"
                    style:height="{here.height}px"
                  ></div>
                {/if}
                {#each cells as cell (cell.block.id)}
                  <div
                    class="item"
                    role="gridcell"
                    tabindex={cell.block.id === tabId && !cursorTab ? 0 : -1}
                    aria-selected={selectedIds.has(cell.block.id)}
                    aria-label={clipText(cell.block)}
                    data-block={cell.block.id}
                    data-testid="arr-item"
                    style:left="{cell.left}px"
                    style:top="{cell.top - RULER_HEIGHT}px"
                    style:width="{cell.width}px"
                    style:height="{cell.height}px"
                  ></div>
                {/each}
              </div>
            {/if}
          {/if}
        {/each}
      </div>
      <!-- The ruler row of the keyboard cursor (#554): one cell, where Enter puts the playhead. -->
      <!-- The group only relays the keys of its one focusable cell, as the clips' grid does. -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div
        class="ruler-items"
        role="group"
        aria-label={t('arrangement.rulerRow')}
        style:height="{RULER_HEIGHT}px"
        onkeydown={onItemKey}
        onfocusin={onItemsFocus}
        onfocusout={onItemsFocusOut}
      >
        {#if rulerCell}
          <div
            class="item cursor"
            role="button"
            tabindex={cursorTab ? 0 : -1}
            aria-label={cursorText}
            data-cursor=""
            data-testid="arr-cursor"
            data-row="-1"
            data-tick={cursorPos?.tick}
            style:left="{rulerCell.left}px"
            style:top="0px"
            style:width="{rulerCell.width}px"
            style:height="{RULER_HEIGHT}px"
          ></div>
        {/if}
      </div>
      <p class="sr-only" aria-live="polite" data-testid="arr-said" data-n={said.n}>{said.text}</p>
      {#if limitNote}
        <p class="limit-note" role="status" data-testid="value-note" style:left="{limitNote.x}px" style:top="{limitNote.y + 14}px">{limitNote.text}</p>
      {/if}
      {#if editing}
        <div class="anchor" bind:this={editAnchor} style:left="{editing.x}px" style:top="{editing.y}px"></div>
        {#if editAnchor}
          <ValueField
            anchor={editAnchor}
            initial={pointField?.initial ?? ''}
            label={pointField?.label ?? ''}
            howTo={pointField?.howTo}
            hint={pointField?.hint}
            fresh={editing.fresh === true}
            commit={commitValue}
            onclose={(refocus) => {
              const closed = editing
              const edited = editedTick
              editedTick = null
              editing = null
              editAnchor = undefined
              if (!refocus || !closed) return
              // Opened from the keyboard (a lane's head, a point): the point it made or changed takes the keyboard, else what opened it.
              if (closed.back !== undefined) {
                if (edited !== null && hasPoint(closed.lane, edited)) void focusPointCell(closed.lane, edited)
                else if (closed.back?.isConnected) closed.back.focus()
                else focusGrid()
              } else focusGrid()
            }}
          />
        {/if}
      {/if}
    </div>
    {#if overflowing}
      <div
        class="vbar"
        bind:this={vbar}
        onscroll={onVBarScroll}
        data-testid="arr-vscrollbar"
        role="scrollbar"
        aria-controls="arr-stage-grid"
        aria-orientation="vertical"
        aria-valuemin="0"
        aria-valuemax={Math.round(maxScrollY(layout.total, stageH))}
        aria-valuenow={Math.round(y0)}
        tabindex="0"
        aria-label={t('arrangement.scrollRows')}
      >
        <div style:height="{layout.total}px" style:width="1px"></div>
      </div>
    {/if}
    <div class="corner"></div>
    <div
      class="hbar"
      bind:this={scrollbar}
      onscroll={onBarScroll}
      data-testid="arr-scrollbar"
      role="scrollbar"
      aria-controls="arr-stage-grid"
      aria-orientation="horizontal"
      aria-valuemin="0"
      aria-valuemax={totalTicks}
      aria-valuenow={Math.round(shown.scrollTick)}
      tabindex="0"
      aria-label={t('arrangement.scroll')}
    >
      <div style:width="{totalTicks * shown.pxPerTick}px" style:height="1px"></div>
    </div>
  </div>
</div>

<RampDialog
  open={ramping !== null && rampRef !== undefined}
  title={rampRef?.name.full ?? ''}
  from={ramping && rampRef ? t('automation.rampFrom', { value: rampRef.info.axis.format(ramping.from), at: atText(ramping.head) }) : ''}
  axis={rampRef?.info.axis ?? null}
  signature={meter}
  headTick={ramping?.head ?? 0}
  initialPosition={ramping ? String(barNumberOf(meter, ramping.head) + 1) : ''}
  initialShape={rampShape}
  onsubmit={submitRamp}
  onclose={closeRamp}
/>
<FadeDialog
  open={fading !== null}
  length={fading?.length ?? 0}
  beat={fading?.beat ?? 960}
  fadeIn={fading?.fadeIn ?? 0}
  fadeOut={fading?.fadeOut ?? 0}
  onsubmit={submitFades}
  onclose={() => {
    fading = null
    giveFocusBack()
  }}
/>
<BarDialog
  open={repeating !== null}
  name="repeat"
  title={t('arrangement.repeatTitle')}
  label={t('arrangement.repeatLabel', { min: repeating?.min ?? 1 })}
  invalid={t('arrangement.repeatInvalid', { min: repeating?.min ?? 1, max: MAX_GOTO_BAR })}
  go={t('arrangement.repeatGo')}
  cancel={t('arrangement.repeatCancel')}
  initial={repeating?.min ?? 1}
  min={repeating?.min ?? 1}
  max={MAX_GOTO_BAR}
  onsubmit={repeatUpTo}
  onclose={() => {
    repeating = null
    giveFocusBack()
  }}
/>
<BarDialog
  open={lengthening !== null}
  name="lengthen"
  title={t('arrangement.lengthenTitle')}
  label={lengthening && lengthening.ids.length > 1 ? t('arrangement.lengthenLabelMany', { n: lengthening.ids.length }) : t('arrangement.lengthenLabel')}
  invalid={t('arrangement.lengthenInvalid')}
  go={t('arrangement.lengthenGo')}
  cancel={t('arrangement.repeatCancel')}
  initial={lengthening?.initial ?? 1}
  min={lengthening?.min ?? 1}
  max={barStartOf(meter, MAX_GOTO_BAR)}
  parse={(text) => parseEndAt(text, meter)}
  inputmode="decimal"
  onsubmit={lengthenTo}
  onclose={() => {
    lengthening = null
    giveFocusBack()
  }}
/>
<BarDialog
  open={inserting}
  name="insert"
  title={t('arrangement.insertTitle')}
  label={t('arrangement.insertLabel')}
  invalid={t('arrangement.insertInvalid', { max: MAX_INSERT_BARS })}
  go={t('arrangement.insertGo')}
  cancel={t('arrangement.repeatCancel')}
  initial={barCount}
  min={1}
  max={MAX_INSERT_BARS}
  onsubmit={insertBarsFromDialog}
  onclose={() => {
    inserting = false
    giveFocusBack()
  }}
/>

<style>
  .empty {
    position: absolute;
    left: calc(var(--head) + var(--fk-space-4));
    width: min(66ch, calc(100% - var(--head) - 2 * var(--fk-space-4)));
    z-index: 1;
    margin: 0;
    padding: var(--fk-space-4);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-panel);
    background: var(--fk-bg);
    color: var(--fk-text-muted);
    pointer-events: none;
  }
  .empty .lead {
    margin: 0 0 var(--fk-space-2);
    color: var(--fk-text);
    font-weight: 600;
  }
  .guide {
    margin: 0 0 var(--fk-space-3);
    padding-left: var(--fk-space-5);
    max-width: 62ch;
    display: grid;
    gap: var(--fk-space-1);
  }
  .guide-keys {
    pointer-events: auto;
  }
  .arr {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }
  /* The view fills the main area exactly (#1178): nothing of it may make the area scroll, or its scrollbars flicker in a loop. The narrow
     one-column layout scrolls as a whole and keeps its overflow. */
  @media not (max-width: 760px) {
    .arr {
      overflow: clip;
    }
  }
  .toolbar {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: var(--fk-space-2) var(--fk-space-3);
    padding: var(--fk-space-1) var(--fk-space-3);
    border-bottom: 1px solid var(--fk-line);
    font-size: 12px;
    /* Narrower than its controls (below 1280 px), the bar scrolls by itself: the view around it is clipped (#1178). */
    overflow-x: auto;
    scrollbar-width: thin;
  }
  .group {
    display: flex;
    gap: 2px;
  }
  .field {
    display: flex;
    align-items: center;
    gap: var(--fk-space-1);
    color: var(--fk-text-muted);
  }
  button,
  select {
    height: 24px;
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-work);
    background: var(--fk-surface-2);
    color: var(--fk-text);
    font: inherit;
  }
  button {
    padding: 0 var(--fk-space-2);
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.45;
    cursor: default;
  }
  /* On: a fill in the text colour, as the piano roll's tool. */
  button[aria-checked='true'] {
    background: var(--fk-text);
    border-color: var(--fk-text);
    color: var(--fk-bg);
  }
  .count {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    margin-left: auto;
    color: var(--fk-text-muted);
    font-family: var(--fk-font-mono);
  }
  .board {
    display: grid;
    grid-template-columns: var(--head) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) auto;
    position: relative;
    flex: 1;
    min-height: 0;
  }
  .board.scrolls {
    grid-template-columns: var(--head) minmax(0, 1fr) auto;
  }
  .heads {
    overflow: hidden;
    padding-top: var(--ruler);
    border-right: 1px solid var(--fk-line);
    background: var(--fk-surface);
  }
  /* Scrolled by the column's `scrollTop`, not a transform: a transform would hold the rows' fixed layers (the volume field) inside the column. */
  .slide {
    position: relative;
  }
  .row {
    display: flex;
    align-items: stretch;
    border-bottom: 1px solid var(--fk-line);
    box-sizing: border-box;
  }
  .lane-meter {
    display: flex;
    flex: none;
    align-items: center;
    padding: 0 var(--fk-space-1);
  }
  .lane-meter :global(.meter) {
    --len: 52px;
  }
  /* The master row: same layout as a track row but without a clickable button head, and with a distinct top border. */
  .master-row {
    border-top: 1px solid var(--fk-text-muted);
  }
  .master-head {
    display: flex;
    align-items: center;
    gap: var(--fk-space-2);
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0 var(--fk-space-3);
    font-weight: 600;
    color: var(--fk-text-muted);
  }
  .back {
    flex: none;
    align-self: center;
    /* Inside the row at every height, the folded one included (#198). */
    height: 18px;
    line-height: 1;
    margin-right: var(--fk-space-1);
    padding: 0 var(--fk-space-1);
    border-color: var(--fk-text);
    color: var(--fk-text);
    background: var(--fk-surface-2);
  }
  .head {
    display: flex;
    align-items: center;
    gap: var(--fk-space-2);
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0 var(--fk-space-3);
    border: 0;
    border-radius: 0;
    background: transparent;
    text-align: left;
  }
  .swatch {
    flex: none;
    width: 4px;
    align-self: stretch;
    margin: 6px 0;
    border-radius: 2px;
    background: var(--swatch);
  }
  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hbar {
    overflow-x: scroll;
    overflow-y: hidden;
    /* The bar's own thickness (12px, below) and the line above it: the room is kept even where scrollbars overlay. */
    height: 13px;
    border-top: 1px solid var(--fk-line);
  }
  /* Always a visible bar, whatever the platform's overlay scrollbars do: styling the bar turns the overlay off. */
  .hbar::-webkit-scrollbar {
    height: 12px;
  }
  .hbar::-webkit-scrollbar-track {
    background: var(--fk-surface);
  }
  .hbar::-webkit-scrollbar-thumb {
    border: 2px solid var(--fk-surface);
    border-radius: 6px;
    background: var(--fk-text-muted);
  }
  @supports not selector(::-webkit-scrollbar) {
    .hbar {
      scrollbar-width: auto;
      scrollbar-color: var(--fk-text-muted) var(--fk-surface);
    }
  }
  /* Beside the grid, under the ruler: always a visible bar, as the horizontal one. */
  .vbar {
    grid-column: 3;
    grid-row: 1;
    overflow-x: hidden;
    overflow-y: scroll;
    width: 13px;
    margin-top: var(--ruler);
    /* Its content (all the rows) must not size the grid row: the bar takes the height of the stage. */
    contain: size;
    border-left: 1px solid var(--fk-line);
  }
  .vbar::-webkit-scrollbar {
    width: 12px;
  }
  .vbar::-webkit-scrollbar-track {
    background: var(--fk-surface);
  }
  .vbar::-webkit-scrollbar-thumb {
    border: 2px solid var(--fk-surface);
    border-radius: 6px;
    background: var(--fk-text-muted);
  }
  @supports not selector(::-webkit-scrollbar) {
    .vbar {
      scrollbar-width: auto;
      scrollbar-color: var(--fk-text-muted) var(--fk-surface);
    }
  }
  .corner {
    border-right: 1px solid var(--fk-line);
    background: var(--fk-surface);
  }
  .zoom {
    display: inline-flex;
    gap: 2px;
  }
  /* On: a fill in the text colour and a dot before the word, never a hue. */
  .follow[aria-pressed='true'] {
    border-color: var(--fk-text);
    color: var(--fk-bg);
    background: var(--fk-text);
  }
  .follow[aria-pressed='true']::before {
    content: '● ';
  }
  .stage {
    position: relative;
    min-width: 0;
    min-height: 0;
    touch-action: none;
  }
  /* The clips' cells: invisible over the canvas, except the keyboard's focus, which draws its ring around the clip. */
  .markers {
    position: absolute;
    top: 14px;
    left: 0;
    right: 0;
    height: 14px;
    /* A marker near the right edge sticks out of the ruler: clipped sideways (the focus ring still shows above and below). */
    overflow-x: clip;
    overflow-y: visible;
    pointer-events: none;
  }
  .sig-changes {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 14px;
    overflow-x: clip;
    overflow-y: visible;
    pointer-events: none;
  }
  .sig-change {
    position: absolute;
    top: 0;
    max-width: 34px;
    height: 14px;
    padding: 0 3px 0 4px;
    border: 0;
    border-left: 2px solid var(--fk-text);
    border-radius: 0;
    background: var(--fk-surface-2, var(--fk-bg));
    color: var(--fk-text);
    font-size: 10px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 14px;
    overflow: hidden;
    white-space: nowrap;
    pointer-events: auto;
    cursor: grab;
    touch-action: none;
  }
  .sig-field {
    position: absolute;
    top: 0;
    width: 64px;
    height: 14px;
    padding: 0 3px 0 4px;
    border: 0;
    border-left: 2px solid var(--fk-text);
    border-radius: 0;
    background: var(--fk-surface-2, var(--fk-bg));
    color: var(--fk-text);
    font-size: 10px;
    font-weight: 600;
    line-height: 14px;
    pointer-events: auto;
    cursor: text;
    z-index: 2;
  }
  .sig-field[aria-invalid='true'] {
    outline: 2px solid var(--fk-danger);
  }
  .sig-change.dragging {
    cursor: grabbing;
    opacity: 0.8;
  }
  .sig-change:focus-visible {
    outline: 2px solid var(--fk-accent);
    outline-offset: 1px;
  }
  .key-changes {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 14px;
    overflow-x: clip;
    overflow-y: visible;
    pointer-events: none;
  }
  .key-change {
    position: absolute;
    top: 0;
    max-width: 120px;
    height: 14px;
    padding: 0 4px 0 5px;
    border: 0;
    border-left: 2px solid var(--fk-accent);
    border-radius: 0;
    background: var(--fk-surface-2, var(--fk-bg));
    color: var(--fk-text);
    font-size: 10px;
    font-weight: 600;
    line-height: 14px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    pointer-events: auto;
    cursor: grab;
    touch-action: none;
  }
  .key-change.dragging {
    cursor: grabbing;
    opacity: 0.8;
  }
  .key-change:focus-visible {
    outline: 2px solid var(--fk-accent);
    outline-offset: 1px;
  }
  .marker,
  .marker-field {
    position: absolute;
    top: 0;
    max-width: 160px;
    height: 14px;
    padding: 0 4px 0 5px;
    border: 0;
    border-left: 1px solid var(--fk-text);
    border-radius: 0;
    background: var(--fk-surface-2, var(--fk-bg));
    color: var(--fk-text);
    font-size: 10px;
    line-height: 14px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    pointer-events: auto;
    cursor: pointer;
    touch-action: none;
  }
  /* A coloured marker (#194): a 3 px edge in its colour and a light wash of it behind the name, which keeps the theme's ink (readable on both). */
  .marker.colored {
    border-left: 3px solid var(--marker-color);
    padding-left: 3px;
    background: color-mix(in srgb, var(--marker-color) 24%, var(--fk-surface-2, var(--fk-bg)));
  }
  .marker.dragging {
    cursor: grabbing;
    opacity: 0.8;
    z-index: 1;
  }
  .marker-field {
    width: 140px;
    cursor: text;
  }
  .marker:focus-visible {
    outline: 2px solid var(--fk-accent);
    outline-offset: 1px;
  }
  .items {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .ruler-items {
    position: absolute;
    left: 0;
    right: 0;
    top: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .item {
    position: absolute;
    border-radius: var(--fk-radius-work);
  }
  .item:focus-visible {
    outline: 2px solid var(--fk-accent-fg);
    outline-offset: 1px;
  }
  /* The free cursor (#494): seen only while it has the keyboard, as a tinted bar where Enter would create the clip. */
  /* A point of a lane (#769): seen only while it has the keyboard, a ring around the point the canvas draws. */
  .point {
    border-radius: 50%;
  }
  .cursor:focus-visible {
    background: var(--fk-accent-tint);
    outline-style: dashed;
  }
  .stage[data-cursor='move'] {
    cursor: grab;
  }
  .stage[data-cursor='resize'] {
    cursor: ew-resize;
  }
  .stage[data-cursor='add'] {
    cursor: crosshair;
  }
  .limit-note {
    position: absolute;
    z-index: 20;
    margin: 0;
    padding: var(--fk-space-1) var(--fk-space-2);
    border: 1px solid var(--fk-line);
    border-radius: var(--fk-radius-panel);
    background: var(--fk-bg);
    box-shadow: var(--fk-shadow-float);
    font-size: 11px;
    white-space: nowrap;
    pointer-events: none;
  }
  .anchor {
    position: absolute;
    width: 0;
    height: 0;
    pointer-events: none;
  }
  .fold {
    flex: none;
    align-self: center;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 20px;
    margin-right: var(--fk-space-1);
    padding: 0 var(--fk-space-1);
    border-color: transparent;
    background: transparent;
    color: var(--fk-text-muted);
  }
  .fold[aria-expanded='true'],
  .fold.has {
    color: var(--fk-text);
  }
  .fold .n {
    font-family: var(--fk-font-mono);
    font-size: 11px;
  }
  .lane-head {
    display: flex;
    align-items: center;
    gap: var(--fk-space-1);
    padding: 0 var(--fk-space-1) 0 var(--fk-space-3);
    border-bottom: 1px solid var(--fk-line);
    box-sizing: border-box;
    background: color-mix(in srgb, var(--fk-surface) 55%, transparent);
    font-size: 12px;
  }
  .lane-head .swatch {
    align-self: stretch;
    margin: 10px 0;
  }
  .lane-name {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    line-height: 1.25;
  }
  .lane-name .group {
    color: var(--fk-text-muted);
    font-size: 11px;
  }
  .lane-name .group {
    display: flex;
    min-width: 0;
    overflow: hidden;
    white-space: pre;
  }
  /* The track's name gives way first (#1072): the device keeps its room; the full name is in the lane's tooltip. */
  .lane-name .owner,
  .lane-name .dev {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .lane-name .owner {
    flex: 0 1 auto;
  }
  /* The rank among same-named tracks (#1080) stays visible while the name is cut. */
  .lane-name .rank {
    flex: none;
  }
  .lane-name .dev {
    flex: 0 0 auto;
    max-width: 100%;
  }
  .lane-name .sep {
    flex: none;
  }
  .lane-name .param {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .lane-value {
    flex: none;
    font-family: var(--fk-font-mono);
    font-size: 11px;
    color: var(--fk-text-muted);
  }
  .lane-name .count {
    color: var(--fk-text-muted);
    font-size: 11px;
  }
  .lane-tool,
  .lane-delete {
    flex: none;
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    padding: 0;
    border-color: transparent;
    background: transparent;
    color: var(--fk-text-muted);
  }
  .add-head {
    display: flex;
    align-items: center;
    padding: 0 var(--fk-space-2);
    border-bottom: 1px solid var(--fk-line);
    box-sizing: border-box;
  }
  .add-head select {
    width: 100%;
    min-width: 0;
    font-size: 11px;
  }
</style>
