// The export's render (issue #297) through the shipped engine module and the project core, both
// built by `pnpm test`, under Node: a song made by commands is exported as the Worker does it,
// and the file is read back.
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { SINGLE_SYNTH, type Command } from '../generated/protocol'
import { coreModule, ProjectCore, type ExportRequest } from '../project/core'
import type { Dir } from '../audio/stream/executor'
import { renderExport, type FromExport, type ToExport } from './export-render'

const engine = new Uint8Array(readFileSync(new URL('../engine/wasm/engine.wasm', import.meta.url))).buffer
let module: WebAssembly.Module

beforeAll(async () => {
  module = await coreModule(readFileSync(new URL('../project/wasm/project.wasm', import.meta.url)))
})

const seed = { timeMs: 1_760_000_000_000, random: [1, 2, 3] as [number, number, number] }

/** A core with a two-bar clip of four notes on the synth. */
function song(): ProjectCore {
  const core = ProjectCore.create(module, 'single_synth', 1, seed)
  const run = (command: Command) => {
    const { report } = core.run(command)
    if (report.status !== 'applied') throw new Error(JSON.stringify(report))
    return report.output
  }
  const created = run({ type: 'clip.create', track: SINGLE_SYNTH.track, at: { at: 'arrangement', start: 0 }, length: 7680 })
  if (created.type !== 'clip.create') throw new Error('a clip')
  const note = (start: number, pitch: number) => ({ start, pitch, length: 900, velocity: 100, cents: 0, chance: 100, repeat: 1 })
  run({ type: 'clip.notes.add', clip: created.clip, notes: [note(0, 57), note(1920, 60), note(3840, 64), note(5760, 69)] })
  return core
}

/** Runs the render as the Worker does and returns what it posted. */
async function render(core: ProjectCore, request: ExportRequest, room?: () => Promise<void>, folder: Dir | null = null) {
  const job = core.exportJob(request)
  if (job.status !== 'ready') throw new Error(`not ready: ${JSON.stringify(job)}`)
  const messages: FromExport[] = []
  const start: ToExport = {
    type: 'start',
    module: engine.slice(0),
    sampleRate: job.plan.settings.sample_rate,
    bits: { pcm16: 16, pcm24: 24, float32: 32 }[job.plan.settings.bit_depth],
    bodyFrames: job.plan.body_frames,
    leadInFrames: job.plan.lead_in_frames,
    setup: job.setup.slice().buffer,
    start: job.start.slice().buffer,
    stop: job.stop.slice().buffer,
    folder: folder as unknown as FileSystemDirectoryHandle | null,
  }
  await renderExport(start, (message) => messages.push(message), room)
  return { job, messages }
}

function wav(messages: FromExport[]) {
  const done = messages.find((m) => m.type === 'done')
  if (done?.type !== 'done') throw new Error(`no done: ${JSON.stringify(messages.at(-1))}`)
  const chunks = messages.filter((m) => m.type === 'chunk').map((m) => new Uint8Array(m.bytes))
  const header = new Uint8Array(done.header)
  const file = new Uint8Array(header.length + chunks.reduce((n, c) => n + c.length, 0))
  file.set(header)
  let at = header.length
  for (const chunk of chunks) {
    file.set(chunk, at)
    at += chunk.length
  }
  return { file, done, view: new DataView(file.buffer) }
}

describe('the export render', () => {
  it('writes a WAV file of the song: its header, its length, its level', async () => {
    const { job, messages } = await render(song(), {})
    const { file, done, view } = wav(messages)
    expect(String.fromCharCode(...file.subarray(0, 4))).toBe('RIFF')
    expect(String.fromCharCode(...file.subarray(8, 16))).toBe('WAVEfmt ')
    expect(view.getUint32(4, true)).toBe(file.length - 8)
    expect(view.getUint16(20, true)).toBe(1)
    expect(view.getUint16(22, true)).toBe(2)
    expect(view.getUint32(24, true)).toBe(48_000)
    expect(view.getUint16(34, true)).toBe(24)
    expect(String.fromCharCode(...file.subarray(36, 40))).toBe('data')
    expect(view.getUint32(40, true)).toBe(file.length - 44)
    // Two bars at 120 BPM: four seconds, and the synth's release after the last note.
    expect(job.plan.body_frames).toBe(4 * 48_000)
    const frames = (file.length - 44) / 6
    expect(frames).toBe(done.written)
    expect(frames).toBeGreaterThanOrEqual(4 * 48_000)
    expect(frames).toBeLessThan(6 * 48_000)
    // Not silent: the first note sounds at the start and the last one in the last half second.
    const sample = (frame: number) => {
      const at = 44 + frame * 6
      return Math.abs((view.getInt32(at - 1, true) >> 8) / 8_388_608)
    }
    const peak = (from: number, to: number) => Math.max(...Array.from({ length: to - from }, (_, i) => sample(from + i)))
    expect(peak(0, 4800)).toBeGreaterThan(0.01)
    expect(peak(3.5 * 48_000, 4 * 48_000 - 1)).toBeGreaterThan(0.01)
    expect(done.peak).toBeGreaterThan(0.01)
    expect(done.peak).toBeLessThanOrEqual(1)
    expect(done.clipped).toBe(0)
    // A mix under the ceiling never engages the output limiter, so the gain reduction is 0 (#402).
    expect(done.reduction).toBe(0)
    // The shipped module's count of frames the output protection silenced for a non-finite sample: a number, 0 on a clean song.
    expect(done.silenced).toBe(0)
  })

  it('reports its progress up to the end of the song, then the tail', async () => {
    const { messages } = await render(song(), { bit_depth: 'pcm16' })
    const chunks = messages.filter((m) => m.type === 'chunk')
    const rendered = chunks.map((m) => m.rendered)
    expect(rendered).toEqual([...rendered].sort((a, b) => a - b))
    expect(chunks[0].tail).toBe(false)
    expect(chunks.at(-1)!.tail).toBe(true)
    expect(chunks.every((m) => m.body === 4 * 48_000)).toBe(true)
    expect(messages.at(-1)!.type).toBe('done')
  })

  it('honours the format and the sample rate', async () => {
    const float = wav((await render(song(), { bit_depth: 'float32', sample_rate: 44_100 })).messages)
    expect(float.view.getUint16(20, true)).toBe(3)
    expect(float.view.getUint16(34, true)).toBe(32)
    expect(float.view.getUint32(24, true)).toBe(44_100)
    expect(float.file.length).toBe(58 + float.done.written * 8)
    const small = wav((await render(song(), { bit_depth: 'pcm16' })).messages)
    expect(small.view.getUint16(34, true)).toBe(16)
  })

  it('waits for the page after each chunk and renders nothing more than it lets', async () => {
    // A gate that lets two chunks go, then holds the render until it is told: the render stops
    // there, with only what was let through posted.
    const core = song()
    const job = core.exportJob({})
    if (job.status !== 'ready') throw new Error('ready')
    const messages: FromExport[] = []
    let release: () => void = () => undefined
    let gates = 0
    const rendering = renderExport(
      {
        type: 'start',
        module: engine.slice(0),
        sampleRate: 48_000,
        bits: 24,
        bodyFrames: job.plan.body_frames,
        setup: job.setup.slice().buffer,
        start: job.start.slice().buffer,
        stop: job.stop.slice().buffer,
        folder: null,
      },
      (message) => messages.push(message),
      () => (++gates <= 2 ? Promise.resolve() : new Promise<void>((resolve) => (release = resolve))),
    )
    const until = async (done: () => boolean) => {
      for (let i = 0; i < 1000 && !done(); i++) await new Promise((resolve) => setTimeout(resolve, 2))
    }
    // Two chunks pass the gate, the third is posted and waits at it.
    await until(() => gates === 3)
    expect(gates).toBe(3)
    expect(messages.filter((m) => m.type === 'chunk')).toHaveLength(3)
    expect(messages.some((m) => m.type === 'done')).toBe(false)
    // Nothing moves while it is held.
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(messages.filter((m) => m.type === 'chunk')).toHaveLength(3)
    // One release lets one more chunk through, which waits at the gate in its turn.
    release()
    await until(() => gates === 4)
    expect(messages.filter((m) => m.type === 'chunk')).toHaveLength(4)
    // Let the rest go: the file is whole.
    for (let i = 0; i < 1000 && !messages.some((m) => m.type === 'done'); i++) {
      release()
      await new Promise((resolve) => setTimeout(resolve, 2))
    }
    await rendering.catch(() => undefined)
    expect(messages.at(-1)!.type).toBe('done')
  })

  it('is refused by the core on an empty arrangement, and posts nothing', () => {
    const core = ProjectCore.create(module, 'single_synth', 1, seed)
    const job = core.exportJob({})
    expect(job.status).toBe('refused')
    expect(core.exportJob({ region: 'loop' }).status).toBe('refused')
  })

  it('measures the content only, posts no chunk, and project.analyze_render answers with it (#665)', async () => {
    const core = song()
    const job = core.exportJob({ analysis: true })
    if (job.status !== 'ready') throw new Error(`not ready: ${JSON.stringify(job)}`)
    const messages: FromExport[] = []
    await renderExport(
      {
        type: 'start',
        module: engine.slice(0),
        sampleRate: job.plan.settings.sample_rate,
        bits: 24,
        bodyFrames: job.plan.body_frames,
        setup: job.setup.slice().buffer,
        start: job.start.slice().buffer,
        folder: null,
        stop: job.stop.slice().buffer,
        analysis: true,
      },
      (message) => messages.push(message),
    )
    expect(messages.map((m) => m.type)).toEqual(['done'])
    const done = messages[0]
    if (done.type !== 'done' || !done.levels) throw new Error('levels')
    expect(done.levels.frames).toBe(job.plan.body_frames)
    expect(done.levels.master.peak_l).toBeGreaterThan(0.01)
    expect(done.levels.silenced).toBe(0)
    // The core names the tracks from what the page stages.
    core.stageAnalysis({
      start_tick: job.plan.start_tick,
      end_tick: job.plan.end_tick,
      slots: job.tracks,
      tracks: done.levels.tracks,
      master: done.levels.master,
      silenced_frames: done.levels.silenced,
      reduction: done.levels.reduction,
    })
    const { report } = core.run({ type: 'project.analyze_render' })
    if (report.status !== 'applied' || report.output.type !== 'project.analyze_render') throw new Error(JSON.stringify(report))
    expect(report.output.tracks).toHaveLength(1)
    expect(report.output.tracks[0].peak_db).toBeGreaterThan(-60)
    expect(report.output.silenced_frames).toBe(0)
    // Taken once.
    expect(core.run({ type: 'project.analyze_render' }).report.status).toBe('refused')
    // An analysis takes only the bars.
    expect(core.exportJob({ analysis: true, region: 'loop' }).status).toBe('refused')
  })

  it('posts an error, not a file, when the engine is given a stream it refuses', async () => {
    const core = song()
    const job = core.exportJob({})
    if (job.status !== 'ready') throw new Error('ready')
    const messages: FromExport[] = []
    // A truncated setup: the stream stops, nothing is rendered.
    await renderExport(
      {
        type: 'start',
        module: engine.slice(0),
        sampleRate: 48_000,
        bits: 24,
        bodyFrames: 192_000,
        setup: job.setup.slice(0, 30).buffer,
        start: job.start.slice().buffer,
        stop: job.stop.slice().buffer,
        folder: null,
      },
      (message) => messages.push(message),
    )
    expect(messages).toHaveLength(1)
    expect(messages[0]).toMatchObject({ type: 'error' })
    // A length the engine refuses.
    const refused: FromExport[] = []
    await renderExport(
      {
        type: 'start',
        module: engine.slice(0),
        sampleRate: 48_000,
        bits: 24,
        bodyFrames: 0,
        setup: job.setup.slice().buffer,
        start: job.start.slice().buffer,
        stop: job.stop.slice().buffer,
        folder: null,
      },
      (m) => refused.push(m),
    )
    expect(refused[0]).toMatchObject({ type: 'error' })
  })
})

// #647: an audio clip, read from the project folder by the executor the live engine uses.
const MEDIA = '47'.repeat(32)
const TONE_RATE = 44_100
const TONE_SECONDS = 3

/** A mono 16-bit WAV of a 440 Hz sine at half scale. */
function toneWav(): Uint8Array {
  const frames = TONE_RATE * TONE_SECONDS
  const view = new DataView(new ArrayBuffer(44 + frames * 2))
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  view.setUint32(4, 36 + frames * 2, true)
  text(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, TONE_RATE, true)
  view.setUint32(28, TONE_RATE * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, frames * 2, true)
  for (let f = 0; f < frames; f++) view.setInt16(44 + f * 2, Math.round(Math.sin((f * 440 * 2 * Math.PI) / TONE_RATE) * 16_384), true)
  return new Uint8Array(view.buffer)
}

/** A project folder holding `blobs/<MEDIA>`, as a directory handle gives it. */
function folderWith(blob: Uint8Array): Dir {
  const file = new File([blob.slice().buffer], MEDIA)
  const dir = (entries: Record<string, Dir | File>): Dir => ({
    getDirectoryHandle: async (name) => {
      const entry = entries[name]
      if (!entry || entry instanceof File) throw new DOMException(name, 'NotFoundError')
      return entry
    },
    getFileHandle: async (name) => {
      const entry = entries[name]
      if (!(entry instanceof File)) throw new DOMException(name, 'NotFoundError')
      return { getFile: async () => entry }
    },
  })
  return dir({ blobs: dir({ [MEDIA]: file }) })
}

/** A core whose audio track has the tone placed at the start of the arrangement. */
function audioSong(): ProjectCore {
  const core = ProjectCore.create(module, 'single_synth', 1, seed)
  const created = core.run({ type: 'track.create', kind: 'audio' })
  if (created.report.status !== 'applied' || created.report.output.type !== 'track.create') throw new Error(JSON.stringify(created.report))
  const track = created.report.output.track
  core.stageMedia({ hash: MEDIA, sample_rate: TONE_RATE, channels: 1, frames: TONE_RATE * TONE_SECONDS, name: 'tone.wav' })
  const placed = core.run({ type: 'clip.import_audio', track, media: MEDIA, at: { at: 'arrangement', start: 0 } })
  if (placed.report.status !== 'applied') throw new Error(JSON.stringify(placed.report))
  return core
}

describe('the export of audio clips (#647)', () => {
  it('reads the clip from the project folder and renders it at its level, waiting for the reads', async () => {
    let gates = 0
    const { job, messages } = await render(audioSong(), { bit_depth: 'pcm16' }, async () => void gates++, folderWith(toneWav()))
    const { done, view } = wav(messages)
    expect(done.missing).toEqual([])
    // Three seconds of the tone, resampled to 48 kHz.
    expect(job.plan.body_frames).toBe(3 * 48_000)
    const sample = (frame: number) => Math.abs(view.getInt16(44 + frame * 4, true) / 32_768)
    const peak = (from: number, to: number) => Math.max(...Array.from({ length: to - from }, (_, i) => sample(from + i)))
    // At half scale from its first milliseconds to its end, past the handover from the preload.
    for (const second of [0.1, 1, 2, 2.9]) expect(peak(second * 48_000, second * 48_000 + 960)).toBeCloseTo(0.5, 1)
    // Only the chunks with bytes, the ones the page acknowledges, take room.
    const full = messages.filter((m) => m.type === 'chunk' && m.bytes.byteLength > 0)
    expect(gates).toBe(full.length)
    expect(messages.some((m) => m.type === 'chunk' && m.bytes.byteLength === 0)).toBe(true)
  })

  it('renders a clip whose file is missing as silence and names its media', async () => {
    const { messages } = await render(audioSong(), { bit_depth: 'pcm16' }, undefined, null)
    const { done } = wav(messages)
    expect(done.missing).toEqual([MEDIA])
    expect(done.peak).toBe(0)
  })
})

describe('project.measure_audio through the shipped modules (#1005)', () => {
  /** Renders a measure's job as the page's analyzer does and returns the levels the Worker posts. */
  async function measured(core: ProjectCore, request: ExportRequest, folder: Dir) {
    const job = core.exportJob(request)
    if (job.status !== 'ready') throw new Error(`not ready: ${JSON.stringify(job)}`)
    const messages: FromExport[] = []
    await renderExport(
      {
        type: 'start',
        module: engine.slice(0),
        sampleRate: job.plan.settings.sample_rate,
        bits: 24,
        bodyFrames: job.plan.body_frames,
        leadInFrames: job.plan.lead_in_frames,
        setup: job.setup.slice().buffer,
        start: job.start.slice().buffer,
        stop: job.stop.slice().buffer,
        folder: folder as unknown as FileSystemDirectoryHandle,
        analysis: true,
      },
      (message) => messages.push(message),
    )
    const done = messages.find((m) => m.type === 'done')
    if (done?.type !== 'done' || !done.levels) throw new Error(`no levels: ${JSON.stringify(messages.at(-1))}`)
    return { job, levels: done.levels }
  }

  it('renders twice, the second with a track muted, and the core answers the levels and the gap', async () => {
    // Two audio tracks playing the same half-scale tone: together full scale, one muted 6 dB down.
    const core = audioSong()
    const created = core.run({ type: 'track.create', kind: 'audio' })
    if (created.report.status !== 'applied' || created.report.output.type !== 'track.create') throw new Error(JSON.stringify(created.report))
    const second = created.report.output.track
    const placed = core.run({ type: 'clip.import_audio', track: second, media: MEDIA, at: { at: 'arrangement', start: 0 } })
    if (placed.report.status !== 'applied') throw new Error(JSON.stringify(placed.report))
    const before = JSON.stringify(core.project())
    const history = JSON.stringify(core.history())
    const folder = folderWith(toneWav())
    const fields = { from_bar: 1, to_bar: 1, without: [second] }
    const mix = await measured(core, { ...fields, measure: true }, folder)
    const muted = await measured(core, { ...fields, measure: true, muted: true }, folder)
    expect(muted.job.tracks).toEqual(mix.job.tracks)
    core.stageMeasure({
      start_tick: mix.job.plan.start_tick,
      end_tick: mix.job.plan.end_tick,
      slots: mix.job.tracks,
      without: fields.without,
      mix: { master: mix.levels.master, silenced_frames: mix.levels.silenced, reduction: mix.levels.reduction },
      without_mix: { master: muted.levels.master, silenced_frames: muted.levels.silenced, reduction: muted.levels.reduction },
    })
    const { report } = core.run({ type: 'project.measure_audio', ...fields })
    if (report.status !== 'applied' || report.output.type !== 'project.measure_audio') throw new Error(JSON.stringify(report))
    const out = report.output
    expect(out.duration_secs).toBeCloseTo(2, 9)
    // Before the output protection: the full-scale sum reads 0 dBFS, and the protection says it engaged.
    expect(out.mix.peak_db).toBeCloseTo(0, 1)
    expect(out.mix.rms_db).toBeCloseTo(20 * Math.log10(1 / Math.SQRT2), 1)
    expect(out.mix.limiter_reduction_db).toBeGreaterThan(0)
    expect(out.without_mix?.rms_db).toBeCloseTo(20 * Math.log10(0.5 / Math.SQRT2), 1)
    expect(out.without_mix?.limiter_reduction_db).toBe(0)
    expect(out.rms_gap_db).toBeCloseTo(20 * Math.log10(2), 1)
    expect(out.without).toEqual([second])
    // Nothing of the project, its session or its history moved; the measure is taken once.
    expect(JSON.stringify(core.project())).toBe(before)
    expect(JSON.stringify(core.history())).toBe(history)
    expect(core.run({ type: 'project.measure_audio', ...fields }).report.status).toBe('refused')
  })
})

describe('a range of bars (#1218)', () => {
  /** A core with one note held over three bars and short notes in bars 1 and 2, on the synth. */
  function held(): ProjectCore {
    const core = ProjectCore.create(module, 'single_synth', 1, seed)
    const run = (command: Command) => {
      const { report } = core.run(command)
      if (report.status !== 'applied') throw new Error(JSON.stringify(report))
      return report.output
    }
    const created = run({ type: 'clip.create', track: SINGLE_SYNTH.track, at: { at: 'arrangement', start: 0 }, length: 4 * 3840 })
    if (created.type !== 'clip.create') throw new Error('a clip')
    const note = (start: number, pitch: number, length: number) => ({ start, pitch, length, velocity: 100, cents: 0, chance: 100, repeat: 1 })
    run({ type: 'clip.notes.add', clip: created.clip, notes: [note(0, 48, 3 * 3840), note(0, 72, 480), note(3840, 74, 480)] })
    return core
  }

  /** The left channel of a 32-bit float file. */
  function left(messages: FromExport[]): Float32Array {
    const { file } = wav(messages)
    const samples = new Float32Array(file.slice(58).buffer)
    return samples.filter((_, i) => i % 2 === 0)
  }

  it('starts two bars before the range, drops them, and holds what the song holds there', async () => {
    const core = held()
    const song = left((await render(core, { bit_depth: 'float32' })).messages)
    const { job, messages } = await render(core, { region: 'bars', from_bar: 3, to_bar: 3, bit_depth: 'float32' })
    // Bar 3 is 8 s into the song at 120 BPM; its lead-in is bars 1 and 2, rendered and dropped.
    expect(job.plan.start_tick).toBe(2 * 3840)
    expect(job.plan.lead_in_tick).toBe(0)
    expect(job.plan.lead_in_frames).toBe(4 * 48_000)
    expect(job.plan.body_frames).toBe(2 * 48_000)
    // The progress counts the range only.
    const chunks = messages.filter((m) => m.type === 'chunk')
    expect(Math.max(...chunks.map((m) => (m.type === 'chunk' ? m.rendered : 0)))).toBeGreaterThanOrEqual(2 * 48_000)
    expect(chunks[0]?.type === 'chunk' && chunks[0].rendered).toBeLessThanOrEqual(2 * 48_000)
    // The note held from bar 1 sounds from the range's first frame, sample for sample the song's bar 3.
    const range = left(messages)
    let diff = 0
    for (let i = 0; i < 90_000; i++) diff = Math.max(diff, Math.abs(range[i]! - song[4 * 48_000 + i]!))
    expect(diff).toBeLessThan(1e-4)
    expect(Math.max(...Array.from(range.subarray(0, 4800), Math.abs))).toBeGreaterThan(0.01)
  })

  it('measures the range the same way: the level of bar 3 alone is the level of bar 3 in the song', async () => {
    const core = held()
    const job = core.exportJob({ analysis: true, from_bar: 3, to_bar: 3 })
    if (job.status !== 'ready') throw new Error(JSON.stringify(job))
    expect(job.plan.lead_in_frames).toBe(4 * 48_000)
    const messages: FromExport[] = []
    await renderExport(
      {
        type: 'start',
        module: engine.slice(0),
        sampleRate: job.plan.settings.sample_rate,
        bits: 24,
        bodyFrames: job.plan.body_frames,
        leadInFrames: job.plan.lead_in_frames,
        setup: job.setup.slice().buffer,
        start: job.start.slice().buffer,
        stop: job.stop.slice().buffer,
        folder: null,
        analysis: true,
      },
      (message) => messages.push(message),
    )
    const done = messages.find((m) => m.type === 'done')
    if (done?.type !== 'done' || !done.levels) throw new Error(JSON.stringify(messages.at(-1)))
    expect(done.levels.frames).toBe(2 * 48_000)
    const song = left((await render(core, { bit_depth: 'float32' })).messages).subarray(4 * 48_000, 6 * 48_000)
    const rms = Math.sqrt(song.reduce((sum, x) => sum + x * x, 0) / song.length)
    expect(20 * Math.log10(done.levels.master.rms_l)).toBeCloseTo(20 * Math.log10(rms), 1)
  })
})
