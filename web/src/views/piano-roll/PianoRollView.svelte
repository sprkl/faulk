<script lang="ts">
  /**
   * The piano roll (PN-1): the notes of one clip of the selected MIDI track on the shared time grid,
   * with a keyboard on the left and a velocity lane under it. A gesture is previewed locally and
   * sent as ONE command when it ends (one batch is one history entry, so one undo takes the whole
   * drag back, and no command is sent while the pointer moves). Selecting notes, the clip being
   * edited, the tool and the zoom are the page's view state, not project data.
   */
  import { onDestroy, tick, untrack } from 'svelte'
  import { PIANO_ROLL_GESTURES } from '../../lib/palette-gestures'
  import { ROLL_INSPECTOR_ROOM, ROLL_TOOLBAR_ROOM } from '../shell/panel-size'
  import type { Command, Note, Scale } from '../../lib/generated/protocol'
  import {
    addNotes,
    auditionOff,
    auditionOn,
    createClipAtStart,
    duplicateNotes,
    repeatNotes,
    quantizeNotes,
    removeNotes,
    renameClip,
    setClipLength,
    setClipLoop,
    transposeNotes,
    transposeNotesByDegrees,
    updateNotes,
  } from '../../lib/clip-commands'
  import { parseSnap, setSnap } from '../../lib/snap'
  import { createDrag, DRAG_SLOP_PX, fineKey, type Drag } from '../../lib/continuous'
  import TimeGrid from '../../lib/components/timegrid/TimeGrid.svelte'
  import GestureLabel from '../../lib/components/GestureLabel.svelte'
  import { clipLengthText, lengthText as gestureLength, positionText, snapText } from '../../lib/gesture-label'
  import type { MenuItem } from '../../lib/context-menu'
  import { chordText, positionKey, stepKeyParams, withShortcut } from '../../lib/shortcuts'
  import {
    DEFAULT_PX_PER_TICK,
    MAX_PX_PER_TICK,
    ROLL_SNAP_SETTINGS,
    clampView,
    minPxPerTick,
    snapStep,
    snapTick,
    xToTick,
    zoomAt,
    type View,
  } from '../../lib/components/timegrid/grid'
  import { isScrollKey, isScrollWheel, pageTo, sideOf } from '../../lib/components/timegrid/follow'
  import { RULER_HEIGHT, type BodyFrame } from '../../lib/components/timegrid/render'
  import {
    generateShortcut,
    isQuantizeKey,
    isTextTarget,
    noteForKey,
    placementShortcut,
    rowHeightShortcut,
    playsNote,
    QUANTIZE_CODE,
    repeatShortcut,
    selectBarShortcut,
    selectChordShortcut,
  } from '../../lib/keyboard'
  import {
    accentVelocity,
    advanceTo,
    barBeat,
    beforeZoom,
    dropLast,
    isStepEntryToggle,
    lengthenLast,
    movedVelocity,
    neighbourLength,
    stepEntryKey,
    type EntryStep,
  } from './step-entry'
  import BarDialog from '../arrangement/BarDialog.svelte'
  import { defaultRepeatUntil, parseRepeatUntil, repeatCopies } from './repeat'
  import EuclideanPanel from './EuclideanPanel.svelte'
  import NoteInspector from './NoteInspector.svelte'
  import { entryChanges, type Entry, type NoteField } from './note-inspector'
  import { DEFAULT_GATE, euclideanFault, euclideanNotes, euclideanPlan, parsePitch, type EuclideanDraft, type EuclideanSettings } from './euclidean'
  import { instrumentNamedKeys, isMidi, trackColor as colorOfTrack } from '../../lib/project/tracks'
  import { inGroup, type RunAll } from '../../lib/history-group'
  import { useStores } from '../../lib/stores'
  import { MAX_GOTO_BAR, barNumberOf, barTicks, beatTicks, signatureAt } from '../transport/time'
  import { cursorJumpKey, itemAt, jumpCursor, moveCursor, rovingKey, step as stepItem, zoomKey, type RovingKey } from '../../lib/roving'
  import { sortedScenes } from '../grid/cells'
  import {
    clipEntries,
    clipLabel,
    clipOrigin,
    editedClip,
    editedPlacement,
    ghostNotes,
    midiClips,
    placementToShow,
    type ClipEntry,
    type MidiClip,
  } from './clips'
  import { drawKeys, drawLane, drawRoll } from './draw'
  import { fitRows, fitTime, parseRowHeight, soundsKey, stepRowHeight, wholeClip, zoomRowsAt } from './zoom'
  import { pitchClasses, scaleAt, usesFlats } from '../../lib/scale'
  import {
    DEFAULT_VELOCITY,
    MAX_ROW_HEIGHT,
    MIN_ROW_HEIGHT,
    acceptable,
    DRAW_LENGTHS,
    parseDrawLength,
    stepLengths,
    writeLength,
    type DrawLength,
    clampScrollY,
    drawnNote,
    hitNote,
    velocityTarget,
    initialScrollY,
    moveNotes,
    noteKey,
    SIXTEENTH,
    noteRect,
    pitchName,
    MAX_PITCH,
    notesInRect,
    pitchAt,
    rectBetween,
    resizeNotes,
    shiftVelocity,
    stepVelocity,
    MAX_VELOCITY,
    MIN_VELOCITY,
    parseDrawVelocity,
    stillApplies,
    fits,
    toggled,
    resetVelocities,
    velocityOf,
    velocityPosition,
    VELOCITY_HOME,
    afterChanges,
    clickGivesFocus,
    parseLastLength,
    parseTool,
    DEFAULT_QUANTIZE_GRID,
    DEFAULT_QUANTIZE_STRENGTH,
    MAX_BARS,
    QUANTIZE_GRIDS,
    drawStep,
    duplicateOffset,
    endOf,
    floorTick,
    fromBoard,
    lengthFor,
    quantizeChanges,
    quantizeSaid,
    sendWithRoom,
    toBoard,
    transposeChanges,
    transposeDegreeChanges,
    offScaleKeys,
    type QuantizeGrid,
    type Change,
    type Layout,
    type Rect,
  } from './roll'
  import { liveTick, playheadIn, settle } from './playhead'
  import { cameBack, selectBars, startingAt, type BarPick } from './select-time'
  import Surface from './Surface.svelte'
  import { boardNotes, setBoard } from './clipboard'

  const { project, engine, ui, dispatcher, recorder, keys: player } = useStores()
  const t = ui.t
  const run = (command: Command) => dispatcher.run(command)
  const group = <T,>(body: () => T) => inGroup((command, options) => dispatcher.run(command, options), body)

  /** How long an audition sounds at least, so that a click is heard. */
  const MIN_AUDITION_MS = 150
  const KEYS_WIDTH = 56
  /** The keyboard column of a drum kit, wide enough for the names of its sounds. */
  const NAMED_KEYS_WIDTH = 96
  const LANE_HEIGHT = 56

  type Tool = 'draw' | 'select'
  type Gesture =
    | { kind: 'draw'; clip: string; pressTick: number; startX: number; pitch: number; note: Note | null; dragged?: boolean }
    | { kind: 'move' | 'resize'; clip: string; grabbed: Note; key: string; startX: number; startY: number; changes: Change[] }
    | { kind: 'velocity'; clip: string; grabbed: Note; key: string; startX: number; startY: number; moved: boolean; drag: Drag; changes: Change[] }
    | { kind: 'band'; clip: string; x0: number; y0: number; base: ReadonlySet<string>; rect: Rect }
    | { kind: 'loop'; clip: string; startX: number; from: number; to: number }

  // What is edited: the selected MIDI track's clip.
  const track = $derived(project.selected && isMidi(project.selected.track) ? project.selected : null)
  const clips = $derived(track ? midiClips(track.track) : [])
  const edited = $derived(editedClip(clips, ui.editedClip))
  /** The placement the roll is on (#494): the one the timeline opened, else the clip's first; null for a clip not placed. */
  const placement = $derived(editedPlacement(edited, ui.editedPlacement))
  /** The placement chosen in the timeline or the list, when it still places this clip: the play position shows only there. */
  const chosenPlacement = $derived(placement && placement.id === ui.editedPlacement ? placement.id : null)
  const notes = $derived<readonly Note[]>(edited?.notes ?? [])
  const keyNames = $derived.by<ReadonlyMap<number, string> | null>(() => {
    const named = track ? instrumentNamedKeys(track.track) : []
    return named.length === 0 ? null : new Map(named.map((k) => [k.key, k.name]))
  })
  /**
   * The project's scale (#695, #511): its rows stand out; none on a drum kit, whose rows are its sounds. The key in force where
   * the placement the roll is on starts (#953: the first placement for a clip opened from the clip list; a clip with none, the
   * starting key).
   */
  const rollScale = $derived.by(() => {
    const value = scaleAt(project.view?.project, placement?.start ?? 0)
    const classes = keyNames ? null : pitchClasses(value)
    return value && classes ? { classes, root: value.root, flats: usesFlats(value, t) } : null
  })
  /**
   * Where the clip's own tick 0 falls on the timeline for the placement the roll is on (#1096): its start less its head cut. A
   * clip with no placement reads the starting key, as the command does.
   */
  const rollOrigin = $derived.by(() => {
    const placed = placement ? track?.track.placements[placement.id] : null
    if (!placed) return 0
    return 'ticks' in placed.span ? placed.start - placed.span.ticks.offset : placed.start
  })
  /** The scale in force at a note's own tick (#1096: a key change inside the clip counts); none on a drum kit, whose rows are its sounds. */
  const scaleOfNote = (n: Note): Scale | null => (keyNames ? null : scaleAt(project.view?.project, Math.max(0, rollOrigin + n.start)))
  /** The notes out of the scale in force at their tick (#1096): hatched, counted in the status line, never moved on their own. */
  const offScale = $derived(offScaleKeys(notes, scaleOfNote))
  /** A key's name in this roll: the drum kit's sound, else the note, with flats in a key that has them (#943). */
  const nameOf = (pitch: number): string => keyNames?.get(pitch) ?? pitchName(pitch, rollScale?.flats)
  // The notes of the clip are drawn in the track's colour; the other tracks' notes at the same time range show hollow (#470).
  const trackColor = $derived(track ? colorOfTrack(track.track.color, track.index) : '')
  let showOthers = $state(true)
  const others = $derived(showOthers && track ? ghostNotes(project.tracks, track.id, edited, track.track, placement?.id ?? null) : [])
  /**
   * The signature the roll counts in (#990): the one in force where the placement it was opened from starts, the same rule
   * as the key (#953); the starting one for a clip with no placement.
   */
  const signature = $derived(signatureAt(project.view?.project.meter ?? [], placement?.start ?? 0))
  const bar = $derived(barTicks(signature))
  const clipLength = $derived(edited?.length ?? bar)
  const totalBars = $derived(Math.max(1, Math.ceil(clipLength / bar)))
  /** What the length field shows: the bars, or the real length in bars and beats when it is not a whole number of bars (#907). */
  const lengthShown = $derived(clipLengthText(t, signature, clipLength))
  const clipName = $derived(edited ? clipLabel(edited, t('pianoRoll.clipPlain')) : '')
  const scenes = $derived(project.view ? sortedScenes(project.view.project) : [])
  /** "Scene n" or the scene's own name: the grid's label for it. */
  const sceneLabel = (id: string) => {
    const entry = scenes.find((s) => s.id === id)
    return entry ? entry.scene.name.trim() || t('pianoRoll.sceneDefault', { n: entry.index + 1 }) : t('pianoRoll.sceneGone')
  }
  /** Where a clip comes from, in words: "Grid · Scene 1", "Arrangement · bar 2" (at `start`, a placement's, else its first). */
  const originOf = (entry: MidiClip, start: number | null = null) =>
    clipOrigin(
      entry,
      {
        grid: (id) => t('pianoRoll.originGrid', { scene: sceneLabel(id) }),
        arrangement: (at) => t('pianoRoll.originArrangement', { n: barNumberOf(project.view?.project.meter ?? [], at) }),
        pool: () => t('pianoRoll.originPool'),
      },
      start,
    )
  /** An entry of the list (a clip at one of its placements): its name, then where it comes from. */
  const listLabel = (entry: ClipEntry) => {
    const origin = originOf(entry.clip, entry.placement?.start ?? null)
    const name = clipLabel(entry.clip, t('pianoRoll.clipPlain'))
    return origin ? `${name} (${origin})` : name
  }
  const entries = $derived(clipEntries(clips))
  /** The entry shown: the clip at the placement the roll is on. */
  const entryKey = $derived(placement ? `placement:${placement.id}` : edited ? `clip:${edited.id}` : '')
  const origin = $derived(edited ? originOf(edited, placement?.start ?? null) : '')

  // Renaming the clip being edited: the way to name a clip that lives in the arrangement only.
  let renaming = $state(false)
  let draft = $state('')
  let nameField: HTMLInputElement | undefined = $state()
  async function startRename() {
    if (!edited) return
    draft = clipName
    renaming = true
    await tick()
    nameField?.focus()
    nameField?.select()
  }
  function finishRename(commit: boolean) {
    if (!renaming) return
    renaming = false
    const name = draft.trim()
    if (commit && edited && name !== edited.clip.name.trim()) run(renameClip(edited.id, name))
  }
  function onRenameKey(event: KeyboardEvent) {
    if (event.key !== 'Enter' && event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    finishRename(event.key === 'Enter')
  }

  // View state.
  // The tool is kept for the session, across clips (#835): the view is built again for each clip, so it is recalled.
  let tool = $state<Tool>(untrack(() => parseTool(ui.recall<string>('piano-roll-tool'))))
  // The snap is the project's session's (#194): it stays across clips and views, and an agent sets it like the user.
  const snap = $derived(project.snap.piano_roll)
  $effect(() => ui.remember('piano-roll-tool', tool))
  // Zoom and scroll of the clip come back when the panel returns to the roll (it is torn down when another tab is shown).
  // The height of the rows is that zoom too (#1102): the roll is built again with the height it had.
  const left = ui.recall<{ clip: string | null; view: View; scrollY: number; rowHeight?: number }>('piano-roll')
  let view = $state<View>(left?.view ?? { pxPerTick: DEFAULT_PX_PER_TICK, scrollTick: 0 })
  let scrollY = $state(left?.scrollY ?? 0)
  let rowHeight = $state(parseRowHeight(left?.rowHeight))
  let stageW = $state(0)
  let stageH = $state(0)
  let laneH = $state(LANE_HEIGHT)
  /** The length of the last note drawn or resized; null follows the snap step (reset by a change of the snap; kept across clips, #835). */
  let lastLength = $state<number | null>(untrack(() => parseLastLength(ui.recall<number | null>('piano-roll-last-length'))))
  $effect(() => {
    ui.remember('piano-roll-last-length', lastLength)
  })
  /** The velocity of a note drawn (#527): its own setting in the toolbar, never what a touched note had. */
  let drawVelocity = $state(untrack(() => parseDrawVelocity(String(ui.recall<number>('piano-roll-draw-velocity') ?? DEFAULT_VELOCITY), DEFAULT_VELOCITY)))
  /** The length of a written note (#623): "Snap" follows the snap step, a value is kept whatever the snap; remembered as the velocity is. */
  let drawLength = $state<DrawLength>(untrack(() => parseDrawLength(ui.recall<string>('piano-roll-draw-length'))))
  let rollEl = $state<HTMLElement>()
  let picked = $state.raw<ReadonlySet<string>>(new Set())
  let gesture = $state.raw<Gesture | null>(null)
  let cursor = $state<'draw' | 'move' | 'resize'>('draw')
  /** The note under the pointer (no gesture) and whether it is on its resizable end, for the handle (#612). */
  let noteHover = $state.raw<{ key: string; end: boolean } | null>(null)
  /** The pointer during a move or a resize, with whether the key that frees the snap was held at the last move (#612). */
  let pointer = $state.raw<{ x: number; y: number; free: boolean } | null>(null)
  let activePitches = $state.raw<ReadonlySet<number>>(new Set())

  const shown = $derived(clampView(view, stageW, totalBars * bar))
  const step = $derived(snapStep(snap, signature, shown.pxPerTick))
  /** The step notes are drawn on: Auto never goes below a sixteenth. */
  const drawing = $derived(drawStep(snap === 'auto', step))
  /** The length of the next note written by a click or Enter (#623): the "Length" field, or with "Snap" the step and the last length. */
  const nextLength = $derived(writeLength(drawLength, lastLength, drawing, bar))
  const layout = $derived<Layout>({ rowHeight, scrollY: clampScrollY(scrollY, stageH, { rowHeight, top: RULER_HEIGHT }), top: RULER_HEIGHT })
  const chosenNotes = $derived(picked.size === 0 ? [] : notes.filter((n) => picked.has(noteKey(n))))
  const chosenKeys = $derived<ReadonlySet<string>>(new Set(chosenNotes.map(noteKey)))
  // What the command palette fills its forms with (#926): the open clip and the notes selected in it.
  $effect(() => {
    ui.rollSelection = { clip: edited?.id ?? null, notes: chosenNotes }
    return () => (ui.rollSelection = { clip: null, notes: [] })
  })

  const ghosts = $derived.by<Note[]>(() => {
    const g = gesture
    if (!g) return euclidPlan?.add ?? []
    if (g.kind === 'draw') return g.note ? [g.note] : []
    if (g.kind === 'move' || g.kind === 'resize' || g.kind === 'velocity') return g.changes.map((c) => c.to)
    return []
  })
  const hidden = $derived.by<ReadonlySet<string>>(() => {
    const g = gesture
    if (!g) return euclidPlan && euclidPlan.remove.length > 0 ? new Set(euclidPlan.remove.map(noteKey)) : new Set()
    return g.kind === 'move' || g.kind === 'resize' || g.kind === 'velocity' ? new Set(g.changes.map((c) => noteKey(c.from))) : new Set()
  })
  const band = $derived(gesture?.kind === 'band' ? gesture.rect : null)
  const loopShown = $derived(
    gesture?.kind === 'loop'
      ? gesture.from === gesture.to
        ? (edited?.looping ?? null)
        : { start: Math.min(gesture.from, gesture.to), end: Math.max(gesture.from, gesture.to) }
      : (edited?.looping ?? null),
  )

  // The play position inside the edited clip (#293). The engine reports about 30 times a second; while the transport
  // runs, the tick is carried on from the last report at each animation frame, so that the bar moves at the screen's pace.
  const report = $derived(engine.started ? engine.feedback : null)
  const running = $derived(report?.transport === 'playing' || report?.transport === 'recording')
  const bpm = $derived(project.view?.project.tempo[0]?.bpm ?? null)
  const transport = $derived(project.view?.project.transport ?? null)
  const transportLoop = $derived(transport?.loop_enabled ? (transport.loop_region ?? null) : null)
  let reportAt = 0
  /** The transport tick shown: the report's, carried on at each frame while the transport runs. */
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
  const live = $derived.by<number | null>(() => {
    if (shownTick === null || !report || !track || !edited || !project.view) return null
    const tick = shownTick
    return playheadIn({
      report,
      slots: project.view.slots,
      trackId: track.id,
      track: track.track,
      clipId: edited.id,
      clip: edited.clip,
      length: edited.length,
      looping: edited.looping,
      tick,
      placement: chosenPlacement,
    })
  })
  // Stopped, a clip of the timeline (no grid cell) shows the transport position when it is inside the clip, none otherwise:
  // Stop brings the head back to the cue (#360), which may lie outside the clip. A clip of the grid keeps the bar where it was
  // last seen (it moves with a seek that lands in the clip); while the transport runs and this clip does not sound, there is
  // none. A new clip starts without one.
  // The position is kept with the clip it was seen in, so that another clip never inherits it, whatever the order of the updates.
  let lastSeen = $state<{ clip: string; at: number } | null>(null)
  $effect(() => {
    if (live !== null && edited) lastSeen = { clip: edited.id, at: live }
  })
  const onTimeline = $derived(edited?.clip.slot == null)
  const playhead = $derived(running || onTimeline ? live : lastSeen && lastSeen.clip === edited?.id ? lastSeen.at : null)

  // --- following the play position (#1093): the arrangement's rule (`timegrid/follow.ts`), in the clip's own ticks ---
  /** Whether the view follows the playhead. A hand scroll ends it; Follow or the next Play restores it. */
  // Kept with the view: the panel is torn down when another tab is shown, and while the transport is stopped a roll built again
  // comes back with the following and the scroll the hand left. A roll built while the transport runs follows again (the Play rule below).
  let follow = $state(untrack(() => ui.recall<boolean>('piano-roll-follow')) !== false)
  $effect(() => ui.remember('piano-roll-follow', follow))
  /** The page turn onto the playhead; a loop of the clip that fits the window is shown whole, from its start. */
  const turnPage = () => pageTo(shown, playhead, stageW, totalBars * bar, edited?.looping ?? null)
  $effect(() => {
    void playhead
    // A resize turns the page only while the transport runs, or until the stage has its first width.
    if (running || untrack(() => stageW) === 0) void stageW
    // Not under a pointer gesture: the page would not turn beneath the hand. The next move of the head turns it.
    if (!follow || untrack(() => gesture)) return
    untrack(() => {
      const next = turnPage()
      if (next) view = next
    })
  })
  // A Play follows again, as in the arrangement: a roll built while the transport runs (a Play started from another tab) too.
  $effect(() => {
    if (running) untrack(() => (follow = true))
  })
  function followAgain() {
    follow = true
    const next = turnPage()
    if (next) view = next
  }
  /** Which edge the playhead is past while the view does not follow it: the marker's side. */
  const edgeSide = $derived(follow ? null : sideOf(shown, playhead, stageW))
  /** A wheel or a key that scrolls the time axis by hand; the arrows on a note or on the cursor move that, not the view. */
  function handScroll(event: WheelEvent | KeyboardEvent) {
    if ('key' in event) {
      if ((event.target as Element | null)?.closest?.('[role="grid"][data-testid="roll-items"]')) return
      if (isScrollKey(event)) follow = false
      return
    }
    if (isScrollWheel(event)) follow = false
  }

  /** The notes of a take being recorded on this track (#470), where this clip plays them: shown live, written at the end of the take. */
  const taking = $derived.by<Note[]>(() => {
    const played = track ? recorder.notes[track.id] : undefined
    if (!played?.length || !report || !track || !edited || !project.view) return []
    const out: Note[] = []
    for (const n of played) {
      const start = playheadIn({
        report,
        slots: project.view.slots,
        trackId: track.id,
        track: track.track,
        clipId: edited.id,
        clip: edited.clip,
        length: edited.length,
        looping: edited.looping,
        tick: n.start,
      })
      if (start !== null) out.push({ start, length: Math.max(1, Math.min(n.length, edited.length - start)), pitch: n.pitch, velocity: n.velocity })
    }
    return out
  })

  let grid: ReturnType<typeof TimeGrid> | undefined = $state()
  let stage: HTMLDivElement | undefined = $state()
  let board: HTMLDivElement | undefined = $state()

  /** The note whose resize handle is drawn: the hovered one, or the one being resized (as it would be). */
  const handleNow = $derived.by(() => {
    const g = gesture
    if (g) {
      if (g.kind !== 'resize') return null
      const to = g.changes.find((c) => noteKey(c.from) === g.key)?.to
      return { note: to ?? g.grabbed, strong: true }
    }
    const over = noteHover ? notes.find((n) => noteKey(n) === noteHover!.key) : undefined
    return over && noteHover ? { note: over, strong: noteHover.end } : null
  })
  /** The label near the pointer during a move or a resize of notes (#612). */
  const gestureLines = $derived.by<string[] | null>(() => {
    const g = gesture
    if (!g || !pointer || (g.kind !== 'move' && g.kind !== 'resize') || g.changes.length === 0) return null
    const note = g.changes.find((c) => noteKey(c.from) === g.key)?.to
    if (!note) return null
    const names = {
      bar: t('pianoRoll.snap.bar'),
      halfBar: t('pianoRoll.snap.half-bar'),
      beat: t('pianoRoll.snap.beat'),
      eighthTriplet: t('pianoRoll.snap.eighth-triplet'),
      sixteenthTriplet: t('pianoRoll.snap.sixteenth-triplet'),
    }
    const lines = [
      g.kind === 'resize' ? gestureLength(t, signature, note.length) : positionText(t, signature, note.start),
      snapText(t, signature, pointer.free ? null : step, names),
    ]
    if (!pointer.free) lines.push(t('gesture.ctrlFree', { key: chordText(['Mod']) }))
    return lines
  })

  const body = (ctx: CanvasRenderingContext2D, frame: BodyFrame) =>
    drawRoll(ctx, frame, {
      layout,
      notes,
      hidden,
      selected: chosenKeys,
      ghosts,
      band,
      clipLength,
      loop: loopShown,
      names: keyNames,
      scale: rollScale,
      offScale,
      trackColor,
      others,
      taking,
      handle: handleNow,
    })

  // The grid draws in its own frame and cannot see this state: tell it when something it draws changed.
  $effect(() => {
    void [notes, chosenKeys, ghosts, hidden, band, layout, clipLength, loopShown, keyNames, rollScale, offScale, trackColor, others, taking, handleNow]
    grid?.invalidate()
  })

  // A change of the snap setting gives the next drawn note the new step.
  // (Not on the first run: a roll built again keeps the length the previous one left.)
  let snapSeen = untrack(() => snap)
  $effect(() => {
    if (snap === snapSeen) return
    snapSeen = snap
    untrack(() => (lastLength = null))
  })

  // A new clip opens with a clean selection, around its notes; its drawn length stays what it was (#835).
  let openedFor: string | null = left?.clip ?? null
  $effect(() => {
    const id = edited?.id ?? null
    if (id === openedFor) return
    if (id !== null && stageH === 0) return
    openedFor = id
    untrack(() => {
      picked = new Set()
      barPick = null
      gesture = null
      // Centred for the notes' area as the inspector's row leaves it (#1086): the first selection must not cover the rows that were in sight.
      scrollY = initialScrollY(notes, Math.max(0, stageH - ROLL_INSPECTOR_ROOM), { rowHeight, top: RULER_HEIGHT }, keyNames ? [...keyNames.keys()] : [])
    })
  })

  // --- audition ---------------------------------------------------------------------------------

  let sounding: { track: string; pitch: number } | null = null
  let soundSeq = 0
  let soundSince = 0

  /** Sounds `pitch` on the edited track (or silences with `null`), one note at a time. */
  function sound(pitch: number | null, velocity = drawVelocity) {
    soundSeq++
    endChordSound()
    if (sounding && pitch !== null && sounding.pitch === pitch) {
      activePitches = new Set([sounding.pitch])
      return
    }
    if (sounding) run(auditionOff(sounding.track, sounding.pitch))
    sounding = null
    if (pitch !== null && track) {
      run(auditionOn(track.id, pitch, velocity))
      sounding = { track: track.id, pitch }
      soundSince = performance.now()
    }
    activePitches = new Set(sounding ? [sounding.pitch] : [])
  }

  /** The notes that sound with `sounding` while a chord is written (#1097), on the track they went to. */
  let chordSounding: { track: string; pitches: Set<number> } | null = null

  /** Another note on top of the one sounding: the letters held together are heard as the chord they write (#1097). Silenced with the rest by `sound`. */
  function soundAlso(pitch: number, velocity: number) {
    if (!track || !sounding || sounding.track !== track.id || sounding.pitch === pitch || chordSounding?.pitches.has(pitch)) return
    soundSeq++
    run(auditionOn(track.id, pitch, velocity))
    chordSounding ??= { track: track.id, pitches: new Set() }
    chordSounding.pitches.add(pitch)
    activePitches = new Set([sounding.pitch, ...chordSounding.pitches])
  }

  function endChordSound() {
    if (!chordSounding) return
    for (const pitch of chordSounding.pitches) run(auditionOff(chordSounding.track, pitch))
    chordSounding = null
  }

  /** Lets the note go, after it has sounded long enough to be heard. */
  function release() {
    const wait = MIN_AUDITION_MS - (performance.now() - soundSince)
    if (wait <= 0) return sound(null)
    const seq = ++soundSeq
    setTimeout(() => {
      if (soundSeq === seq) sound(null)
    }, wait)
  }

  onDestroy(() => {
    ui.remember('piano-roll', { clip: openedFor, view, scrollY, rowHeight })
    // The roll is gone: step entry stays armed (#916) but writes nothing, so the letters play until a roll with a clip is back.
    // Said where the page listens, as this roll no longer does.
    ui.stepWriting = false
    if (ui.stepEntry) ui.announceHistory(t('pianoRoll.saidStepIdle'))
    sound(null)
  })

  // --- gestures ---------------------------------------------------------------------------------

  const local = (event: { clientX: number; clientY: number }, element: HTMLElement | undefined) => {
    const box = element!.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }

  /** Drops the gesture and the note it sounds, sending nothing. */
  function cancel() {
    gesture = null
    pointer = null
    sound(null)
  }

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 || !edited || !track || gesture) return
    const { x, y } = local(event, stage)
    // A click from outside the roll only gives it the focus (#835): it writes nothing, so no note appears unseen.
    const givesFocus = clickGivesFocus(rollEl?.contains(document.activeElement) ?? false, !!document.activeElement && document.activeElement !== document.body)
    stage!.setPointerCapture(event.pointerId)
    if (y < RULER_HEIGHT) {
      const tick = snapTick(xToTick(x, shown), fineKey(event) ? null : step)
      gesture = { kind: 'loop', clip: edited.id, startX: x, from: Math.min(tick, clipLength), to: Math.min(tick, clipLength) }
      return
    }
    const hit = hitNote(notes, x, y, shown, layout)
    if (hit) {
      const grabbed = notes[hit.index]!
      const key = noteKey(grabbed)
      if (event.shiftKey) {
        const next = toggled(picked, key)
        picked = next.picked
        // A shift-click on a selected note takes it out of the selection and starts nothing.
        if (!next.on) return
      } else if (!picked.has(key)) picked = new Set([key])
      gesture = { kind: hit.zone === 'end' ? 'resize' : 'move', clip: edited.id, grabbed, key, startX: x, startY: y, changes: [] }
      sound(grabbed.pitch, grabbed.velocity)
      return
    }
    if (tool === 'draw') {
      if (givesFocus) return
      const pitch = pitchAt(y, layout)
      // Ctrl (Cmd on a Mac) puts the snap aside here too (#194): the note starts where the pointer is.
      const note = drawnNote(xToTick(x, shown), null, pitch, drawVelocity, fineKey(event) ? null : drawing, nextLength, clipLength)
      if (!note) return
      gesture = { kind: 'draw', clip: edited.id, pressTick: xToTick(x, shown), startX: x, pitch, note }
      sound(pitch)
    } else {
      const base = event.shiftKey ? picked : new Set<string>()
      picked = base
      gesture = { kind: 'band', clip: edited.id, x0: x, y0: y, base, rect: rectBetween(x, y, x, y) }
    }
  }

  function onPointerMove(event: PointerEvent) {
    const { x, y } = local(event, stage)
    const g = gesture
    if (!g) {
      const hit = y >= RULER_HEIGHT ? hitNote(notes, x, y, shown, layout) : null
      cursor = hit ? (hit.zone === 'end' ? 'resize' : 'move') : 'draw'
      const over = hit ? notes[hit.index] : undefined
      const next = over ? { key: noteKey(over), end: hit!.zone === 'end' } : null
      if (next?.key !== noteHover?.key || next?.end !== noteHover?.end) noteHover = next
      return
    }
    if (!edited || edited.id !== g.clip) return cancel()
    if (g.kind === 'loop') {
      // Free of the snap, a press that trembles sets no loop: past the drag threshold only (#194).
      const free = fineKey(event)
      const to = Math.min(clipLength, snapTick(xToTick(x, shown), free ? null : step))
      gesture = { ...g, to: free && Math.abs(x - g.startX) < DRAG_SLOP_PX ? g.from : to }
    } else if (g.kind === 'draw') {
      const stepNow = fineKey(event) ? null : drawing
      const end = snapTick(xToTick(x, shown), stepNow)
      const pitch = g.note?.pitch ?? g.pitch
      // Dragged as drawnNote counts it: at least one step past the pressed cell; a click keeps the chosen length.
      // Free of the snap, a press that trembles is still a click: past the drag threshold only (#194).
      const far = stepNow !== null || Math.abs(x - g.startX) >= DRAG_SLOP_PX
      const dragged = far && end - floorTick(g.pressTick, stepNow) >= (stepNow !== null && stepNow > 0 ? stepNow : 1)
      gesture = { ...g, dragged, note: drawnNote(g.pressTick, far ? end : null, pitch, drawVelocity, stepNow, nextLength, clipLength) }
    } else if (g.kind === 'band') {
      const rect = rectBetween(g.x0, g.y0, x, y)
      picked = new Set([...g.base, ...notesInRect(notes, rect, shown, layout)])
      gesture = { ...g, rect }
    } else if (g.kind === 'move' || g.kind === 'resize') {
      // The notes are read again at each move: a change of the clip under the drag (undo, an agent) ends it.
      if (!chosenKeys.has(g.key)) return cancel()
      let changes: Change[]
      // Ctrl (Cmd on a Mac) puts the snap aside while it is held (#612), as in the arrangement.
      const free = fineKey(event)
      const stepNow = free ? null : step
      pointer = { x, y, free }
      if (g.kind === 'move') {
        const dTick = snapTick(g.grabbed.start + (x - g.startX) / shown.pxPerTick, stepNow) - g.grabbed.start
        changes = moveNotes(chosenNotes, dTick, pitchAt(y, layout) - pitchAt(g.startY, layout), clipLength)
      } else {
        const end = snapTick(xToTick(x, shown), stepNow)
        changes = resizeNotes(chosenNotes, end - g.grabbed.start - g.grabbed.length, clipLength)
      }
      gesture = { ...g, changes }
      const moved = changes.find((c) => noteKey(c.from) === g.key)
      if (moved) sound(moved.to.pitch, moved.to.velocity)
    }
  }

  function onPointerUp() {
    finish(true)
  }

  /** Ends the gesture: its one command is sent when `commit` and the clip is still what the gesture started on. */
  function finish(commit: boolean) {
    const g = gesture
    gesture = null
    pointer = null
    noteHover = null
    release()
    if (!g || !commit || !edited || edited.id !== g.clip) return
    if (g.kind === 'draw') {
      if (!g.note || !fits(g.note, clipLength)) return
      run(addNotes(g.clip, [g.note]))
      picked = new Set([noteKey(g.note)])
      // Every note written is said and brought into sight (#835), as a note written from the keyboard is.
      // Nothing is said when the command did not apply (the dispatcher already shows why). A click (no drag) whose length
      // did not fit before the clip's end draws a shorter note: said with it (#623, #280).
      const written = g.note
      if (notes.some((n) => noteKey(n) === noteKey(written))) {
        const added = t('pianoRoll.saidAdded', { pitch: nameOf(written.pitch) })
        const cut = !g.dragged && written.length < nextLength
        announce(cut ? t('pianoRoll.saidAddedCut', { added, length: gestureLength(t, signature, written.length) }) : added)
        revealNote({ start: written.start, note: written })
      }
      lastLength = g.note.length
    } else if (g.kind === 'move' || g.kind === 'resize' || g.kind === 'velocity') {
      // The notes the gesture holds must still be in the clip: after an undo they are gone and nothing is sent.
      if (!chosenKeys.has(g.key)) return
      const changes = acceptable(notes, g.changes)
      if (!changes || changes.length === 0 || !stillApplies(notes, changes, clipLength)) return
      run(updateNotes(g.clip, changes))
      picked = afterChanges(picked, changes)
      const grabbed = changes.find((c) => noteKey(c.from) === g.key)
      if (grabbed && g.kind === 'resize') lastLength = grabbed.to.length
    } else if (g.kind === 'loop') {
      if (g.from === g.to || Math.max(g.from, g.to) > clipLength) return
      run(setClipLoop(g.clip, { start: Math.min(g.from, g.to), end: Math.max(g.from, g.to) }))
    }
  }

  function removeSelected() {
    if (!edited || chosenNotes.length === 0) return
    const n = chosenNotes.length
    run(removeNotes(edited.id, chosenNotes))
    picked = new Set()
    announce(t('pianoRoll.saidDeleted', { n }))
  }

  /**
   * Select all, copy, cut, paste and duplicate (Ctrl or Cmd + A, C, X, V, D). Returns whether the key was one of them.
   * Shared by the stage and the window, so that they work with the focus on the toolbar too.
   */
  function editShortcut(event: KeyboardEvent): boolean {
    // Q quantizes (#523): the one bare letter that is no note.
    if (isQuantizeKey(event)) {
      quantizeNow()
      return true
    }
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return false
    const key = event.key.toLowerCase()
    if (key === 'a') picked = new Set(notes.map(noteKey))
    else if (key === 'c') copyChosen()
    else if (key === 'x') {
      if (copyChosen()) removeSelected()
    } else if (key === 'v') pasteBoard()
    else if (key === 'd') duplicateChosen()
    else return false
    return true
  }

  /**
   * The editing shortcuts anywhere on the page while a clip is open (the stage may not hold the focus, for
   * example after a click on the toolbar): Ctrl+A selects the notes, not the page's text. Only when the focus is in
   * the roll or on the page itself (nothing focused): another screen keeps its own keys, and a text field its own.
   */
  function onWindowKeyDown(event: KeyboardEvent) {
    // Escape ends step entry (#916) even where the roll took it first (selection cleared, cursor freed): it does what it did, and the mode
    // ends too, unless a gesture was being cancelled or a dialog or menu is open.
    if (
      event.code === 'Escape' &&
      ui.stepEntry &&
      edited &&
      !gesture &&
      !event.repeat &&
      !isTextTarget(event.target) &&
      !document.querySelector('[aria-modal="true"], [role="menu"]')
    ) {
      setStepEntry(false)
      return
    }
    if (event.defaultPrevented || !edited || isTextTarget(event.target)) return
    const target = event.target
    // The roll's keys also work with the focus on what holds the roll (the bottom panel's body, where a click on the lane leaves it).
    const holdsRoll = target instanceof Element && !!rollEl && target.contains(rollEl) && target.matches('[data-testid="bottom-panel-body"]')
    const inRoll = target === document.body || holdsRoll || (target instanceof Node && !!rollEl?.contains(target))
    // Step entry (#882): a letter writes wherever it would play; the mode's other keys only in the roll.
    if ((inRoll || ui.stepEntry) && isStepEntryToggle(event)) {
      event.preventDefault()
      setStepEntry(!ui.stepEntry)
      return
    }
    if (ui.stepEntry && (inRoll || stepEntryKey(event)?.kind === 'note') && playsNote(event) && stepKeyDown(event)) {
      event.preventDefault()
      return
    }
    if (!inRoll) return
    // The roll's own listener takes Alt+G and Alt+P from inside the roll; from the page itself (nothing focused) they are taken here.
    if (target === document.body && placementShortcut(event)) {
      event.preventDefault()
      goToPlacement()
    } else if (target === document.body && generateShortcut(event)) {
      event.preventDefault()
      void openEuclid()
    } else if (target === document.body && selectBarShortcut(event)) {
      event.preventDefault()
      selectBarAt(target)
    } else if (target === document.body && selectChordShortcut(event)) {
      event.preventDefault()
      selectChordAt(target)
    } else if (target === document.body && rowHeightShortcut(event) !== null) {
      event.preventDefault()
      if (edited) stepRows(rowHeightShortcut(event)!)
    } else if (editShortcut(event)) event.preventDefault()
  }

  function onKeyDown(event: KeyboardEvent) {
    if (isTextTarget(event.target)) return
    if (event.key === 'Delete' || event.key === 'Backspace') {
      removeSelected()
    } else if (event.key === 'Escape') {
      if (gesture) cancel()
      else picked = new Set()
    } else if (editShortcut(event)) {
      // Handled by editShortcut; the key is consumed below.
    } else if ((event.ctrlKey || event.metaKey) && event.altKey && !event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      // Ctrl+Alt+Up and Ctrl+Alt+Down (#1096): the selection by a degree of the scale.
      if (chosenNotes.length === 0) announce(t('pianoRoll.saidNoSelection'))
      else transposeDegreesOf(chosenNotes, event.key === 'ArrowUp' ? 1 : -1)
    } else if (!event.ctrlKey && !event.metaKey && event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      // Alt+Up and Alt+Down (#529): the selection by a semitone, Alt+Shift by an octave; as from a note's cell or the free cursor.
      transposeChosen((event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? 12 : 1))
    } else if (!event.ctrlKey && !event.metaKey && event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      // Alt+Left and Alt+Right (#550): the selection by the drawing step, from the grid as from a note's cell; with Shift (#612), its end.
      const direction = event.key === 'ArrowLeft' ? -1 : 1
      if (event.shiftKey) resizeChosen(direction)
      else nudgeChosen(direction)
    } else if (!event.ctrlKey && !event.metaKey && !event.altKey && (event.key === 'PageUp' || event.key === 'PageDown') && chosenNotes.length > 0) {
      // The selection's velocity (#494), as on a note's cell.
      const key = rovingKey(event)
      if (key?.kind === 'velocity') changeVelocity(chosenNotes, key.delta, null)
    } else return
    event.preventDefault()
  }

  // --- the notes from the keyboard and for assistive technology (#471) ---------------------------------------------
  // As the arrangement's clips: named cells over the canvas, one in the tab order. Left and Right go to the previous or
  // next note in time, Up and Down to the nearest higher or lower note; the selection follows, Shift extends it.
  // Alt+Left and Alt+Right move the selected notes by the snap step, Alt+Up and Alt+Down transpose them by a semitone
  // (Shift: an octave). Enter sounds the note. Delete removes the selection. Every edit is a command; a polite live
  // region says what it did.
  let focusKey = $state<string | null>(null)
  let itemsEl: HTMLDivElement | undefined = $state()
  let said = $state({ text: '', n: 0 })
  function announce(text: string) {
    // The same words twice are still a new message: an invisible space every other time changes the text.
    said = { text: said.n % 2 === 0 ? `${text}\u200b` : text, n: said.n + 1 }
  }
  // Undo and redo say what they did here too (#494), from wherever they were asked; what was said before the roll opened is not said again.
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
  // An undo or a redo gives the notes it brings back as the selection (#1098, #253): a note has no identity but its values, so
  // the selection of what it undid (a note moved, a note deleted) would otherwise be lost with the old values.
  let notesSeen = untrack(() => ({ clip: edited?.id ?? null, notes }))
  let historyHandled = untrack(() => ui.historySaid.n)
  $effect(() => {
    const now = notes
    const clip = edited?.id ?? null
    const said = ui.historySaid.n
    untrack(() => {
      const before = notesSeen
      notesSeen = { clip, notes: now }
      if (said === historyHandled) return
      historyHandled = said
      if (before.clip !== clip || before.notes === now) return
      const back = cameBack(before.notes, now)
      if (back.length === 0) return
      picked = new Set(back.map(noteKey))
      barPick = null
    })
  })

  // --- selecting by time (#1098) -----------------------------------------------------------------------------------
  /** What the last selection by bar left, so that the next press adds the following bar (see `selectBars`). */
  let barPick: BarPick | null = null
  /** Where a selection by time reads from: the focused note, the free cursor, else the first selected note, else the cursor. */
  function timeAnchor(target: EventTarget | null): number {
    const element = target instanceof Element ? target : null
    const key = element?.closest<HTMLElement>('[data-note]')?.dataset.note
    const focused = key !== undefined ? notes.find((n) => noteKey(n) === key) : undefined
    if (focused) return focused.start
    if (element?.closest('[data-cursor]') || chosenNotes.length === 0) return cursorPos.tick
    return chosenNotes[0]!.start
  }
  /** Says the size of a selection by time: its count, or that nothing starts there. */
  function saySelected(n: number, none: 'pianoRoll.saidNoNoteBar' | 'pianoRoll.saidNoNoteHere') {
    announce(n === 0 ? t(none) : n === 1 ? t('pianoRoll.saidSelectedOne') : t('pianoRoll.saidSelectedMany', { n }))
  }
  /** Alt+R: the notes that start in the bar of the anchor; again, with the next bar too. */
  function selectBarAt(target: EventTarget | null) {
    if (!edited) return
    const result = selectBars(notes, bar, totalBars, timeAnchor(target), picked, barPick)
    barPick = result.pick
    picked = new Set(result.keys)
    saySelected(result.keys.length, 'pianoRoll.saidNoNoteBar')
  }
  /** Alt+C: the notes that start at the instant of the anchor, the chord. */
  function selectChordAt(target: EventTarget | null) {
    if (!edited) return
    const keys = startingAt(notes, timeAnchor(target)).map(noteKey)
    barPick = null
    picked = new Set(keys)
    saySelected(keys.length, 'pianoRoll.saidNoNoteHere')
  }

  /** Whether the keyboard was last in the notes' grid (a focus that leaves it for another element clears it; a removed cell does not). */
  let itemsHadFocus = false
  /** An undo or a redo can take away the focused note (its key holds its values): the focus goes back to the grid's tab stop. */
  async function keepItemsFocus() {
    await tick()
    const active = document.activeElement
    if (active && active !== document.body) return
    itemsEl?.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
  }
  const noteItems = $derived(notes.map((n) => ({ id: noteKey(n), row: MAX_PITCH - n.pitch, start: n.start, end: n.start + n.length, note: n })))
  const tabKey = $derived(
    (focusKey && noteItems.some((i) => i.id === focusKey) ? focusKey : null) ?? (chosenNotes[0] ? noteKey(chosenNotes[0]) : null) ?? noteItems[0]?.id ?? null,
  )
  function lengthText(ticks: number): string {
    const beats = ticks / beatTicks(signature)
    return beats === 1 ? t('pianoRoll.noteBeat') : t('pianoRoll.noteBeats', { n: Number(beats.toFixed(2)) })
  }
  function noteText(n: Note): string {
    const base = t('pianoRoll.noteItem', {
      pitch: nameOf(n.pitch),
      ...barBeat(n.start, signature),
      length: lengthText(n.length),
      velocity: n.velocity,
    })
    return chosenKeys.has(noteKey(n)) ? `${base}, ${t('pianoRoll.noteSelected')}` : base
  }
  /** The cells drawn: the notes in sight, and the one in the tab order wherever it is. */
  const shownNotes = $derived.by(() => {
    if (stageW === 0) return []
    return noteItems
      .map((i) => ({ item: i, rect: noteRect(i.note, shown, layout) }))
      .filter(({ item, rect }) => item.id === tabKey || (rect.x + rect.w >= 0 && rect.x <= stageW && rect.y + rect.h >= RULER_HEIGHT && rect.y <= stageH))
  })

  /** Scrolls the roll until the note is in sight (#835), without moving the focus. */
  function revealNote(item: { start: number; note: Note }) {
    const rect = noteRect(item.note, shown, layout)
    if (rect.x < 0 || rect.x > stageW - 8) {
      follow = false
      view = clampView({ pxPerTick: shown.pxPerTick, scrollTick: Math.max(0, item.start - (stageW / shown.pxPerTick) * 0.1) }, stageW, totalBars * bar)
    }
    if (rect.y < RULER_HEIGHT || rect.y + rect.h > stageH)
      scrollY = clampScrollY(layout.scrollY + rect.y - (RULER_HEIGHT + stageH) / 2, stageH, { rowHeight, top: RULER_HEIGHT })
  }

  async function focusNote(key: string) {
    const item = noteItems.find((i) => i.id === key)
    if (!item) return
    focusKey = key
    onCursor = false
    revealNote(item)
    await tick()
    itemsEl?.querySelector<HTMLElement>(`[data-note="${CSS.escape(key)}"]`)?.focus()
  }

  // --- the free cursor (#494) -----------------------------------------------------------------------------------------
  // A pitch and a tick where no note needs to be: the only cell in the tab order of an empty clip, and where Escape on a
  // note leaves the focus. The arrows move it by the drawing step and a semitone (Shift: a bar and an octave); Enter
  // writes a note of the drawing length there (`clip.notes.add`), or goes to the note already under it.
  /** Where the cursor was left; null until it is first used (it then stands where the view looks). */
  let cursorAt = $state<{ pitch: number; tick: number } | null>(null)
  /** Whether the cursor holds the tab stop rather than a note. */
  let onCursor = $state(false)
  const cursorTab = $derived(onCursor || noteItems.length === 0)
  const cursorStep = $derived(drawing ?? SIXTEENTH)
  const cursorPos = $derived.by(() => {
    const last = floorTick(Math.max(0, clipLength - 1), cursorStep)
    if (cursorAt) return { pitch: cursorAt.pitch, tick: Math.min(cursorAt.tick, last) }
    return { pitch: pitchAt((RULER_HEIGHT + stageH) / 2, layout), tick: Math.min(floorTick(shown.scrollTick, cursorStep), last) }
  })
  /** The cursor's cell: one drawing length wide (what Enter would write), cut at the clip's end. */
  const cursorRect = $derived(
    noteRect(
      {
        start: cursorPos.tick,
        pitch: cursorPos.pitch,
        length: Math.max(1, Math.min(nextLength, clipLength - cursorPos.tick)),
        velocity: drawVelocity,
      },
      shown,
      layout,
    ),
  )
  /** A take records, count-in included, until it is committed or dropped (the engine's closing phase too, #1192): step entry writes nothing then, the letters play. */
  const recording = $derived(recorder.phase !== 'idle')
  /** What the letters do now, shown beside the note counter (#899): write notes (step entry), play them, or nothing (musical typing off). */
  const lettersMode = $derived<'write' | 'take' | 'play' | 'mute' | 'off'>(
    ui.typing !== 'notes' ? 'off' : ui.stepEntry ? (recording ? 'take' : 'write') : engine.started ? 'play' : 'mute',
  )
  const cursorText = $derived.by(() => {
    return t('pianoRoll.cursorItem', { pitch: nameOf(cursorPos.pitch), ...barBeat(cursorPos.tick, signature) })
  })
  // Another clip: the cursor starts again where the view looks, and the notes have the tab stop again.
  // The mode is global like musical typing (#899) and stays armed whatever the track (#916): with no clip to write into (no clip,
  // an audio track) the letters play, and that is said; a clip that opens makes them write again, and that is said too.
  // `ui.stepWriting` tells the keyboard player whether this roll writes.
  $effect(() => {
    const writes = !!edited
    untrack(() => {
      // A roll that mounts with a clip while armed is a resume as well: the flag was left false when the last roll went.
      const was = ui.stepWriting
      ui.stepWriting = writes
      if (!ui.stepEntry) return
      if (!writes) {
        // Nothing to finish (`resetEntry` drops the letters held), no cursor to move.
        resetEntry()
        release()
        ui.announceHistory(t('pianoRoll.saidStepIdle'))
      } else if (!was) ui.announceHistory(t('pianoRoll.saidStepResumed'))
    })
  })
  // A take starts or ends (#1192): step entry steps aside for it and comes back as it was (its cursor and steps stay). A chord being
  // written is finished first, so no letter stays held across the change.
  $effect(() => {
    const suspend = recording && !!edited
    untrack(() => {
      if (ui.stepSuspended === suspend) return
      endChord()
      release()
      ui.stepSuspended = suspend
      if (ui.stepEntry) announce(t(suspend ? 'pianoRoll.saidStepTake' : 'pianoRoll.saidStepTakeDone'))
    })
  })
  $effect(() => () => untrack(() => (ui.stepSuspended = false)))
  // Step entry ended from outside the roll (Escape, musical typing off): its bookkeeping goes with it.
  $effect(() => {
    if (!ui.stepEntry) untrack(resetEntry)
  })
  // The id alone: `edited` is a new object at every edit of its notes, and an edit must not take the cursor away (#882).
  const editedId = $derived(edited?.id ?? null)
  $effect(() => {
    void editedId
    untrack(() => {
      cursorAt = null
      onCursor = false
      resetEntry()
    })
  })

  /** Brings the cursor into sight and gives it the focus. */
  async function focusCursor() {
    onCursor = true
    const rect = cursorRect
    if (rect.x < 0 || rect.x > stageW - 8) {
      follow = false
      view = clampView({ pxPerTick: shown.pxPerTick, scrollTick: Math.max(0, cursorPos.tick - (stageW / shown.pxPerTick) * 0.1) }, stageW, totalBars * bar)
    }
    if (rect.y < RULER_HEIGHT || rect.y + rect.h > stageH)
      scrollY = clampScrollY(layout.scrollY + rect.y - (RULER_HEIGHT + stageH) / 2, stageH, { rowHeight, top: RULER_HEIGHT })
    await tick()
    itemsEl?.querySelector<HTMLElement>('[data-cursor]')?.focus()
  }

  // --- step entry (#882) ----------------------------------------------------------------------------------------------
  // A mode (toolbar button, Alt+E) in which the letters of musical typing write a note at the free cursor, of the toolbar's
  // length, through the same `clip.notes.add` as Enter (one undo per note); the cursor advances when the last letter held
  // is released (letters held together are a chord on one step). Period is a rest, Comma lengthens the last step by a
  // the toolbar's note length (#899), Backspace removes the last step. The pure part is `step-entry.ts`.
  /** The steps written since the mode began (or since the cursor was moved by hand), the last one on top. */
  let entrySteps = $state.raw<EntryStep[]>([])
  /** The letters held now, by physical key; the step is complete when the last one is released. */
  // Not reactive on purpose: nothing renders from it.
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const heldLetters = new Set<string>()
  /** The step being written while letters are held. */
  let chordStep: EntryStep | null = null
  /** The last step reached the clip's end: no room for another one. */
  let entryFull = false
  /** The cursor as step entry left it: any other move of the cursor (a new object) makes the steps stale. */
  let entryAt: { pitch: number; tick: number } | null = null

  /** Where the next step goes: where step entry left the cursor, else the cursor (whose tick is clamped to the snap, not the length). */
  const entryHere = () => (entryAt !== null && cursorAt === entryAt ? entryAt.tick : cursorPos.tick)

  /** The steps written, once the cursor is known to be where entry left it and the last step's notes are the clip's current ones (an undo or an edit may have changed them). */
  function liveSteps(): EntryStep[] {
    if (entrySteps.length > 0 && (entryAt === null || cursorAt !== entryAt)) resetEntry()
    const last = entrySteps.at(-1)
    if (!last || last.notes.length === 0) return entrySteps
    const now = last.notes.flatMap((n) => notes.filter((m) => m.start === n.start && m.pitch === n.pitch))
    const length = now.length > 0 ? Math.max(...now.map((n) => n.length)) : last.length
    entrySteps = [...entrySteps.slice(0, -1), { ...last, notes: now, length }]
    return entrySteps
  }

  function resetEntry() {
    entryAt = null
    entrySteps = []
    heldLetters.clear()
    chordStep = null
    entryFull = false
  }

  /** Where a tick is, as the words say it: bar and beat. */
  const place = (tick: number) => barBeat(tick, signature)
  const cursorWords = (tick: number) => {
    const { bar: cbar, beat: cbeat } = place(tick)
    return { cbar, cbeat }
  }

  function setStepEntry(on: boolean) {
    if (ui.stepEntry === on) return
    endChord()
    ui.stepEntry = on
    resetEntry()
    if (on) {
      // The letters must write: typing on, and no live note left sounding.
      ui.typing = 'notes'
      player.releaseAll()
      cursorAt ??= cursorPos
      void focusCursor()
    }
    announce(t(on ? 'pianoRoll.saidStepOn' : 'pianoRoll.saidStepOff'))
  }

  /**
   * Alt+P (#944): the arrangement, with the open clip's placement selected, in sight and holding the keyboard focus, so that the
   * next key (Alt+Shift+Left to cut the end, Alt+Left to move it) acts on it. A clip with no placement says so and nothing moves.
   * No project change: the page's own view state.
   */
  function goToPlacement() {
    // No clip open: the roll's empty state already says so (it has no live region to speak in).
    if (!edited) return
    const id = placementToShow(edited, chosenPlacement, shownTick === null ? null : Math.round(shownTick))
    if (id === null) return announce(t('pianoRoll.saidNoPlacement'))
    ui.show('arrangement')
    ui.showPlaced([id])
  }

  // What the command palette asked for (#926, #944): what the button and Alt+E, or Alt+P, do.
  $effect(() => {
    const id = ui.takeGesture(PIANO_ROLL_GESTURES)
    if (!id) return
    untrack(() => {
      if (id === 'clipPlacement') return goToPlacement()
      // The key does nothing without a clip to write into; the palette says so.
      if (!edited && !ui.stepEntry) return announce(t('pianoRoll.saidStepNoClip'))
      setStepEntry(!ui.stepEntry)
    })
  })

  /** Puts the cursor at `tick` (null: the clip is full, it stays on `fallback`). Callers speak. */
  function entryCursor(tick: number | null, fallback: number, pitch: number) {
    entryFull = tick === null
    cursorAt = { pitch, tick: tick ?? fallback }
    entryAt = cursorAt
    void focusCursor()
  }

  /** A letter went down: its note is written at the cursor (or at the step's start while another letter is held), sounded and said. */
  function writeStepNote(code: string, accent = false) {
    if (!edited || heldLetters.has(code)) return
    const pitch = noteForKey(code, player.octave)
    if (pitch === null) return
    if (entryFull && !chordStep) return announce(t('pianoRoll.saidStepEnd'))
    const start = chordStep?.start ?? entryHere()
    // Shift: the writing velocity raised by an accent, for this note only (#1097).
    const velocity = accent ? accentVelocity(drawVelocity) : drawVelocity
    const note = drawnNote(start, null, pitch, velocity, null, nextLength, clipLength)
    if (!note || !fits(note, clipLength) || notes.some((n) => n.start === note.start && n.pitch === note.pitch)) return announce(t('pianoRoll.saidNoRoom'))
    run(addNotes(edited.id, [note]))
    // Nothing to say or sound when the command did not apply (a refusal the dispatcher already shows).
    if (!notes.some((n) => noteKey(n) === noteKey(note))) return
    // The note written is the selection (#1086): the inspector can correct it at once.
    picked = new Set([noteKey(note)])
    heldLetters.add(code)
    chordStep = chordStep
      ? { ...chordStep, length: Math.max(chordStep.length, note.length), notes: [...chordStep.notes, note] }
      : { start, length: note.length, notes: [note] }
    // A chord is heard whole (#1097): the first letter sounds, the others join it until the last one is released.
    if (chordStep && chordStep.notes.length > 1) soundAlso(note.pitch, note.velocity)
    else sound(note.pitch, note.velocity)
    revealNote({ start: note.start, note })
    const said = t(accent ? 'pianoRoll.saidStepAccent' : 'pianoRoll.saidStepNote', {
      pitch: nameOf(note.pitch),
      velocity: note.velocity,
      ...place(note.start),
      ...cursorWords(note.start + note.length),
    })
    // A drum kit has no sound on this key (#1097): the note is written all the same, and that is said.
    announce(keyNames && !keyNames.has(note.pitch) ? `${said}. ${t('pianoRoll.saidStepNoSound', { pitch: nameOf(note.pitch) })}` : said)
  }

  /** "[" and "]" (#1097): the writing velocity down or up by a step, kept in the toolbar's field and remembered; the value is said. */
  function changeWriteVelocity(delta: number) {
    const next = movedVelocity(drawVelocity, delta)
    if (next === drawVelocity) return announce(t('pianoRoll.saidVelocityLimit', { n: drawVelocity }))
    drawVelocity = next
    ui.remember('piano-roll-draw-velocity', drawVelocity)
    announce(t('pianoRoll.saidDrawVelocity', { n: next }))
  }

  /** Shift + "[" and "]" (#1097): the previous or next value of the "Length" list, from the length written now; the value is said. */
  function stepDrawLength(direction: -1 | 1) {
    const next = neighbourLength(nextLength, bar, direction)
    if (next === null)
      return announce(t(direction > 0 ? 'pianoRoll.saidStepLengthMax' : 'pianoRoll.saidStepLengthMin', { length: gestureLength(t, signature, nextLength) }))
    drawLength = next
    ui.remember('piano-roll-draw-length', drawLength)
    announce(t('pianoRoll.saidStepLength', { length: t(`pianoRoll.drawLength.${next}`) }))
  }

  /** The last letter held went up (or the roll lost the keyboard): the step is complete and the cursor advances by its length. */
  function endChord() {
    heldLetters.clear()
    const step = chordStep
    chordStep = null
    if (!step) return
    release()
    entrySteps = [...entrySteps, step]
    const next = advanceTo(step.start + step.length, clipLength)
    entryCursor(next, step.start, step.notes.at(-1)?.pitch ?? cursorPos.pitch)
    if (next === null) announce(t('pianoRoll.saidStepEnd'))
  }

  function onWindowKeyUp(event: KeyboardEvent) {
    if (!heldLetters.delete(event.code)) return
    // A letter let go while others are held leaves the chord sounding (#1097): it ends with the last one.
    if (heldLetters.size === 0) endChord()
  }

  function restStep() {
    if (!edited) return
    if (entryFull) return announce(t('pianoRoll.saidStepEnd'))
    const start = entryHere()
    const length = Math.max(1, Math.min(nextLength, clipLength - start))
    entrySteps = [...entrySteps, { start, length, notes: [] }]
    const next = advanceTo(start + length, clipLength)
    entryCursor(next, start, cursorPos.pitch)
    announce(next === null ? t('pianoRoll.saidStepEnd') : t('pianoRoll.saidStepRest', cursorWords(next)))
  }

  function lengthenStep() {
    if (!edited) return
    const steps = liveSteps()
    const before = steps.at(-1)
    // By the length the toolbar chose (what the cursor advances by), whatever the snap: the cursor stays on that grid (#899).
    const result = lengthenLast(steps, nextLength, clipLength)
    if (!result || !before) return announce(t('pianoRoll.saidStepNone'))
    const last = result.steps.at(-1)!
    // Nothing grows: the clip ends here.
    if (last.length === before.length) return announce(t('pianoRoll.saidAtClipEnd'))
    if (result.changes.length > 0) {
      const ok = acceptable(notes, result.changes)
      if (!ok || ok.length === 0) return announce(t('pianoRoll.saidCannotResize'))
      run(updateNotes(edited.id, ok))
      if (!notes.some((n) => noteKey(n) === noteKey(ok[0]!.to))) return
    }
    entrySteps = result.steps
    const next = advanceTo(result.cursor, clipLength)
    entryCursor(next, last.start, last.notes.at(-1)?.pitch ?? cursorPos.pitch)
    const length = gestureLength(t, signature, last.length)
    announce(t('pianoRoll.saidStepLonger', { length: result.cut ? t('pianoRoll.saidLengthCut', { length }) : length, ...cursorWords(result.cursor) }))
  }

  /** Backspace: the last step's notes go (one `clip.notes.remove`) and the cursor goes back to where the step began. False when nothing was written. */
  function backStep(): boolean {
    if (!edited) return false
    const dropped = dropLast(liveSteps())
    if (!dropped) return false
    if (dropped.notes.length > 0) run(removeNotes(edited.id, dropped.notes))
    entrySteps = dropped.steps
    entryCursor(dropped.cursor, dropped.cursor, dropped.notes[0]?.pitch ?? cursorPos.pitch)
    announce(t('pianoRoll.saidStepBack', cursorWords(dropped.cursor)))
    return true
  }

  /** A key while the mode is on: whether it was taken. The caller has checked `playsNote`. */
  function stepKeyDown(event: KeyboardEvent): boolean {
    if (!ui.stepEntry || !edited || ui.typing !== 'notes') return false
    const key = stepEntryKey(event)
    if (!key) return false
    // A take records (#1192): no step is written, so the letters play (not taken) and the rest, lengthen and back keys do nothing (taken);
    // the velocity and length keys only set what the next step will be, so they still work.
    if (recording && key.kind === 'note') return false
    if (recording && (key.kind === 'rest' || key.kind === 'lengthen' || key.kind === 'back')) return true
    if (key.kind === 'note') {
      writeStepNote(key.code, key.accent)
      return true
    }
    // Another key while letters are held does nothing: the step is not complete.
    if (heldLetters.size > 0) return true
    if (key.kind === 'velocity') changeWriteVelocity(key.delta)
    else if (key.kind === 'length') stepDrawLength(key.direction)
    else if (key.kind === 'rest') restStep()
    else if (key.kind === 'lengthen') lengthenStep()
    else return backStep()
    return true
  }

  /** Backspace ahead of the stage's own (it would remove the selection): in the mode, with a step written, it removes that step. */
  function onRollKeyCapture(event: KeyboardEvent) {
    // The velocity and length keys go before the grid's zoom, which reads the character ("+" is on the key of "]" on a German layout) (#1097).
    // A take records (#1192): the mode's keys write nothing, and Backspace does not fall through to removing the selection.
    if (
      recording &&
      ui.stepEntry &&
      edited &&
      ui.typing === 'notes' &&
      stepEntryKey(event)?.kind === 'back' &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      !isTextTarget(event.target)
    ) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (ui.stepEntry && edited && !isTextTarget(event.target) && beforeZoom(event) && playsNote(event) && stepKeyDown(event)) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (event.code !== 'Backspace' || !ui.stepEntry || liveSteps().length === 0 || event.ctrlKey || event.metaKey || event.altKey || isTextTarget(event.target))
      return
    // A held key is no new step, but it must not fall through to "remove the selection" either.
    if (event.repeat) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (playsNote(event) && stepKeyDown(event)) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  /** Page Up and Page Down (#494): the velocity of `chosen` by `delta`, one `clip.notes.update`, the value said. */
  function changeVelocity(chosen: readonly Note[], delta: number, focused: Note | null) {
    if (!edited) return
    if (chosen.length === 0) return announce(t('pianoRoll.saidNoSelection'))
    const changes = stepVelocity(notes, chosen, delta)
    const reference = focused ?? chosen[0]!
    if (changes.length === 0) {
      // At the limit, or refused: another note of the clip would become the same note.
      const atLimit = chosen.every((n) => (delta > 0 ? n.velocity >= MAX_VELOCITY : n.velocity <= MIN_VELOCITY))
      return announce(atLimit ? t('pianoRoll.saidVelocityLimit', { n: reference.velocity }) : t('pianoRoll.saidVelocityBlocked'))
    }
    run(updateNotes(edited.id, changes))
    picked = afterChanges(new Set(chosen.map(noteKey)), changes)
    const now = changes.find((c) => noteKey(c.from) === noteKey(reference))?.to ?? reference
    announce(t('pianoRoll.saidVelocity', { n: now.velocity }))
    // The note's key holds its velocity: the focus follows it to its new key.
    if (focused) void focusNote(noteKey(now))
  }

  function onCursorKey(event: KeyboardEvent, action: NonNullable<RovingKey>) {
    if (!edited) return
    // Delete and Escape go on to the roll: they remove or clear the selection.
    if (action.kind === 'delete' || action.kind === 'free') return
    event.preventDefault()
    event.stopPropagation()
    const at = cursorPos
    if (action.kind === 'velocity') return changeVelocity(chosenNotes, action.delta, null)
    if (action.kind === 'move') {
      // Alt+Up and Alt+Down transpose the selection from the free cursor too (#529); Alt+Left and Alt+Right move it by the drawing step (#550).
      if (action.direction === 'up' || action.direction === 'down') {
        if (chosenNotes.length === 0) return announce(t('pianoRoll.saidNoSelection'))
        if (action.degrees) transposeDegreesOf(chosenNotes, action.direction === 'up' ? 1 : -1)
        else transposeChosen((action.direction === 'up' ? 1 : -1) * (event.shiftKey ? 12 : 1))
      } else if (event.shiftKey) resizeChosen(action.direction === 'left' ? -1 : 1)
      else nudgeChosen(action.direction === 'left' ? -1 : 1)
      return
    }
    if (action.kind === 'focus' || action.kind === 'extend') {
      const big = action.kind === 'extend'
      const next = moveCursor(
        { row: MAX_PITCH - at.pitch, tick: at.tick },
        action.direction,
        { tick: big ? bar : cursorStep, row: big ? 12 : 1 },
        MAX_PITCH + 1,
        clipLength,
      )
      cursorAt = { pitch: MAX_PITCH - next.row, tick: next.tick }
      resetEntry()
      void focusCursor()
      return
    }
    if (action.kind !== 'open') return
    const under = itemAt(noteItems, { row: MAX_PITCH - at.pitch, tick: at.tick })
    if (under) {
      picked = new Set([under.id])
      onCursor = false
      void focusNote(under.id)
      return
    }
    const note = drawnNote(at.tick, null, at.pitch, drawVelocity, drawing, nextLength, clipLength)
    if (!note || !fits(note, clipLength) || notes.some((n) => noteKey(n) === noteKey(note))) return announce(t('pianoRoll.saidNoRoom'))
    run(addNotes(edited.id, [note]))
    // Nothing to say or sound when the command did not apply (no engine, a refusal the dispatcher already shows).
    if (!notes.some((n) => noteKey(n) === noteKey(note))) return
    picked = new Set([noteKey(note)])
    onCursor = false
    const added = t('pianoRoll.saidAdded', { pitch: nameOf(note.pitch) })
    // The chosen length did not fit before the clip's end (#623, #280): the note is shorter, and that is said.
    announce(note.length < nextLength ? t('pianoRoll.saidAddedCut', { added, length: gestureLength(t, signature, note.length) }) : added)
    sound(note.pitch, note.velocity)
    release()
    void focusNote(noteKey(note))
  }

  /** Space or Enter on a note (#771): that note becomes the selection, said. */
  function selectFocused(key: string) {
    picked = new Set([key])
    announce(t('pianoRoll.saidSelectedOne'))
  }

  function onNoteKey(event: KeyboardEvent) {
    const key = (event.target as HTMLElement).dataset.note
    const current = key ? noteItems.find((i) => i.id === key) : undefined
    // Ctrl or Cmd with plus or minus zooms the roll from a cell too (the page's zoom would take it otherwise).
    const zoom = zoomKey(event)
    if (zoom !== null) {
      event.preventDefault()
      event.stopPropagation()
      view = zoomAt(shown, zoom > 0 ? 1.25 : 1 / 1.25, stageW / 2, stageW, totalBars * bar)
      if (current) void focusNote(current.id)
      else if ((event.target as HTMLElement).dataset.cursor !== undefined) void focusCursor()
      return
    }
    const onCursorCell = (event.target as HTMLElement).dataset.cursor !== undefined
    // Home, End, Ctrl or Cmd + Left and Right on the cursor (#771): to the clip's start or end, or by a bar, whatever the snap.
    const jump = onCursorCell ? cursorJumpKey(event) : null
    if (jump && edited) {
      event.preventDefault()
      event.stopPropagation()
      cursorAt = { pitch: cursorPos.pitch, tick: jumpCursor(cursorPos.tick, jump, { step: cursorStep, bar }, clipLength) }
      resetEntry()
      void focusCursor()
      return
    }
    // Space on a note selects it, as Enter does (#771): the transport keeps Space everywhere else.
    if (current && edited && event.code === 'Space' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) selectFocused(current.id)
      return
    }
    const action = rovingKey(event)
    if (!action || !edited) return
    if (onCursorCell) return onCursorKey(event, action)
    if (!current) return
    event.preventDefault()
    event.stopPropagation()
    if (action.kind === 'open') {
      selectFocused(current.id)
      sound(current.note.pitch, current.note.velocity)
      release()
      return
    }
    if (action.kind === 'free') {
      // Escape frees the cursor where the note is (#494); the selection stays (Escape again on the cursor clears it).
      cursorAt = { pitch: current.note.pitch, tick: current.note.start }
      void focusCursor()
      return
    }
    if (action.kind === 'velocity') {
      const chosen = chosenKeys.has(current.id) ? chosenNotes : [current.note]
      changeVelocity(chosen, action.delta, current.note)
      return
    }
    if (action.kind === 'delete') {
      const chosen = chosenKeys.has(current.id) ? chosenNotes : [current.note]
      // The neighbour that stays: the notes deleted with this one are skipped.
      const gone = new Set(chosen.map(noteKey))
      const left = noteItems.filter((i) => i.id === current.id || !gone.has(i.id))
      const next = stepItem(left, current, 'right', true) ?? stepItem(left, current, 'left', true)
      run(removeNotes(edited.id, [...chosen]))
      picked = new Set()
      announce(t('pianoRoll.saidDeleted', { n: chosen.length }))
      if (next) void focusNote(next.id)
      else {
        // The last note gone: the cursor takes the focus where it was, so the keyboard stays in the grid.
        cursorAt = { pitch: current.note.pitch, tick: current.note.start }
        void focusCursor()
      }
      return
    }
    if (action.kind === 'move') {
      if (!chosenKeys.has(current.id)) picked = new Set([current.id])
      const chosen = chosenKeys.has(current.id) ? chosenNotes : [current.note]
      if (event.shiftKey && (action.direction === 'left' || action.direction === 'right')) {
        // Alt+Shift+Left and Right (#623): the end of the focused note, or of each note of the selection; the focus stays on it.
        const ok = resizeChosen(action.direction === 'left' ? -1 : 1, chosen, current.note)
        const mine = ok?.find((c) => noteKey(c.from) === current.id)
        if (mine) void focusNote(noteKey(mine.to))
        return
      }
      if (action.degrees) {
        // Ctrl+Alt+Up and Down (#1096): a degree of the scale; the focus follows the note.
        const done = transposeDegreesOf(chosen, action.direction === 'up' ? 1 : -1, current.note)
        const mine = done?.find((c) => noteKey(c.from) === current.id)
        if (mine) void focusNote(noteKey(mine.to))
        return
      }
      let changes: Change[] | null
      if (action.direction === 'up' || action.direction === 'down') {
        changes = transposeChanges(chosen, (action.direction === 'up' ? 1 : -1) * (event.shiftKey ? 12 : 1))
      } else {
        const nudge = drawing ?? SIXTEENTH
        changes = moveNotes(chosen, action.direction === 'left' ? -nudge : nudge, 0, clipLength)
      }
      const ok = changes ? acceptable(notes, changes) : null
      if (!ok || ok.length === 0 || ok.every((c) => noteKey(c.from) === noteKey(c.to))) return announce(t('pianoRoll.saidCannotMove'))
      run(updateNotes(edited.id, ok))
      picked = afterChanges(new Set(chosen.map(noteKey)), ok)
      const mine = ok.find((c) => noteKey(c.from) === current.id)
      if (mine) {
        announce(t('pianoRoll.saidMoved', { pitch: nameOf(mine.to.pitch) }))
        sound(mine.to.pitch, mine.to.velocity)
        release()
        void focusNote(noteKey(mine.to))
      }
      return
    }
    const target = stepItem(noteItems, current, action.direction, true)
    if (!target) return
    // An arrow moves the focus and leaves the selection as it is (#771); Shift adds both notes to it.
    if (action.kind === 'extend') picked = new Set([...picked, current.id, target.id])
    void focusNote(target.id)
  }

  // The window loses the pointer or the tab hides: nothing may keep sounding.
  function silence() {
    endChord()
    keyHeld = false
    if (gesture) cancel()
    else sound(null)
  }

  // --- the velocity lane ------------------------------------------------------------------------

  let lane: HTMLDivElement | undefined = $state()

  function laneDown(event: PointerEvent) {
    if (event.button !== 0 || !edited || gesture) return
    const { x, y } = local(event, lane)
    const index = velocityTarget(notes, x, shown, picked)
    if (index === null) return
    const grabbed = notes[index]!
    const key = noteKey(grabbed)
    if (event.shiftKey) {
      const next = toggled(picked, key)
      picked = next.picked
      if (!next.on) return
    } else if (!picked.has(key)) picked = new Set([key])
    lane!.setPointerCapture(event.pointerId)
    // Absolute under the pointer, then relative: the fine mode (Ctrl, Cmd) carries on from where the value is.
    const drag = createDrag({ position: velocityPosition(y, 2, laneH - 4), home: VELOCITY_HOME, travel: laneH - 4 })
    gesture = { kind: 'velocity', clip: edited.id, grabbed, key, startX: x, startY: y, moved: false, drag, changes: [] }
    sound(grabbed.pitch, grabbed.velocity)
  }

  /** The pointer's x in the lane while it hovers it with no gesture: the bar the next drag would change is lit. */
  let hoverX = $state<number | null>(null)
  const hoverKey = $derived.by<string | null>(() => {
    if (hoverX === null || gesture || !edited) return null
    const index = velocityTarget(notes, hoverX, shown, chosenKeys)
    return index === null ? null : noteKey(notes[index]!)
  })

  function laneMove(event: PointerEvent) {
    const g = gesture
    hoverX = g ? null : local(event, lane).x
    if (!g || g.kind !== 'velocity') return
    if (!edited || edited.id !== g.clip || !chosenKeys.has(g.key)) return cancel()
    const { x, y } = local(event, lane)
    // A click or a double click moves nothing: the drag starts after a few pixels.
    if (!g.moved && Math.hypot(x - g.startX, y - g.startY) < DRAG_SLOP_PX) return
    const velocity = velocityOf(g.drag.move(g.startY - y, fineKey(event)))
    gesture = { ...g, moved: true, changes: shiftVelocity(chosenNotes, velocity - g.grabbed.velocity) }
  }

  /** The default-velocity reset: the chosen notes take it as one command (nothing when they already have it). */
  function resetVelocity() {
    if (!edited) return
    const changes = resetVelocities(notes, chosenNotes)
    if (!changes || changes.length === 0 || !stillApplies(notes, changes, clipLength)) return
    run(updateNotes(edited.id, changes))
    picked = afterChanges(picked, changes)
  }

  /** The bar under a pointer of the lane becomes the chosen note when it is not one already; false when there is none. */
  function chooseBar(event: MouseEvent): boolean {
    if (!edited || gesture) return false
    const index = velocityTarget(notes, local(event, lane).x, shown, picked)
    if (index === null) return false
    const key = noteKey(notes[index]!)
    if (!picked.has(key)) picked = new Set([key])
    return true
  }

  /**
   * The right click on the stage (#524): on a note, the actions of the selection (the note becomes the selection when it
   * is not part of it); on the empty grid, those that do not need a selection. Nothing on the ruler and when there is
   * nothing to do. The notes' cells answer the Menu key and Shift+F10 the same way.
   */
  function stageContext(event: MouseEvent) {
    if (event.defaultPrevented) return
    if (!edited || !track || gesture) return
    const { x, y } = local(event, stage)
    const cell = (event.target as Element | null)?.closest?.<HTMLElement>('[data-note]')
    const onRuler = !cell && y < RULER_HEIGHT
    if (onRuler) return
    const key =
      cell?.dataset.note ??
      (() => {
        const hit = hitNote(notes, x, y, shown, layout)
        return hit ? noteKey(notes[hit.index]!) : null
      })()
    if (key !== null && !picked.has(key)) picked = new Set([key])
    const items: MenuItem[] = []
    const some = key !== null || chosenNotes.length > 0
    const mod = (letter: string) => chordText(['Mod', letter])
    if (notes.length > 0) items.push({ id: 'quantize', label: t('pianoRoll.quantize'), shortcut: quantizeLabel, run: quantizeNow })
    if (some) {
      items.push(
        { id: 'duplicate', label: t('pianoRoll.duplicate'), shortcut: mod('D'), run: duplicateChosen },
        { id: 'repeat', label: t('pianoRoll.repeat'), shortcut: chordText(['Mod', 'Shift', 'R']), run: () => repeatChosen(undefined, chosenNotes, true) },
        { id: 'repeat-until', label: t('pianoRoll.repeatUntil'), run: openRepeat },
        { id: 'copy', label: t('pianoRoll.copy'), shortcut: mod('C'), separator: true, run: copyChosen },
        {
          id: 'cut',
          label: t('pianoRoll.cut'),
          shortcut: mod('X'),
          run: () => {
            if (copyChosen()) removeSelected()
          },
        },
      )
    }
    if (boardNotes().length > 0) items.push({ id: 'paste', label: t('pianoRoll.paste'), shortcut: mod('V'), run: pasteBoard })
    if (some) items.push({ id: 'delete', label: t('pianoRoll.delete'), shortcut: chordText(['Delete']), separator: true, run: removeSelected })
    items.push({ id: 'euclidean', label: t('pianoRoll.euclidean'), shortcut: chordText(['Alt', 'G']), separator: true, run: () => void openEuclid() })
    ui.openMenu(event, items, t('pianoRoll.menu'))
  }

  /** The right click on the velocity lane: the bar under it joins the selection, and the shared menu offers the default velocity. */
  function laneContext(event: MouseEvent) {
    if (!chooseBar(event)) return ui.openMenu(event, [])
    ui.openMenu(
      event,
      [{ id: 'default', label: t('controls.default'), detail: String(DEFAULT_VELOCITY), testid: 'value-menu-default', run: resetVelocity }],
      t('pianoRoll.velocity'),
    )
  }

  // --- the keyboard column ----------------------------------------------------------------------

  let keys: HTMLDivElement | undefined = $state()
  let keyHeld = false

  function keysDown(event: PointerEvent) {
    if (event.button !== 0 || !track) return
    const { y } = local(event, keys)
    if (y < RULER_HEIGHT) return
    keys!.setPointerCapture(event.pointerId)
    keyHeld = true
    sound(pitchAt(y, layout))
  }
  function keysMove(event: PointerEvent) {
    if (keyHeld) sound(pitchAt(local(event, keys).y, layout))
  }
  function keysUp() {
    if (!keyHeld) return
    keyHeld = false
    release()
  }

  // --- wheel, toolbar ---------------------------------------------------------------------------

  // --- zoom (#1102): the page's own view state, no command ---------------------------------------------

  /** One step of the time axis's zoom, around the middle of the stage (the buttons' and the keys'). */
  const ZOOM_STEP = 1.25
  const totalTicks = $derived(totalBars * bar)
  const timeMin = $derived(minPxPerTick(stageW, totalTicks))
  const atZoomOut = $derived(shown.pxPerTick <= timeMin * 1.0001)
  const atZoomIn = $derived(shown.pxPerTick >= MAX_PX_PER_TICK * 0.9999)
  function zoomTime(direction: 1 | -1) {
    view = zoomAt(shown, direction > 0 ? ZOOM_STEP : 1 / ZOOM_STEP, stageW / 2, stageW, totalTicks)
  }

  /** The rows by one step (the buttons, Alt+Minus and Alt+Equal), around the middle of the stage; said, with the bound when it is reached. */
  function stepRows(direction: 1 | -1) {
    const next = stepRowHeight(rowHeight, direction)
    const bound = direction > 0 ? MAX_ROW_HEIGHT : MIN_ROW_HEIGHT
    if (next !== rowHeight) setRows(next, RULER_HEIGHT + (stageH - RULER_HEIGHT) / 2)
    announce(t(next === bound ? (direction > 0 ? 'pianoRoll.saidRowsTallest' : 'pianoRoll.saidRowsShortest') : 'pianoRoll.saidRows', { n: next }))
  }
  /** The rows `height` tall, the row under `anchorY` staying where it is. */
  function setRows(height: number, anchorY: number) {
    const next = zoomRowsAt(layout, height, anchorY, stageH)
    rowHeight = next.rowHeight
    scrollY = next.scrollY
  }
  /** "Whole clip": the clip from its start to its end; the view no longer follows the playhead, which would turn the page away. */
  function showWholeClip() {
    if (!edited) return
    view = wholeClip(clipLength, stageW, totalTicks)
    follow = false
    announce(t('pianoRoll.saidWholeClip'))
  }
  /** "Fit to notes": the pitches and the time of all the notes of the clip; with none, nothing moves and it says so. */
  function fitToNotes() {
    if (!edited) return
    const rows = fitRows(notes, keyNames ? [...keyNames.keys()] : [], stageH, RULER_HEIGHT)
    if (!rows) return announce(t('pianoRoll.saidFitNone'))
    rowHeight = rows.rowHeight
    scrollY = rows.scrollY
    // An empty clip on a drum kit: the sounds are framed, there is no time to frame.
    const time = fitTime(notes, stageW, totalTicks)
    if (time) view = time
    follow = false
    announce(t('pianoRoll.saidFitNotes'))
  }

  // The panel's tab bar shows the zoom while a clip is open and the roll is shown; gone with the roll.
  $effect(() => {
    if (!edited) return
    ui.panelTools = viewTools
    return () => {
      if (ui.panelTools === viewTools) ui.panelTools = null
    }
  })

  // The instrument of the open clip changed (#310): its keys are other rows, so the roll frames them as it does a clip it opens.
  let soundsSeen = untrack(() => soundsKey(keyNames))
  $effect(() => {
    const now = soundsKey(keyNames)
    if (now === soundsSeen) return
    soundsSeen = now
    untrack(() => {
      if (stageH > 0 && openedFor === (edited?.id ?? null))
        scrollY = initialScrollY(notes, stageH, { rowHeight, top: RULER_HEIGHT }, keyNames ? [...keyNames.keys()] : [])
    })
  })

  // Ctrl or Cmd + Shift + wheel: the height of the rows around the pointer, over the keyboard and the velocity lane as over the stage.
  // Taken before the grid's own Ctrl + wheel, which zooms the time.
  $effect(() => {
    const element = board
    if (!element) return
    const onZoomWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey) return
      event.preventDefault()
      event.stopPropagation()
      // A browser may turn a Shift + wheel into a horizontal one.
      const delta = (event.deltaY || event.deltaX) * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stageH : 1)
      if (delta === 0) return
      const target = rowHeight * Math.exp(-delta * 0.002)
      // At least a pixel per notch, so that a small wheel still moves between the bounds.
      const next = Math.round(target) === rowHeight ? rowHeight + (delta < 0 ? 1 : -1) : target
      // Over the lane, under the stage: the row at the stage's foot.
      const anchor = event.clientY - (stage?.getBoundingClientRect().top ?? 0)
      setRows(next, Math.min(stageH, Math.max(RULER_HEIGHT, anchor)))
    }
    element.addEventListener('wheel', onZoomWheel, { passive: false, capture: true })
    return () => element.removeEventListener('wheel', onZoomWheel, { capture: true })
  })

  // A plain vertical wheel scrolls the pitches; the grid keeps Shift and Ctrl for time and zoom.
  $effect(() => {
    const element = stage
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
      event.preventDefault()
      const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stageH : 1
      scrollY = clampScrollY(layout.scrollY + event.deltaY * scale, stageH, { rowHeight, top: RULER_HEIGHT })
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  })

  function setBars(bars: number) {
    if (!edited) return
    const clamped = Math.min(MAX_BARS, Math.max(1, Math.round(bars)))
    const length = clamped * bar
    if (length === clipLength) return
    const commands = lengthCommands(edited, length)
    if (commands.length === 1) return run(commands[0]!)
    group(() => {
      for (const command of commands) run(command)
    })
  }

  /** The commands that give a clip another length: a loop over the whole clip stays over the whole clip when the clip grows (a shorter clip trims it itself). */
  function lengthCommands(target: MidiClip, length: number): Command[] {
    const whole = target.looping?.start === 0 && target.looping.end === target.length
    if (!whole || length < target.length) return [setClipLength(target.id, length)]
    return [setClipLength(target.id, length), setClipLoop(target.id, { start: 0, end: length })]
  }

  function onLengthChange(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget
    // An empty field is not a length: Number('') is 0, which would shorten the clip to one bar.
    const value = input.value.trim() === '' ? Number.NaN : Number(input.value)
    if (Number.isFinite(value)) setBars(value)
    input.value = lengthShown
  }

  /** The whole number of bars one step up or down from the real length: 1 bar 1 beat goes to 2 bars up and to 1 bar down (#907). */
  const barsUp = $derived(Math.floor(clipLength / bar) + 1)
  const barsDown = $derived(Math.ceil(clipLength / bar) - 1)

  function onLengthKey(event: KeyboardEvent) {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    setBars(event.key === 'ArrowUp' ? barsUp : barsDown)
  }

  const toggleLoop = () => edited && run(setClipLoop(edited.id, edited.looping ? null : { start: 0, end: clipLength }))

  // --- quantize, transpose, duplicate, copy and paste (PN-2) -----------------------------------------------------
  let quantizeGrid = $state<QuantizeGrid>(DEFAULT_QUANTIZE_GRID)
  let quantizeStrength = $state(DEFAULT_QUANTIZE_STRENGTH)
  const gridTicks = $derived(QUANTIZE_GRIDS.find((g) => g.id === quantizeGrid)?.ticks ?? 240)

  /** Quantizes the chosen notes, or every note when none is chosen. Nothing is sent when no start would move. */
  function quantizeNow() {
    // Not in the middle of a drag: the drag commits positions computed before the quantize.
    if (!edited || gesture) return
    const chosen = chosenNotes.length > 0
    const changes = quantizeChanges(chosen ? chosenNotes : notes, gridTicks, quantizeStrength, clipLength).filter((c) => noteKey(c.from) !== noteKey(c.to))
    const said = quantizeSaid(changes.length, chosen ? chosenNotes.length : notes.length)
    if (changes.length > 0) {
      run(quantizeNotes(edited.id, chosen ? [...chosenNotes] : null, gridTicks, quantizeStrength))
      if (chosen) picked = afterChanges(picked, changes)
    }
    // The result, in words, next to the button and in the live region: a quantize that moves nothing says so.
    const text = t(said.key, { n: said.n })
    quantizeNote = text
    announce(text)
    clearTimeout(quantizeTimer)
    quantizeTimer = setTimeout(() => (quantizeNote = null), 3000)
  }
  /** The key as written on the person's keyboard: the quantize works by position (`KeyQ`), so it is "A" on an AZERTY keyboard. */
  const quantizeLabel = $derived(positionKey(QUANTIZE_CODE, ui.keyLayout))
  let quantizeNote = $state<string | null>(null)
  let quantizeTimer: ReturnType<typeof setTimeout> | undefined
  onDestroy(() => clearTimeout(quantizeTimer))

  // The toolbar wraps by width and by font (#887): the panel's minimum grows by what it takes beyond its two rows, so an octave of rows always shows.
  let toolbarH = $state(0)
  // The inspector's row wraps by width and by font too (#1086): what it takes beyond its room raises the minimum as well.
  let inspectorH = $state(0)
  $effect(() => {
    // offsetHeight is rounded: a pixel of slack when the toolbar is taller than its room. Applied on the next frame, outside the observers' delivery (a resize caused in it ends in "ResizeObserver loop" errors).
    // No clip, no toolbar: the empty state asks nothing of the panel.
    const bar = edited && toolbarH > ROLL_TOOLBAR_ROOM ? toolbarH - ROLL_TOOLBAR_ROOM + 1 : 0
    const row = edited && inspectorH > ROLL_INSPECTOR_ROOM ? inspectorH - ROLL_INSPECTOR_ROOM + 1 : 0
    const extra = bar + row
    const frame = requestAnimationFrame(() => (ui.rollToolbarExtra = extra))
    return () => cancelAnimationFrame(frame)
  })
  // Not reset when the roll goes: only the roll's tab reads it, and the next roll measures it again, so a remount never drops the minimum for a frame.
  function onDrawLengthChange(event: Event & { currentTarget: HTMLSelectElement }) {
    drawLength = parseDrawLength(event.currentTarget.value)
    ui.remember('piano-roll-draw-length', drawLength)
  }
  function onDrawVelocityChange(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget
    drawVelocity = parseDrawVelocity(input.value, drawVelocity)
    ui.remember('piano-roll-draw-velocity', drawVelocity)
    input.value = String(drawVelocity)
  }
  function onStrengthChange(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget
    const value = input.value.trim() === '' ? Number.NaN : Number(input.value)
    if (Number.isFinite(value)) quantizeStrength = Math.min(100, Math.max(0, Math.round(value)))
    input.value = String(quantizeStrength)
  }

  /** Moves the chosen notes by the drawing step (`direction` -1 or 1), heard once; said when nothing can move. */
  function nudgeChosen(direction: -1 | 1) {
    if (!edited) return
    if (chosenNotes.length === 0) return announce(t('pianoRoll.saidNoSelection'))
    const changes = moveNotes(chosenNotes, direction * (drawing ?? SIXTEENTH), 0, clipLength)
    const ok = changes ? acceptable(notes, changes) : null
    if (!ok || ok.length === 0 || ok.every((c) => noteKey(c.from) === noteKey(c.to))) return announce(t('pianoRoll.saidCannotMove'))
    const chosen = chosenNotes
    run(updateNotes(edited.id, ok))
    picked = afterChanges(new Set(chosen.map(noteKey)), ok)
    sound(ok[0]!.to.pitch, ok[0]!.to.velocity)
    release()
  }

  /**
   * Moves the end of the chosen notes by the drawing step (`direction` -1 or 1): Alt+Shift+Left and Right (#612), from
   * the grid, the free cursor or a note's cell (#623). Each note keeps at least one step and stops at the clip's end, which
   * is said (#280). One `clip.notes.update`, so one undo. Said with the new length of `said` (the focused note) or of the
   * first note; returns the changes sent, or null.
   */
  function resizeChosen(direction: -1 | 1, chosen: readonly Note[] = chosenNotes, said?: Note): Change[] | null {
    if (!edited) return null
    if (chosen.length === 0) {
      announce(t('pianoRoll.saidNoSelection'))
      return null
    }
    const { changes, cut } = stepLengths(chosen, drawing ?? SIXTEENTH, direction, clipLength)
    const ok = acceptable(notes, changes)
    // Null: two notes would become one (not the clip's end). Empty: nothing moves, at the floor or at the clip's end.
    if (!ok || ok.length === 0) {
      announce(t(ok && cut ? 'pianoRoll.saidAtClipEnd' : 'pianoRoll.saidCannotResize'))
      return null
    }
    run(updateNotes(edited.id, ok))
    picked = afterChanges(new Set(chosen.map(noteKey)), ok)
    const mine = (said && changes.find((c) => noteKey(c.from) === noteKey(said))) || changes[0]!
    const length = gestureLength(t, signature, mine.to.length)
    announce(cut ? t('pianoRoll.saidLengthCut', { length }) : length)
    return ok
  }

  /** Moves the chosen notes by semitones, heard once; nothing when one would leave the keyboard. */
  function transposeChosen(semitones: number) {
    if (!edited) return
    const changes = transposeChanges(chosenNotes, semitones)
    if (!changes || changes.length === 0) {
      // Past the top or the bottom of the keyboard: said, as on a note's cell (nothing to say with no selection).
      if (chosenNotes.length > 0) announce(t('pianoRoll.saidCannotMove'))
      return
    }
    run(transposeNotes(edited.id, [...chosenNotes], semitones))
    picked = afterChanges(picked, changes)
    sound(changes[0]!.to.pitch, changes[0]!.to.velocity)
    release()
  }

  /**
   * Moves notes by `degrees` of the scale (#1096), as one `clip.notes.transpose`: each note in the key in force at its own tick, a
   * note out of the scale following its neighbour. Said when no note has a scale, or when one would leave the keyboard (the
   * command would refuse the whole batch). The moved notes are the selection afterwards; `focus` is the note the move was
   * asked from, whose new pitch is said and heard. Returns the changes, or null when nothing moved.
   */
  function transposeDegreesOf(chosen: readonly Note[], degrees: number, focus: Note | null = null): Change[] | null {
    if (!edited) return null
    if (!chosen.some((n) => scaleOfNote(n))) {
      announce(t('pianoRoll.saidNoScale'))
      return null
    }
    const changes = transposeDegreeChanges(chosen, degrees, scaleOfNote)
    if (!changes || changes.length === 0) {
      announce(t('pianoRoll.saidCannotMove'))
      return null
    }
    run(transposeNotesByDegrees(edited.id, [...chosen], degrees, placement?.id ?? null))
    picked = afterChanges(new Set(chosen.map(noteKey)), changes)
    const mine = (focus && changes.find((c) => noteKey(c.from) === noteKey(focus))) || changes[0]!
    announce(t(degrees > 0 ? 'pianoRoll.saidDegreeUp' : 'pianoRoll.saidDegreeDown', { pitch: nameOf(mine.to.pitch) }))
    sound(mine.to.pitch, mine.to.velocity)
    release()
    return changes
  }

  /**
   * Sends `commands` (notes that end at `end`), growing the clip first to the next whole bar when they do not fit: all or
   * nothing and one history entry (#869), so a refused write (a note limit) takes the growth back too. `null` when the
   * clip cannot hold them; else what `runAll` did (the refusal itself shows its own message).
   */
  function withRoomFor(end: number, commands: Command[]): RunAll | null {
    if (!edited) return null
    const length = lengthFor(end, clipLength, bar)
    if (length === null) return null
    const grow = length === clipLength ? [] : lengthCommands(edited, length)
    return sendWithRoom((command, options) => dispatcher.run(command, options), grow, commands)
  }

  /**
   * An entry of the note inspector (#192) on the notes it was typed for, as one `clip.notes.update`. Those notes are the
   * selection, or were: leaving a field by a click that selects others must not select them again.
   */
  function applyInspector(target: { clip: string; notes: readonly Note[] }, field: NoteField, entry: Entry) {
    const present = new Set(notes.map(noteKey))
    if (edited?.id !== target.clip || target.notes.length === 0 || !target.notes.every((n) => present.has(noteKey(n))))
      return { ok: false, why: 'gone' } as const
    const result = entryChanges(notes, target.notes, field, entry, clipLength)
    if (!result.ok) return result
    const { changes, limited } = result
    // Nothing to change sends no command: no empty entry in the history.
    if (changes.length > 0) {
      if (!run(updateNotes(target.clip, changes))) return { ok: false, why: 'refused' } as const
      if (target.notes.every((n) => picked.has(noteKey(n)))) picked = afterChanges(picked, changes)
      // A pitch is heard, as a transposition is; not over a gesture that already sounds its note.
      if (field === 'pitch' && !gesture) {
        sound(changes[0]!.to.pitch, changes[0]!.to.velocity)
        release()
      }
    }
    const to = new Map(changes.map((c) => [noteKey(c.from), c.to]))
    return { ok: true, notes: target.notes.map((n) => to.get(noteKey(n)) ?? n), limited, changed: changes.length } as const
  }

  /** The keyboard leaves the inspector for the notes: the one edited, else the grid's tab stop. */
  function leaveInspector(focus?: Note) {
    const key = focus ? noteKey(focus) : null
    if (key && noteItems.some((i) => i.id === key)) void focusNote(key)
    else itemsEl?.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
  }

  /** Copies of the chosen notes right after the selection, which they become; from a cell, the first copy takes the focus (#771). */
  function duplicateChosen() {
    if (!edited || chosenNotes.length === 0) return
    const source = [...chosenNotes]
    const offset = duplicateOffset(source, bar)
    if (offset <= 0) return
    const copies = source.map((n) => ({ ...n, start: n.start + offset }))
    const id = edited.id
    const inCells = !!itemsEl && document.activeElement instanceof Node && itemsEl.contains(document.activeElement)
    const done = withRoomFor(endOf(copies), [duplicateNotes(id, source, offset)])
    if (!done) return
    if (!done.ok) return announce(t(done.rolledBack ? 'pianoRoll.saidNoneDuplicated' : 'pianoRoll.saidDuplicatePartial'))
    picked = new Set(copies.map(noteKey))
    announce(copies.length === 1 ? t('pianoRoll.saidDuplicatedOne') : t('pianoRoll.saidDuplicated', { n: copies.length }))
    const first = [...copies].sort((a, b) => a.start - b.start || b.pitch - a.pitch)[0]
    if (inCells && first && notes.some((n) => noteKey(n) === noteKey(first))) void focusNote(noteKey(first))
    else if (first) revealNote({ start: first.start, note: first })
  }

  // --- repeat end to end (#710) -------------------------------------------------------------------------------------
  /** The "Repeat until" field: open while it asks, with the first tick it accepts past (the start of the first copy). */
  let repeating = $state<{ firstCopy: number; initial: string } | null>(null)
  /** The notes the field was opened for: the selection may not change under it, but a stale one is never sent. */
  let repeatSource: Note[] = []

  /** "bar.beat" of the end of the beat that holds `tick` (the first value past it the field accepts), "bar" on a bar line. */
  function untilText(tick: number): string {
    const beat = beatTicks(signature)
    const beats = Math.floor(tick / beat) + 1
    const perBar = Math.max(1, Math.round(bar / beat))
    const barNumber = Math.floor((beats - 1) / perBar) + 1
    const inBar = beats - (barNumber - 1) * perBar
    return inBar === perBar ? String(barNumber) : `${barNumber}.${inBar}`
  }

  /**
   * Copies of the chosen notes end to end (#710), one period apart (#770: their extent rounded up to the quantize grid, the
   * beat or the bar, `repeatPeriod`), up to `until` (the end of the bar where the copies begin by default), cut at the
   * clip's end with a message (#280). One `clip.notes.repeat`, so one undo. The message says the period. The copies become
   * the selection, and the focus goes to the first one when it was on a note or the cursor.
   */
  function repeatChosen(until?: number, source: readonly Note[] = chosenNotes, focusCopies = false) {
    if (!edited || gesture) return
    if (source.length === 0) return announce(t('pianoRoll.saidNoSelection'))
    const sources = [...source]
    const target = until ?? defaultRepeatUntil(sources, gridTicks, signature)
    const result = repeatCopies(sources, gridTicks, target, clipLength, signature)
    // The page never asks for a grid below a tick nor an end before the first copy (the default and the field see to it):
    // what is left is no room in the clip.
    if (!result.ok) return announce(t('pianoRoll.saidRepeatNoRoom'))
    const there = new Set(notes.map(noteKey))
    const added = result.copies.filter((n) => !there.has(noteKey(n))).length
    const focusInCells = focusCopies || (!!itemsEl && document.activeElement instanceof Node && itemsEl.contains(document.activeElement))
    // Refused by the project after all (a limit, a note gone under an agent): the dispatcher says why; nothing here.
    if (added > 0 && !run(repeatNotes(edited.id, sources, target, gridTicks))) return
    picked = new Set(result.copies.map(noteKey))
    const one = added === 1
    const vars = { n: added, period: repeatPeriodText(result.period) }
    announce(
      added === 0
        ? t('pianoRoll.saidRepeatNone')
        : result.atClipEnd
          ? t(one ? 'pianoRoll.saidRepeatedCutOne' : 'pianoRoll.saidRepeatedCut', vars)
          : t(one ? 'pianoRoll.saidRepeatedOne' : 'pianoRoll.saidRepeated', vars),
    )
    if (focusInCells && result.copies[0]) void focusNote(noteKey(result.copies[0]))
    else if (result.copies[0]) revealNote({ start: result.copies[0].start, note: result.copies[0] })
  }

  /** "every 1 bar", "every 2 beats", "every 0.25 beat": the period of a repeat (#770), in bars when it is whole bars. */
  function repeatPeriodText(period: number): string {
    const plain = (n: number) => Number(n.toFixed(3))
    if (period % bar === 0) {
      const n = period / bar
      return t(n === 1 ? 'pianoRoll.everyBar' : 'pianoRoll.everyBars', { n })
    }
    const n = plain(period / beatTicks(signature))
    return t(n === 1 ? 'pianoRoll.everyBeat' : 'pianoRoll.everyBeats', { n })
  }

  /** "Repeat until…": the field, filled with the default end; Enter repeats there. */
  function openRepeat() {
    if (!edited || chosenNotes.length === 0) return announce(t('pianoRoll.saidNoSelection'))
    repeatSource = [...chosenNotes]
    const result = repeatCopies(repeatSource, gridTicks, Number.MAX_SAFE_INTEGER, clipLength, signature)
    if (!result.ok && result.refusal === 'room') return announce(t('pianoRoll.saidRepeatNoRoom'))
    repeating = { firstCopy: result.firstCopy, initial: untilText(defaultRepeatUntil(repeatSource, gridTicks, signature) - 1) }
  }

  /** The field's answer: the notes it was opened for that are still in the clip, repeated there; the copies take the focus. */
  async function repeatUpTo(until: number) {
    const there = new Set(notes.map(noteKey))
    const source = repeatSource.filter((n) => there.has(noteKey(n)))
    repeating = null
    repeatSource = []
    // After the dialog has given the focus back to what opened it.
    await tick()
    repeatChosen(until, source, true)
  }

  /**
   * Ctrl or Cmd + Shift + R in the piano roll (#710): Repeat. The arrangement takes the same chord on the whole page (#555,
   * the browser would reload): stopped here, so that one press never does both. Cancelled in a text field too, as there.
   * From a note's cell outside the selection, that note alone, as Alt+arrows do.
   */
  function onRollKeyDown(event: KeyboardEvent) {
    if (selectBarShortcut(event) || selectChordShortcut(event)) {
      event.preventDefault()
      event.stopPropagation()
      if (selectBarShortcut(event)) selectBarAt(event.target)
      else selectChordAt(event.target)
      return
    }
    const rows = rowHeightShortcut(event)
    if (rows !== null) {
      event.preventDefault()
      event.stopPropagation()
      if (edited) stepRows(rows)
      return
    }
    if (generateShortcut(event)) {
      event.preventDefault()
      event.stopPropagation()
      void openEuclid()
      return
    }
    if (placementShortcut(event)) {
      event.preventDefault()
      event.stopPropagation()
      goToPlacement()
      return
    }
    if (!repeatShortcut(event)) return
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat || isTextTarget(event.target)) return
    const key = (event.target as Element | null)?.closest?.<HTMLElement>('[data-note]')?.dataset.note
    const cell = key !== undefined && !chosenKeys.has(key) ? noteItems.find((i) => i.id === key)?.note : undefined
    repeatChosen(undefined, cell ? [cell] : chosenNotes)
  }
  // On the roll's root, below the window: a key from anywhere in the roll (toolbar, grid, cells) meets it before the
  // arrangement's window listener does.
  $effect(() => {
    const root = rollEl
    if (!root) return
    root.addEventListener('keydown', onRollKeyDown)
    return () => root.removeEventListener('keydown', onRollKeyDown)
  })

  // --- euclidean rhythm generator (#694) --------------------------------------------------------------------------
  // A page tool, not a command: what it writes is `clip.notes.add` (and `clip.notes.remove` of the same-pitch notes it
  // replaces, in one history group), so one undo takes it all back, and an agent computes the same pattern itself.
  /** The generator while it is open: its fields, where the pattern starts, the clip it is for and what had the focus. */
  let euclid = $state<{ draft: EuclideanDraft; start: number; clip: string; opener: HTMLElement | null } | null>(null)
  let euclidPanel: ReturnType<typeof EuclideanPanel> | undefined = $state()
  const euclidSettings = $derived.by<EuclideanSettings | null>(() => {
    if (!euclid) return null
    const d = euclid.draft
    return {
      steps: d.steps,
      hits: d.hits,
      rotation: d.rotation,
      grid: QUANTIZE_GRIDS.find((g) => g.id === d.grid)?.ticks ?? 0,
      pitch: parsePitch(d.pitch),
      velocity: d.velocity,
      gate: d.gate,
      fill: d.fill,
      replace: !d.keep,
    }
  })
  const euclidFault = $derived(euclidSettings ? euclideanFault(euclidSettings) : null)
  const euclidMade = $derived(euclid && euclidSettings ? euclideanNotes(euclidSettings, euclid.start, clipLength) : [])
  /** What Place would do now; also the preview in the grid (the notes to add as outlines, the ones to replace hidden). */
  const euclidPlan = $derived(euclid && euclidSettings && !euclidFault ? euclideanPlan(notes, euclidMade, euclidSettings, euclid.start, clipLength) : null)
  const euclidSummary = $derived.by(() => {
    if (!euclid || !euclidSettings || !euclidPlan) return ''
    const vars = {
      n: euclidMade.length,
      pitch: nameOf(euclidSettings.pitch!),
      ...barBeat(euclid.start, signature),
      m: euclidPlan.remove.length,
    }
    return t(euclidPlan.remove.length > 0 ? 'pianoRoll.euclideanSummaryReplace' : 'pianoRoll.euclideanSummary', vars)
  })
  // Another clip, or none: the generator was for the first.
  $effect(() => {
    if (euclid && euclid.clip !== edited?.id) untrack(() => (euclid = null))
  })

  /** The pitch the generator starts on: the cursor's row once it was used, else the selected note's, else where the cursor stands. */
  function euclidPitch(): number {
    if (cursorAt || chosenNotes.length === 0) return cursorPos.pitch
    return chosenNotes[0]!.pitch
  }

  /** Opens the generator, its fields as they were left (the grid following the snap the first time), the focus on the first. */
  async function openEuclid() {
    if (!edited || gesture) return
    if (euclid) return euclidPanel?.focusFirst()
    const left = ui.recall<Partial<EuclideanDraft>>('piano-roll-euclid')
    const pitch = euclidPitch()
    const named = keyNames ? [...keyNames.keys()] : []
    const active = document.activeElement
    euclid = {
      clip: edited.id,
      start: cursorPos.tick,
      opener: active instanceof HTMLElement && active !== document.body ? active : null,
      draft: {
        steps: left?.steps ?? 8,
        hits: left?.hits ?? 3,
        rotation: left?.rotation ?? 0,
        grid: left?.grid ?? QUANTIZE_GRIDS.find((g) => g.ticks === drawing)?.id ?? DEFAULT_QUANTIZE_GRID,
        pitch: String(named.length > 0 && !named.includes(pitch) ? named[0] : pitch),
        velocity: drawVelocity,
        gate: left?.gate ?? DEFAULT_GATE,
        fill: left?.fill ?? false,
        keep: left?.keep ?? false,
      },
    }
    await tick()
    euclidPanel?.focusFirst()
  }

  /** Closes the generator with nothing placed; the focus goes back to what had it, else to the cursor. */
  async function closeEuclid(focusCell: Note | null = null) {
    const opener = euclid?.opener ?? null
    euclid = null
    await tick()
    if (focusCell) return void focusNote(noteKey(focusCell))
    if (opener?.isConnected) opener.focus()
    else void focusCursor()
  }

  /**
   * Place: the notes the fields give, added in one `clip.notes.add`, the same-pitch notes under the pattern removed in the
   * same history group (unless "Add without replacing"). The new notes become the selection. Nothing is sent when the
   * pattern is already there; a start past the clip's end is said.
   */
  function placeEuclid() {
    if (!edited || !euclid || !euclidSettings || !euclidPlan || euclidFault) return
    if (euclidMade.length === 0) return announce(t('pianoRoll.saidEuclideanNoRoom'))
    const { add, remove } = euclidPlan
    const made = euclidMade
    const settings = euclidSettings
    const id = edited.id
    const draft = euclid.draft
    const inCells = !!euclid.opener && !!itemsEl && itemsEl.contains(euclid.opener)
    if (add.length === 0 && remove.length === 0) {
      ui.remember('piano-roll-euclid', { ...draft, pitch: undefined, velocity: undefined })
      announce(t('pianoRoll.saidEuclideanNone'))
      return void closeEuclid()
    }
    // Written first, removed second: a refused write (a limit) leaves the clip as it was.
    const done = group(() => {
      if (add.length > 0 && !run(addNotes(id, add))) return false
      return remove.length === 0 || run(removeNotes(id, remove))
    })
    // Refused by the project after all: the dispatcher says why, and the generator stays open for another try.
    if (!done) return
    ui.remember('piano-roll-euclid', { ...draft, pitch: undefined, velocity: undefined })
    picked = new Set(made.map(noteKey))
    const pitch = nameOf(settings.pitch!)
    announce(t(remove.length > 0 ? 'pianoRoll.saidEuclideanReplace' : 'pianoRoll.saidEuclidean', { n: add.length, pitch, m: remove.length }))
    if (!inCells && made[0]) revealNote({ start: made[0].start, note: made[0] })
    void closeEuclid(inCells ? (made[0] ?? null) : null)
  }

  /** The "Generate" button: the list of generators under it (one so far, others are ideas of #253). */
  function openGenerate(event: MouseEvent) {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
    ui.openMenuAt(
      box.left,
      box.bottom,
      [{ id: 'euclidean', label: t('pianoRoll.euclidean'), shortcut: chordText(['Alt', 'G']), run: () => void openEuclid() }],
      t('pianoRoll.generateMenu'),
    )
  }

  function copyChosen(): boolean {
    if (chosenNotes.length === 0) return false
    setBoard(toBoard(chosenNotes))
    return true
  }

  /**
   * Where Ctrl+V pastes (#771): at the free cursor or at the start of the note that has the focus, else at the play
   * position of the clip (snapped down to the grid), else at its start. `cell` when the focus was on a cell.
   */
  function pasteAnchor(): { tick: number; cell: boolean } {
    const active = document.activeElement
    if (active instanceof HTMLElement && itemsEl?.contains(active)) {
      if (active.dataset.cursor !== undefined) return { tick: cursorPos.tick, cell: true }
      const item = active.dataset.note ? noteItems.find((i) => i.id === active.dataset.note) : undefined
      if (item) return { tick: item.start, cell: true }
    }
    return { tick: floorTick(playhead ?? 0, step), cell: false }
  }

  /**
   * The notes put aside, their pitches kept, at `pasteAnchor` (#771). The clip grows to hold them (whole bars). What was
   * pasted and where is said, and so is a paste that writes nothing. From a cell, the focus goes to the first note pasted.
   */
  function pasteBoard() {
    if (!edited) return
    const board = boardNotes()
    if (board.length === 0) return announce(t('pianoRoll.saidPasteEmpty'))
    const anchor = pasteAnchor()
    const pasted = fromBoard(board, anchor.tick)
    const there = new Set(notes.map(noteKey))
    const added = pasted.filter((n) => !there.has(noteKey(n))).length
    if (added === 0) return announce(t('pianoRoll.saidPasteNone'))
    const id = edited.id
    const done = withRoomFor(endOf(pasted), [addNotes(id, pasted)])
    if (!done) return announce(t('pianoRoll.saidPasteNoRoom'))
    // Refused by the project after all (a limit): the dispatcher says why, and the clip is as it was.
    if (!done.ok) return announce(t(done.rolledBack ? 'pianoRoll.saidNonePasted' : 'pianoRoll.saidPastePartial'))
    picked = new Set(pasted.map(noteKey))
    const first = [...pasted].sort((a, b) => a.start - b.start || b.pitch - a.pitch)[0]!
    const where = barBeat(first.start, signature)
    // The notes pasted, already there or not: they are the selection.
    announce(pasted.length === 1 ? t('pianoRoll.saidPastedOne', where) : t('pianoRoll.saidPasted', { n: pasted.length, ...where }))
    if (anchor.cell) void focusNote(noteKey(first))
    else revealNote({ start: first.start, note: first })
  }
</script>

<svelte:window onblur={silence} onkeydown={onWindowKeyDown} onkeyup={onWindowKeyUp} />
<svelte:document onvisibilitychange={silence} />

<!-- The zoom of the time axis, "Whole clip" and "Fit to notes" (#1102): in the panel's tab bar (`ui.panelTools`), where there is room, so that
     the toolbar does not take another row from the notes. -->
{#snippet viewTools()}
  <div class="field" role="group" aria-label={t('pianoRoll.zoomTime')}>
    <span aria-hidden="true" title={t('pianoRoll.zoomTime')}>↔</span>
    <button
      class="step"
      aria-label={t('pianoRoll.zoomOut')}
      title={t('pianoRoll.zoomOutHint')}
      data-testid="roll-zoom-out"
      disabled={atZoomOut}
      onclick={() => zoomTime(-1)}>−</button
    >
    <button
      class="step"
      aria-label={t('pianoRoll.zoomIn')}
      title={t('pianoRoll.zoomInHint')}
      data-testid="roll-zoom-in"
      disabled={atZoomIn}
      onclick={() => zoomTime(1)}>+</button
    >
  </div>
  <button title={t('pianoRoll.wholeClipHint')} data-testid="roll-whole-clip" onclick={showWholeClip}>{t('pianoRoll.wholeClip')}</button>
  <button title={t('pianoRoll.fitNotesHint')} data-testid="roll-fit-notes" onclick={fitToNotes}>{t('pianoRoll.fitNotes')}</button>
{/snippet}

{#if !track}
  <div class="empty" data-testid="roll-empty">
    <p>{t(project.selected ? 'pianoRoll.audioTrack' : 'pianoRoll.noTrack')}</p>
    {#if ui.stepEntry}<p class="armed" data-testid="roll-armed">{t(engine.started ? 'pianoRoll.armedIdle' : 'pianoRoll.armedIdleMute')}</p>{/if}
  </div>
{:else if !edited}
  <div class="empty" data-testid="roll-empty">
    <p>{t('pianoRoll.noClip')}</p>
    {#if ui.stepEntry}<p class="armed" data-testid="roll-armed">{t(engine.started ? 'pianoRoll.armedIdle' : 'pianoRoll.armedIdleMute')}</p>{/if}
    <button class="primary" data-testid="roll-create-clip" onclick={() => run(createClipAtStart(track.id))}>{t('pianoRoll.createClip')}</button>
  </div>
{:else}
  <div
    class="roll"
    bind:this={rollEl}
    onkeydowncapture={onRollKeyCapture}
    data-testid="piano-roll"
    data-clip={edited.id}
    data-note-count={notes.length}
    data-follow={follow}
    data-taking={taking.length}
    data-selected-count={chosenNotes.length}
    data-clip-length={clipLength}
    data-sounding={[...activePitches].sort((a, b) => a - b).join(',')}
    data-key-names={keyNames ? JSON.stringify(Object.fromEntries(keyNames)) : ''}
    data-scale={rollScale ? [...rollScale.classes].sort((a, b) => a - b).join(',') : ''}
    data-flats={rollScale?.flats ? 'true' : 'false'}
    data-loop={edited.looping ? `${edited.looping.start}-${edited.looping.end}` : ''}
    data-notes={notes.length <= 32 ? JSON.stringify(notes) : undefined}
    data-first-note={notes[0] ? JSON.stringify(notes[0]) : undefined}
    data-selection={chosenNotes.length <= 32 ? JSON.stringify(chosenNotes) : undefined}
  >
    <div class="toolbar" bind:offsetHeight={toolbarH}>
      {#if entries.length > 1}
        <select
          aria-label={t('pianoRoll.clip')}
          data-testid="roll-clip"
          value={entryKey}
          onchange={(e) => {
            const entry = entries.find((x) => x.key === e.currentTarget.value)
            if (entry) ui.editClip(entry.clip.id, entry.placement?.id ?? null)
          }}
        >
          {#each entries as entry (entry.key)}
            <option value={entry.key}>{listLabel(entry)}</option>
          {/each}
        </select>
      {/if}
      {#if renaming}
        <input
          class="rename"
          data-testid="roll-clip-rename"
          aria-label={t('pianoRoll.clipName')}
          maxlength="200"
          bind:this={nameField}
          bind:value={draft}
          onkeydown={onRenameKey}
          onblur={() => finishRename(true)}
        />
      {:else}
        <button
          class="name"
          type="button"
          title={t('pianoRoll.renameHint')}
          data-testid="roll-clip-name"
          ondblclick={startRename}
          onkeydown={(e) => e.key === 'F2' && startRename()}>{clipName}</button
        >
      {/if}
      <span class="origin" data-testid="roll-clip-origin">{origin}</span>
      <div class="group" role="radiogroup" aria-label={t('pianoRoll.tools')}>
        <button role="radio" aria-checked={tool === 'draw'} title={t('pianoRoll.drawHint')} data-testid="roll-tool-draw" onclick={() => (tool = 'draw')}
          >{t('pianoRoll.draw')}</button
        >
        <button role="radio" aria-checked={tool === 'select'} title={t('pianoRoll.selectHint')} data-testid="roll-tool-select" onclick={() => (tool = 'select')}
          >{t('pianoRoll.select')}</button
        >
      </div>
      <label class="field">
        <span>{t('pianoRoll.snap')}</span>
        <select
          aria-label={t('pianoRoll.snap')}
          data-testid="roll-snap"
          value={snap}
          onchange={(e) => {
            // Refused, the field shows the setting in force again.
            if (!run(setSnap('piano_roll', parseSnap('piano_roll', e.currentTarget.value)))) e.currentTarget.value = snap
          }}
        >
          {#each ROLL_SNAP_SETTINGS as setting (setting)}
            <option value={setting}>{t(`pianoRoll.snap.${setting}`)}</option>
          {/each}
        </select>
      </label>
      <div class="field" role="group" aria-label={t('pianoRoll.length')}>
        <span>{t('pianoRoll.length')}</span>
        <button class="step" aria-label={t('pianoRoll.shorter')} data-testid="roll-shorter" disabled={barsDown < 1} onclick={() => setBars(barsDown)}>−</button>
        <input
          type="text"
          inputmode="numeric"
          class="bars"
          value={lengthShown}
          role="spinbutton"
          aria-valuemin={1}
          aria-valuemax={MAX_BARS}
          aria-valuenow={clipLength / bar}
          aria-valuetext={lengthShown}
          aria-label={t('pianoRoll.length')}
          data-testid="roll-length"
          onkeydown={onLengthKey}
          onchange={onLengthChange}
        />
        <button class="step" aria-label={t('pianoRoll.longer')} data-testid="roll-longer" disabled={barsUp > MAX_BARS} onclick={() => setBars(barsUp)}>+</button
        >
      </div>
      <button aria-pressed={edited.looping !== null} title={t('pianoRoll.loopHint')} data-testid="roll-loop" onclick={toggleLoop}>{t('pianoRoll.loop')}</button>
      <button aria-pressed={showOthers} title={t('pianoRoll.othersHint')} data-testid="roll-others" onclick={() => (showOthers = !showOthers)}
        >{t('pianoRoll.others')}</button
      >
      <button class="follow" aria-pressed={follow} title={t('pianoRoll.followHint')} data-testid="roll-follow" onclick={followAgain}
        >{t('pianoRoll.follow')}</button
      >
      <button disabled={chosenNotes.length === 0} data-testid="roll-delete" onclick={removeSelected}>{t('pianoRoll.delete')}</button>
      <div class="group" role="group" aria-label={t('pianoRoll.edit')}>
        <button title={t('pianoRoll.duplicateHint')} disabled={chosenNotes.length === 0} data-testid="roll-duplicate" onclick={duplicateChosen}
          >{t('pianoRoll.duplicate')}</button
        >
        <button
          title={t('pianoRoll.repeatHint')}
          disabled={chosenNotes.length === 0}
          data-testid="roll-repeat"
          onclick={(e) => repeatChosen(undefined, chosenNotes, e.detail === 0)}>{t('pianoRoll.repeat')}</button
        >
        <button
          title={t('pianoRoll.transposeDownHint')}
          aria-label={t('pianoRoll.transposeDown')}
          disabled={chosenNotes.length === 0}
          data-testid="roll-transpose-down"
          onclick={() => transposeChosen(-1)}>−1</button
        >
        <button
          title={t('pianoRoll.transposeUpHint')}
          aria-label={t('pianoRoll.transposeUp')}
          disabled={chosenNotes.length === 0}
          data-testid="roll-transpose-up"
          onclick={() => transposeChosen(1)}>+1</button
        >
      </div>
      <label class="field" title={t('pianoRoll.drawVelocityHint')}>
        <span>{t('pianoRoll.drawVelocity')}</span>
        <input
          type="number"
          min={MIN_VELOCITY}
          max={MAX_VELOCITY}
          step="1"
          value={drawVelocity}
          aria-label={t('pianoRoll.drawVelocity')}
          data-testid="roll-draw-velocity"
          onchange={onDrawVelocityChange}
        />
      </label>
      <label class="field" title={t('pianoRoll.drawLengthHint')}>
        <span>{t('pianoRoll.drawLength')}</span>
        <select aria-label={t('pianoRoll.drawLengthLabel')} data-testid="roll-draw-length" value={drawLength} onchange={onDrawLengthChange}>
          {#each DRAW_LENGTHS as length (length.id)}
            <option value={length.id}>{t(`pianoRoll.drawLength.${length.id}`)}</option>
          {/each}
        </select>
      </label>
      <div class="field quantize" role="group" aria-label={t('pianoRoll.quantize')}>
        <select aria-label={t('pianoRoll.quantizeGrid')} data-testid="roll-quantize-grid" bind:value={quantizeGrid}>
          {#each QUANTIZE_GRIDS as grid (grid.id)}
            <option value={grid.id}>{t(`pianoRoll.qgrid.${grid.id}`)}</option>
          {/each}
        </select>
        <input
          type="number"
          min="0"
          max="100"
          step="1"
          value={quantizeStrength}
          aria-label={t('pianoRoll.quantizeStrength')}
          title={t('pianoRoll.quantizeStrength')}
          data-testid="roll-quantize-strength"
          onchange={onStrengthChange}
        />
        <span>%</span>
        <button
          title={withShortcut(t('pianoRoll.quantizeHint'), [quantizeLabel])}
          aria-keyshortcuts={quantizeLabel}
          disabled={notes.length === 0}
          data-testid="roll-quantize"
          onclick={quantizeNow}>{t('pianoRoll.quantize')}</button
        >
        {#if quantizeNote}<span class="said" data-testid="roll-quantize-said">{quantizeNote}</span>{/if}
      </div>
      <button
        aria-haspopup="menu"
        aria-expanded={euclid !== null}
        aria-keyshortcuts="Alt+G"
        title={withShortcut(t('pianoRoll.generateHint'), [chordText(['Alt', 'G'])])}
        data-testid="roll-generate"
        onclick={openGenerate}>{t('pianoRoll.generate')}</button
      >
      <button
        aria-pressed={ui.stepEntry}
        aria-keyshortcuts="Alt+E"
        title={withShortcut(t('pianoRoll.stepEntryHint', stepKeyParams(ui.keyLayout)), ['Alt', 'E'])}
        data-testid="roll-step-entry"
        onclick={() => setStepEntry(!ui.stepEntry)}>{t('pianoRoll.stepEntry')}</button
      >
      <span class="mode" data-testid="roll-letters" data-mode={lettersMode} title={t(`pianoRoll.lettersHint.${lettersMode}`)}
        >{t(`pianoRoll.letters.${lettersMode}`)}</span
      >
      <!-- "64 notes · 12 out of scale" (#1096): a status, so that a change (an edit, an undo) is read out by assistive technology. -->
      <span
        class="count"
        role="status"
        data-testid="roll-count"
        data-off-scale={offScale.size}
        title={offScale.size > 0 ? t('pianoRoll.offScaleHint') : chosenNotes.length > 0 ? t('pianoRoll.selected', { n: chosenNotes.length }) : undefined}
        >{offScale.size > 0 ? t('pianoRoll.countOffScale', { n: notes.length, off: offScale.size }) : t('pianoRoll.count', { n: notes.length })}</span
      >
    </div>

    {#if euclid}
      <EuclideanPanel
        bind:this={euclidPanel}
        bind:draft={euclid.draft}
        sounds={keyNames ? [...keyNames].map(([key, name]) => ({ key, name })) : null}
        fault={euclidFault}
        summary={euclidSummary}
        onsubmit={placeEuclid}
        oncancel={() => void closeEuclid()}
      />
    {/if}

    <div class="board" bind:this={board} style:--keys="{keyNames ? NAMED_KEYS_WIDTH : KEYS_WIDTH}px" style:--lane="{LANE_HEIGHT}px">
      <div
        class="keys"
        bind:this={keys}
        role="presentation"
        data-testid="roll-keys"
        onpointerdown={keysDown}
        onpointermove={keysMove}
        onpointerup={keysUp}
        onpointercancel={keysUp}
        onlostpointercapture={keysUp}
      >
        <!-- A press on these buttons is not a press on the keyboard under them (it would sound a note). -->
        <div class="keys-tools" role="group" onpointerdown={(e) => e.stopPropagation()} aria-label={t('pianoRoll.rowsGroup')}>
          <button
            class="step"
            aria-label={t('pianoRoll.rowsShorter')}
            aria-keyshortcuts="Alt+Minus"
            title={withShortcut(t('pianoRoll.rowsShorterHint'), ['Alt', 'Minus'])}
            data-testid="roll-rows-shorter"
            disabled={rowHeight <= MIN_ROW_HEIGHT}
            onclick={() => stepRows(-1)}>−</button
          >
          <button
            class="step"
            aria-label={t('pianoRoll.rowsTaller')}
            aria-keyshortcuts="Alt+Equal"
            title={withShortcut(t('pianoRoll.rowsTallerHint'), ['Alt', 'Equal'])}
            data-testid="roll-rows-taller"
            disabled={rowHeight >= MAX_ROW_HEIGHT}
            onclick={() => stepRows(1)}>+</button
          >
        </div>
        <Surface
          label={t('pianoRoll.keyboard')}
          draw={(ctx, w, h, colors, font) => drawKeys(ctx, w, h, layout, colors, font, activePitches, keyNames, rollScale)}
        />
      </div>
      <div
        class="stage"
        bind:this={stage}
        bind:clientWidth={stageW}
        bind:clientHeight={stageH}
        role="presentation"
        data-testid="roll-stage"
        data-scroll-y={layout.scrollY}
        data-row-height={rowHeight}
        data-cursor={gesture ? undefined : cursor}
        onpointerdown={onPointerDown}
        onpointermove={onPointerMove}
        onpointerup={onPointerUp}
        onpointercancel={() => finish(false)}
        onpointerleave={() => {
          if (!gesture) noteHover = null
        }}
        onlostpointercapture={() => gesture && finish(false)}
        oncontextmenu={stageContext}
        onkeydown={onKeyDown}
        onkeydowncapture={handScroll}
        onwheelcapture={handScroll}
      >
        <TimeGrid bind:this={grid} {signature} {totalBars} bind:view {snap} {playhead} drawBody={body} label={t('pianoRoll.grid', { name: clipName })} />
        {#if edgeSide}
          <div
            class="edge {edgeSide}"
            role="img"
            aria-label={t(edgeSide === 'before' ? 'pianoRoll.playheadBefore' : 'pianoRoll.playheadAfter')}
            data-testid="roll-offscreen"
            data-side={edgeSide}
          >
            {edgeSide === 'before' ? '◂' : '▸'}
          </div>
        {/if}
        {#if gestureLines && pointer}
          <GestureLabel x={pointer.x} y={pointer.y} width={stageW} height={stageH} lines={gestureLines} />
        {/if}
        <!-- The notes as named cells over the canvas (#471): the keyboard's and the screen reader's way to them. The pointer goes through. -->
        <!-- The cells are the focusable parts of the grid (roving tabindex), as in the launch grid; the grid only listens for their keys. -->
        <!-- svelte-ignore a11y_interactive_supports_focus -->
        <div
          class="items"
          bind:this={itemsEl}
          role="grid"
          aria-label={t('pianoRoll.notesGrid', { name: clipName })}
          aria-multiselectable="true"
          data-testid="roll-items"
          style:clip-path="inset({RULER_HEIGHT}px 0 0 0)"
          onkeydown={onNoteKey}
          onfocusout={(event) => {
            const to = event.relatedTarget as Node | null
            if (to && !itemsEl?.contains(to)) itemsHadFocus = false
          }}
          onfocusin={(event) => {
            itemsHadFocus = true
            const target = event.target as HTMLElement
            if (target.dataset.note) {
              focusKey = target.dataset.note
              onCursor = false
            } else if (target.dataset.cursor !== undefined) {
              // Pinned where it was found: it no longer follows the view.
              cursorAt ??= cursorPos
              onCursor = true
            }
          }}
        >
          <div role="row">
            {#if stageW > 0}
              <div
                class="item cursor"
                role="gridcell"
                tabindex={cursorTab ? 0 : -1}
                aria-selected="false"
                aria-label={cursorText}
                data-cursor=""
                data-testid="roll-cursor"
                data-pitch={cursorPos.pitch}
                data-tick={cursorPos.tick}
                style:left="{cursorRect.x}px"
                style:top="{cursorRect.y}px"
                style:width="{cursorRect.w}px"
                style:height="{cursorRect.h}px"
              ></div>
            {/if}
            {#each shownNotes as cell (cell.item.id)}
              <div
                class="item"
                role="gridcell"
                tabindex={cell.item.id === tabKey && !cursorTab ? 0 : -1}
                aria-selected={chosenKeys.has(cell.item.id)}
                aria-label={noteText(cell.item.note)}
                data-note={cell.item.id}
                data-testid="roll-item"
                style:left="{cell.rect.x}px"
                style:top="{cell.rect.y}px"
                style:width="{cell.rect.w}px"
                style:height="{cell.rect.h}px"
              ></div>
            {/each}
          </div>
        </div>
        <p class="sr-only" aria-live="polite" data-testid="roll-said" data-n={said.n}>{said.text}</p>
      </div>
      <!-- Under the notes, out of the toolbar (#1086): its row comes and goes with the selection, so the notes' top edge, their scroll and the pointer's origin never move; only the bottom edge does. -->
      <NoteInspector
        clip={edited.id}
        notes={chosenNotes}
        {signature}
        sounds={keyNames}
        {nameOf}
        apply={applyInspector}
        say={announce}
        onleave={leaveInspector}
        bind:height={inspectorH}
      />
      <!-- The lane's name and its rule, in sight: the tooltip is out of reach of a touch and of the keyboard. -->
      <div class="corner" data-testid="roll-lane-caption">
        <span class="lane-name">{t('pianoRoll.laneName')}</span>
        <span class="lane-rule" data-testid="roll-lane-rule">{t('pianoRoll.laneRule')}</span>
      </div>
      <div
        class="lane"
        bind:this={lane}
        bind:clientHeight={laneH}
        role="presentation"
        data-testid="roll-lane"
        data-hover={hoverKey ?? undefined}
        onpointerdown={laneDown}
        onpointermove={laneMove}
        onpointerup={onPointerUp}
        onpointercancel={() => finish(false)}
        onpointerleave={() => (hoverX = null)}
        title={t('pianoRoll.velocityHint')}
        ondblclick={(event) => {
          if (chooseBar(event)) resetVelocity()
        }}
        oncontextmenu={laneContext}
      >
        <Surface
          label={t('pianoRoll.velocity')}
          draw={(ctx, w, h, colors) => drawLane(ctx, w, h, shown, notes, chosenKeys, ghosts, hidden, clipLength, colors, hoverKey, trackColor)}
        />
      </div>
    </div>
    <!-- Inside the roll's root: its listener cancels Ctrl+Shift+R in the field too, arrangement shown or not. -->
    <BarDialog
      open={repeating !== null}
      name="roll-repeat"
      title={t('pianoRoll.repeatTitle')}
      label={t('pianoRoll.repeatLabel', { min: untilText(repeating?.firstCopy ?? 0) })}
      invalid={t('pianoRoll.repeatInvalid', { min: untilText(repeating?.firstCopy ?? 0) })}
      go={t('pianoRoll.repeatGo')}
      cancel={t('pianoRoll.repeatCancel')}
      initial={1}
      initialText={repeating?.initial ?? '1'}
      min={(repeating?.firstCopy ?? 0) + 1}
      max={MAX_GOTO_BAR * bar}
      parse={(text) => parseRepeatUntil(text, signature)}
      inputmode="decimal"
      onsubmit={repeatUpTo}
      onclose={() => {
        repeating = null
        repeatSource = []
      }}
    />
  </div>
{/if}

<style>
  /* The notes' cells: invisible over the canvas, except the keyboard's focus ring; the ruler stays clear. */
  .items {
    position: absolute;
    inset: 0;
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
  /* The free cursor (#494): seen only while it has the keyboard, as a tinted cell where Enter would write the note. */
  .cursor:focus-visible {
    background: var(--fk-accent-tint);
    outline-style: dashed;
  }
  .roll {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--fk-space-2) var(--fk-space-3);
    padding: var(--fk-space-1) var(--fk-space-3);
    border-bottom: 1px solid var(--fk-line);
    font-size: 12px;
  }
  .name {
    font-weight: 600;
    background: none;
    border: 0;
    padding: 0 var(--fk-space-1);
    color: inherit;
    font: inherit;
    font-weight: 600;
  }
  .origin {
    color: var(--fk-text-muted);
  }
  .rename {
    font: inherit;
    width: 14em;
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
  select,
  input {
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
  /* On: a fill in the text colour (one voice: the violet is for the selection, the focus, the main action and Boost). */
  button[aria-pressed='true'],
  button[aria-checked='true'] {
    background: var(--fk-text);
    border-color: var(--fk-text);
    color: var(--fk-bg);
  }
  .step {
    width: 24px;
    padding: 0;
  }
  input.bars {
    width: 52px;
    min-width: 52px;
    field-sizing: content;
    padding: 0 var(--fk-space-1);
    text-align: center;
  }
  .quantize {
    position: relative;
  }
  /* Out of the flow, under the quantize field: the message must not wrap the toolbar and move the grid while it shows. */
  .said {
    position: absolute;
    top: calc(100% + 2px);
    right: 0;
    z-index: 2;
    padding: 2px var(--fk-space-2);
    border: 1px solid var(--fk-line);
    border-radius: 4px;
    background: var(--fk-surface);
    color: var(--fk-text-muted);
    white-space: nowrap;
    pointer-events: none;
  }
  .mode {
    margin-left: auto;
    white-space: nowrap;
    color: var(--fk-text-muted);
    font-size: 0.85em;
  }
  .mode[data-mode='write'] {
    color: var(--fk-accent, var(--fk-text));
    font-weight: 600;
  }
  .count {
    /* Notes only: the selection is in the title, so that a selection never widens the last line and wraps the toolbar (the grid would move). */
    white-space: nowrap;
    color: var(--fk-text-muted);
    font-family: var(--fk-font-mono);
  }
  .board {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: var(--keys) minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) auto var(--lane);
  }
  .keys {
    position: relative;
    border-right: 1px solid var(--fk-line);
    cursor: pointer;
    touch-action: none;
  }
  /* The height of the rows (#1102): at the head of the keyboard, in the ruler's height, so that the toolbar does not grow by a row. */
  .keys-tools {
    position: absolute;
    top: 2px;
    left: 3px;
    z-index: 1;
    display: flex;
    gap: 2px;
    cursor: default;
  }
  .keys-tools button {
    width: 24px;
    height: 24px;
  }
  .stage {
    /* The notes' cells (#471) are placed in the stage's own coordinates. */
    position: relative;
    min-width: 0;
    min-height: 0;
    touch-action: none;
    user-select: none;
  }
  /* The playhead is out of sight and the view does not follow it: a mark on the edge it lies past, under the ruler; the pointer goes through. */
  .edge {
    position: absolute;
    top: 28px; /* RULER_HEIGHT */
    bottom: 0;
    width: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.8rem;
    line-height: 1;
    color: var(--fk-text);
    pointer-events: none;
    z-index: 2;
  }
  .edge.before {
    left: 0;
    background: linear-gradient(to right, var(--fk-surface), transparent);
  }
  .edge.after {
    right: 0;
    background: linear-gradient(to left, var(--fk-surface), transparent);
  }
  .stage[data-cursor='move'] :global(.timegrid) {
    cursor: grab;
  }
  .stage[data-cursor='resize'] :global(.timegrid) {
    cursor: ew-resize;
  }
  .corner {
    grid-row: 3;
    display: flex;
    flex-direction: column;
    gap: 2px;
    overflow: hidden;
    padding: var(--fk-space-1);
    border-top: 1px solid var(--fk-line);
    background: var(--fk-surface);
    color: var(--fk-text-muted);
    font-size: 10px;
    line-height: 1.15;
    user-select: none;
  }
  .lane-name {
    color: var(--fk-text);
    font-weight: 600;
  }
  /* No border on the lane: the pointer's y and the drawn bars share one origin (its top line is drawn on the canvas). */
  .lane {
    grid-row: 3;
    touch-action: none;
    cursor: ns-resize;
  }
  .empty {
    margin: 0;
    padding: var(--fk-space-4);
    color: var(--fk-text-muted);
  }
  .empty p {
    margin: 0 0 var(--fk-space-2);
  }
  .primary {
    border-color: var(--fk-accent-fg);
    background: var(--fk-accent-tint);
  }
</style>
