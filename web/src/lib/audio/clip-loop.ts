/**
 * The loop of an audio clip as a person sets it (#1008): its bounds are typed in bars and beats of the clip and sent in frames
 * (`clip.audio.set_loop`), and a loop that cannot be removed (#996) is explained. Pure: no DOM, no store. The command is the
 * judge of what it accepts; `loopRefusal` only finds the words of a refusal.
 */
import type { Clip, Command, FrameLoop, Placement, Project } from '../generated/protocol'
import type { MessageKey } from '../i18n'
import { trackRef } from '../sidechain'
import { barNumberOf, barsUntil, parseBarBeat, positionText, PPQ, signatureAt, type Signature } from '../../views/transport/time'
import { framesPerTick, framesToTicks } from './time'

/** An audio clip, with what its loop needs to be read and typed. */
export interface AudioLoopClip {
  id: string
  name: string
  track: string
  /** Its length, in frames of its file. */
  frames: number
  rate: number
  looping: FrameLoop | null
  bpm: number
  /** The signature it counts in: the one in force where it is first placed, else the starting one (the piano roll's rule, #990). */
  signature: Signature
}

type Source = Pick<Project, 'tracks' | 'tempo' | 'meter'>

/** The audio clip of an id; `null` for a MIDI clip, or one the project does not have. */
export function audioClipOf(project: Source | undefined, id: string | null): AudioLoopClip | null {
  if (!project || id === null) return null
  for (const [track, t] of Object.entries(project.tracks)) {
    const clip = t?.clips[id] as Clip | undefined
    if (!t || !clip) continue
    if (!('audio' in clip.content)) return null
    const a = clip.content.audio
    const starts = Object.values(t.placements as Record<string, Placement | undefined>).flatMap((p) => (p?.clip === id ? [p.start] : []))
    return {
      id,
      name: clip.name,
      track,
      frames: a.frames,
      rate: a.media.sample_rate,
      looping: a.looping ?? null,
      bpm: project.tempo[0]?.bpm ?? 120,
      signature: signatureAt(project.meter, starts.length > 0 ? Math.min(...starts) : 0),
    }
  }
  return null
}

const SIXTEENTH = PPQ / 4

/** The frame a tick of the clip falls on. */
const frameOf = (clip: AudioLoopClip, tick: number): number => Math.round(tick * framesPerTick(clip.rate, clip.bpm))

/**
 * A bound as it is typed (`2.1`, `2.1.3`). One that is off the sixteenths is rounded down to the one before, so it never
 * reads past the clip's end.
 */
export function boundText(clip: AudioLoopClip, frame: number): string {
  // The sixteenth it was typed on (a typed frame is rounded), else the one before.
  const step = frame / framesPerTick(clip.rate, clip.bpm) / SIXTEENTH
  const near = Math.round(step)
  const tick = (frameOf(clip, near * SIXTEENTH) === frame ? near : Math.floor(step)) * SIXTEENTH
  return positionText(tick, clip.signature)
}

/** The two bounds, as texts; where `null` is allowed, it is a bound nobody typed in. */
export interface LoopTexts<T = string> {
  start: T
  end: T
}

/** The loop a clip is shown with: its own, else the whole clip. */
const loopOf = (clip: AudioLoopClip): FrameLoop => clip.looping ?? { start: 0, end: clip.frames }

/** The texts of the loop a clip is shown with. */
export function loopTexts(clip: AudioLoopClip): LoopTexts {
  const { start, end } = loopOf(clip)
  return { start: boundText(clip, start), end: boundText(clip, end) }
}

/** Why texts are no loop: the field it is about, and the words. */
export interface LoopProblem {
  field: 'start' | 'end'
  key: MessageKey
  vars: Record<string, string | number>
}

/**
 * The loop two texts stand for. A bound nobody typed in keeps its exact frames (a loop set off the grid is not moved by
 * typing the other bound); an emptied start is the clip's start, an emptied end the clip's end.
 */
export function loopOfTexts(clip: AudioLoopClip, texts: LoopTexts<string | null>): { looping: FrameLoop } | LoopProblem {
  const now = loopOf(clip)
  const read = (field: 'start' | 'end'): number | LoopProblem => {
    const text = texts[field]
    if (text === null) return now[field]
    if (text.trim() === '') return field === 'start' ? 0 : clip.frames
    const tick = parseBarBeat(text, clip.signature)
    if (tick === null) return { field, key: 'audio.loopUnread', vars: {} }
    const frame = frameOf(clip, tick)
    if (frame <= clip.frames) return frame
    // The clip's end rounds to that tick: it is the clip's end.
    if (framesToTicks(clip.frames, clip.rate, clip.bpm) === tick) return clip.frames
    return { field, key: 'audio.loopPast', vars: { end: boundText(clip, clip.frames) } }
  }
  const start = read('start')
  if (typeof start !== 'number') return start
  const end = read('end')
  if (typeof end !== 'number') return end
  if (start >= end) return { field: 'end', key: 'audio.loopEmpty', vars: {} }
  return { looping: { start, end } }
}

/**
 * The earliest placement that plays past the end of the clip, round its loop: the one that keeps the loop from being removed.
 * One that ends on the clip's own tick does not: the command cuts it there (#1021, the rule of `clip::cut_at_clip_end`).
 */
export function loopBlocker(project: Source, id: string): { start: number; end: number } | null {
  const clip = audioClipOf(project, id)
  if (!clip) return null
  let found: { start: number; end: number } | null = null
  for (const p of Object.values((project.tracks[clip.track]?.placements ?? {}) as Record<string, Placement | undefined>)) {
    if (!p || p.clip !== id || !('frames' in p.span)) continue
    const { length, offset } = p.span.frames
    if (offset + length <= clip.frames || (found && found.start <= p.start)) continue
    const ticks = framesToTicks(length, clip.rate, clip.bpm)
    if (offset < clip.frames && ticks === framesToTicks(clip.frames - offset, clip.rate, clip.bpm)) continue
    found = { start: p.start, end: p.start + ticks }
  }
  return found
}

/** The words of a refused removal of a loop: the track and the bars of the placement to shorten first; `null` for anything else. */
export function loopRefusal(project: Source | undefined, command: Command): { key: MessageKey; vars: Record<string, string | number> } | null {
  if (!project || command.type !== 'clip.audio.set_loop' || command.looping) return null
  const clip = audioClipOf(project, command.clip)
  const blocker = clip?.looping ? loopBlocker(project, clip.id) : null
  if (!clip || !blocker) return null
  const from = barNumberOf(project.meter, blocker.start)
  const bars = { from, to: Math.max(from, barsUntil(project.meter, blocker.end)) }
  const track = trackRef(project, clip.track)
  if (!track) return null
  return 'name' in track ? { key: 'audio.loopKept', vars: { track: track.name, ...bars } } : { key: 'audio.loopKeptUnnamed', vars: { n: track.n, ...bars } }
}
