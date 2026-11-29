/**
 * The time-signature changes as the page edits them (#990): which signature an edit at a place of the song changes (the
 * starting one, or the change in force there), and the check the core makes, made first so that a refusal is said in the
 * user's language with the bar it is about (the core refuses with a message in English only).
 */
import type { Command, CommandError } from './generated/protocol'
import type { Refusal } from './stores/refusal'
import { setTimeSignature } from './transport-commands'
import { MAX_TICK } from '../views/arrangement/arrangement'
import { barNumberOf, barStartOf, barPositionOf, isBarStart, meterOf, sectionsOf, type Meter, type MeterPoint, type Signature } from '../views/transport/time'

export const setSignatureChange = (tick: number, numerator: number, denominator: number): Command => ({
  type: 'arrangement.time_signature_change.set',
  tick,
  numerator,
  denominator,
})
export const moveSignatureChange = (fromTick: number, toTick: number): Command => ({
  type: 'arrangement.time_signature_change.move',
  from_tick: fromTick,
  to_tick: toTick,
})
export const removeSignatureChange = (tick: number): Command => ({ type: 'arrangement.time_signature_change.remove', tick })

/** What an edit does: its command, and the bar of a later change it would leave inside a bar (the core would refuse it). */
export type Edit = { command: Command; blockedBar: number | null } | null

const same = (a: Signature, b: Signature) => a.numerator === b.numerator && a.denominator === b.denominator

/**
 * The bar (from 1, as `before` counts it) of the first change after the start that starts a bar in `before` and would not in
 * `after`; `null` when none. A change off a bar line already (a merged file) does not count: the core lets it be. `origins` are
 * the ticks the points of `after` stand at in `before`, for an edit that moves them all (a time edit, #962); the same ones without.
 */
export function blockedBar(before: Meter, after: Meter, origins?: readonly number[]): number | null {
  for (let i = 1; i < after.length; i++) {
    const change = after[i]!
    if (isBarStart(after.slice(0, i), change.tick)) continue
    const origin = origins?.[i] ?? change.tick
    const j = before.findIndex((p, k) => k > 0 && p.tick === origin)
    const wasOff = j > 0 && !isBarStart(before.slice(0, j), origin)
    if (!wasOff) return barNumberOf(before, origin)
  }
  return null
}

const checked = (before: Meter, after: Meter, command: Command): Edit => ({ command, blockedBar: blockedBar(before, after) })

const sorted = (points: MeterPoint[]): Meter => [...points].sort((a, b) => a.tick - b.tick)

/** The meter a command of the time signature would leave, or `null` for any other command. */
export function meterAfter(meter: Meter, command: Command): Meter | null {
  const m = meterOf(meter)
  switch (command.type) {
    case 'transport.set_time_signature':
      return [{ tick: 0, signature: { numerator: command.numerator, denominator: command.denominator } }, ...m.slice(1)]
    case 'arrangement.time_signature_change.set':
      return sorted([
        ...m.filter((p, i) => i === 0 || p.tick !== command.tick),
        { tick: command.tick, signature: { numerator: command.numerator, denominator: command.denominator } },
      ])
    case 'arrangement.time_signature_change.move': {
      const change = m.find((p, i) => i > 0 && p.tick === command.from_tick)
      if (!change) return null
      return sorted([...m.filter((p) => p !== change), { tick: command.to_tick, signature: change.signature }])
    }
    case 'arrangement.time_signature_change.remove':
      return m.filter((p, i) => i === 0 || p.tick !== command.tick)
    default:
      return null
  }
}

/**
 * The meter inserting or deleting time leaves (#962, the rule of the core: a change from the insertion point on moves; what follows
 * a deletion keeps its signature, so the last change of the range, or the one at its end, goes to its start, unless it restates the
 * signature in force there, and becomes the starting one at tick 0), with the tick each point stood at; `null` for another command,
 * or a time edit the core refuses before it looks at the bars.
 */
export function meterAfterTime(meter: Meter, command: Command): { after: Meter; origins: number[] } | null {
  const m = meterOf(meter)
  const after = [m[0]!]
  const origins = [0]
  const put = (origin: number, tick: number, signature: Signature) => {
    after.push({ tick, signature })
    origins.push(origin)
  }
  if (command.type === 'arrangement.insert_time') {
    const { at, length } = command
    if (at < 0 || length < 1 || at + length > MAX_TICK) return null
    for (const p of m.slice(1)) {
      const tick = p.tick >= at ? p.tick + length : p.tick
      if (tick > MAX_TICK) return null
      put(p.tick, tick, p.signature)
    }
  } else if (command.type === 'arrangement.delete_time') {
    const { from, to } = command
    if (from < 0 || to <= from || to > MAX_TICK) return null
    const changes = m.slice(1)
    for (const p of changes) if (p.tick < from) put(p.tick, p.tick, p.signature)
    const cut = changes.findLast((p) => p.tick >= from && p.tick <= to)
    if (cut && from === 0) after[0] = { tick: 0, signature: cut.signature }
    else if (cut && !same(cut.signature, after[after.length - 1]!.signature)) put(cut.tick, from, cut.signature)
    for (const p of changes) if (p.tick > to) put(p.tick, p.tick - (to - from), p.signature)
  } else return null
  return { after, origins }
}

/**
 * What the page says when the core refused an edit of the time signature that would leave a later change inside a bar
 * (from the transport, the arrangement, the palette or an agent): the bar of that change, in the user's language. `null` for any other refusal.
 */
export function signatureRefusal(command: Command, error: CommandError, meter: Meter | undefined): Omit<Refusal, 'count'> | null {
  if (error.code !== 'invalid' || !meter) return null
  const moved = meterAfterTime(meter, command)
  const after = moved?.after ?? meterAfter(meter, command)
  const bar = after && blockedBar(meterOf(meter), after, moved?.origins)
  return bar === null || bar === undefined ? null : { key: 'signature.saidBlocked', vars: { bar } }
}

/** Where the signature in force at `tick` comes from: the change in force there (its tick), or the start (`null`). */
export function signatureOwner(meter: Meter, tick: number): { tick: number | null; signature: Signature } {
  const m = meterOf(meter)
  let owner: MeterPoint = m[0]!
  for (const p of m.slice(1)) if (p.tick <= tick) owner = p
  return { tick: owner === m[0] ? null : owner.tick, signature: owner.signature }
}

/** Sets the signature in force at `tick` (the starting one, or the change in force there) to `sig`. */
export function editSignatureAt(meter: Meter, tick: number, sig: Signature): Edit {
  const m = meterOf(meter)
  const owner = signatureOwner(m, tick)
  if (same(owner.signature, sig)) return null
  const after = m.map((p) => (p.tick === (owner.tick ?? 0) ? { tick: p.tick, signature: sig } : p))
  const command = owner.tick === null ? setTimeSignature(sig.numerator, sig.denominator) : setSignatureChange(owner.tick, sig.numerator, sig.denominator)
  return checked(m, after, command)
}

/** Why a change cannot be added at the bar that holds `tick`, or the command (in the signature in force there). */
export function addChangeAt(meter: Meter, tick: number, sig?: Signature): { command: Command; bar: number } | { reason: 'first' | 'there' } {
  const m = meterOf(meter)
  const at = barStartOf(m, barPositionOf(m, Math.max(0, tick)).bar)
  if (at <= 0) return { reason: 'first' }
  if (m.some((p, i) => i > 0 && p.tick === at)) return { reason: 'there' }
  const signature = sig ?? signatureOwner(m, at).signature
  return { command: setSignatureChange(at, signature.numerator, signature.denominator), bar: barNumberOf(m, at) }
}

/** Moves the change at `from` to the bar start `to` (of the meter without it). */
export function moveChange(meter: Meter, from: number, to: number): Edit | { reason: 'cannot' } {
  const m = meterOf(meter)
  const change = m.find((p, i) => i > 0 && p.tick === from)
  if (!change || from === to) return null
  const rest = m.filter((p) => p !== change)
  if (to <= 0 || rest.some((p) => p.tick === to) || !isBarStart(rest, to)) return { reason: 'cannot' }
  const after = [...rest, { tick: to, signature: change.signature }].sort((a, b) => a.tick - b.tick)
  return checked(m, after, moveSignatureChange(from, to))
}

/** Removes the change at `tick`. */
export function removeChange(meter: Meter, tick: number): Edit {
  const m = meterOf(meter)
  if (!m.some((p, i) => i > 0 && p.tick === tick)) return null
  return checked(
    m,
    m.filter((p, i) => i === 0 || p.tick !== tick),
    removeSignatureChange(tick),
  )
}

/** The bar start one bar before or after the change at `tick`, as the meter without it counts (Alt+arrows on the ruler). */
export function nextBarOf(meter: Meter, tick: number, direction: 1 | -1): number {
  const rest = meterOf(meter).filter((p, i) => i === 0 || p.tick !== tick)
  const bar = barPositionOf(rest, tick)
  return barStartOf(rest, bar.bar + (bar.beat === 0 && bar.ticks === 0 ? direction : direction === 1 ? 1 : 0))
}

/** Every change after the start, with its 1-based bar and its signature. */
export function changesOf(meter: Meter): { tick: number; bar: number; signature: Signature }[] {
  return sectionsOf(meter)
    .slice(1)
    .map((s) => ({ tick: s.start, bar: s.firstBar + 1, signature: s.signature }))
}
