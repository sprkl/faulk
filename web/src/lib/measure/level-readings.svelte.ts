/**
 * "Measure level" (#201, first slice): the level of a range of bars read in the page, without exporting a file. The page
 * sends `project.measure_audio` (#1005) through the dispatcher, like an agent's call: the range is rendered offline with
 * the mutes and solos as they are, and the command answers its peak and RMS. The readings stay listed, newest first, all
 * the session long (#1139). Each says how far its RMS is from a reference it names: the last reading of the same bars with
 * every track open, else the previous reading of the same bars. "Measure without a track" renders the range once more with
 * that track left out, for that render only (`without` of the command): the mixer is not touched.
 */
import type { AgentResult } from '../generated/protocol'
import type { MessageKey } from '../i18n'
import { barNumberOf, type Meterish } from '../../views/transport/time'

/** One measure of a range, as the panel shows it. */
export interface LevelReading {
  /** Unique within the page's session, for the list's keys. */
  id: number
  fromBar: number
  toBar: number
  /** dBFS, `null` for silence. */
  peakDb: number | null
  rmsDb: number | null
  /** How deep the output protection would have held the range, in dB (0 when it never engaged). */
  limiterDb: number
  /** The tracks muted and soloed when it was measured, by name: what the reading was "with" or "without". */
  muted: string[]
  soloed: string[]
  /** The tracks left out of this render only, by name ("Measure without a track"); none for a plain measure. */
  without: string[]
  /** `rmsDb` minus the RMS of its `reference`, in dB; `null` when there is none or either is silence. */
  rmsDelta: number | null
  /** What `rmsDelta` is compared with: the bars and the state of that reading; `null` with `rmsDelta`. */
  reference: ReadingState | null
}

/** The bars and the state of a reading, as the panel names what an RMS gap is compared with. */
export interface ReadingState {
  fromBar: number
  toBar: number
  muted: string[]
  soloed: string[]
  without: string[]
}

/** A reading made with every track open: no mute, no solo, no track left out. */
const allTracks = (state: ReadingState) => state.muted.length === 0 && state.soloed.length === 0 && state.without.length === 0

/** What the readings need of the page (a test passes a double). */
export interface LevelReadingsDeps {
  /** Runs `project.measure_audio` over the bars, as the dispatcher answers an agent. */
  measure(fromBar: number, toBar: number, signal: AbortSignal, without?: string[]): Promise<AgentResult>
  /** Whether another offline render runs (an export, an agent's analysis): the page measures one at a time. */
  busy(): boolean
  /** Whether the page has a project and a running engine: the render needs both. */
  ready(): boolean
  /** The names of the tracks muted and soloed now. */
  mixState(): { muted: string[]; soloed: string[] }
  /** The tracks "Measure without" can leave out, in display order, named as the track list names them. */
  tracks?(): { id: string; name: string }[]
  /** What the default range is made of: the meter, the loop region and the song's end (ticks); `null` without a project. */
  context?(): { meter: Meterish; loop: TickRange | null; songEnd: number } | null
}

/** A range of ticks, its end excluded. */
export interface TickRange {
  start: number
  end: number
}

/**
 * The bars "Measure level" measures: the time selection, else the loop region (on or off), else the whole song (from bar 1
 * to the end of its last placement, `songEnd`, audio placements included). A range becomes whole bars: from the bar its
 * start is in to the bar its last tick is in. An empty song gives bar 1, which the command refuses (nothing to measure).
 */
export function measureRange(meter: Meterish, selection: TickRange | null, loop: TickRange | null, songEnd: number): { fromBar: number; toBar: number } {
  const range = selection ?? loop ?? (songEnd > 0 ? { start: 0, end: songEnd } : null)
  if (!range) return { fromBar: 1, toBar: 1 }
  const fromBar = barNumberOf(meter, range.start)
  return { fromBar, toBar: Math.max(fromBar, barNumberOf(meter, range.end - 1)) }
}

/** The part of `project.measure_audio`'s output the panel reads. */
interface MeasuredMix {
  peak_db: number | null
  rms_db: number | null
  limiter_reduction_db: number
}
interface MeasureOutput {
  mix: MeasuredMix
  without_mix?: MeasuredMix | null
}

function isMeasureOutput(value: unknown): value is MeasureOutput {
  const mix = (value as { mix?: unknown } | null)?.mix as Record<string, unknown> | undefined
  return typeof mix === 'object' && mix !== null && 'peak_db' in mix && 'rms_db' in mix
}

/**
 * Why a measure gave no reading, as a key of the `measure` feature. An `unavailable` answer once the page was ready is a
 * render that failed, ran past its time cap or could not be prepared (`Dispatcher.measureAudio`).
 */
export function failureOf(result: Exclude<AgentResult, { status: 'applied' }>, ready: boolean): MessageKey {
  if (result.status === 'refused') {
    const error = result.error as { code?: string; field?: string } | null
    if (error?.code === 'limit') return 'measure.tooLong'
    // The project or its tracks changed while the range rendered: the command refused the numbers.
    if (error?.code === 'invalid' && error.field === 'render') return 'measure.changed'
    return 'measure.nothing'
  }
  if (result.status === 'unavailable' && !ready) return 'measure.unavailable'
  return 'measure.failed'
}

export class LevelReadings {
  /** Newest first, every reading of the session (no cap), until cleared or another project opens. */
  readings = $state<LevelReading[]>([])
  /** The panel is shown. Closing it keeps the readings. */
  open = $state(false)
  /** The bars being measured, while a render runs. */
  running = $state<{ fromBar: number; toBar: number } | null>(null)
  /** Why the last measure gave nothing; cleared by the next one. */
  failure = $state<MessageKey | null>(null)

  /** The time selection of the arrangement (it shows one), which the fields follow until they are edited (#1087). */
  selection = $state.raw<TickRange | null>(null)
  /** What the user typed in the two fields (text, as typed); `null` while they follow the selection, the loop or the song. */
  edited = $state<{ from: string; to: string } | null>(null)
  /** The track "Measure without" leaves out, as chosen; the first track while it is none (or gone). */
  private withoutChoice = $state<string | null>(null)

  private nextId = 1
  private controller: AbortController | null = null

  constructor(private readonly deps: LevelReadingsDeps) {}

  /** The bars of the selection, else the loop, else the song (`measureRange`); bar 1 without a project. */
  get suggested(): { fromBar: number; toBar: number } {
    const context = this.deps.context?.()
    return context ? measureRange(context.meter, this.selection, context.loop, context.songEnd) : { fromBar: 1, toBar: 1 }
  }

  /** The tracks "Measure without" offers. */
  get tracks(): { id: string; name: string }[] {
    return this.deps.tracks?.() ?? []
  }

  /** The track "Measure without" leaves out: the chosen one while it exists, else the first; `null` without a track. */
  get withoutId(): string | null {
    const tracks = this.tracks
    return tracks.find((track) => track.id === this.withoutChoice)?.id ?? tracks[0]?.id ?? null
  }

  chooseWithout(id: string) {
    this.withoutChoice = id
  }

  /** The text of the "from bar" field: what was typed, else the suggestion. */
  get fromText(): string {
    return this.edited?.from ?? String(this.suggested.fromBar)
  }

  /** The text of the "to bar" field. */
  get toText(): string {
    return this.edited?.to ?? String(this.suggested.toBar)
  }

  setFrom(text: string) {
    this.edited = { from: text, to: this.toText }
  }

  setTo(text: string) {
    this.edited = { from: this.fromText, to: text }
  }

  /** The arrangement's time selection changed: a newer choice than what was typed, the fields follow it again. */
  select(selection: TickRange | null) {
    if (selection?.start === this.selection?.start && selection?.end === this.selection?.end) return
    this.selection = selection
    this.edited = null
  }

  /** The arrangement is not shown any more: its selection is no one's. What was typed stays, for the mixer's measure. */
  release() {
    this.selection = null
  }

  /** The bars of the fields, or `null` when they are not whole bars from 1 with the last one not before the first. */
  get chosen(): { fromBar: number; toBar: number } | null {
    const parse = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : NaN)
    const fromBar = parse(this.fromText)
    const toBar = parse(this.toText)
    return Number.isSafeInteger(fromBar) && Number.isSafeInteger(toBar) && fromBar >= 1 && toBar >= fromBar ? { fromBar, toBar } : null
  }

  /** "Measure level" (the key, the menu, the palette, the panel's button): the bars of the fields, or what is wrong with them. */
  measureChosen(): Promise<void> {
    const chosen = this.chosen
    if (!chosen) return this.badBars()
    return this.measure(chosen.fromBar, chosen.toBar)
  }

  /** The panel's "Measure without": the bars of the fields, leaving out the chosen track for this render only. */
  measureChosenWithout(): Promise<void> {
    const chosen = this.chosen
    if (!chosen) return this.badBars()
    const id = this.withoutId
    return id === null ? Promise.resolve() : this.measureWithout(chosen.fromBar, chosen.toBar, id)
  }

  private badBars(): Promise<void> {
    this.open = true
    this.failure = 'measure.badBars'
    return Promise.resolve()
  }

  /**
   * Measures bars `fromBar` to `toBar` (both counted from 1, the last one included) and shows the panel. Ignored while a
   * measure runs; a busy page (an export, an agent's analysis) is said, nothing is started. Resolves once it is done.
   */
  measure(fromBar: number, toBar: number): Promise<void> {
    return this.run(fromBar, toBar, null)
  }

  /**
   * Measures the bars as they play, then again with track `trackId` left out of that render only (nothing is muted, nothing
   * enters the history). Lists both readings, the second compared with the first.
   */
  measureWithout(fromBar: number, toBar: number, trackId: string): Promise<void> {
    return this.run(fromBar, toBar, trackId)
  }

  private async run(fromBar: number, toBar: number, trackId: string | null): Promise<void> {
    this.open = true
    if (this.running) return
    if (!this.deps.ready()) {
      this.failure = 'measure.unavailable'
      return
    }
    if (this.deps.busy()) {
      this.failure = 'measure.busy'
      return
    }
    this.failure = null
    const { muted, soloed } = this.deps.mixState()
    const left = trackId === null ? null : (this.tracks.find((track) => track.id === trackId) ?? null)
    if (trackId !== null && !left) {
      this.failure = 'measure.changed'
      return
    }
    const controller = new AbortController()
    this.controller = controller
    this.running = { fromBar, toBar }
    let result: AgentResult
    try {
      result = await this.deps.measure(fromBar, toBar, controller.signal, left ? [left.id] : undefined)
    } catch (error) {
      console.error(error)
      result = { status: 'unavailable', reason: String(error) }
    } finally {
      if (this.controller === controller) this.controller = null
      this.running = null
    }
    if (controller.signal.aborted) return
    if (result.status !== 'applied' || !isMeasureOutput(result.output)) {
      this.failure = result.status === 'applied' ? 'measure.failed' : failureOf(result, this.deps.ready())
      return
    }
    const { mix, without_mix: withoutMix } = result.output
    // Asked without a track, the command must answer both renders: half an answer is not listed.
    if (left && !withoutMix) {
      this.failure = 'measure.failed'
      return
    }
    const full = this.add({ fromBar, toBar, muted, soloed, without: [] }, mix, null)
    if (left && withoutMix) this.add({ fromBar, toBar, muted, soloed, without: [left.name] }, withoutMix, full)
  }

  /** Lists a reading, newest first, with its gap to `given` (the full reading of a pair), else to what `referenceFor` finds. */
  private add(state: ReadingState, mix: MeasuredMix, given: LevelReading | null): LevelReading {
    const reference = given ?? this.referenceFor(state)
    const rmsDelta = reference && reference.rmsDb !== null && mix.rms_db !== null ? mix.rms_db - reference.rmsDb : null
    const reading: LevelReading = {
      id: this.nextId++,
      ...state,
      peakDb: mix.peak_db,
      rmsDb: mix.rms_db,
      limiterDb: mix.limiter_reduction_db,
      rmsDelta,
      reference:
        rmsDelta === null || !reference
          ? null
          : { fromBar: reference.fromBar, toBar: reference.toBar, muted: reference.muted, soloed: reference.soloed, without: reference.without },
    }
    this.readings = [reading, ...this.readings]
    return reading
  }

  /** The reading a new one of the same bars is compared with: the last with every track open, else the previous one. */
  private referenceFor(state: ReadingState): LevelReading | null {
    const same = this.readings.filter((r) => r.fromBar === state.fromBar && r.toBar === state.toBar)
    return same.find(allTracks) ?? same[0] ?? null
  }

  /** Stops the measure that runs: nothing is listed. */
  cancel() {
    this.controller?.abort()
  }

  /** Another project opened: stops a measure of the old song, forgets its readings and the bars typed for it. */
  reset() {
    this.cancel()
    this.clear()
    this.edited = null
  }

  /** Forgets every reading. */
  clear() {
    this.readings = []
    this.failure = null
  }

  /** Hides the panel; the readings stay, and a measure that runs goes on. */
  close() {
    this.open = false
  }
}

/** A level in dBFS as the panel writes it: one decimal, a true minus sign, "−∞" for silence. */
export function formatDb(db: number | null): string {
  if (db === null || !Number.isFinite(db)) return '−∞'
  const text = (Math.round(db * 10) / 10).toFixed(1)
  return text === '-0.0' ? '0.0' : text.replace('-', '−')
}

/** A difference in dB with its sign ("+2.4", "−0.8", "0.0"). */
export function formatDelta(db: number): string {
  const rounded = Math.round(db * 10) / 10
  if (rounded === 0) return '0.0'
  return rounded > 0 ? `+${rounded.toFixed(1)}` : `−${(-rounded).toFixed(1)}`
}
