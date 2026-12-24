/**
 * What the command palette asks a musician (#926), field by field: the identifiers and lists the page can fill from what is
 * selected are filled and not shown, a command that needs a selection the page does not have says so instead of asking for an
 * identifier or JSON, positions and lengths are typed in bars and beats like "Go to", every shown field has a label in the
 * language of the interface with its unit, and a field that has a current value starts on it. Pure: the page gives what it
 * knows (`PaletteContext`), the palette shows the result and `command-palette.ts` builds the command from the texts.
 */
import type { MessageKey } from './i18n'
import type { CatalogEntry, CommandField, CopiedClip, CopiedPlacement, Note } from './generated/protocol'
import { loopTexts, type AudioLoopClip } from './audio/clip-loop'
import { loopFieldTexts } from './loop-region'
import { barPositionOf, barTicks, beatTicks, meterOf, parseBarBeat, positionText, type Meterish } from '../views/transport/time'

/** What the page knows that can fill the fields in. */
export interface PaletteContext {
  selectedTrack: string | null
  /** The clip open in the piano roll. */
  clip: string | null
  /** The audio clip last picked in the grid, the timeline or the Clips panel (#1008). */
  audioClip: AudioLoopClip | null
  /** The scenes, the markers and the automation lanes of the selected track the user can choose from. */
  scenes: readonly { id: string; name: string }[]
  markers: readonly { id: string; name: string }[]
  lanes: readonly { id: string; name: string }[]
  /** The placements selected in the arrangement. */
  placements: readonly { id: string; clip: string }[]
  /** Those placements as `arrangement.paste` takes them (#1157): each as it is now with its track and row, and their clips' content. */
  copy?: { placements: readonly CopiedPlacement[]; clips: readonly CopiedClip[] } | null
  /** The notes selected in the piano roll, of the open clip. */
  notes: readonly Note[]
  /** The devices of the selected track, in chain order, with the name to show. */
  devices: readonly { id: string; name: string; kind?: string }[]
  /** The meter (#990) or one signature: positions count in its bars, lengths in the starting signature's ("Insert time" apart: `buildCommand`). */
  signature: Meterish
  /** Current values: `<command>.<field>` to the text the field starts on. */
  current: Readonly<Record<string, string>>
}

/**
 * The fields that start on the bar that holds the playhead (#978): where "Insert time" opens its gap and where "Delete time" starts,
 * as the text the form shows (the bar, counted with the signature in force there; the first bar before the start).
 */
export function playheadFields(m: Meterish, tick: number): Record<string, string> {
  const bar = String(Math.max(0, barPositionOf(m, Math.round(tick)).bar) + 1)
  return { 'arrangement.insert_time.at': bar, 'arrangement.delete_time.from': bar }
}

/**
 * The two fields of "Loop bars" (#1171) start on the current loop region, else on the bar of the playhead and the default four
 * bars: as the texts the form shows (`transport.set_loop` is asked in bars, never in ticks).
 */
export function loopRegionFields(m: Meterish, region: { start: number; end: number } | null, tick: number): Record<string, string> {
  const texts = loopFieldTexts(region, m, tick)
  return { 'transport.set_loop.from': texts.from, 'transport.set_loop.to': texts.to }
}

/** What a field stands for: what the page fills in, or what the user is asked. */
export type FieldSource = 'ask' | 'track' | 'clip' | 'audioClip' | 'placement' | 'placements' | 'notes' | 'device' | 'none'

/** The unit of a tick field: a position is typed as "Go to" (`33`, `33.2`, `33.2.3`), a length in bars, a step in beats. */
export type TickUnit = 'position' | 'bars' | 'beats'

const POSITIONS = new Set(['at', 'from', 'start', 'tick', 'to', 'until'])
const BARS = new Set(['length', 'by', 'offset'])
const BEATS = new Set(['grid'])

/** The unit of a field of kind tick (`ref` `Tick`), or `null` for any other field and for a tick field no unit is decided for (a test fails on it). */
export function tickUnit(field: CommandField): TickUnit | null {
  if (field.ref !== 'Tick') return null
  if (POSITIONS.has(field.name)) return 'position'
  if (BARS.has(field.name)) return 'bars'
  return BEATS.has(field.name) ? 'beats' : null
}

/** The ref kinds of identifiers the page cannot fill: the command says what to select instead. */
export type Need = 'track' | 'clip' | 'audioClip' | 'placement' | 'placements' | 'notes' | 'device' | 'scene' | 'lane' | 'marker' | 'preset'

const NEEDS: Readonly<Record<string, Need>> = {
  TrackId: 'track',
  ClipId: 'clip',
  PlacementId: 'placement',
  DeviceId: 'device',
  SceneId: 'scene',
  LaneId: 'lane',
  MarkerId: 'marker',
  PresetRef: 'preset',
}

/** The key of the sentence that says what a filled field stands for: one thing and several things are not said alike. */
export function usesKey(source: Exclude<FieldSource, 'none'>, count: number): MessageKey {
  return (count === 1 && (source === 'notes' || source === 'placements') ? `palette.uses.${source}.one` : `palette.uses.${source}`) as MessageKey
}

/** One field as the form shows it. */
export interface ResolvedField {
  field: CommandField
  source: FieldSource
  /** What the field starts on (the text the command is built from, also for a field that is not shown). */
  text: string
  /** The field is asked of the user. */
  shown: boolean
  /** The page needs this from a selection it does not have: the command cannot run. */
  missing?: Need
  /** A choice among the selected track's devices, its lanes, the scenes or the markers. */
  choices?: readonly { value: string; label: string }[]
  /** How many things the filled field stands for (notes, placements), for the sentence that says it. */
  count?: number
  /** The name of what the filled field stands for, when the sentence says it. */
  name?: string
}

/** One field resolved against what the page knows. */
export function resolveField(entry: CatalogEntry, field: CommandField, ctx: PaletteContext): ResolvedField {
  const ref = field.ref ?? ''
  const base = { field, shown: false }
  const need = (n: Need): ResolvedField => (field.required ? { ...base, source: 'none', text: '', missing: n } : { ...base, source: 'none', text: '' })
  if (ref === 'TrackId' || ref === 'Id') {
    // An optional track (the clip's destination) is never guessed from the selection; a device's is.
    if (!field.required && !entry.name.startsWith('device.')) return { ...base, source: 'none', text: '' }
    return ctx.selectedTrack ? { ...base, source: 'track', text: ctx.selectedTrack } : need('track')
  }
  // An audio clip has no editor below: the clip is the one last picked, never the MIDI clip open in the roll.
  if (ref === 'ClipId' && entry.name.startsWith('clip.audio.')) {
    return ctx.audioClip ? { ...base, source: 'audioClip', text: ctx.audioClip.id, name: ctx.audioClip.name } : need('audioClip')
  }
  if (ref === 'ClipId') {
    // Notes edit the clip open in the roll; the other commands the clip of the one placement selected in the timeline, else the open one.
    const placed = ctx.placements.length === 1 ? ctx.placements[0]!.clip : null
    const clip = entry.fields.some((f) => f.name === 'notes') ? (ctx.clip ?? placed) : (placed ?? ctx.clip)
    return clip ? { ...base, source: 'clip', text: clip } : need('clip')
  }
  if (ref === 'PlacementId') {
    const only = ctx.placements.length === 1 ? ctx.placements[0] : undefined
    return only ? { ...base, source: 'placement', text: only.id } : need('placement')
  }
  if (entry.name === 'arrangement.paste' && field.kind === 'json') {
    // A paste takes the copy itself, not identifiers (#1157): the selected placements as they are now, and their clips.
    const copy = ctx.copy
    if (!copy || copy.placements.length === 0) return field.name === 'placements' ? need('placements') : { ...base, source: 'none', text: '' }
    if (field.name === 'placements') return { ...base, source: 'placements', text: JSON.stringify(copy.placements), count: copy.placements.length }
    if (field.name === 'clips') return { ...base, source: 'none', text: JSON.stringify(copy.clips) }
  }
  if (field.name === 'placements' && field.kind === 'json') {
    if (ctx.placements.length === 0) return need('placements')
    return { ...base, source: 'placements', text: JSON.stringify(ctx.placements.map((p) => p.id)), count: ctx.placements.length }
  }
  if (field.name === 'notes' && field.kind === 'json') {
    if (ctx.notes.length === 0) return need('notes')
    return { ...base, source: 'notes', text: JSON.stringify(ctx.notes), count: ctx.notes.length }
  }
  if (ref === 'DeviceId') {
    if (ctx.devices.length === 0) return need('device')
    const first = ctx.devices[0]!
    if (ctx.devices.length === 1) return { ...base, source: 'device', text: first.id }
    return { ...base, source: 'device', text: first.id, shown: true, choices: ctx.devices.map((d) => ({ value: d.id, label: d.name })) }
  }
  // A scene, a marker or a lane is chosen, never guessed: an empty choice is a field the user fills.
  const list = ref === 'SceneId' ? ctx.scenes : ref === 'MarkerId' ? ctx.markers : ref === 'LaneId' ? ctx.lanes : null
  if (list) {
    if (list.length === 0) return need(NEEDS[ref]!)
    return { ...base, source: 'none', text: '', shown: true, choices: list.map((x) => ({ value: x.id, label: x.name })) }
  }
  const unresolvable = NEEDS[ref]
  if (unresolvable) return need(unresolvable)
  // Where the device goes is the selected track's: the master's chain is not asked for here, so no field offers both.
  if (field.name === 'master' && entry.name === 'device.insert') return { ...base, source: 'none', text: '' }
  // Structured input and internal values nobody types: never shown (a required one makes the command hidden, see `palette-hidden.ts`).
  if (field.kind === 'json') return { ...base, source: 'none', text: '' }
  const current = ctx.current[`${entry.name}.${field.name}`]
  // A required switch starts off, and a new track starts on a MIDI track (#1249): the kind is the one thing it cannot do without.
  const initial = current ?? (field.kind === 'boolean' && field.required ? 'false' : entry.name === 'track.create' && field.name === 'kind' ? 'midi' : '')
  return { field, source: 'ask', text: initial, shown: true }
}

/** The definition of an audio clip's loop: its frames are never typed, the form asks for what they stand for (#1008). */
export const LOOP_REF = 'FrameLoop'
/** The definition a bound of that loop has in the form: a position in the clip. */
export const LOOP_BOUND_REF = 'LoopBound'

/** The three questions a loop is: whether the clip loops, and from where to where in the clip, filled from the clip. */
function loopFields(clip: AudioLoopClip | null): ResolvedField[] {
  const texts = clip ? loopTexts(clip) : { start: '', end: '' }
  const ask = (field: CommandField, text: string): ResolvedField => ({ field, source: 'ask', text, shown: true })
  return [
    ask({ name: 'looped', required: true, kind: 'boolean' }, 'true'),
    ask({ name: 'loop_start', required: false, kind: 'string', ref: LOOP_BOUND_REF }, texts.start),
    ask({ name: 'loop_end', required: false, kind: 'string', ref: LOOP_BOUND_REF }, texts.end),
  ]
}

/** The loop region the form asks (#1171): its first and its last bar, in place of the region in ticks the command takes. */
function loopRegionAsk(ctx: PaletteContext): ResolvedField[] {
  const ask = (name: string): ResolvedField => ({
    field: { name, required: true, kind: 'string' },
    source: 'ask',
    text: ctx.current[`transport.set_loop.${name}`] ?? '',
    shown: true,
  })
  return [ask('from'), ask('to')]
}

/** Every field of a command resolved, and the first thing a missing selection asks for (null: the command can run). */
export function resolveFields(entry: CatalogEntry, ctx: PaletteContext): { fields: ResolvedField[]; missing: Need | null } {
  if (entry.name === 'transport.set_loop') return { fields: loopRegionAsk(ctx), missing: null }
  const fields = entry.fields.flatMap((f) => (f.ref === LOOP_REF ? loopFields(ctx.audioClip) : [resolveField(entry, f, ctx)]))
  return { fields, missing: fields.find((f) => f.missing)?.missing ?? null }
}

/**
 * The ticks a text means for a field of a unit, or `null` when it means nothing. A position is "Go to"'s (`33`, `33.2`,
 * `33.2.3`); a length is a number of bars (`2`, `0.5`; a comma works too; a distance may be negative); a step is a number of beats.
 */
export function parseTickText(unit: TickUnit, text: string, m: Meterish, signed: boolean): number | null {
  const sig = meterOf(m)[0]!.signature
  const t = text.trim()
  if (unit === 'position') return parseBarBeat(t, m)
  const found = /^([+-]?)(\d+(?:[.,]\d+)?)$/.exec(t)
  if (!found || (found[1] !== '' && !signed)) return null
  const amount = Number(found[2]!.replace(',', '.'))
  const ticks = Math.round(amount * (unit === 'bars' ? barTicks(sig) : beatTicks(sig)))
  if (!Number.isFinite(ticks) || (unit === 'bars' && ticks === 0 && amount !== 0)) return null
  return found[1] === '-' ? -ticks : ticks
}

export { positionText }
