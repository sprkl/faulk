// The export's controller (issue #297) against stand-ins for the dialog, the file and the Worker:
// its states, what it asks the core for, the order of the file's bytes, cancelling at every
// point, and every way it can fail.
import { describe, expect, it, vi } from 'vitest'
import { MAX_EXPORT_STREAM_BYTES, type Command, type ExportRange } from '../generated/protocol'
import type { ExportJob } from '../project/core'
import {
  AudioExport,
  cleanName,
  fileNameOf,
  headerLength,
  HELPER_SILENCE_MS,
  LIMITER_PUSHED_DB,
  MAX_REPORTED_REDUCTION_DB,
  WAIT_POLL_MS,
  type ExportDeps,
  type ExportHost,
  type ExportSink,
  type ExportWorkerPort,
  type SinkChoice,
} from './audio-export.svelte'
import type { HelperExportMessage } from '../engine/engine'
import type { FromExport, ToExport, ToStart } from './export-render'
import type { HelperExportPort, HelperExportStart } from './helper-export'

const PLAN = {
  settings: { region: 'song', bit_depth: 'pcm24', sample_rate: 48_000 },
  start_tick: 0,
  end_tick: 7680,
  // What the core says (#1218: two bars for a range of bars); the dialog passes it on as is.
  lead_in_tick: 0,
  lead_in_frames: 96_000,
  body_frames: 192_000,
  duration_secs: 4,
} as const

function ready(plan: Record<string, unknown> = {}): ExportJob {
  return { status: 'ready', plan: { ...PLAN, ...plan } as never, tracks: [], setup: Uint8Array.of(1, 2, 3), start: Uint8Array.of(5), stop: Uint8Array.of(4) }
}

class FakeSink implements ExportSink {
  readonly kind = 'file' as const
  written: number[][] = []
  header: number[] | null = null
  aborted = false
  failWrite = false
  failFinish = false
  constructor(readonly name = 'Song.wav') {}
  async write(bytes: Uint8Array) {
    if (this.failWrite) throw new Error('disk full')
    this.written.push([...bytes])
  }
  async finish(header: Uint8Array) {
    if (this.failFinish) throw new Error('close failed')
    this.header = [...header]
  }
  async abort() {
    this.aborted = true
  }
}

class FakeWorker implements ExportWorkerPort {
  onmessage: ((event: MessageEvent<FromExport>) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  terminated = false
  started: ToStart | null = null
  /** The acknowledgements of written chunks the Worker received. */
  acks = 0
  postMessage(message: ToExport) {
    if (message.type === 'start') this.started = message
    else this.acks++
  }
  terminate() {
    this.terminated = true
  }
  say(message: FromExport) {
    this.onmessage?.({ data: message } as MessageEvent<FromExport>)
  }
}

function setup(
  overrides: {
    job?: ExportJob | null
    pick?: SinkChoice
    hasContent?: boolean
    hasLoop?: boolean
    module?: Promise<ArrayBuffer>
    refuse?: boolean
    canChoose?: boolean
    analysing?: boolean
    gesture?: boolean
    exportName?: string | null
    exportNameBefore?: string | null
    barsName?: string | null
    bars?: number
    range?: ExportRange | null
    mix?: { muted: string[]; soloed: string[] }
    masterDb?: number | null
    refuseMaster?: boolean
    helper?: FakeHelper | null
  } = {},
) {
  const sink = new FakeSink()
  const worker = new FakeWorker()
  let clock = 1000
  const state = { analysing: overrides.analysing ?? false, masterDb: overrides.masterDb === undefined ? 0 : overrides.masterDb }
  // The dispatcher runs the command and, when the project accepts it, tells the controller (an effect).
  const commands: Command[] = []
  const host: ExportHost = {
    run: vi.fn((command: Command) => {
      commands.push(command)
      if (command.type === 'mixer.set_master_volume' && !overrides.refuseMaster) state.masterDb = command.gain_db
      if (overrides.refuse || command.type !== 'project.export_audio') return
      exporter.request({ region: command.region ?? undefined, bit_depth: command.bit_depth ?? undefined, sample_rate: command.sample_rate ?? undefined })
    }),
    job: vi.fn(() => (overrides.job === undefined ? ready() : overrides.job)),
    projectName: () => 'My: song?',
    exportName: () => overrides.exportName ?? null,
    exportNameBefore: () => overrides.exportNameBefore ?? null,
    exportBarsName: () => overrides.barsName ?? null,
    exportRange: () => overrides.range ?? null,
    masterGainDb: () => state.masterDb,
    mixState: () => overrides.mix ?? { muted: [], soloed: [] },
    hasContent: () => overrides.hasContent ?? true,
    hasLoop: () => overrides.hasLoop ?? false,
    songBars: () => overrides.bars ?? 4,
    folder: async () => null,
    mediaFolder: () => null,
    analysisRunning: () => state.analysing,
    mediaNames: (hashes) => hashes.map((hash) => (hash === 'ab12' ? 'drums.wav' : hash)),
    helperExport: () => overrides.helper ?? null,
    projectId: () => '01J0000000000000000000000A',
  }
  const deps: ExportDeps = {
    pick: vi.fn(async () => overrides.pick ?? ({ status: 'chosen', sink } as SinkChoice)),
    spawn: () => worker,
    engineModule: () => overrides.module ?? Promise.resolve(new ArrayBuffer(8)),
    canChoose: overrides.canChoose ?? true,
    hasGesture: () => overrides.gesture ?? true,
    now: () => (clock += 250),
  }
  const exporter: AudioExport = new AudioExport(host, deps)
  return { exporter, host, deps, sink, worker, commands, state }
}

const chunk = (rendered: number, bytes: number[], tail = false): FromExport => ({
  type: 'chunk',
  bytes: Uint8Array.from(bytes).buffer,
  rendered,
  body: 192_000,
  tail,
})
const done = (over: Partial<Extract<FromExport, { type: 'done' }>> = {}): FromExport => ({
  type: 'done',
  header: Uint8Array.of(9, 9).buffer,
  written: 240_000,
  peak: 0.5,
  clipped: 0,
  reduction: 0,
  silenced: 0,
  tailCut: false,
  missing: [],
  ...over,
})
/** The helper's export as the dispatcher hands it over (#319): what the page sent, and the helper's answers. */
class FakeHelper implements HelperExportPort {
  started: HelperExportStart[] = []
  cancelled: number[] = []
  listener: ((message: HelperExportMessage | null) => void) | null = null
  start(start: HelperExportStart) {
    this.started.push(start)
  }
  cancel(id: number) {
    this.cancelled.push(id)
  }
  listen(listener: (message: HelperExportMessage | null) => void) {
    this.listener = listener
    return () => {
      if (this.listener === listener) this.listener = null
    }
  }
  say(message: HelperExportMessage | null) {
    this.listener?.(message)
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('the export dialog', () => {
  it('waits for the analysis that renders, says so, then exports by itself (#665, #1087)', async () => {
    vi.useFakeTimers()
    try {
      const { exporter, host, worker, state } = setup({ analysing: true })
      exporter.show()
      exporter.start()
      expect(exporter.phase).toBe('waiting')
      expect(exporter.busy).toBe(true)
      await vi.advanceTimersByTimeAsync(WAIT_POLL_MS * 5)
      expect(exporter.phase).toBe('waiting')
      expect(host.run).not.toHaveBeenCalled()
      state.analysing = false
      await vi.advanceTimersByTimeAsync(WAIT_POLL_MS)
      expect(host.run).toHaveBeenCalled()
      expect(exporter.phase).toBe('rendering')
      await vi.advanceTimersByTimeAsync(10)
      expect(worker.started).not.toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('cancelling while it waits stops the wait: nothing starts when the measure ends', async () => {
    vi.useFakeTimers()
    try {
      const { exporter, host, state } = setup({ analysing: true })
      exporter.show()
      exporter.start()
      exporter.close()
      expect(exporter.phase).toBe('options')
      expect(exporter.open).toBe(false)
      state.analysing = false
      await vi.advanceTimersByTimeAsync(WAIT_POLL_MS * 3)
      expect(host.run).not.toHaveBeenCalled()
      expect(exporter.phase).toBe('options')
    } finally {
      vi.useRealTimers()
    }
  })

  it('asks for a new click when the wait used up the one the file dialog needs, and says why', async () => {
    vi.useFakeTimers()
    try {
      const { exporter, host, deps, state } = setup({ analysing: true, gesture: false })
      exporter.show()
      exporter.start()
      state.analysing = false
      await vi.advanceTimersByTimeAsync(WAIT_POLL_MS)
      expect(exporter.phase).toBe('options')
      expect(exporter.notice).toBe('export.afterWait')
      expect(host.run).not.toHaveBeenCalled()
      expect(deps.pick).not.toHaveBeenCalled()
      // The next click goes through, and the notice is gone.
      exporter.start()
      expect(exporter.notice).toBeNull()
      expect(host.run).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('goes on after the wait without a click when the browser has no file dialog (a download)', async () => {
    vi.useFakeTimers()
    try {
      const { exporter, host, state } = setup({ analysing: true, gesture: false, canChoose: false })
      exporter.show()
      exporter.start()
      state.analysing = false
      await vi.advanceTimersByTimeAsync(WAIT_POLL_MS)
      expect(host.run).toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('opens with the defaults, or with what a command asked for', () => {
    const { exporter } = setup({ hasLoop: true })
    exporter.show()
    expect(exporter.open).toBe(true)
    expect(exporter.phase).toBe('options')
    expect(exporter.choices).toMatchObject({ region: 'song', bitDepth: 'pcm24', sampleRate: 48_000 })
    exporter.request({ region: 'loop', bit_depth: 'float32', sample_rate: 96_000 })
    expect(exporter.choices).toMatchObject({ region: 'loop', bitDepth: 'float32', sampleRate: 96_000 })
    exporter.request({})
    expect(exporter.choices).toMatchObject({ region: 'song', bitDepth: 'pcm24', sampleRate: 48_000 })
  })

  it('does not offer a loop that does not exist', () => {
    const { exporter } = setup({ hasLoop: false })
    exporter.request({ region: 'loop' })
    expect(exporter.choices.region).toBe('song')
  })

  it('proposes the project name in the dialog, and the field of the user wins (#627)', async () => {
    const { exporter, deps } = setup()
    exporter.show()
    expect(exporter.choices.fileName).toBe('My- song-')
    exporter.choices.fileName = ' Take 1.WAV '
    exporter.start()
    await flush()
    expect(deps.pick).toHaveBeenCalledWith('Take 1.wav', 44, null)
    // Opened again, the field starts from the project's name once more.
    exporter.close()
    exporter.show()
    expect(exporter.choices.fileName).toBe('My- song-')
  })

  it('proposes the name the last export of the project used, and keeps the one a written file had (#1078)', async () => {
    const { exporter, commands, worker } = setup({ exportName: 'Ricochet - sans lead' })
    exporter.show()
    expect(exporter.choices.fileName).toBe('Ricochet - sans lead')
    exporter.choices.fileName = ' Take 2/ '
    exporter.start()
    await flush()
    // Not before the file is written.
    expect(commands.map((c) => c.type)).toEqual(['project.export_audio'])
    worker.say(chunk(192_000, [3], true))
    worker.say(done())
    await flush()
    expect(exporter.phase).toBe('done')
    // Cleaned as the file is named.
    expect(commands.map((c) => c.type)).toEqual(['project.export_audio', 'view.set_export_range', 'view.set_export_name'])
    expect(commands[2]).toEqual({ type: 'view.set_export_name', name: 'Take 2-', bars: false })
  })

  it('keeps no name when the project refuses the export, the dialog is closed, the picker cancelled or the render cancelled (#1078)', async () => {
    const refused = setup({ refuse: true })
    refused.exporter.show()
    refused.exporter.choices.fileName = 'Nope'
    refused.exporter.start()
    await flush()
    const closed = setup()
    closed.exporter.show()
    closed.exporter.choices.fileName = 'Never started'
    closed.exporter.close()
    const picked = setup({ pick: { status: 'cancelled' } })
    picked.exporter.show()
    picked.exporter.start()
    await flush()
    const rendering = setup()
    rendering.exporter.show()
    rendering.exporter.start()
    await flush()
    rendering.exporter.cancel()
    for (const { commands } of [refused, closed, picked, rendering]) {
      expect(commands.map((c) => c.type)).not.toContain('view.set_export_name')
    }
  })

  describe('the dialog of #1083', () => {
    const finish = async (worker: FakeWorker, reduction = 0) => {
      worker.say(chunk(192_000, [3], true))
      worker.say({ ...done(), reduction } as never)
      await flush()
    }

    it('opens on the last range, falls back to the song when its loop is gone, and lets a command win', () => {
      const bars: ExportRange = { region: 'bars', from_bar: 29, to_bar: 32 }
      const a = setup({ range: bars, bars: 40 })
      a.exporter.show()
      expect(a.exporter.choices).toMatchObject({ region: 'bars', fromBar: 29, toBar: 32 })
      const b = setup({ range: { region: 'loop' }, hasLoop: false })
      b.exporter.show()
      expect(b.exporter.choices.region).toBe('song')
      const c = setup({ range: { region: 'loop' }, hasLoop: true })
      c.exporter.show()
      expect(c.exporter.choices.region).toBe('loop')
      const d = setup({ range: bars, bars: 40 })
      d.exporter.show({ region: 'song' })
      expect(d.exporter.choices.region).toBe('song')
      // A few bars are proposed under their own name, never the song's.
      const f = setup({ range: bars, bars: 40, exportName: 'Ricochet' })
      f.exporter.show()
      expect(f.exporter.choices.fileName).toBe('Ricochet-29-32')
      // No range yet: the song, from the first bar to the last.
      const e = setup()
      e.exporter.show()
      expect(e.exporter.choices).toMatchObject({ region: 'song', fromBar: 1, toBar: 4 })
    })

    it('remembers the range of a written file, and a try-out name apart from the song names', async () => {
      const song = setup()
      song.exporter.show()
      song.exporter.choices.fileName = 'Song'
      song.exporter.start()
      await flush()
      await finish(song.worker)
      expect(song.commands.slice(1)).toEqual([
        { type: 'view.set_export_range', range: { region: 'song' } },
        { type: 'view.set_export_name', name: 'Song', bars: false },
      ])
      const trial = setup()
      trial.exporter.show({ region: 'bars', fromBar: 29, toBar: 32 })
      trial.exporter.choices.fileName = 'essai-nappe-bloom'
      trial.exporter.start()
      await flush()
      await finish(trial.worker)
      expect(trial.exporter.phase).toBe('done')
      expect(trial.commands.slice(1)).toEqual([
        { type: 'view.set_export_range', range: { region: 'bars', from_bar: 29, to_bar: 32 } },
        { type: 'view.set_export_name', name: 'essai-nappe-bloom', bars: true },
      ])
      // The name made from the song's and the bars is not kept: the next bars would carry the old ones.
      const made = setup()
      made.exporter.show({ region: 'bars', fromBar: 5, toBar: 8 })
      made.exporter.start()
      await flush()
      await finish(made.worker)
      expect(made.commands.map((c) => c.type)).not.toContain('view.set_export_name')
      // Bars edited after the proposal: the old made name is not kept either.
      const edited = setup()
      edited.exporter.show({ region: 'bars', fromBar: 1, toBar: 2 })
      edited.exporter.choices.toBar = 3
      edited.exporter.start()
      await flush()
      await finish(edited.worker)
      expect(edited.commands.map((c) => c.type)).not.toContain('view.set_export_name')
    })

    it('proposes the last name of a range of bars for bars, and the song names for the song, each apart', () => {
      const bars: ExportRange = { region: 'bars', from_bar: 29, to_bar: 32 }
      const a = setup({ range: bars, bars: 40, exportName: 'Ricochet', barsName: 'essai-nappe-bloom' })
      a.exporter.show()
      expect(a.exporter.choices.fileName).toBe('essai-nappe-bloom')
      // No try-out name yet: the song's with the bars.
      const b = setup({ range: bars, bars: 40, exportName: 'Ricochet' })
      b.exporter.show()
      expect(b.exporter.choices.fileName).toBe('Ricochet-29-32')
      // The untouched field follows the range, both ways; a typed one stays.
      a.exporter.setRegion('song')
      expect(a.exporter.choices.fileName).toBe('Ricochet')
      a.exporter.setRegion('bars')
      expect(a.exporter.choices.fileName).toBe('essai-nappe-bloom')
      a.exporter.choices.fileName = 'typed'
      a.exporter.setRegion('song')
      expect(a.exporter.choices.fileName).toBe('typed')
      // The name made from the bars follows them while the field is untouched, and stops when it is typed.
      b.exporter.choices.toBar = 33
      b.exporter.barsChanged()
      expect(b.exporter.choices.fileName).toBe('Ricochet-29-33')
      b.exporter.choices.fileName = 'mine'
      b.exporter.choices.toBar = 34
      b.exporter.barsChanged()
      expect(b.exporter.choices.fileName).toBe('mine')
      // A command that asks for the song does not inherit the try-out name.
      const c = setup({ range: bars, bars: 40, exportName: 'Ricochet', barsName: 'essai' })
      c.exporter.show({ region: 'song' })
      expect(c.exporter.choices.fileName).toBe('Ricochet')
      // The song's two names are for the song only.
      const d = setup({ range: bars, bars: 40, exportName: 'A', exportNameBefore: 'B' })
      d.exporter.show()
      expect(d.exporter.recentNames).toEqual([])
      d.exporter.setRegion('song')
      expect(d.exporter.recentNames).toEqual(['A', 'B'])
    })

    it('brings a remembered range that passes the end of the song back into it, and says so', () => {
      // The song has 4 bars.
      const cut = setup({ range: { region: 'bars', from_bar: 3, to_bar: 9 } })
      cut.exporter.show()
      expect(cut.exporter.choices).toMatchObject({ region: 'bars', fromBar: 3, toBar: 4 })
      expect(cut.exporter.notice).toBe('export.rangeCut')
      const gone = setup({ range: { region: 'bars', from_bar: 5, to_bar: 8 } })
      gone.exporter.show()
      expect(gone.exporter.choices.region).toBe('song')
      expect(gone.exporter.notice).toBe('export.rangeGone')
      const inside = setup({ range: { region: 'bars', from_bar: 2, to_bar: 4 } })
      inside.exporter.show()
      expect(inside.exporter.choices).toMatchObject({ region: 'bars', fromBar: 2, toBar: 4 })
      expect(inside.exporter.notice).toBeNull()
      // A command's own range is its own business.
      const asked = setup({ range: { region: 'bars', from_bar: 5, to_bar: 8 } })
      asked.exporter.show({ region: 'bars', fromBar: 6, toBar: 7 })
      expect(asked.exporter.notice).toBeNull()
    })

    it('offers the last two names, only when there are two', () => {
      expect(setup({ exportName: 'A', exportNameBefore: 'A' }).exporter.recentNames).toEqual([])
      expect(setup({ exportName: 'A' }).exporter.recentNames).toEqual([])
      expect(setup().exporter.recentNames).toEqual([])
      expect(setup({ exportName: 'Song - sans lead', exportNameBefore: 'Song' }).exporter.recentNames).toEqual(['Song - sans lead', 'Song'])
    })

    it('says the muted and the soloed tracks, as the host names them', () => {
      expect(setup().exporter.mix).toEqual({ muted: [], soloed: [] })
      const both = setup({ mix: { muted: ['Lead'], soloed: ['Bass', 'Drums'] } })
      expect(both.exporter.mix).toEqual({ muted: ['Lead'], soloed: ['Bass', 'Drums'] })
    })

    it('shows the final name only when a character was replaced, as the helper or the browser will name it', () => {
      const { exporter } = setup()
      exporter.show()
      exporter.choices.fileName = 'essais-arp-15-18'
      expect(exporter.finalName).toBeNull()
      exporter.choices.fileName = ' Take 1.WAV '
      expect(exporter.finalName).toBeNull()
      exporter.choices.fileName = 'essais/arp 15:18'
      expect(exporter.finalName).toBe('essais-arp 15-18.wav')
      exporter.choices.fileName = ''
      expect(exporter.finalName).toBe('Faulk.wav')
      const boost = setup({ helper: new FakeHelper() })
      boost.exporter.show()
      boost.exporter.choices.fileName = 'con'
      expect(boost.exporter.finalName).toBe('_con.wav')
      boost.exporter.choices.fileName = 'a\u0085b'
      expect(boost.exporter.finalName).toBe('a-b.wav')
    })

    it('says how long the file will be before launching, and nothing when it cannot', () => {
      const { exporter, host } = setup()
      expect(exporter.planned).toBeNull()
      exporter.show()
      expect(exporter.planned).toEqual({ seconds: 4, bytes: 192_000 * 6 + 44 })
      // Asked once per setting, not once per read.
      void exporter.planned
      expect(host.job).toHaveBeenCalledTimes(1)
      exporter.choices.sampleRate = 44_100
      void exporter.planned
      expect(host.job).toHaveBeenCalledTimes(2)
      exporter.choices.region = 'bars'
      exporter.choices.toBar = 0
      expect(exporter.planned).toBeNull()
      const refused = setup({ job: { status: 'refused', error: { code: 'limit' } } as never })
      refused.exporter.show()
      expect(refused.exporter.planned).toBeNull()
    })

    it('says nothing was saved when the file dialog is closed without a choice', async () => {
      const { exporter } = setup({ pick: { status: 'cancelled' } })
      exporter.show()
      exporter.start()
      await flush()
      expect(exporter.phase).toBe('options')
      expect(exporter.notice).toBe('export.nothingSaved')
    })

    it('lowers the master by the limiter reduction and exports again', async () => {
      const { exporter, commands, worker } = setup({ masterDb: -3 })
      exporter.show()
      exporter.start()
      await flush()
      await finish(worker, 0.5)
      // 6.02 dB of reduction: 7 dB.
      expect(exporter.trim).toBe(7)
      exporter.lowerMasterAndExport()
      await flush()
      const types = commands.map((c) => c.type)
      expect(types.slice(-2)).toEqual(['mixer.set_master_volume', 'project.export_audio'])
      expect(commands.find((c) => c.type === 'mixer.set_master_volume')).toEqual({ type: 'mixer.set_master_volume', gain_db: -10 })
      expect(exporter.phase).toBe('rendering')
    })

    it('does not export again when the master command is refused', async () => {
      const { exporter, commands, worker } = setup({ masterDb: -3, refuseMaster: true })
      exporter.show()
      exporter.start()
      await flush()
      await finish(worker, 0.5)
      exporter.lowerMasterAndExport()
      await flush()
      expect(commands.filter((c) => c.type === 'project.export_audio')).toHaveLength(1)
      expect(exporter.phase).toBe('done')
    })

    it('offers no lowering when the limiter did not work, the master is silent or has no room left', async () => {
      const quiet = setup()
      quiet.exporter.show()
      quiet.exporter.start()
      await flush()
      await finish(quiet.worker, 0.05)
      expect(quiet.exporter.trim).toBeNull()
      const silent = setup({ masterDb: null })
      silent.exporter.show()
      silent.exporter.start()
      await flush()
      await finish(silent.worker, 0.5)
      expect(silent.exporter.trim).toBeNull()
      silent.exporter.lowerMasterAndExport()
      expect(silent.commands.map((c) => c.type)).not.toContain('mixer.set_master_volume')
      const floor = setup({ masterDb: -95.5 })
      floor.exporter.show()
      floor.exporter.start()
      await flush()
      await finish(floor.worker, 0.5)
      expect(floor.exporter.trim).toBeNull()
      const near = setup({ masterDb: -90 })
      near.exporter.show()
      near.exporter.start()
      await flush()
      await finish(near.worker, 0.99)
      expect(near.exporter.trim).toBe(6)
    })
  })

  it('cuts a long name on whole characters (#1078)', () => {
    const name = `${'a'.repeat(99)}😀tail`
    const cut = cleanName(name)
    expect(Array.from(cut)).toHaveLength(100)
    expect(cut.endsWith('😀')).toBe(true)
    expect(cut).toBe(cut.toWellFormed())
  })

  it('names the file after the project, without what a file system refuses', () => {
    expect(fileNameOf('My: song?')).toBe('My- song-.wav')
    expect(fileNameOf('  ..  ')).toBe('Faulk.wav')
    expect(fileNameOf('a/b\\c')).toBe('a-b-c.wav')
    expect(fileNameOf('x'.repeat(300))).toHaveLength(104)
    expect(headerLength('pcm24')).toBe(44)
    expect(headerLength('float32')).toBe(58)
  })
})

describe('an export', () => {
  it('asks the core, asks for the file, renders, writes the bytes in order, then the header', async () => {
    const { exporter, host, deps, sink, worker, commands } = setup()
    exporter.show()
    exporter.start()
    await flush()
    // The button runs the command, as any other caller does; its effect begins the render.
    expect(commands).toEqual([{ type: 'project.export_audio', region: 'song', bit_depth: 'pcm24', sample_rate: 48_000 }])
    expect(host.job).toHaveBeenCalledWith({ region: 'song', bit_depth: 'pcm24', sample_rate: 48_000 })
    // The file is asked for first, with room for the header.
    expect(deps.pick).toHaveBeenCalledWith('My- song-.wav', 44, null)
    expect(exporter.phase).toBe('rendering')
    expect(worker.started).toMatchObject({ type: 'start', sampleRate: 48_000, bits: 24, bodyFrames: 192_000, leadInFrames: 96_000 })
    expect(new Uint8Array(worker.started!.setup)).toEqual(Uint8Array.of(1, 2, 3))
    expect(new Uint8Array(worker.started!.start)).toEqual(Uint8Array.of(5))
    expect(new Uint8Array(worker.started!.stop)).toEqual(Uint8Array.of(4))
    expect(worker.started!.folder).toBeNull()
    worker.say(chunk(96_000, [1, 2]))
    expect(exporter.fraction).toBeCloseTo(0.5)
    expect(exporter.tail).toBe(false)
    worker.say(chunk(192_000, [3], true))
    expect(exporter.fraction).toBe(1)
    expect(exporter.tail).toBe(true)
    worker.say(done())
    await flush()
    expect(sink.written).toEqual([[1, 2], [3]])
    expect(sink.header).toEqual([9, 9])
    expect(exporter.phase).toBe('done')
    expect(worker.terminated).toBe(true)
    // The file is written: the dialog will propose its name again (#1078).
    expect(commands.at(-1)).toEqual({ type: 'view.set_export_name', name: 'My- song-', bars: false })
    expect(exporter.result).toMatchObject({
      name: 'Song.wav',
      kind: 'file',
      bytes: 44 + 3,
      seconds: 5,
      peakDb: expect.closeTo(-6.02, 1),
      clipped: 0,
      reductionDb: 0,
      silencedFrames: 0,
      tailCut: false,
      missing: [],
    })
    expect(exporter.result!.renderMs).toBeGreaterThan(0)
  })

  it('names the audio files the render could not read (#647)', async () => {
    const { exporter, worker } = setup()
    exporter.show()
    exporter.start()
    await flush()
    worker.say(done({ missing: ['ab12', 'cd34'] }))
    await flush()
    // A media the project names by its file; one it does not know keeps its hash.
    expect(exporter.result!.missing).toEqual(['drums.wav', 'cd34'])
  })

  it('turns the limiter gain reduction into dB, with the tail cut and the silent file', async () => {
    const { exporter, worker } = setup()
    exporter.show()
    exporter.start()
    await flush()
    // reduction 0.5 linear is 20·log10(1/0.5) = about 6.02 dB of attenuation.
    worker.say(done({ reduction: 0.5, tailCut: true, peak: 0 }))
    await flush()
    expect(exporter.result).toMatchObject({ tailCut: true, peakDb: -Infinity })
    expect(exporter.result!.reductionDb).toBeCloseTo(6.02, 1)
  })

  it('carries the frames the output protection silenced for a non-finite sample', async () => {
    const { exporter, worker } = setup()
    exporter.show()
    exporter.start()
    await flush()
    worker.say(done({ silenced: 128 }))
    await flush()
    expect(exporter.result!.silencedFrames).toBe(128)
  })

  it('reports no gain reduction as 0 dB, not -Infinity', async () => {
    const { exporter, worker } = setup()
    exporter.show()
    exporter.start()
    await flush()
    worker.say(done({ reduction: 0 }))
    await flush()
    expect(exporter.result!.reductionDb).toBe(0)
  })

  it('places the warning threshold around LIMITER_PUSHED_DB of gain reduction', async () => {
    // reductionDb = -20·log10(1 - reduction). The dialog warns at reductionDb >= LIMITER_PUSHED_DB.
    const linearFor = (db: number) => 1 - 10 ** (-db / 20)
    const reductionDbFor = async (reduction: number) => {
      const { exporter, worker } = setup()
      exporter.show()
      exporter.start()
      await flush()
      worker.say(done({ reduction }))
      await flush()
      return exporter.result!.reductionDb
    }
    // Just under the threshold: no warning. Just over: warning.
    expect(await reductionDbFor(linearFor(LIMITER_PUSHED_DB - 0.1))).toBeLessThan(LIMITER_PUSHED_DB)
    expect(await reductionDbFor(linearFor(LIMITER_PUSHED_DB + 0.1))).toBeGreaterThanOrEqual(LIMITER_PUSHED_DB)
    // A finite runaway can bring the reduction to ~1.0 (−Infinity dB): the reported figure is
    // capped so the text never shows a meaningless number.
    expect(await reductionDbFor(1)).toBe(MAX_REPORTED_REDUCTION_DB)
    expect(await reductionDbFor(0.9999999)).toBeLessThanOrEqual(MAX_REPORTED_REDUCTION_DB)
  })

  it('stays in the options when the user leaves the file dialog', async () => {
    const { exporter, worker } = setup({ pick: { status: 'cancelled' } })
    exporter.show()
    exporter.start()
    await flush()
    expect(exporter.phase).toBe('options')
    expect(worker.started).toBeNull()
  })

  it('fails, and says so, when the browser refuses the file', async () => {
    const { exporter } = setup({ pick: { status: 'refused' } })
    exporter.show()
    exporter.start()
    await flush()
    expect(exporter.phase).toBe('failed')
    expect(exporter.error).toBe('export.noAccess')
  })

  it('fails when the project refuses the command, and asks for no file', async () => {
    const { exporter, deps, worker } = setup({ refuse: true })
    exporter.show()
    exporter.start()
    await flush()
    expect(exporter.phase).toBe('failed')
    expect(exporter.error).toBe('export.refused')
    expect(deps.pick).not.toHaveBeenCalled()
    expect(worker.started).toBeNull()
    // The next export is not mistaken for the refused one.
    exporter.request({ bit_depth: 'pcm16' })
    expect(exporter.phase).toBe('options')
    expect(exporter.choices.bitDepth).toBe('pcm16')
  })

  it('an agent’s command only opens the dialog: no file is asked for without a click', async () => {
    const { exporter, deps } = setup()
    exporter.request({ region: 'song', bit_depth: 'float32' })
    await flush()
    expect(exporter.open).toBe(true)
    expect(exporter.phase).toBe('options')
    expect(deps.pick).not.toHaveBeenCalled()
  })

  it('fails when the core refuses the project or cannot encode it, before asking for a file', async () => {
    for (const job of [
      { status: 'refused', error: { code: 'invalid', field: 'region', message: 'empty' } } as unknown as ExportJob,
      { status: 'failed', stream_error: -8 } as ExportJob,
      null,
    ]) {
      const { exporter, deps } = setup({ job })
      exporter.show()
      exporter.start()
      await flush()
      expect(exporter.phase).toBe('failed')
      expect(deps.pick).not.toHaveBeenCalled()
    }
  })

  it('fails and drops the file when the Worker fails', async () => {
    const { exporter, sink, worker } = setup()
    exporter.show()
    exporter.start()
    await flush()
    worker.say(chunk(1000, [1]))
    worker.say({ type: 'error', message: 'boom', code: -100 })
    await flush()
    expect(exporter.phase).toBe('failed')
    expect(exporter.error).toBe('export.failed')
    expect(worker.terminated).toBe(true)
    expect(sink.aborted).toBe(true)
    expect(sink.header).toBeNull()
  })

  it('fails and drops the file when the Worker cannot start', async () => {
    const { exporter, sink, worker } = setup()
    exporter.show()
    exporter.start()
    await flush()
    worker.onerror?.({ message: 'no module' } as ErrorEvent)
    await flush()
    expect(exporter.phase).toBe('failed')
    expect(sink.aborted).toBe(true)
  })

  it('fails and stops rendering when a write fails (a full disk)', async () => {
    const { exporter, sink, worker } = setup()
    sink.failWrite = true
    exporter.show()
    exporter.start()
    await flush()
    worker.say(chunk(1000, [1]))
    await flush()
    expect(exporter.phase).toBe('failed')
    expect(exporter.error).toBe('export.writeFailed')
    expect(worker.terminated).toBe(true)
    expect(sink.aborted).toBe(true)
    // What the dead Worker would still say changes nothing.
    worker.say(done())
    await flush()
    expect(exporter.phase).toBe('failed')
  })

  it('fails when the file cannot be completed', async () => {
    const { exporter, sink, worker } = setup()
    sink.failFinish = true
    exporter.show()
    exporter.start()
    await flush()
    worker.say(done())
    await flush()
    expect(exporter.phase).toBe('failed')
    expect(exporter.error).toBe('export.writeFailed')
    expect(sink.aborted).toBe(true)
  })

  it('fails when the engine module cannot be fetched', async () => {
    const { exporter, sink } = setup({ module: Promise.reject(new Error('offline')) })
    exporter.show()
    exporter.start()
    await flush()
    expect(exporter.phase).toBe('failed')
    expect(sink.aborted).toBe(true)
  })

  it('cancels while rendering: the Worker is terminated, the file dropped, nothing more is heard', async () => {
    const { exporter, sink, worker } = setup()
    exporter.show()
    exporter.start()
    await flush()
    worker.say(chunk(50_000, [1]))
    exporter.cancel()
    await flush()
    expect(exporter.phase).toBe('options')
    expect(exporter.fraction).toBe(0)
    expect(worker.terminated).toBe(true)
    expect(sink.aborted).toBe(true)
    worker.say(chunk(100_000, [2]))
    worker.say(done())
    await flush()
    expect(exporter.phase).toBe('options')
    expect(exporter.result).toBeNull()
    expect(sink.header).toBeNull()
  })

  it('cancels while the file dialog is open: the file chosen afterwards is dropped', async () => {
    let choose: (choice: SinkChoice) => void = () => undefined
    const { exporter, deps, sink, worker } = setup()
    deps.pick = vi.fn(() => new Promise<SinkChoice>((resolve) => (choose = resolve)))
    exporter.show()
    exporter.start()
    await flush()
    expect(exporter.phase).toBe('picking')
    exporter.cancel()
    choose({ status: 'chosen', sink })
    await flush()
    expect(exporter.phase).toBe('options')
    expect(sink.aborted).toBe(true)
    expect(worker.started).toBeNull()
  })

  it('cancels while the project folder is awaited (a save under way): the file dialog never opens', async () => {
    let known: (folder: null) => void = () => undefined
    const { exporter, deps, host } = setup()
    host.folder = () => new Promise((resolve) => (known = resolve))
    deps.pick = vi.fn()
    exporter.show()
    exporter.start()
    await flush()
    exporter.cancel()
    known(null)
    await flush()
    expect(deps.pick).not.toHaveBeenCalled()
    expect(exporter.phase).toBe('options')
  })

  it('closing the dialog cancels a render under way', async () => {
    const { exporter, worker } = setup()
    exporter.show()
    exporter.start()
    await flush()
    exporter.close()
    expect(exporter.open).toBe(false)
    expect(worker.terminated).toBe(true)
  })

  it('acknowledges each chunk once it is written, never after a failure', async () => {
    const { exporter, sink, worker } = setup()
    exporter.show()
    exporter.start()
    await flush()
    worker.say(chunk(1000, [1]))
    worker.say(chunk(2000, [2]))
    await flush()
    expect(sink.written).toEqual([[1], [2]])
    expect(worker.acks).toBe(2)
    sink.failWrite = true
    worker.say(chunk(3000, [3]))
    await flush()
    expect(exporter.phase).toBe('failed')
    expect(worker.acks).toBe(2)
  })

  it('exports bars: the command carries them, the dialog checks them, the core is asked for them', async () => {
    const { exporter, host, commands } = setup()
    exporter.show()
    // The dialog starts on the whole song: from bar 1 to the last bar.
    expect(exporter.choices).toMatchObject({ region: 'song', fromBar: 1, toBar: 4 })
    exporter.choices.region = 'bars'
    exporter.choices.fromBar = 2
    exporter.choices.toBar = 3
    expect(exporter.barsValid).toBe(true)
    expect(exporter.canStart).toBe(true)
    exporter.start()
    await flush()
    expect(commands).toEqual([{ type: 'project.export_audio', region: 'bars', bit_depth: 'pcm24', sample_rate: 48_000, from_bar: 2, to_bar: 3 }])
    expect(host.job).toHaveBeenCalledWith({ region: 'bars', bit_depth: 'pcm24', sample_rate: 48_000, from_bar: 2, to_bar: 3 })
    // An agent's command brings its bars into the dialog.
    exporter.close()
    exporter.request({ region: 'bars', from_bar: 3, to_bar: 5 })
    expect(exporter.choices).toMatchObject({ region: 'bars', fromBar: 3, toBar: 5 })
    // Bars that make no range cannot be exported, and none is sent for the song.
    for (const [from, to] of [
      [0, 2],
      [3, 2],
      [1.5, 2],
      [1, Number.NaN],
    ]) {
      exporter.choices.fromBar = from
      exporter.choices.toBar = to
      expect(exporter.canStart, `${from} to ${to}`).toBe(false)
    }
    exporter.choices.region = 'song'
    expect(exporter.canStart).toBe(true)
  })

  it('says why a range is too long, from what the core answers', async () => {
    const tooLong = { status: 'refused', error: { code: 'limit', entity: 'export seconds', max: 1800 } } as unknown as ExportJob
    const { exporter, host } = setup({ refuse: true, job: tooLong })
    exporter.show()
    exporter.start()
    await flush()
    expect(host.job).toHaveBeenCalled()
    expect(exporter.error).toBe('export.tooLong')
    // The same refusal met when the core is asked for the render.
    const again = setup({ job: tooLong })
    again.exporter.show()
    again.exporter.start()
    await flush()
    expect(again.exporter.error).toBe('export.tooLong')
  })

  it('refuses a download too big to keep in memory, and writes a file of any size', async () => {
    // 20 minutes at 48 kHz, 24 bits: 346 MB; at 96 kHz float32: 1.8 GB.
    const big = (frames: number) => ready({ body_frames: frames })
    const small = setup({ job: big(20 * 60 * 48_000), canChoose: false })
    small.exporter.show()
    small.exporter.start()
    await flush()
    expect(small.exporter.phase).toBe('rendering')
    const huge = setup({ job: big(20 * 60 * 48_000), canChoose: false })
    huge.exporter.show({ bitDepth: 'float32', sampleRate: 96_000 })
    huge.exporter.start()
    await flush()
    expect(huge.exporter.phase).toBe('failed')
    expect(huge.exporter.error).toBe('export.tooBig')
    expect(huge.deps.pick).not.toHaveBeenCalled()
    // With a file dialog the same song goes to the file as it is made.
    const file = setup({ job: big(20 * 60 * 96_000) })
    file.exporter.show({ bitDepth: 'float32', sampleRate: 96_000 })
    file.exporter.start()
    await flush()
    expect(file.exporter.phase).toBe('rendering')
  })

  it('does not start a second export while one runs, and a request does not reset it', async () => {
    const { exporter, host } = setup()
    exporter.show()
    exporter.start()
    await flush()
    exporter.start()
    await flush()
    expect(host.job).toHaveBeenCalledTimes(1)
    exporter.request({ bit_depth: 'pcm16' })
    expect(exporter.phase).toBe('rendering')
    expect(exporter.choices.bitDepth).toBe('pcm24')
  })

  it('a new export after a finished one starts from a clean dialog', async () => {
    const { exporter, worker } = setup()
    exporter.show()
    exporter.start()
    await flush()
    worker.say(done())
    await flush()
    expect(exporter.phase).toBe('done')
    exporter.show()
    expect(exporter.phase).toBe('options')
    expect(exporter.result).toBeNull()
  })
})

describe('the export in Boost, written by the helper (#319)', () => {
  const doneBy = (id: number, over: Partial<Extract<HelperExportMessage, { type: 'export.done' }>> = {}): HelperExportMessage => ({
    type: 'export.done',
    id,
    path: 'exports/My- song-.wav',
    bytes: 720_044,
    written: 240_000,
    peak: 0.5,
    clipped: 0,
    reduction: 0,
    silenced: 0,
    tail_cut: false,
    missing: ['ab12'],
    ...over,
  })

  it('sends the job to the helper, opens no file dialog and shows where the helper saved the file', async () => {
    const helper = new FakeHelper()
    const { exporter, deps, worker } = setup({ helper })
    exporter.show()
    expect(exporter.inFolder).toBe(true)
    exporter.start()
    await flush()
    expect(deps.pick).not.toHaveBeenCalled()
    expect(worker.started).toBeNull()
    expect(exporter.phase).toBe('rendering')
    expect(helper.started).toHaveLength(1)
    const sent = helper.started[0]!
    expect(sent).toMatchObject({
      project: '01J0000000000000000000000A',
      name: 'My- song-',
      sample_rate: 48_000,
      bits: 24,
      body_frames: 192_000,
      lead_in_frames: 96_000,
    })
    // The job's own bytes, in standard base64.
    expect([...Uint8Array.from(atob(sent.setup), (c) => c.charCodeAt(0))]).toEqual([1, 2, 3])
    expect(atob(sent.start).charCodeAt(0)).toBe(5)
    expect(atob(sent.stop).charCodeAt(0)).toBe(4)
    helper.say({ type: 'export.progress', id: sent.id, rendered: 96_000, body: 192_000, tail: false })
    expect(exporter.fraction).toBe(0.5)
    helper.say({ type: 'export.progress', id: sent.id, rendered: 192_000, body: 192_000, tail: true })
    expect(exporter.tail).toBe(true)
    helper.say(doneBy(sent.id))
    expect(exporter.phase).toBe('done')
    expect(exporter.result).toMatchObject({ name: 'exports/My- song-.wav', kind: 'folder', bytes: 720_044, seconds: 5, missing: ['drums.wav'] })
    expect(helper.listener).toBeNull()
    expect(helper.cancelled).toEqual([])
  })

  it("cancels the helper's export and ignores what it still says", async () => {
    const helper = new FakeHelper()
    const { exporter } = setup({ helper })
    exporter.show()
    exporter.start()
    await flush()
    const id = helper.started[0]!.id
    exporter.cancel()
    expect(helper.cancelled).toEqual([id])
    expect(exporter.phase).toBe('options')
    // A late answer of the cancelled run changes nothing, and neither does the session's end.
    helper.say(doneBy(id))
    helper.say(null)
    expect(exporter.phase).toBe('options')
    expect(exporter.result).toBeNull()
    // The next run has its own number; an answer of the old one is not taken for it.
    exporter.start()
    await flush()
    const next = helper.started[1]!.id
    expect(next).not.toBe(id)
    helper.say(doneBy(id))
    expect(exporter.phase).toBe('rendering')
    helper.say(doneBy(next))
    expect(exporter.phase).toBe('done')
  })

  it('fails when the helper session ends or the helper refuses, with the matching message', async () => {
    const cases: [HelperExportMessage | null, string][] = [
      [null, 'export.helperLost'],
      [{ type: 'export.failed', id: 0, code: 'export.folder_changed', message: '' }, 'export.folderChanged'],
      [{ type: 'export.failed', id: 0, code: 'export.no_folder', message: '' }, 'export.folderChanged'],
      [{ type: 'export.failed', id: 0, code: 'export.write', message: 'path.io' }, 'export.writeFailed'],
      [{ type: 'export.failed', id: 0, code: 'export.busy', message: '' }, 'export.helperBusy'],
      [{ type: 'export.failed', id: 0, code: 'export.render', message: '' }, 'export.failed'],
      [{ type: 'export.failed', id: 0, code: 'export.invalid', message: '' }, 'export.failed'],
      // The helper cancelled on its own (its session was replaced).
      [{ type: 'export.failed', id: 0, code: 'export.cancelled', message: '' }, 'export.failed'],
    ]
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    for (const [message, key] of cases) {
      const helper = new FakeHelper()
      const { exporter } = setup({ helper })
      exporter.show()
      exporter.start()
      await flush()
      const id = helper.started[0]!.id
      helper.say(message ? { ...message, id } : null)
      expect(exporter.phase).toBe('failed')
      expect(exporter.error).toBe(key)
      // An end it said itself is not cancelled again.
      expect(helper.cancelled).toEqual([])
      expect(helper.listener).toBeNull()
    }
  })

  it('fails and cancels an export the helper stops talking about, never left on its progress bar', async () => {
    vi.useFakeTimers()
    try {
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      const helper = new FakeHelper()
      const { exporter } = setup({ helper })
      exporter.show()
      exporter.start()
      await vi.advanceTimersByTimeAsync(0)
      const id = helper.started[0]!.id
      // Its progress keeps the export alive.
      await vi.advanceTimersByTimeAsync(HELPER_SILENCE_MS - 1)
      helper.say({ type: 'export.progress', id, rendered: 1, body: 2, tail: false })
      await vi.advanceTimersByTimeAsync(HELPER_SILENCE_MS - 1)
      expect(exporter.phase).toBe('rendering')
      // Then nothing (a message the helper dropped): failed, and the helper told to stop.
      await vi.advanceTimersByTimeAsync(1)
      expect(exporter.phase).toBe('failed')
      expect(exporter.error).toBe('export.helperSilent')
      expect(helper.cancelled).toEqual([id])
      expect(helper.listener).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('renders in the page, with the file dialog, when the helper holds no folder or the job is too big to send', async () => {
    const { exporter, deps, worker } = setup({ helper: null })
    exporter.show()
    expect(exporter.inFolder).toBe(false)
    exporter.start()
    await flush()
    await flush()
    expect(deps.pick).toHaveBeenCalled()
    expect(worker.started).not.toBeNull()

    const helper = new FakeHelper()
    const big = ready()
    if (big.status === 'ready') big.setup = new Uint8Array(MAX_EXPORT_STREAM_BYTES + 1)
    const page = setup({ helper, job: big })
    page.exporter.show()
    page.exporter.start()
    await flush()
    await flush()
    expect(helper.started).toEqual([])
    expect(page.deps.pick).toHaveBeenCalled()
  })
})
