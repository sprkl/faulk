/**
 * Musical time for the page: pure functions, one tempo, a starting time signature and the time-signature changes after it
 * (#990, the `meter` list of the project, the same rules as `engine::time::Meter`).
 */

/** Ticks per quarter note (`project::PPQ`). */
export const PPQ = 960
export const MIN_TEMPO = 20
export const MAX_TEMPO = 999
export const MIN_NUMERATOR = 1
export const MAX_NUMERATOR = 32
export const DENOMINATORS = [1, 2, 4, 8, 16, 32] as const
/** The launch quantization's choices, in the order the transport lists them (the select and the top bar's overflow menu). */
export const QUANTIZE_ORDER = ['none', 'sixteenth', 'beat', 'bar', 'bars_2', 'bars_4', 'bars_8'] as const

/** The loop a first press of the loop button sets when the project has none, in bars. */
export const DEFAULT_LOOP_BARS = 4

export interface Signature {
  numerator: number
  denominator: number
}

/** Ticks in one beat: the denominator's note value (3/8 has an eighth-note beat of 480). */
export const beatTicks = (sig: Signature): number => (PPQ * 4) / sig.denominator
/** Ticks in one bar. */
export const barTicks = (sig: Signature): number => beatTicks(sig) * sig.numerator

const pad = (n: number, width: number): string => String(n).padStart(width, '0')

/** One point of the meter: a signature from a tick on (the project's `meter` list). */
export interface MeterPoint {
  tick: number
  signature: Signature
}

/** The meter (#990): the starting signature at tick 0, then the changes, sorted by tick. */
export type Meter = readonly MeterPoint[]

/** A meter, or one signature for the whole song (a clip, which has no place in the song, counts in one). */
export type Meterish = Signature | Meter

export const COMMON: Signature = { numerator: 4, denominator: 4 }

/** The meter of a signature or a list (an empty list is 4/4). */
export function meterOf(m: Meterish): Meter {
  if (!Array.isArray(m)) return [{ tick: 0, signature: m as Signature }]
  return (m as Meter).length > 0 ? (m as Meter) : [{ tick: 0, signature: COMMON }]
}

/** One section of a meter: a signature from `start` to `end` (`null`: the last, running on), its first bar from 0. */
export interface Section {
  start: number
  signature: Signature
  end: number | null
  firstBar: number
}

const SECTIONS = new WeakMap<object, Section[]>()

/**
 * The sections of a meter, in tick order. A change always starts a bar: the bar before one off a bar line (a merged file)
 * is short and still counts. Kept per list, so a view that asks many times walks it once.
 */
export function sectionsOf(m: Meterish): Section[] {
  const meter = meterOf(m)
  const cached = SECTIONS.get(meter)
  if (cached) return cached
  const out: Section[] = []
  meter.forEach((point, i) => {
    const before = out[out.length - 1]
    const firstBar = before ? before.firstBar + Math.ceil((point.tick - before.start) / barTicks(before.signature)) : 0
    out.push({ start: i === 0 ? 0 : point.tick, signature: point.signature, end: meter[i + 1]?.tick ?? null, firstBar })
  })
  SECTIONS.set(meter, out)
  return out
}

/** The section in force at `tick` (the first one also runs before tick 0). */
export function sectionAt(m: Meterish, tick: number): Section {
  const all = sectionsOf(m)
  let found = all[0]!
  for (const s of all) {
    if (s.start <= tick) found = s
    else break
  }
  return found
}

/** The signature in force at `tick`. */
export const signatureAt = (m: Meterish, tick: number): Signature => sectionAt(m, tick).signature

/** The signature in force just before `tick` (#962): the one of time inserted there, a change exactly at `tick` moving after it. */
export const signatureBefore = (m: Meterish, tick: number): Signature => signatureAt(m, tick - 1)

/** Whether the meter holds a change after its starting signature. */
export const hasChanges = (m: Meterish): boolean => sectionsOf(m).length > 1

/** The bar (from 0, negative before tick 0), beat (from 0) and ticks into the beat of `tick`. */
export function barPositionOf(m: Meterish, tick: number): { bar: number; beat: number; ticks: number } {
  const s = sectionAt(m, tick)
  const bar = barTicks(s.signature)
  const beat = beatTicks(s.signature)
  const from = tick - s.start
  const inBar = ((from % bar) + bar) % bar
  return { bar: s.firstBar + Math.floor(from / bar), beat: Math.floor(inBar / beat), ticks: inBar % beat }
}

/** The tick where the bar `bar` (from 0) starts. */
export function barStartOf(m: Meterish, bar: number): number {
  const all = sectionsOf(m)
  let s = all[0]!
  for (const next of all) {
    if (next.firstBar <= bar) s = next
    else break
  }
  return s.start + (bar - s.firstBar) * barTicks(s.signature)
}

/** The start of the bar that holds `tick`. */
export function barFloorOf(m: Meterish, tick: number): number {
  const s = sectionAt(m, tick)
  const bar = barTicks(s.signature)
  return tick - ((((tick - s.start) % bar) + bar) % bar)
}

/** The first bar start at or after `tick`. */
export function barCeilOf(m: Meterish, tick: number): number {
  const floor = barFloorOf(m, tick)
  if (floor === tick) return tick
  const s = sectionAt(m, tick)
  const next = floor + barTicks(s.signature)
  return s.end === null ? next : Math.min(next, s.end)
}

/** Whether `tick` starts a bar. */
export const isBarStart = (m: Meterish, tick: number): boolean => barFloorOf(m, tick) === tick

/** How many bars there are from tick 0 to the first bar start at or after `tick` (a song that ends there). */
export const barsUntil = (m: Meterish, tick: number): number => barPositionOf(m, barCeilOf(m, Math.max(0, tick))).bar

/** The 1-based bar number of `tick`. */
export const barNumberOf = (m: Meterish, tick: number): number => barPositionOf(m, tick).bar + 1

/**
 * Bars.beats.ticks as text, bars and beats from 1, ticks from 0 and padded to three digits, counted by the signatures in
 * force. A position before the start (a count-in) falls in bar 0 and below, as sequencers read it.
 */
export function formatPosition(tick: number, m: Meterish): string {
  const p = barPositionOf(m, Math.round(tick))
  return `${p.bar + 1}.${p.beat + 1}.${pad(p.ticks, 3)}`
}

/** A tick position as "Go to" would take it back: bar.beat (the sixteenth only when it is not on the beat). */
export function positionText(tick: number, m: Meterish): string {
  const whole = Math.max(0, Math.round(tick))
  const { bar, beat, ticks } = barPositionOf(m, whole)
  const sixteenth = Math.floor(ticks / (PPQ / 4))
  return sixteenth === 0 ? `${bar + 1}.${beat + 1}` : `${bar + 1}.${beat + 1}.${sixteenth + 1}`
}

/** The time of a position in seconds at a constant tempo. */
export const secondsOf = (tick: number, bpm: number): number => (tick / PPQ) * (60 / bpm)

/** Minutes:seconds.milliseconds, with a true minus sign before the start. */
export function formatTime(seconds: number): string {
  const ms = Math.round(Math.abs(seconds) * 1000)
  const sign = seconds < 0 && ms > 0 ? '−' : ''
  const minutes = Math.floor(ms / 60000)
  return `${sign}${pad(minutes, 2)}:${pad(Math.floor(ms / 1000) % 60, 2)}.${pad(ms % 1000, 3)}`
}

/** A tempo as text: at most two decimals, none when whole. */
export const formatTempo = (bpm: number): string => String(Math.round(bpm * 100) / 100)

/**
 * The tempo a field's text means, or `null` when the command would refuse it: not a number, or
 * outside 20 to 999 BPM. A comma is accepted as the decimal mark.
 */
export function parseTempo(text: string): number | null {
  const clean = text.trim().replace(',', '.')
  if (!/^(\d+\.?\d*|\.\d+)$/.test(clean)) return null
  const bpm = Number(clean)
  return Number.isFinite(bpm) && bpm >= MIN_TEMPO && bpm <= MAX_TEMPO ? bpm : null
}

/**
 * The tempo after an arrow key or a wheel notch: the next whole BPM up or down, or with `fine` the next 0.1 BPM, kept inside
 * 20 to 999. The fine step counts in tenths, so 120.3 goes to 120.4 and not to 120.40000000000001.
 */
export function stepTempo(bpm: number, direction: 1 | -1, fine = false): number {
  // The fine step goes to the next tenth strictly beyond `bpm` (the epsilon keeps 120.3, which is 1203.0000000000002 tenths, on its tenth).
  const tenths = bpm * 10
  const next = fine
    ? (direction === 1 ? Math.floor(tenths + 1e-6) + 1 : Math.ceil(tenths - 1e-6) - 1) / 10
    : direction === 1
      ? Math.floor(bpm) + 1
      : Math.ceil(bpm) - 1
  return Math.min(MAX_TEMPO, Math.max(MIN_TEMPO, next))
}

/** The numerator a field's text means, or `null` when out of 1 to 32 or not a whole number. */
export function parseNumerator(text: string): number | null {
  const clean = text.trim()
  if (!/^\d+$/.test(clean)) return null
  const n = Number(clean)
  return n >= MIN_NUMERATOR && n <= MAX_NUMERATOR ? n : null
}

/** The latest bar "Go to" accepts (far inside the command's 2^40 ticks). */
export const MAX_GOTO_BAR = 99_999

/**
 * The tick a "Go to" field's text means, or `null` when it is no position: a bar ("12"), a bar and a beat ("12.3", a dot,
 * a comma or a colon between them), or a bar, a beat and a sixteenth note of that beat ("24.4.3"), all counted from 1, the beat
 * within the bar's beats (the signature in force in that bar) and the sixteenth within the beat. Bars past `MAX_GOTO_BAR` are
 * refused.
 */
export function parseBarBeat(text: string, m: Meterish): number | null {
  const found = /^(\d{1,6})(?:[.,:](\d{1,3})(?:[.,:](\d{1,3}))?)?$/.exec(text.trim())
  if (!found) return null
  const bar = Number(found[1])
  const beat = found[2] === undefined ? 1 : Number(found[2])
  const sixteenth = found[3] === undefined ? 1 : Number(found[3])
  const sixteenthTicks = PPQ / 4
  if (bar < 1 || bar > MAX_GOTO_BAR) return null
  // The beats of that bar are those of the signature in force there (#990).
  const start = barStartOf(m, bar - 1)
  const sig = signatureAt(m, start)
  if (beat < 1 || beat > sig.numerator) return null
  // The sixteenth must start inside the beat (a 32nd-note beat holds only the first).
  if (sixteenth < 1 || (sixteenth - 1) * sixteenthTicks >= beatTicks(sig)) return null
  return start + (beat - 1) * beatTicks(sig) + (sixteenth - 1) * sixteenthTicks
}

/**
 * Why a "Go to" text names a beat its bar does not have (#1084): a bar and a beat where the beat is past the beats of that bar's
 * signature (bar 64 in 2/4 has 2). `null` for anything else, which `parseBarBeat` reads or the general message covers.
 */
export function gotoShortBar(text: string, m: Meterish): { bar: number; beats: number } | null {
  const found = /^(\d{1,6})[.,:](\d{1,3})(?:[.,:](\d{1,3}))?$/.exec(text.trim())
  if (!found) return null
  const bar = Number(found[1])
  if (bar < 1 || bar > MAX_GOTO_BAR) return null
  const beats = signatureAt(m, barStartOf(m, bar - 1)).numerator
  return Number(found[2]) > beats ? { bar, beats } : null
}

/** The signature a field's text means, "6/8" (a slash, a space or a dot between), or `null` when it is none: numerator 1 to 32, denominator a power of two to 32. */
export function parseSignature(text: string): Signature | null {
  const found = /^(\d{1,3})\s*[/\s.]\s*(\d{1,3})$/.exec(text.trim())
  if (!found) return null
  const numerator = parseNumerator(found[1]!)
  const denominator = Number(found[2])
  if (numerator === null || !(DENOMINATORS as readonly number[]).includes(denominator)) return null
  return { numerator, denominator }
}

/**
 * The tick an "end at" field's text means (#1105: "Lengthen to"): `N` is the end of bar N and `N.B` the end of beat B of bar N
 * (B from 1 to that bar's beats; a dot, a comma or a colon between them, as "Go to" reads its text). One rule of end for what
 * is typed and what is read ("bars 45 to 48", "bar 45 beat 1 to 48 beat 3"), the one of the piano roll's "Repeat until": the
 * clip plays through the bar or the beat named, so `48.3` leaves beat 4 empty. Null for anything else.
 */
export function parseEndAt(text: string, m: Meterish): number | null {
  const found = /^(\d{1,6})(?:[.,:](\d{1,3}))?$/.exec(text.trim())
  if (!found) return null
  const bar = Number(found[1])
  if (bar < 1 || bar > MAX_GOTO_BAR) return null
  if (found[2] === undefined) return barStartOf(m, bar)
  const start = barStartOf(m, bar - 1)
  const sig = signatureAt(m, start)
  const beat = Number(found[2])
  if (beat < 1 || beat > sig.numerator) return null
  const tick = start + beat * beatTicks(sig)
  // A bar cut short by a change of signature has fewer beats than its section's: the end must stay inside that bar.
  return barNumberOf(m, tick - 1) === bar ? tick : null
}

/** The bar and the beat (both from 1) that a placement ending at `end` plays last: the one that holds the tick before `end`. */
export function lastPlayedBeat(m: Meterish, end: number): { bar: number; beat: number } {
  const p = barPositionOf(m, Math.max(0, end - 1))
  return { bar: p.bar + 1, beat: p.beat + 1 }
}
