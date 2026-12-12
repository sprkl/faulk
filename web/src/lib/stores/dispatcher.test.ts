// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { NativeEngine, NoOutputError } from '../engine/native-engine'
import type { EngineEvents } from '../engine/engine'
import { AGENT_CONFIRM_MS, DESTRUCTIVE_COMMANDS, MAX_AUDIO_URL_BYTES, PROTOCOL_VERSION, SINGLE_SYNTH, type Command } from '../generated/protocol'
import { ImportError } from '../audio/import/abi'
import { STORAGE_GUARDED } from '../agents/guard'
import { DEFAULT_PARAMS } from '../params'
import { CoreError, ProjectCore, type FolderEntry } from '../project/core'
import { readFolder, SONG_FOLDER } from '../project/reference-folder'
import { CONTROL_RETRY_MS, LINK_IMPORT_KEPT_MS, OUTPUT_POLL_MS, REFUSAL_TOAST_MS } from './dispatcher'
import type { ControlEvents } from '../agents/control-link'
import { TOKEN_KEY } from './storage'
import type { PresetLibrary } from '../storage/presets'
import { inputNoteOff, inputNoteOn } from '../synth-commands'

const pairHelper = vi.fn()
type Probe = { status: 'absent' } | { status: 'available'; audioOutput: boolean }
const probeHelper = vi.fn<() => Promise<Probe>>(() => Promise.resolve({ status: 'available', audioOutput: true }))
vi.mock('../engine/helper-client', () => ({
  pairHelper: (code: string) => pairHelper(code),
  probeHelper: () => probeHelper(),
}))
interface FakeWeb {
  kind: 'web'
  send: ReturnType<typeof vi.fn>
  push: ReturnType<typeof vi.fn>
  status: () => object
  frameAt: Mock<(timeStamp?: number) => number | null>
  suspend: Mock<() => Promise<void>>
  resume: Mock<() => Promise<void>>
  close: ReturnType<typeof vi.fn>
}
let webEvents: EngineEvents | null = null
let webs: FakeWeb[] = []
vi.mock('../engine/web-engine', () => ({
  WebEngine: {
    create: (events: EngineEvents) => {
      webEvents = events
      const web: FakeWeb = {
        kind: 'web',
        send: vi.fn(),
        push: vi.fn(),
        status: () => ({ sampleRate: 48000, bufferFrames: 128, estimatedLatencyMs: null }),
        // 48 frames per millisecond of the performance clock, from 0.
        frameAt: vi.fn((timeStamp?: number) => (timeStamp === undefined ? null : Math.round(timeStamp * 48))),
        suspend: vi.fn(() => Promise.resolve()),
        resume: vi.fn(() => Promise.resolve()),
        close: vi.fn(() => Promise.resolve()),
      }
      webs.push(web)
      return Promise.resolve(web)
    },
  },
}))
// The project core runs for real (the module built from crates/project-wasm).
vi.mock('../project/core', async (original) => ({
  ...(await original<typeof import('../project/core')>()),
  coreModule: () => import('node:fs').then((fs) => WebAssembly.compile(fs.readFileSync(`${process.cwd()}/src/lib/project/wasm/project.wasm`))),
}))
let nativeEvents: EngineEvents | null = null
let nativeEngine: {
  kind: 'native'
  status: object
  update?: object | null
  epoch: number
  send: ReturnType<typeof vi.fn>
  push: ReturnType<typeof vi.fn>
  /** `live.routing` (#598); a test that leaves it out gets a stub. */
  route?: ReturnType<typeof vi.fn>
  /** `folder.open` / `folder.close` and `folder.choose` (AU-7); a test that leaves them out gets stubs. */
  place?: ReturnType<typeof vi.fn>
  chooseFolder?: ReturnType<typeof vi.fn>
  /** What the hello announced (#319: `export`). */
  capabilities?: { midi: boolean; disk: boolean; export: boolean; import?: boolean } | null
  exportStart?: ReturnType<typeof vi.fn>
  exportCancel?: ReturnType<typeof vi.fn>
  /** The helper's import (#778). */
  importChoose?: ReturnType<typeof vi.fn>
  importStart?: ReturnType<typeof vi.fn>
  importCancel?: ReturnType<typeof vi.fn>
  close: ReturnType<typeof vi.fn>
} | null = null
/** The engine bytes the helper was sent since its `from`th send (BO-1: what a command means for its engine). */
const helperBytesSince = (from: number) => nativeEngine!.send.mock.calls.slice(from).reduce((n, call) => n + (call[1] as Uint8Array).length, 0)
vi.mock('../engine/native-engine', () => ({
  NoOutputError: class NoOutputError extends Error {},
  NativeEngine: {
    connect: (_token: string, events: EngineEvents) => {
      nativeEvents = events
      if (nativeEngine) {
        nativeEngine.route ??= vi.fn()
        nativeEngine.place ??= vi.fn()
        nativeEngine.chooseFolder ??= vi.fn()
        nativeEngine.exportStart ??= vi.fn()
        nativeEngine.exportCancel ??= vi.fn()
        nativeEngine.importChoose ??= vi.fn()
        nativeEngine.importStart ??= vi.fn()
        nativeEngine.importCancel ??= vi.fn()
      }
      return nativeEngine ? Promise.resolve(nativeEngine) : Promise.reject(new Error('no helper in tests'))
    },
  },
}))
// The control link (#608): every `open` is recorded with the events it was given; it opens unless a test says otherwise.
interface FakeControl {
  token: string
  events: ControlEvents
  close: Mock<() => void>
  front: Mock<() => void>
}
const controls: FakeControl[] = []
const controlOpen = vi.fn<(token: string, events: ControlEvents) => Promise<FakeControl>>((token, events) => {
  const link: FakeControl = { token, events, close: vi.fn(), front: vi.fn() }
  controls.push(link)
  return Promise.resolve(link)
})
vi.mock('../agents/control-link', () => ({
  ControlLink: { open: (token: string, events: ControlEvents) => controlOpen(token, events) },
  ControlTimeout: class ControlTimeout extends Error {},
  ControlIncompatible: class ControlIncompatible extends Error {
    constructor(readonly protocol: number) {
      super('incompatible')
    }
  },
}))
// Web MIDI is off, except in the tests that turn it on: then `releaseAll` is what the test controls.
let midiOn = false
let midiReleaseAll: () => Promise<void> = () => Promise.resolve()
vi.mock('../midi/web-midi', () => ({
  WebMidiHost: class {
    static supported = () => midiOn
    enable = () => Promise.resolve(true)
    releaseAll = () => midiReleaseAll()
    select = vi.fn()
    refresh = vi.fn()
  },
}))

const { createStores } = await import('./index')

/** An engine report as far as the dispatcher reads it, with `silencedFrames` (#667). */
const silencedReport = (silencedFrames: number) =>
  ({
    seq: 2,
    epoch: 1,
    transport: 'stopped',
    cpuLoad: null,
    cpuPeak: null,
    liveOverflows: 0,
    silencedFrames,
    voices: 0,
    tracks: [],
    master: { peakL: 0, peakR: 0, rmsL: 0, rmsR: 0, gainReductionDb: 0 },
    clips: [],
    held: [],
    recordTake: 0,
    recordTotal: 0,
    recordDropped: 0,
    recordCapturing: false,
    recorded: [],
  }) as never

const newSession = () => createStores('arrangement', 'devices')

function address(hash: string) {
  const location = { hash, pathname: '/app', search: '' } as Location
  const clear = vi.fn<(url: string) => void>()
  return { location, clear }
}

describe('pairing link in the session', () => {
  beforeEach(() => {
    pairHelper.mockReset()
    pairHelper.mockResolvedValue({ status: 'refused', attemptsLeft: 4 })
  })

  it('keeps the code until audio starts, then pairs once', async () => {
    const session = newSession()
    const { location, clear } = address('#pair=12345678')
    session.dispatcher.takePairLink(location, clear)
    expect(clear).toHaveBeenCalledWith('/app')
    expect(session.engine.pendingPairCode).toBe('12345678')
    expect(pairHelper).not.toHaveBeenCalled()

    await session.dispatcher.start()
    expect(pairHelper).toHaveBeenCalledTimes(1)
    expect(pairHelper).toHaveBeenCalledWith('12345678')
    expect(session.engine.pendingPairCode).toBeNull()
  })

  it('pairs at once when audio already runs', async () => {
    const session = newSession()
    await session.dispatcher.start()
    const { location, clear } = address('#pair=87654321')
    session.dispatcher.takePairLink(location, clear)
    await vi.waitFor(() => expect(pairHelper).toHaveBeenCalledWith('87654321'))
    expect(session.engine.pendingPairCode).toBeNull()
  })

  it('reports a pairing failure as such, not as an audio start failure', async () => {
    pairHelper.mockResolvedValue({ status: 'failed' })
    const session = newSession()
    const { location, clear } = address('#pair=12345678')
    session.dispatcher.takePairLink(location, clear)
    await session.dispatcher.start()
    expect(session.engine.started).toBe(true)
    expect(session.engine.notice).toBeNull()
    expect(session.engine.pairingMessage).toEqual({ key: 'helper.failed' })
  })

  it('keeps the audio started when pairing throws unexpectedly', async () => {
    pairHelper.mockRejectedValue(new Error('boom'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const session = newSession()
    const { location, clear } = address('#pair=12345678')
    session.dispatcher.takePairLink(location, clear)
    await session.dispatcher.start()
    expect(session.engine.started).toBe(true)
    expect(session.engine.notice).toBeNull()
    expect(session.engine.pairingMessage).toEqual({ key: 'helper.failed' })
  })

  it('reports a pairing failure on a link that arrives after the start', async () => {
    pairHelper.mockRejectedValue(new Error('boom'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const session = newSession()
    await session.dispatcher.start()
    const { location, clear } = address('#pair=87654321')
    session.dispatcher.takePairLink(location, clear)
    await vi.waitFor(() => expect(session.engine.pairingMessage).toEqual({ key: 'helper.failed' }))
    expect(session.engine.started).toBe(true)
  })

  it('ignores an invalid or missing link', async () => {
    const session = newSession()
    session.dispatcher.takePairLink(...(Object.values(address('#pair=12')) as [Location, (url: string) => void]))
    session.dispatcher.takePairLink(...(Object.values(address('')) as [Location, (url: string) => void]))
    expect(session.engine.pendingPairCode).toBeNull()
    await session.dispatcher.start()
    expect(pairHelper).not.toHaveBeenCalled()
  })
})

describe('probing again once the browser allows local access', () => {
  beforeEach(() => {
    probeHelper.mockReset()
    probeHelper.mockResolvedValue({ status: 'available', audioOutput: true })
  })

  it('probes again when the last probe found nothing', async () => {
    const session = newSession()
    probeHelper.mockResolvedValueOnce({ status: 'absent' })
    await session.dispatcher.checkHelper()
    expect(session.engine.helper).toBe('absent')
    void session.dispatcher.onLocalAccessGranted()
    await vi.waitFor(() => expect(session.engine.helper).toBe('available'))
    expect(probeHelper).toHaveBeenCalledTimes(2)
  })

  it('lets the newer probe decide when the probe behind the prompt gives up later', async () => {
    const session = newSession()
    let giveUp: (p: Probe) => void = () => {}
    probeHelper.mockReturnValueOnce(new Promise<Probe>((r) => (giveUp = r)))
    const first = session.dispatcher.checkHelper()
    expect(session.engine.helper).toBe('checking')
    void session.dispatcher.onLocalAccessGranted()
    await vi.waitFor(() => expect(session.engine.helper).toBe('available'))
    giveUp({ status: 'absent' })
    await first
    expect(session.engine.helper).toBe('available')
  })

  it('returns what an older probe found even when a newer probe decides the state', async () => {
    const session = newSession()
    let answer: (p: Probe) => void = () => {}
    probeHelper.mockReturnValueOnce(new Promise<Probe>((r) => (answer = r)))
    probeHelper.mockReturnValueOnce(new Promise<Probe>(() => {}))
    const older = session.dispatcher.checkHelper()
    void session.dispatcher.onLocalAccessGranted()
    answer({ status: 'available', audioOutput: true })
    expect(await older).toBe('available')
    expect(session.engine.helper).toBe('checking')
  })

  it('does not probe when the helper is already found', async () => {
    const session = newSession()
    await session.dispatcher.checkHelper()
    expect(session.engine.helper).toBe('available')
    void session.dispatcher.onLocalAccessGranted()
    expect(probeHelper).toHaveBeenCalledTimes(1)
  })
})

describe('a pairing link that could not reach the helper behind the prompt', () => {
  beforeEach(() => {
    probeHelper.mockReset()
    probeHelper.mockResolvedValue({ status: 'available', audioOutput: true })
    pairHelper.mockReset()
    localStorage.clear()
  })

  async function startedWithFailedLink() {
    probeHelper.mockResolvedValueOnce({ status: 'absent' })
    pairHelper.mockResolvedValueOnce({ status: 'failed' })
    const session = newSession()
    await session.dispatcher.checkHelper()
    const { location, clear } = address('#pair=12345678')
    session.dispatcher.takePairLink(location, clear)
    await session.dispatcher.start()
    expect(session.engine.pairingMessage).toEqual({ key: 'helper.failed' })
    return session
  }

  it('pairs again with the same code once access is granted and the helper is found', async () => {
    const session = await startedWithFailedLink()
    pairHelper.mockResolvedValueOnce({ status: 'refused', attemptsLeft: 4 })
    await session.dispatcher.onLocalAccessGranted()
    expect(pairHelper).toHaveBeenCalledTimes(2)
    expect(pairHelper).toHaveBeenLastCalledWith('12345678')
  })

  it('tries the code only once more', async () => {
    const session = await startedWithFailedLink()
    pairHelper.mockResolvedValueOnce({ status: 'refused', attemptsLeft: 4 })
    await session.dispatcher.onLocalAccessGranted()
    session.engine.helper = 'absent'
    await session.dispatcher.onLocalAccessGranted()
    expect(pairHelper).toHaveBeenCalledTimes(2)
  })

  it('does not retry a code the helper refused', async () => {
    probeHelper.mockResolvedValueOnce({ status: 'absent' })
    pairHelper.mockResolvedValueOnce({ status: 'refused', attemptsLeft: 4 })
    const session = newSession()
    await session.dispatcher.checkHelper()
    const { location, clear } = address('#pair=12345678')
    session.dispatcher.takePairLink(location, clear)
    await session.dispatcher.start()
    await session.dispatcher.onLocalAccessGranted()
    expect(pairHelper).toHaveBeenCalledTimes(1)
  })

  it('does not retry while the helper is still out of reach', async () => {
    const session = await startedWithFailedLink()
    probeHelper.mockResolvedValueOnce({ status: 'absent' })
    await session.dispatcher.onLocalAccessGranted()
    expect(pairHelper).toHaveBeenCalledTimes(1)
  })
})

const SYNTH_TRACK = '00000000000000000000000001'
const SYNTH_DEVICE = '00000000000000000000000002'
const setParamCommand = (param: string, value: number) => ({ type: 'device.set_param', device: SYNTH_DEVICE, param, value }) as Command
const noteOn = (note: number) => ({ type: 'live.note_on', track: SYNTH_TRACK, note, velocity: 100 }) as Command
const firstParam = Object.keys(DEFAULT_PARAMS)[0] as keyof typeof DEFAULT_PARAMS

describe('running commands through the project core', () => {
  beforeEach(() => {
    webs = []
    nativeEngine = null
    midiOn = false
    midiReleaseAll = () => Promise.resolve()
    localStorage.clear()
  })

  it('does nothing before audio starts', () => {
    const session = newSession()
    session.dispatcher.run(noteOn(60))
    expect(session.engine.activeNotes).toEqual([])
  })

  it('sets the engine up from the project and feeds the store from events', async () => {
    const session = newSession()
    await session.dispatcher.start()
    expect(webs[0].push).toHaveBeenCalledTimes(1)
    expect(webs[0].push.mock.calls[0][0].length).toBeGreaterThan(0)
    session.dispatcher.run(setParamCommand(firstParam, 0.123))
    expect(session.project.params[firstParam]).toBe(0.123)
    expect(session.project.canUndo).toBe(true)
    const [command, bytes] = webs[0].send.mock.calls.at(-1)!
    expect(command.type).toBe('device.set_param')
    expect(bytes.length).toBeGreaterThan(0)
  })

  it('shows the slots the engine holds the tracks in, again after each snapshot (the launch grid reads the engine by them)', async () => {
    const session = newSession()
    await session.dispatcher.start()
    expect(session.project.view?.slots).toEqual({
      epoch: 1,
      tracks: { [SINGLE_SYNTH.track]: 0 },
      scenes: {},
      // The instrument sits past the band of MIDI effect slots (#219: 16 of them).
      devices: { [SINGLE_SYNTH.device]: { track: 0, slot: 16 } },
    })
    webEvents?.onStreamRefused?.(-3, 128)
    await session.dispatcher.start()
    expect(session.project.view?.slots.epoch).toBe(2)
    expect(session.project.view?.slots.tracks).toEqual({ [SINGLE_SYNTH.track]: 0 })
  })

  it('sends a played note as engine bytes and shows it sounding', async () => {
    const session = newSession()
    await session.dispatcher.start()
    session.dispatcher.run(noteOn(60))
    expect(webs[0].send.mock.calls.at(-1)![1].length).toBeGreaterThan(0)
    expect(session.engine.activeNotes).toEqual([60])
  })

  it('sends nothing for a command the project refuses', async () => {
    const session = newSession()
    await session.dispatcher.start()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const before = webs[0].send.mock.calls.length
    session.dispatcher.run({ type: 'device.set_param', device: '00000000000000000000000009', param: firstParam, value: 1 } as Command)
    expect(webs[0].send.mock.calls.length).toBe(before)
    expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam])
  })

  describe('a command the core refuses', () => {
    const missing = { type: 'track.rename', track: '00000000000000000000000009', name: 'x' } as Command
    const quiet = () => vi.spyOn(console, 'warn').mockImplementation(() => {})

    it('is shown to the user by its code, and nothing else changes', async () => {
      const warn = quiet()
      const session = newSession()
      await session.dispatcher.start()
      const before = webs[0].send.mock.calls.length
      expect(session.engine.refusal).toBeNull()
      session.dispatcher.run(missing)
      expect(session.engine.refusal).toMatchObject({ key: 'refusal.not_found', count: 1 })
      expect(webs[0].send.mock.calls.length).toBe(before)
      warn.mockRestore()
    })

    it('replaces the toast, counts the same refusal, and goes away after a while', async () => {
      const warn = quiet()
      const session = newSession()
      await session.dispatcher.start()
      vi.useFakeTimers()
      try {
        session.dispatcher.run(missing)
        session.dispatcher.run(missing)
        session.dispatcher.run(missing)
        expect(session.engine.refusal).toMatchObject({ key: 'refusal.not_found', count: 3 })
        // A malformed command is a page bug, not a refusal of the core: the toast is left as it is.
        session.dispatcher.run({ type: 'nope' } as unknown as Command)
        expect(session.engine.refusal).toMatchObject({ key: 'refusal.not_found', count: 3 })
        vi.advanceTimersByTime(REFUSAL_TOAST_MS - 1)
        expect(session.engine.refusal).not.toBeNull()
        // A new refusal restarts the delay.
        session.dispatcher.run(missing)
        vi.advanceTimersByTime(REFUSAL_TOAST_MS - 1)
        expect(session.engine.refusal).toMatchObject({ count: 4 })
        vi.advanceTimersByTime(1)
        expect(session.engine.refusal).toBeNull()
        // After the delay the count starts over.
        session.dispatcher.run(missing)
        expect(session.engine.refusal).toMatchObject({ count: 1 })
      } finally {
        vi.useRealTimers()
      }
      warn.mockRestore()
    })

    it('shows nothing for a caller that reports the refusal itself (quiet)', async () => {
      const warn = quiet()
      const session = newSession()
      await session.dispatcher.start()
      session.dispatcher.run({ type: 'history.begin_group' } as Command)
      // An undo during an open group is refused; shown unless the caller asked for quiet.
      session.dispatcher.run({ type: 'history.undo' } as Command, { quiet: true })
      expect(session.engine.refusal).toBeNull()
      session.dispatcher.run({ type: 'history.undo' } as Command)
      expect(session.engine.refusal).toMatchObject({ key: 'refusal.invalid' })
      warn.mockRestore()
    })

    it('shows nothing for a command that applies, and nothing for a malformed one', async () => {
      const warn = quiet()
      const session = newSession()
      await session.dispatcher.start()
      session.dispatcher.run(setParamCommand(firstParam, 0.4))
      session.dispatcher.run({ type: 'nope' } as unknown as Command)
      expect(session.engine.refusal).toBeNull()
      warn.mockRestore()
    })
  })

  it('stops the engine on a refused stream, shows the error, and restarts from a snapshot that keeps the project', async () => {
    const session = newSession()
    await session.dispatcher.start()
    session.dispatcher.run(setParamCommand(firstParam, 0.321))
    webEvents?.onStreamRefused?.(-3, 128)
    expect(session.engine.streamError).toEqual({ code: -3, at: 128 })
    expect(session.engine.started).toBe(false)
    expect(webs[0].close).toHaveBeenCalledTimes(1)
    // A second report from the same engine changes nothing and does not close it again.
    webEvents?.onStreamRefused?.(-3, 129)
    expect(webs[0].close).toHaveBeenCalledTimes(1)
    // Commands with no engine are not applied.
    session.dispatcher.run(setParamCommand(firstParam, 0.9))
    expect(session.project.params[firstParam]).toBe(0.321)

    await session.dispatcher.start()
    expect(session.engine.streamError).toBeNull()
    expect(session.engine.started).toBe(true)
    expect(webs).toHaveLength(2)
    expect(webs[1].push).toHaveBeenCalledTimes(1)
    expect(session.project.params[firstParam]).toBe(0.321)
  })

  it('ignores a refusal reported late by the engine that was stopped', async () => {
    const session = newSession()
    await session.dispatcher.start()
    const oldEvents = webEvents!
    oldEvents.onStreamRefused?.(-3, 0)
    await session.dispatcher.start()
    oldEvents.onStreamRefused?.(-3, 0)
    expect(session.engine.streamError).toBeNull()
    expect(session.engine.started).toBe(true)
    expect(webs[1].close).not.toHaveBeenCalled()
  })

  it('sends the all-sound-off command to the engine as it is (the double-click on Stop)', async () => {
    const session = newSession()
    await session.dispatcher.start()
    session.dispatcher.run({ type: 'live.all_sound_off' })
    expect(webs[0].send.mock.calls.at(-1)![0]).toEqual({ type: 'live.all_sound_off' })
  })

  it('keeps the helper in step in Boost mode and catches the Web engine up by snapshot on return', async () => {
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    // The helper's engine outlives pages: it is ahead of this page's core.
    nativeEngine.epoch = 40
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    session.dispatcher.run(setParamCommand(firstParam, 0.4))
    await session.dispatcher.enterBoost()
    expect(session.engine.mode).toBe('native')
    // The helper's engine starts from the page's project: one snapshot, a Reset newer than its epoch (BO-1).
    expect(nativeEngine.push).toHaveBeenCalledTimes(1)
    const snapshot = nativeEngine.push.mock.calls[0][0] as Uint8Array
    expect(snapshot[2] | (snapshot[3] << 8)).toBe(0) // the tag of `Reset`
    expect(snapshot[4] | (snapshot[5] << 8)).toBe(41)
    expect(session.project.view?.slots.epoch).toBe(41)
    // Held notes are released on the Web side before it is suspended.
    expect(webs[0].send.mock.calls.at(-1)![0].type).toBe('live.all_notes_off')
    const pushes = webs[0].push.mock.calls.length
    session.dispatcher.run(setParamCommand(firstParam, 0.5))
    // The helper gets the command's engine bytes, in the snapshot's epoch.
    const [command, bytes] = nativeEngine.send.mock.calls.at(-1)! as [Command, Uint8Array]
    expect(command).toMatchObject({ type: 'device.set_param', value: 0.5 })
    expect(bytes.length).toBeGreaterThan(0)
    expect(bytes[4] | (bytes[5] << 8)).toBe(41)
    expect(webs[0].push.mock.calls.length).toBe(pushes)
    expect(webs[0].send.mock.calls.at(-1)![0].type).not.toBe('device.set_param')

    await session.dispatcher.enterWeb()
    expect(webs[0].push.mock.calls.length).toBe(pushes + 1)
    expect(session.engine.mode).toBe('web')
    expect(session.project.params[firstParam]).toBe(0.5)
  })

  it('forgets the frames silenced by a Web engine it stopped, and a new one counts from 0 (#667)', async () => {
    const session = newSession()
    await session.dispatcher.start()
    webEvents!.onFeedback(silencedReport(5))
    expect(session.engine.silencedFrames).toBe(5)
    webEvents!.onStreamRefused?.(-3, 0)
    expect(session.engine.silencedFrames).toBe(0)
    await session.dispatcher.start()
    webEvents!.onFeedback(silencedReport(2))
    expect(session.engine.silencedFrames).toBe(2)
  })

  it('says the output stalled only for the Web engine that plays: cleared by Boost, by a stopped engine, never set by an old one (#810)', async () => {
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    const web = webEvents!
    web.onOutputStall?.(true)
    expect(session.engine.outputStalled).toBe(true)
    web.onOutputStall?.(false)
    expect(session.engine.outputStalled).toBe(false)
    // Stalled, then Boost: the helper plays, the word goes, and the suspended Web engine's late words change nothing.
    web.onOutputStall?.(true)
    await session.dispatcher.enterBoost()
    expect(session.engine.mode).toBe('native')
    expect(session.engine.outputStalled).toBe(false)
    web.onOutputStall?.(true)
    expect(session.engine.outputStalled).toBe(false)
    // Back to Web while its output is still stalled: the store takes the engine's own word again (its detector saw no
    // change to tell), and the engine's later words are heard.
    ;(webs[0] as FakeWeb & { outputStalled?: boolean }).outputStalled = true
    await session.dispatcher.enterWeb()
    expect(session.engine.outputStalled).toBe(true)
    web.onOutputStall?.(false)
    expect(session.engine.outputStalled).toBe(false)
    ;(webs[0] as FakeWeb & { outputStalled?: boolean }).outputStalled = false
    web.onOutputStall?.(true)
    expect(session.engine.outputStalled).toBe(true)
    // A stopped engine (refused stream) takes its word with it; a new engine starts clear, and the old one is not heard.
    web.onStreamRefused?.(-3, 0)
    expect(session.engine.outputStalled).toBe(false)
    await session.dispatcher.start()
    web.onOutputStall?.(true)
    expect(session.engine.outputStalled).toBe(false)
    webEvents!.onOutputStall?.(true)
    expect(session.engine.outputStalled).toBe(true)
  })

  it('says the engine stopped responding only for the Web engine that plays: cleared by Boost, by a stopped engine, never set by an old one (#877)', async () => {
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    const web = webEvents!
    web.onEngineStall?.(true)
    expect(session.engine.engineStalled).toBe(true)
    web.onEngineStall?.(false)
    expect(session.engine.engineStalled).toBe(false)
    // Stalled, then Boost: the word goes, and the suspended engine's late words change nothing.
    web.onEngineStall?.(true)
    await session.dispatcher.enterBoost()
    expect(session.engine.engineStalled).toBe(false)
    web.onEngineStall?.(true)
    expect(session.engine.engineStalled).toBe(false)
    // Back to Web: the store takes the engine's own word again.
    ;(webs[0] as FakeWeb & { engineStalled?: boolean }).engineStalled = true
    await session.dispatcher.enterWeb()
    expect(session.engine.engineStalled).toBe(true)
    web.onEngineStall?.(false)
    expect(session.engine.engineStalled).toBe(false)
    ;(webs[0] as FakeWeb & { engineStalled?: boolean }).engineStalled = false
    // A stopped engine (refused stream) takes its word with it; the old one is not heard by the new one.
    web.onEngineStall?.(true)
    web.onStreamRefused?.(-3, 0)
    expect(session.engine.engineStalled).toBe(false)
    await session.dispatcher.start()
    web.onEngineStall?.(true)
    expect(session.engine.engineStalled).toBe(false)
    webEvents!.onEngineStall?.(true)
    expect(session.engine.engineStalled).toBe(true)
  })

  it('restarts a Web engine that stopped responding: a new engine from a snapshot, the word cleared, the old one not heard (#877)', async () => {
    const session = newSession()
    // Nothing to restart before audio starts.
    await session.dispatcher.restartWeb()
    expect(webs).toHaveLength(0)
    await session.dispatcher.start()
    const old = webEvents!
    old.onEngineStall?.(true)
    expect(session.engine.engineStalled).toBe(true)
    // A close that never settles (a stuck context) does not hold the restart back.
    const never = new Promise<void>(() => {})
    webs[0]!.close.mockReturnValue(never)
    await session.dispatcher.restartWeb()
    expect(webs).toHaveLength(2)
    expect(webs[0]!.close).toHaveBeenCalledTimes(1)
    expect(session.engine.started).toBe(true)
    expect(session.engine.engineStalled).toBe(false)
    expect(session.engine.streamError).toBeNull()
    // The new engine starts from the project's snapshot.
    expect(webs[1]!.push).toHaveBeenCalled()
    old.onEngineStall?.(true)
    expect(session.engine.engineStalled).toBe(false)
    webEvents!.onEngineStall?.(true)
    expect(session.engine.engineStalled).toBe(true)
  })

  it('does not restart the Web engine while the helper plays (#877)', async () => {
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    await session.dispatcher.enterBoost()
    await session.dispatcher.restartWeb()
    expect(webs).toHaveLength(1)
    expect(webs[0]!.close).not.toHaveBeenCalled()
  })

  it('shows the frames silenced by the engine that plays: from 0 in Web, from its first report for a helper (#667)', async () => {
    const report = silencedReport
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    const web = webEvents!
    // The page's own engine counts from 0: its first report already counts.
    web.onFeedback(report(3))
    expect(session.engine.silencedFrames).toBe(3)
    // The helper's engine silenced 500 frames for an earlier page: not this one's.
    await session.dispatcher.enterBoost()
    const native = nativeEvents!
    native.onFeedback(report(500))
    expect(session.engine.silencedFrames).toBe(0)
    native.onFeedback(report(503))
    expect(session.engine.silencedFrames).toBe(3)
    // A report of the suspended Web engine changes nothing while the helper plays.
    web.onFeedback(report(9))
    expect(session.engine.silencedFrames).toBe(3)
    // A count below the base: the helper built a new engine, counted from 0.
    native.onFeedback(report(2))
    expect(session.engine.silencedFrames).toBe(2)
    // Back to Web: the same Web engine, its own count (3 silenced in it before Boost, 9 since).
    await session.dispatcher.enterWeb()
    web.onFeedback(report(9))
    expect(session.engine.silencedFrames).toBe(9)
  })

  it("keeps the helper's update state while its session is current, and forgets it in Web mode (#515)", async () => {
    const first = { current: '0.1.11', checkedAt: null, status: { state: 'checking' as const } }
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      update: first,
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    expect(session.engine.helperUpdate).toBeNull()
    await session.dispatcher.enterBoost()
    // The state the helper sent before its session became current.
    expect(session.engine.helperUpdate).toEqual(first)
    const events = nativeEvents!
    const ready = { current: '0.1.11', checkedAt: 1793665000, status: { state: 'ready' as const, version: '0.1.12' } }
    events.onHelperUpdate!(ready)
    expect(session.engine.helperUpdate).toEqual(ready)
    await session.dispatcher.enterWeb()
    expect(session.engine.helperUpdate).toBeNull()
    // A late message of the closed session changes nothing.
    events.onHelperUpdate!(first)
    expect(session.engine.helperUpdate).toBeNull()
  })

  describe.each([
    ['the button', false],
    ['the helper being lost', true],
  ])('a note played while the page goes back to Web, by %s (#262)', (_, lost) => {
    it('reaches the Web engine after its snapshot, which would otherwise wipe it', async () => {
      let finishClose: () => void = () => {}
      let finishResume: () => void = () => {}
      nativeEngine = {
        kind: 'native',
        status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
        send: vi.fn(),
        push: vi.fn(),
        epoch: 0,
        close: vi.fn(() => new Promise<void>((resolve) => (finishClose = resolve))),
      }
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      await session.dispatcher.enterBoost()
      webs[0].resume.mockImplementation(() => new Promise<void>((resolve) => (finishResume = resolve)))
      const pushesBefore = webs[0].push.mock.calls.length
      if (lost) nativeEvents!.onClosed?.()
      const back = lost ? Promise.resolve() : session.dispatcher.enterWeb()
      // The key goes down while the switch is under way: the audio context is still resuming.
      session.dispatcher.run(noteOn(60))
      expect(session.engine.mode).toBe('web')
      expect(nativeEngine.send.mock.calls.some(([c]) => c.type === 'live.note_on')).toBe(false)
      const snapshot = webs[0].push.mock.invocationCallOrder[pushesBefore]
      const note = webs[0].send.mock.invocationCallOrder.at(-1)!
      expect(snapshot).toBeDefined()
      expect(note).toBeGreaterThan(snapshot)
      expect(webs[0].send.mock.calls.at(-1)![0].type).toBe('live.note_on')
      // The switch still finishes: the helper closes, the audio context resumes.
      finishClose()
      await vi.waitFor(() => expect(webs[0].resume).toHaveBeenCalled())
      finishResume()
      await back
      expect(webs[0].push.mock.calls.length).toBe(pushesBefore + 1)
    })
  })

  it('takes a new snapshot when the helper is lost after Boost was entered again during the switch', async () => {
    const resumes: (() => void)[] = []
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    await session.dispatcher.enterBoost()
    webs[0].resume.mockImplementation(() => new Promise<void>((resolve) => resumes.push(resolve)))
    const first = session.dispatcher.enterWeb()
    await session.dispatcher.enterBoost()
    expect(session.engine.mode).toBe('native')
    const pushes = webs[0].push.mock.calls.length
    nativeEvents!.onClosed?.()
    expect(webs[0].push.mock.calls.length).toBe(pushes + 1)
    expect(session.engine.mode).toBe('web')
    resumes.forEach((resume) => resume())
    await first
  })

  it('joins a switch to Web already under way instead of taking a second snapshot', async () => {
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    await session.dispatcher.enterBoost()
    const pushesBefore = webs[0].push.mock.calls.length
    await Promise.all([session.dispatcher.enterWeb(), session.dispatcher.enterWeb()])
    expect(webs[0].push.mock.calls.length).toBe(pushesBefore + 1)
  })

  describe('Boost failure paths (#272)', () => {
    const boostEngine = () =>
      (nativeEngine = {
        kind: 'native',
        status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
        send: vi.fn(),
        push: vi.fn(),
        epoch: 0,
        close: vi.fn(() => Promise.resolve()),
      })

    it('leaves the Web engine alone when the helper cannot be reached: a held note is neither released nor re-sent as a snapshot', async () => {
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      session.dispatcher.run(noteOn(60))
      const pushes = webs[0].push.mock.calls.length
      const sends = webs[0].send.mock.calls.length
      await session.dispatcher.enterBoost()
      expect(webs[0].push.mock.calls.length).toBe(pushes)
      expect(webs[0].send.mock.calls.length).toBe(sends)
      expect(webs[0].suspend).not.toHaveBeenCalled()
      expect(session.engine.mode).toBe('web')
      expect(session.engine.activeNotes).toEqual([60])
    })

    it('stamps a played note with the Web engine frame of its time, and not in Boost (#499)', async () => {
      const native = boostEngine()
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      session.dispatcher.runPlayed(inputNoteOn(60, 100), 1000)
      expect(webs[0].frameAt).toHaveBeenCalledWith(1000)
      expect(webs[0].send.mock.calls.at(-1)![0]).toEqual({ type: 'live.input_note_on', note: 60, velocity: 100, frame: 48_000 })
      session.dispatcher.runPlayed(inputNoteOff(60), 1500)
      expect(webs[0].send.mock.calls.at(-1)![0]).toEqual({ type: 'live.input_note_off', note: 60, frame: 72_000 })
      // No time (an event without one): no stamp.
      session.dispatcher.runPlayed(inputNoteOn(62, 100))
      expect(webs[0].send.mock.calls.at(-1)![0]).toEqual(inputNoteOn(62, 100))
      session.dispatcher.runPlayed(inputNoteOff(62))
      await session.dispatcher.enterBoost()
      expect(session.engine.mode).toBe('native')
      const asked = webs[0].frameAt.mock.calls.length
      session.dispatcher.runPlayed(inputNoteOn(64, 100), 2000)
      expect(native.send.mock.calls.at(-1)![0]).toEqual(inputNoteOn(64, 100))
      expect(webs[0].frameAt.mock.calls.length).toBe(asked)
    })

    it('opens one helper session when Boost is asked twice while connecting', async () => {
      const native = boostEngine()
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      const connect = vi.spyOn(NativeEngine, 'connect')
      await Promise.all([session.dispatcher.enterBoost(), session.dispatcher.enterBoost()])
      expect(connect).toHaveBeenCalledTimes(1)
      expect(native.close).not.toHaveBeenCalled()
      expect(session.engine.mode).toBe('native')
    })

    it('closes a helper session that never became current when releasing the Web side fails', async () => {
      const native = boostEngine()
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      webs[0].send.mockImplementation(() => {
        throw new Error('trap')
      })
      await session.dispatcher.enterBoost()
      expect(native.close).toHaveBeenCalledTimes(1)
      expect(session.engine.mode).toBe('web')
      expect(localStorage.getItem(TOKEN_KEY)).toBe('x')
    })

    it('connects with the token of a pairing that happened while a refused connection was under way', async () => {
      boostEngine()
      localStorage.setItem(TOKEN_KEY, 'old')
      const session = newSession()
      await session.dispatcher.start()
      let refuse: (error: Error) => void = () => {}
      const connect = vi.spyOn(NativeEngine, 'connect').mockImplementationOnce(() => new Promise((_, reject) => (refuse = reject)))
      const stale = session.dispatcher.enterBoost()
      // The pairing stores the new token and asks for Boost: it waits for the refused attempt.
      localStorage.setItem(TOKEN_KEY, 'new')
      const paired = session.dispatcher.enterBoost()
      refuse(new Error('refused'))
      await Promise.all([stale, paired])
      expect(connect.mock.calls.map(([token]) => token)).toEqual(['old', 'new'])
      expect(localStorage.getItem(TOKEN_KEY)).toBe('new')
      expect(session.engine.mode).toBe('native')
    })

    it('does not suspend the Web engine when the page went back to Web while the MIDI inputs were closing', async () => {
      midiOn = true
      boostEngine()
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      let finishRelease: () => void = () => {}
      midiReleaseAll = () => new Promise<void>((resolve) => (finishRelease = resolve))
      const boost = session.dispatcher.enterBoost()
      await vi.waitFor(() => expect(session.engine.mode).toBe('native'))
      const back = session.dispatcher.enterWeb()
      finishRelease()
      await Promise.all([boost, back])
      expect(session.engine.mode).toBe('web')
      expect(webs[0].suspend).not.toHaveBeenCalled()
    })

    it('ignores the MIDI messages of a helper session that is already closed', async () => {
      boostEngine()
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      await session.dispatcher.enterBoost()
      const closed = nativeEvents!
      await session.dispatcher.enterWeb()
      closed.onMidiMessage?.([0x90, 60, 100], false)
      expect(session.engine.activeNotes).toEqual([])
    })

    it('does not pass the failure of another attempt on to a Boost request that waited for it', async () => {
      boostEngine()
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      webs[0].suspend.mockImplementationOnce(() => Promise.reject(new Error('suspend failed')))
      webs[0].resume.mockImplementationOnce(() => Promise.reject(new Error('resume failed')))
      const first = session.dispatcher.enterBoost()
      const second = session.dispatcher.enterBoost()
      await expect(first).rejects.toThrow('resume failed')
      await second
      expect(session.engine.mode).toBe('native')
    })

    it('keeps the pairing when the helper is lost while the Web engine suspends and that step then fails', async () => {
      boostEngine()
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      webs[0].suspend.mockImplementation(() => {
        nativeEvents!.onClosed?.()
        return Promise.reject(new Error('suspend failed'))
      })
      await session.dispatcher.enterBoost()
      expect(session.engine.mode).toBe('web')
      expect(localStorage.getItem(TOKEN_KEY)).toBe('x')
    })

    it('closes the helper session when a step after the connection fails', async () => {
      const native = boostEngine()
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      webs[0].suspend.mockImplementation(() => Promise.reject(new Error('suspend failed')))
      await session.dispatcher.enterBoost()
      expect(native.close).toHaveBeenCalledTimes(1)
      expect(session.engine.mode).toBe('web')
      // The helper accepted the session: the pairing stays.
      expect(localStorage.getItem(TOKEN_KEY)).toBe('x')
      // The page plays again in the Web engine.
      session.dispatcher.run(noteOn(60))
      expect(native.send.mock.calls.some(([c]) => c.type === 'live.note_on')).toBe(false)
      expect(webs[0].send.mock.calls.at(-1)![0].type).toBe('live.note_on')
    })

    it('ignores an audio.stream error of a helper session that is already closed', async () => {
      boostEngine()
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      await session.dispatcher.enterBoost()
      const closed = nativeEvents!
      await session.dispatcher.enterWeb()
      const pushes = webs[0].push.mock.calls.length
      closed.onError?.('audio.stream')
      expect(webs[0].push.mock.calls.length).toBe(pushes)
      expect(session.engine.notice).toBeNull()
    })

    it('ignores a message of an older helper session while a newer one is current', async () => {
      boostEngine()
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      await session.dispatcher.enterBoost()
      const older = nativeEvents!
      await session.dispatcher.enterWeb()
      await session.dispatcher.enterBoost()
      expect(session.engine.mode).toBe('native')
      const pushes = webs[0].push.mock.calls.length
      older.onError?.('audio.stream')
      older.onClosed?.()
      expect(session.engine.mode).toBe('native')
      expect(webs[0].push.mock.calls.length).toBe(pushes)
    })

    it('still goes back to Web on an audio.stream error of the current helper session', async () => {
      boostEngine()
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      await session.dispatcher.enterBoost()
      const pushes = webs[0].push.mock.calls.length
      nativeEvents!.onError?.('audio.stream')
      expect(session.engine.mode).toBe('web')
      expect(webs[0].push.mock.calls.length).toBe(pushes + 1)
      // It then waits for the helper's output (below): ended here, so no probe outlives the test.
      await vi.waitFor(() => expect(session.engine.awaitingOutput).toBe(true))
      session.dispatcher.stayInWeb()
    })
  })

  describe('a helper without an audio output (#525)', () => {
    const boostEngine = () =>
      (nativeEngine = {
        kind: 'native',
        status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
        send: vi.fn(),
        push: vi.fn(),
        epoch: 0,
        close: vi.fn(() => Promise.resolve()),
      })

    /** A started, paired page whose next connection is refused for want of an output; fake timers from here on. */
    async function refusedForWantOfOutput() {
      boostEngine()
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
      const connect = vi.spyOn(NativeEngine, 'connect')
      connect.mockImplementationOnce(() => Promise.reject(new NoOutputError()))
      probeHelper.mockResolvedValue({ status: 'available', audioOutput: false })
      await session.dispatcher.enterBoost()
      return { session, connect }
    }

    afterEach(() => {
      vi.useRealTimers()
      vi.restoreAllMocks()
      probeHelper.mockReset()
      probeHelper.mockResolvedValue({ status: 'available', audioOutput: true })
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
    })

    it('keeps the pairing and the Web engine, waits without touching the helper state, then switches by itself', async () => {
      const { session, connect } = await refusedForWantOfOutput()
      expect(session.engine.mode).toBe('web')
      expect(session.engine.awaitingOutput).toBe(true)
      expect(session.engine.helper).toBe('available')
      expect(localStorage.getItem(TOKEN_KEY)).toBe('x')
      expect(session.engine.paired).toBe(true)
      expect(webs[0].suspend).not.toHaveBeenCalled()
      // Probes while there is no output: still waiting, and the helper state never flickers to "checking".
      const states: string[] = []
      for (let i = 0; i < 3; i++) {
        await vi.advanceTimersByTimeAsync(OUTPUT_POLL_MS)
        states.push(session.engine.helper)
      }
      expect(states).toEqual(['available', 'available', 'available'])
      expect(probeHelper).toHaveBeenCalledTimes(3)
      expect(connect).toHaveBeenCalledTimes(1)
      // The output appears: the next probe enters Boost, once.
      probeHelper.mockResolvedValue({ status: 'available', audioOutput: true })
      await vi.advanceTimersByTimeAsync(OUTPUT_POLL_MS)
      await vi.waitFor(() => expect(session.engine.mode).toBe('native'))
      expect(connect).toHaveBeenCalledTimes(2)
      expect(session.engine.awaitingOutput).toBe(false)
      // No probe left behind.
      await vi.advanceTimersByTimeAsync(OUTPUT_POLL_MS * 5)
      expect(probeHelper).toHaveBeenCalledTimes(4)
    })

    it('starts the wait again when the output is gone by the time it connects', async () => {
      const { session, connect } = await refusedForWantOfOutput()
      probeHelper.mockResolvedValue({ status: 'available', audioOutput: true })
      connect.mockImplementationOnce(() => Promise.reject(new NoOutputError()))
      await vi.advanceTimersByTimeAsync(OUTPUT_POLL_MS)
      await vi.waitFor(() => expect(connect).toHaveBeenCalledTimes(2))
      expect(session.engine.mode).toBe('web')
      expect(session.engine.awaitingOutput).toBe(true)
      await vi.advanceTimersByTimeAsync(OUTPUT_POLL_MS)
      await vi.waitFor(() => expect(session.engine.mode).toBe('native'))
    })

    it('"Stay in Web" ends the wait', async () => {
      const { session, connect } = await refusedForWantOfOutput()
      session.dispatcher.stayInWeb()
      expect(session.engine.awaitingOutput).toBe(false)
      probeHelper.mockResolvedValue({ status: 'available', audioOutput: true })
      await vi.advanceTimersByTimeAsync(OUTPUT_POLL_MS * 5)
      expect(probeHelper).not.toHaveBeenCalled()
      expect(connect).toHaveBeenCalledTimes(1)
      expect(session.engine.mode).toBe('web')
    })

    it('"Stay in Web" during a probe in flight still ends the wait', async () => {
      const { session, connect } = await refusedForWantOfOutput()
      let answer: (probe: Probe) => void = () => {}
      probeHelper.mockReturnValueOnce(new Promise<Probe>((resolve) => (answer = resolve)))
      await vi.advanceTimersByTimeAsync(OUTPUT_POLL_MS)
      session.dispatcher.stayInWeb()
      answer({ status: 'available', audioOutput: true })
      await vi.advanceTimersByTimeAsync(OUTPUT_POLL_MS * 3)
      expect(connect).toHaveBeenCalledTimes(1)
      expect(session.engine.mode).toBe('web')
      expect(session.engine.awaitingOutput).toBe(false)
    })

    it('a helper that went away ends the wait', async () => {
      const { session, connect } = await refusedForWantOfOutput()
      probeHelper.mockResolvedValue({ status: 'absent' })
      await vi.advanceTimersByTimeAsync(OUTPUT_POLL_MS)
      await vi.waitFor(() => expect(session.engine.helper).toBe('absent'))
      expect(session.engine.awaitingOutput).toBe(false)
      expect(localStorage.getItem(TOKEN_KEY)).toBe('x')
      await vi.advanceTimersByTimeAsync(OUTPUT_POLL_MS * 5)
      expect(connect).toHaveBeenCalledTimes(1)
    })

    it('a hidden page waits until it is shown, so a background tab never takes the helper', async () => {
      const { session } = await refusedForWantOfOutput()
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
      probeHelper.mockResolvedValue({ status: 'available', audioOutput: true })
      await vi.advanceTimersByTimeAsync(OUTPUT_POLL_MS * 3)
      expect(session.engine.mode).toBe('web')
      expect(session.engine.awaitingOutput).toBe(true)
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
      await vi.advanceTimersByTimeAsync(OUTPUT_POLL_MS)
      await vi.waitFor(() => expect(session.engine.mode).toBe('native'))
    })

    it('"Stay in Web" during the switch that follows a lost output keeps the page from waiting', async () => {
      boostEngine()
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
      probeHelper.mockResolvedValue({ status: 'available', audioOutput: true })
      await session.dispatcher.enterBoost()
      let resume: () => void = () => {}
      webs[0].resume.mockImplementationOnce(() => new Promise<void>((r) => (resume = r)))
      nativeEvents!.onError?.('audio.stream')
      session.dispatcher.stayInWeb()
      resume()
      await vi.advanceTimersByTimeAsync(OUTPUT_POLL_MS * 3)
      expect(session.engine.awaitingOutput).toBe(false)
      expect(session.engine.mode).toBe('web')
    })

    it('waits for the output even when the switch back to Web failed', async () => {
      boostEngine()
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      vi.spyOn(console, 'error').mockImplementation(() => {})
      probeHelper.mockResolvedValue({ status: 'available', audioOutput: false })
      await session.dispatcher.enterBoost()
      webs[0].resume.mockImplementationOnce(() => Promise.reject(new Error('resume failed')))
      nativeEvents!.onError?.('audio.stream')
      await vi.waitFor(() => expect(session.engine.awaitingOutput).toBe(true))
      session.dispatcher.stayInWeb()
    })

    it('goes back to Boost after the output failed, and waits longer after each quick failure', async () => {
      boostEngine()
      localStorage.setItem(TOKEN_KEY, 'x')
      const session = newSession()
      await session.dispatcher.start()
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
      probeHelper.mockResolvedValue({ status: 'available', audioOutput: true })
      await session.dispatcher.enterBoost()
      expect(session.engine.mode).toBe('native')

      /** The output fails at once; returns how long the page took to go back to Boost, in polls. */
      const flap = async () => {
        nativeEvents!.onError?.('audio.stream')
        await vi.waitFor(() => expect(session.engine.awaitingOutput).toBe(true))
        expect(session.engine.mode).toBe('web')
        expect(session.engine.notice).toBe('audio.error')
        let polls = 0
        while (session.engine.mode !== 'native') {
          await vi.advanceTimersByTimeAsync(OUTPUT_POLL_MS)
          polls++
          expect(polls).toBeLessThan(100)
        }
        return polls
      }
      // A failure right after Boost began: the output must stay 2 polls, seen on a third.
      expect(await flap()).toBe(3)
      // Again at once: twice as long.
      expect(await flap()).toBe(5)
      expect(await flap()).toBe(9)
      // A Boost that lasted a while: the next failure goes back at the first probe that sees an output.
      await vi.advanceTimersByTimeAsync(61_000)
      expect(await flap()).toBe(1)
    })
  })

  it('stops the engine when the core cannot encode the command it applied', async () => {
    const session = newSession()
    await session.dispatcher.start()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const run = vi.spyOn(ProjectCore.prototype, 'run').mockImplementation(() => ({
      report: { status: 'applied', output: { type: 'live.note_on' }, events: [], stream_error: -4 } as never,
      engine: new Uint8Array(),
    }))
    session.dispatcher.run(noteOn(60))
    run.mockRestore()
    expect(session.engine.streamError).toEqual({ code: -4, at: 0 })
    expect(session.engine.started).toBe(false)
    expect(webs[0].close).toHaveBeenCalledTimes(1)
  })

  it('resyncs the helper by snapshot when the core could not encode a command, in Boost mode', async () => {
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    await session.dispatcher.enterBoost()
    const run = vi.spyOn(ProjectCore.prototype, 'run').mockImplementation(() => ({
      report: { status: 'applied', output: { type: 'live.note_on' }, events: [], stream_error: -4 } as never,
      engine: new Uint8Array(),
    }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const sent = nativeEngine.send.mock.calls.length
    session.dispatcher.run(noteOn(61))
    run.mockRestore()
    // The helper is behind the project: it starts over from a snapshot, the command itself is not sent.
    expect(nativeEngine.send.mock.calls.length).toBe(sent)
    expect(nativeEngine.push).toHaveBeenCalledTimes(2)
    expect(session.engine.mode).toBe('native')
    expect(session.engine.streamError).toBeNull()
    expect(webs[0].close).not.toHaveBeenCalled()
  })

  it('answers a stream the helper refused with a snapshot newer than its epoch, and plays in the page when it keeps refusing', async () => {
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    await session.dispatcher.enterBoost()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const events = nativeEvents!
    // A snapshot of another page overtook this one's (the stale epoch, -6, with the helper's epoch).
    events.onStreamRefused?.(-6, 0, 70)
    expect(nativeEngine.push).toHaveBeenCalledTimes(2)
    const snapshot = nativeEngine.push.mock.calls[1][0] as Uint8Array
    expect(snapshot[4] | (snapshot[5] << 8)).toBe(71)
    events.onStreamRefused?.(-8, 16, 71)
    events.onStreamRefused?.(-8, 16, 72)
    expect(nativeEngine.push).toHaveBeenCalledTimes(4)
    expect(session.engine.mode).toBe('native')
    // A fourth within the window: the helper keeps refusing, the page plays the project itself.
    events.onStreamRefused?.(-8, 16, 73)
    expect(nativeEngine.push).toHaveBeenCalledTimes(4)
    await vi.waitFor(() => expect(session.engine.mode).toBe('web'))
    expect(session.engine.notice).toBe('audio.error')
    // A refusal of a session that is no longer current changes nothing.
    events.onStreamRefused?.(-8, 0, 74)
    expect(nativeEngine.push).toHaveBeenCalledTimes(4)
  })

  it('plays the messages of the helper MIDI input through the project, as Web MIDI messages', async () => {
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    await session.dispatcher.enterBoost()
    // The live input plays the selected track: the page routes it.
    session.dispatcher.run({ type: 'view.select_track', track: SINGLE_SYNTH.track })
    const events = nativeEvents!
    // A note the helper did not play (no table yet): the page sends its bytes.
    events.onMidiMessage?.([0x90, 60, 100], false)
    const [command, bytes] = nativeEngine.send.mock.calls.at(-1)! as [Command, Uint8Array]
    expect(command).toEqual({ type: 'live.input_note_on', note: 60, velocity: 100 })
    expect(bytes.length).toBeGreaterThan(0)
    expect(session.engine.activeNotes).toEqual([60])
    events.onMidiMessage?.([0x80, 60, 0], false)
    expect(nativeEngine.send.mock.calls.at(-1)![0]).toEqual({ type: 'live.input_note_off', note: 60 })
    expect(session.engine.activeNotes).toEqual([])
    // A note the helper played (#598): it runs in the project (the key shown) but no bytes leave.
    const before = nativeEngine.send.mock.calls.length
    const ran = vi.spyOn(session.dispatcher.recorder!, 'ran')
    events.onMidiMessage?.([0x90, 64, 100], true)
    expect(session.engine.activeNotes).toEqual([64])
    // The recorder is told of it, as of any note played (#501 records them in Boost).
    expect(ran.mock.lastCall?.[0]).toEqual({ type: 'live.input_note_on', note: 64, velocity: 100 })
    events.onMidiMessage?.([0x80, 64, 0], true)
    expect(session.engine.activeNotes).toEqual([])
    expect(nativeEngine.send.mock.calls.length).toBe(before)
    expect(nativeEngine.push).toHaveBeenCalledTimes(1)
    // A control change is the page's: its bytes go (all notes off releases every track).
    events.onMidiMessage?.([0xb0, 123, 0], false)
    expect(nativeEngine.send.mock.calls.at(-1)![0]).toEqual({ type: 'live.all_notes_off' })
    // A system message, nothing to play.
    const sent = nativeEngine.send.mock.calls.length
    events.onMidiMessage?.([0xf8], false)
    expect(nativeEngine.send.mock.calls.length).toBe(sent)
    // Once the page is back in Web, a late message of the closed session plays nothing.
    await session.dispatcher.enterWeb()
    events.onMidiMessage?.([0x90, 62, 100], false)
    expect(nativeEngine.send.mock.calls.length).toBe(sent)
    expect(session.engine.activeNotes).toEqual([])
  })

  it('tells the helper where its MIDI input plays, after each snapshot and whenever the table changes (#598)', async () => {
    const route = vi.fn()
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      route,
      epoch: 40,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    // In Web nothing is routed to a helper.
    session.dispatcher.run({ type: 'view.select_track', track: SINGLE_SYNTH.track })
    await session.dispatcher.enterBoost()
    // Right behind the snapshot, in its epoch (newer than the helper's 40), with the synth's slot.
    const snapshot = nativeEngine.push.mock.calls[0][0] as Uint8Array
    const epoch = snapshot[4] | (snapshot[5] << 8)
    expect(epoch).toBe(41)
    const slot = session.project.view!.slots.tracks[SINGLE_SYNTH.track]
    expect(route).toHaveBeenLastCalledWith({ epoch, tracks: [slot] })
    expect(route.mock.invocationCallOrder[0]).toBeGreaterThan(nativeEngine.push.mock.invocationCallOrder[0])
    // After every command, the table as it stands (the engine dedupes): nothing selected, then a new
    // track armed.
    session.dispatcher.run({ type: 'view.select_track', track: null })
    expect(route).toHaveBeenLastCalledWith({ epoch, tracks: [] })
    session.dispatcher.run({ type: 'track.create', kind: 'midi' })
    const created = Object.keys(session.project.view!.project.tracks).find((id) => id !== SINGLE_SYNTH.track)!
    session.dispatcher.run({ type: 'track.arm', track: created, armed: true })
    expect(route).toHaveBeenLastCalledWith({ epoch, tracks: [session.project.view!.slots.tracks[created]] })
    // A refused stream: the new snapshot's epoch, the table again.
    vi.spyOn(console, 'error').mockImplementation(() => {})
    nativeEvents!.onStreamRefused?.(-8, 0, epoch)
    expect(route.mock.lastCall![0].epoch).toBe(epoch + 1)
    // A note the helper played reaches the table step too, unchanged.
    const calls = route.mock.calls.length
    nativeEvents!.onMidiMessage?.([0x90, 60, 100], true)
    expect(route.mock.calls.length).toBe(calls + 1)
    expect(route.mock.lastCall![0]).toEqual(route.mock.calls[calls - 1][0])
  })

  it('reads the project again when the report of an applied command was lost', async () => {
    const session = newSession()
    await session.dispatcher.start()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const spy = vi.spyOn(ProjectCore.prototype, 'run').mockImplementation(() => {
      throw new CoreError('run', -3)
    })
    const project = vi.spyOn(ProjectCore.prototype, 'project')
    session.dispatcher.run(setParamCommand(firstParam, 0.2))
    spy.mockRestore()
    expect(project).toHaveBeenCalled()
    expect(session.engine.streamError).toEqual({ code: -3, at: 0 })
  })

  it('stops the engine when the core cannot give a snapshot', async () => {
    const session = newSession()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const setup = vi.spyOn(ProjectCore.prototype, 'setup').mockImplementation(() => {
      throw new CoreError('setup', -3)
    })
    await session.dispatcher.start()
    setup.mockRestore()
    expect(session.engine.streamError).toEqual({ code: -3, at: 0 })
    expect(session.engine.started).toBe(false)
    expect(webs[0].close).toHaveBeenCalledTimes(1)
    expect(session.engine.notice).toBeNull()
  })

  it('names no command in the dispatcher', async () => {
    const { readFileSync } = await import('node:fs')
    const source = readFileSync(`${process.cwd()}/src/lib/stores/dispatcher.ts`, 'utf8')
    expect(source).not.toMatch(
      /command\.type|type: '|'(project|track|device|clip|note|scene|launch|arrangement|automation|transport|mixer|record|midi(?!.connect)|live|history|view)\.[a-z_.]+'/,
    )
    expect(source).not.toMatch(/from '\.\.\/synth-commands'/)
  })
})

describe('opening a project folder (SV-4)', () => {
  const SONG_TRACK = '01HF000000000000000000000J'
  const song = () => readFolder(SONG_FOLDER)
  const withFile = (entries: FolderEntry[], path: string, text: string): FolderEntry[] => [
    ...entries.filter((e) => e.path !== path),
    { path, bytes: new TextEncoder().encode(text) },
  ]
  const boostEngine = () =>
    (nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    })

  beforeEach(() => {
    webs = []
    nativeEngine = null
    midiOn = false
    midiReleaseAll = () => Promise.resolve()
    localStorage.clear()
  })

  it('replaces the project in the store, the history with it, and starts the engine over from a snapshot', async () => {
    const session = newSession()
    await session.dispatcher.start()
    session.dispatcher.run(setParamCommand(firstParam, 0.3))
    session.dispatcher.run(noteOn(60))
    expect(session.project.canUndo).toBe(true)
    expect(session.engine.activeNotes).toEqual([60])
    const pushes = webs[0].push.mock.calls.length
    const epoch = session.project.view!.slots.epoch

    expect(await session.dispatcher.openProject('song', song())).toEqual({ status: 'opened', name: 'Song "one"' })
    expect(session.project.view?.project.name).toBe('Song "one"')
    expect(Object.keys(session.project.view!.project.tracks)).toHaveLength(2)
    expect(session.project.canUndo).toBe(false)
    expect(session.project.canRedo).toBe(false)
    expect(session.engine.activeNotes).toEqual([])
    expect(session.engine.notice).toBeNull()
    // The engine started over from the snapshot of the new project: the old voices end with the old state.
    expect(webs[0].push.mock.calls.length).toBe(pushes + 1)
    expect(webs[0].push.mock.calls.at(-1)![0].length).toBeGreaterThan(0)
    expect(session.project.view!.slots.epoch).toBe(epoch + 1)
    expect(Object.keys(session.project.view!.slots.tracks)).toHaveLength(2)
    expect(session.engine.started).toBe(true)
  })

  it('restores the session of the folder: solo, selection and the MIDI input', async () => {
    midiOn = true
    const session = newSession()
    await session.dispatcher.start()
    const midi = (session.dispatcher as unknown as { midi: { select: ReturnType<typeof vi.fn> } }).midi
    const sessionFile = JSON.stringify({ selected_track: SONG_TRACK, solo: [SONG_TRACK], midi_input: 'in-1' })
    await session.dispatcher.openProject('song', withFile(song(), '.faulk/session.json', sessionFile))
    expect(session.project.soloed).toEqual([SONG_TRACK])
    expect(session.project.selected?.id).toBe(SONG_TRACK)
    expect(midi.select).toHaveBeenLastCalledWith('in-1')
    // Another session without an input: the page closes the previous project's input.
    await session.dispatcher.openProject('song', song())
    expect(session.project.soloed).toEqual([])
    expect(midi.select).toHaveBeenLastCalledWith(null)
  })

  it('opens before audio starts: the first engine then starts from the opened project', async () => {
    const session = newSession()
    expect(await session.dispatcher.openProject('song', song())).toEqual({ status: 'opened', name: 'Song "one"' })
    expect(session.project.view?.project.name).toBe('Song "one"')
    expect(session.engine.started).toBe(false)
    await session.dispatcher.start()
    expect(webs[0].push).toHaveBeenCalledTimes(1)
    expect(webs[0].push.mock.calls[0][0].length).toBeGreaterThan(0)
    expect(session.project.view?.project.name).toBe('Song "one"')
    expect(Object.keys(session.project.view!.slots.tracks)).toHaveLength(2)
  })

  it('refuses what it cannot read with a notice and changes nothing', async () => {
    const session = newSession()
    await session.dispatcher.start()
    session.dispatcher.run(setParamCommand(firstParam, 0.3))
    const view = session.project.view
    const pushes = webs[0].push.mock.calls.length
    const sends = webs[0].send.mock.calls.length
    const newer = withFile(
      song(),
      'project.json',
      new TextDecoder().decode((song().find((e) => e.path === 'project.json') as { bytes: Uint8Array }).bytes).replace(/"format": \d+/, '"format": 99'),
    )
    const cases: [string, FolderEntry[], string, string][] = [
      ['a newer format', newer, 'newer_format', 'project.open.newer'],
      ['no project', [{ path: 'x.txt', bytes: new Uint8Array([1]) }], 'not_a_project', 'project.open.notAProject'],
      ['a damaged file', withFile(song(), 'project.json', '{"format": 1'), 'corrupt', 'project.open.invalid'],
      ['entries that are not a folder', [{ path: '../x', bytes: new Uint8Array() }], 'frame', 'project.open.invalid'],
    ]
    for (const [what, entries, reason, notice] of cases) {
      session.engine.notice = null
      expect(await session.dispatcher.openProject('p', entries), what).toEqual({ status: 'refused', reason })
      expect(session.engine.notice, what).toBe(notice)
      expect(session.project.view, what).toBe(view)
      expect(session.project.canUndo, what).toBe(true)
    }
    expect(webs[0].push.mock.calls.length).toBe(pushes)
    // Nothing was sent to the engine: a refusal leaves the page as it was.
    expect(webs[0].send.mock.calls.length).toBe(sends)
    expect(session.engine.started).toBe(true)
    // The project still takes commands.
    session.dispatcher.run(setParamCommand(firstParam, 0.6))
    expect(session.project.params[firstParam]).toBe(0.6)
  })

  it('leaves the MIDI input alone when the folder is refused', async () => {
    midiOn = true
    const released = vi.fn(() => Promise.resolve())
    midiReleaseAll = released
    const session = newSession()
    await session.dispatcher.start()
    const midi = (session.dispatcher as unknown as { midi: { select: ReturnType<typeof vi.fn> } }).midi
    midi.select.mockClear()
    expect(await session.dispatcher.openProject('p', [{ path: 'x.txt', bytes: new Uint8Array([1]) }])).toMatchObject({ status: 'refused' })
    expect(await session.dispatcher.openProject('p', [{ path: '../x', bytes: new Uint8Array() }])).toMatchObject({ status: 'refused' })
    expect(released).not.toHaveBeenCalled()
    expect(midi.select).not.toHaveBeenCalled()
  })

  it('shows a storage error and a too large file as unreadable, not as damaged', async () => {
    const { refusalNotice } = await import('./open')
    expect(refusalNotice('io')).toBe('project.open.unreadable')
    expect(refusalNotice('too_large')).toBe('project.open.unreadable')
    expect(refusalNotice('corrupt')).toBe('project.open.invalid')
  })

  it('plays an opened project in the helper when Boost is on (BO-1)', async () => {
    const native = boostEngine()
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    await session.dispatcher.enterBoost()
    expect(session.engine.mode).toBe('native')
    const pushes = webs[0].push.mock.calls.length
    const helperPushes = native.push.mock.calls.length
    const epoch = session.project.view!.slots.epoch

    expect(await session.dispatcher.openProject('song', song())).toEqual({ status: 'opened', name: 'Song "one"' })
    // The helper got the opened project's snapshot, in the core's next epoch; Boost goes on.
    expect(native.push.mock.calls.length).toBe(helperPushes + 1)
    const snapshot = native.push.mock.calls.at(-1)![0] as Uint8Array
    expect(snapshot[2] | (snapshot[3] << 8)).toBe(0) // `Reset`
    expect(snapshot[4] | (snapshot[5] << 8)).toBe(epoch + 1)
    expect(native.close).not.toHaveBeenCalled()
    expect(session.engine.mode).toBe('native')
    expect(session.engine.notice).toBeNull()
    // The suspended Web engine is not fed: it catches up when it plays again.
    expect(webs[0].push.mock.calls.length).toBe(pushes)
    expect(session.project.view?.project.name).toBe('Song "one"')
    expect(Object.keys(session.project.view!.slots.tracks)).toHaveLength(2)
    await session.dispatcher.enterWeb()
    expect(webs[0].push.mock.calls.length).toBe(pushes + 1)
  })

  it('stops the Web engine when the snapshot of the opened project does not encode', async () => {
    const session = newSession()
    await session.dispatcher.start()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    // The core applied the opening but reports that the engine bytes did not encode.
    const open = vi.spyOn(ProjectCore.prototype, 'open').mockImplementationOnce(function (this: ProjectCore, name: string) {
      const result = this.run({ type: 'project.open', folder: name })
      if (result.report.status === 'applied') result.report.stream_error = -3
      return result
    })
    expect((await session.dispatcher.openProject('song', song())).status).toBe('opened')
    expect(session.engine.streamError).toEqual({ code: -3, at: 0 })
    expect(session.engine.started).toBe(false)
    expect(session.project.view?.project.name).toBe('Song "one"')
    open.mockRestore()
  })
})

describe('the project in a folder (SV-2)', () => {
  beforeEach(() => {
    webs = []
    nativeEngine = null
    midiOn = false
    midiReleaseAll = () => Promise.resolve()
    localStorage.clear()
  })

  it('says whether the project has changes its folder lacks, and gives the writes', async () => {
    const session = newSession()
    expect(session.dispatcher.host.dirty()).toBeNull()
    expect(session.dispatcher.host.save('changed')).toBeNull()
    await session.dispatcher.start()
    expect(session.dispatcher.host.dirty()).toBe(false)
    session.dispatcher.run(setParamCommand(firstParam, 0.3))
    expect(session.dispatcher.host.dirty()).toBe(true)
    const frame = session.dispatcher.host.save('everything')
    expect(frame?.status === 'ok' && frame.entries.some((e) => e.path === 'project.json')).toBe(true)
    session.dispatcher.host.saved(true)
    expect(session.dispatcher.host.dirty()).toBe(false)
    expect(session.dispatcher.host.projectId()).toBe(session.project.view!.project.id)
  })

  it('in Boost the storage commands stay in the page: the helper gets no engine bytes for them', async () => {
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    await session.dispatcher.enterBoost()
    vi.spyOn(session.storage, 'save').mockResolvedValue(true)
    vi.spyOn(session.storage, 'saveAs').mockResolvedValue(true)
    vi.spyOn(session.storage, 'exportPack').mockResolvedValue(true)
    vi.spyOn(session.storage, 'importPack').mockResolvedValue(true)
    const openUrl = vi.spyOn(session.storage, 'openUrl').mockResolvedValue(true)
    const newProject = vi.spyOn(session.storage, 'newProject').mockResolvedValue(true)
    const sent = nativeEngine.send.mock.calls.length
    session.dispatcher.run({ type: 'project.save' })
    session.dispatcher.run({ type: 'project.save_as' })
    session.dispatcher.run({ type: 'project.export_pack' })
    session.dispatcher.run({ type: 'project.import_pack' })
    session.dispatcher.run({ type: 'project.open_url', url: 'https://example.org/a.faulkpack' })
    session.dispatcher.run({ type: 'project.new' })
    expect(helperBytesSince(sent)).toBe(0)
    expect(openUrl).toHaveBeenCalledTimes(1)
    expect(session.storage.save).toHaveBeenCalledTimes(1)
    expect(session.storage.exportPack).toHaveBeenCalledTimes(1)
    expect(session.storage.importPack).toHaveBeenCalledTimes(1)
    expect(newProject).toHaveBeenCalledTimes(1)
    // A command for the engine still reaches the helper.
    session.dispatcher.run(setParamCommand(firstParam, 0.6))
    expect(nativeEngine.send.mock.calls.at(-1)![0]).toMatchObject({ type: 'device.set_param' })
  })

  it('packs the project of the core and unpacks the files of a pack, before audio starts', async () => {
    const session = newSession()
    await session.dispatcher.openProject('song', readFolder(SONG_FOLDER))
    const frame = session.dispatcher.host.save('everything')
    if (frame?.status !== 'ok') throw new Error('no frame')
    const files = frame.entries.flatMap((e) => (e.type === 'write' ? [{ path: e.path, bytes: e.bytes }] : []))
    expect(session.dispatcher.host.projectName()).toBe(session.project.view!.project.name)
    const parts: Uint8Array[] = []
    const packed = await session.dispatcher.host.packExport(files, {
      read: async () => new Uint8Array(),
      sink: { write: async (chunk) => void parts.push(chunk) },
    })
    if (packed.status !== 'ok') throw new Error(JSON.stringify(packed))
    const zip = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
    let at = 0
    for (const part of parts) {
      zip.set(part, at)
      at += part.length
    }
    const unpacked = await session.dispatcher.host.packImport(zip)
    expect(unpacked.status === 'ok' && unpacked.files.some((f) => f.path === 'project.json')).toBe(true)
  })

  it('a copy takes a new identity and the page sees it at once (the lock of the copy is asked for under it)', async () => {
    const session = newSession()
    await session.dispatcher.start()
    const first = session.dispatcher.host.projectId()
    session.dispatcher.host.save('everything')
    session.dispatcher.host.saved(true)
    expect(session.dispatcher.host.projectId()).toBe(first)
    session.dispatcher.host.save('copy')
    expect(session.dispatcher.host.projectId()).not.toBe(first)
    expect(session.dispatcher.host.projectId()).toBe(session.dispatcher.host.projectId())
  })

  it('tells the storage after every command, and after opening or starting a project', async () => {
    const session = newSession()
    await session.dispatcher.start()
    const changed = vi.spyOn(session.storage, 'changed')
    session.dispatcher.run(setParamCommand(firstParam, 0.3))
    expect(changed).toHaveBeenCalledTimes(1)
    await session.dispatcher.openProject('song', readFolder(SONG_FOLDER))
    expect(changed).toHaveBeenCalledTimes(2)
    await session.dispatcher.newProject()
    expect(changed).toHaveBeenCalledTimes(3)
  })

  it('runs Save and Save as even when no engine plays, and nothing else', async () => {
    const session = newSession()
    // A core without an engine: a project opened before audio starts.
    await session.dispatcher.openProject('song', readFolder(SONG_FOLDER))
    const save = vi.spyOn(session.storage, 'save').mockResolvedValue(true)
    const saveAs = vi.spyOn(session.storage, 'saveAs').mockResolvedValue(true)
    const exportPack = vi.spyOn(session.storage, 'exportPack').mockResolvedValue(true)
    const importPack = vi.spyOn(session.storage, 'importPack').mockResolvedValue(true)
    session.dispatcher.run({ type: 'project.save' })
    session.dispatcher.run({ type: 'project.save_as' })
    const cancelExport = vi.spyOn(session.storage, 'cancelExport')
    session.dispatcher.run({ type: 'project.export_pack' })
    session.dispatcher.run({ type: 'project.cancel_export_pack' })
    session.dispatcher.run({ type: 'project.import_pack' })
    const cancelImport = vi.spyOn(session.storage, 'cancelImport')
    session.dispatcher.run({ type: 'project.cancel_import_pack' })
    expect(cancelImport).toHaveBeenCalledTimes(1)
    expect(cancelExport).toHaveBeenCalledTimes(1)
    expect(save).toHaveBeenCalledTimes(1)
    expect(saveAs).toHaveBeenCalledTimes(1)
    expect(exportPack).toHaveBeenCalledTimes(1)
    expect(importPack).toHaveBeenCalledTimes(1)
    const name = session.project.view!.project.name
    session.dispatcher.run({ type: 'project.rename', name: 'Not applied' })
    expect(session.project.view!.project.name).toBe(name)
  })

  it('the export is a command of the page: it opens the dialog with its settings, even without an engine, and never reaches the helper', async () => {
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    // A core without an engine: a project opened before audio starts.
    await session.dispatcher.openProject('song', readFolder(SONG_FOLDER))
    session.dispatcher.run({ type: 'project.export_audio', bit_depth: 'pcm16', sample_rate: 44100 })
    expect(session.audioExport.open).toBe(true)
    expect(session.audioExport.choices).toMatchObject({ bitDepth: 'pcm16', sampleRate: 44_100, region: 'song' })
    session.audioExport.close()
    // In Boost the helper gets no engine bytes for it.
    await session.dispatcher.start()
    await session.dispatcher.enterBoost()
    const sent = nativeEngine.send.mock.calls.length
    session.dispatcher.run({ type: 'project.export_audio' })
    expect(helperBytesSince(sent)).toBe(0)
    expect(session.audioExport.open).toBe(true)
  })

  it('tells the project store about every stop, seek and pause, and about no other transport command (#394)', async () => {
    const session = newSession()
    await session.dispatcher.start()
    const cued = vi.fn()
    session.project.cued = cued
    session.dispatcher.run({ type: 'transport.stop' })
    session.dispatcher.run({ type: 'transport.seek', tick: 0 })
    session.dispatcher.run({ type: 'transport.pause', tick: 0 })
    expect(cued).toHaveBeenCalledTimes(3)
    session.dispatcher.run({ type: 'transport.set_loop', loop_region: { start: 0, end: 3840 } })
    expect(cued).toHaveBeenCalledTimes(3)
  })

  it('knows what an export can render: a clip in the arrangement, a loop region', async () => {
    const session = newSession()
    await session.dispatcher.start()
    expect(session.audioExport.hasContent).toBe(false)
    expect(session.audioExport.hasLoop).toBe(false)
    session.dispatcher.run({ type: 'clip.create', track: SINGLE_SYNTH.track, at: { at: 'arrangement', start: 0 } })
    session.dispatcher.run({ type: 'transport.set_loop', loop_region: { start: 0, end: 3840 } })
    expect(session.audioExport.hasContent).toBe(true)
    expect(session.audioExport.hasLoop).toBe(true)
    // The core's job for the dialog's settings: ready for the song and for the loop.
    expect(session.dispatcher.exportHost.job({ region: 'song' })?.status).toBe('ready')
    expect(session.dispatcher.exportHost.job({ region: 'loop' })?.status).toBe('ready')
  })

  it('starts a new project: the default one, its own identity, the history empty, the engine started over', async () => {
    const session = newSession()
    await session.dispatcher.start()
    session.dispatcher.run(setParamCommand(firstParam, 0.3))
    const before = session.project.view!
    const pushes = webs[0].push.mock.calls.length
    expect(await session.dispatcher.newProject()).toBe(true)
    const after = session.project.view!
    expect(after.project.id).not.toBe(before.project.id)
    expect(session.project.canUndo).toBe(false)
    expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam])
    expect(webs[0].push.mock.calls.length).toBe(pushes + 1)
    expect(after.slots.epoch).toBe(before.slots.epoch + 1)
    expect(session.dispatcher.host.dirty()).toBe(false)
  })

  it('starts a new project before audio starts, and the first engine then plays it', async () => {
    const session = newSession()
    expect(await session.dispatcher.newProject()).toBe(true)
    // Named after the moment it started (#473), never "Untitled".
    expect(session.project.view?.project.name).toMatch(/^Sketch /)
    await session.dispatcher.start()
    expect(webs[0].push).toHaveBeenCalledTimes(1)
  })

  it('a project.new run as a command goes through the storage, which asks before the core replaces anything (#346)', async () => {
    const session = newSession()
    await session.dispatcher.start()
    session.dispatcher.run(setParamCommand(firstParam, 0.6))
    expect(session.dispatcher.host.projectDirty()).toBe(true)
    const pushes = webs[0].push.mock.calls.length
    session.dispatcher.run({ type: 'project.new' })
    await vi.waitFor(() => expect(session.storage.confirm).toEqual({ action: 'new', name: null }))
    // Asked, and nothing replaced yet: the changes are still in the project.
    expect(session.project.params[firstParam]).toBe(0.6)
    expect(webs[0].push.mock.calls.length).toBe(pushes)
    // Cancel changes nothing, and the question is gone.
    session.storage.respond(false)
    await vi.waitFor(() => expect(session.storage.confirm).toBeNull())
    expect(session.project.params[firstParam]).toBe(0.6)
    expect(session.dispatcher.host.projectDirty()).toBe(true)
    expect(webs[0].push.mock.calls.length).toBe(pushes)
    // Confirm replaces the project.
    session.dispatcher.run({ type: 'project.new' })
    await vi.waitFor(() => expect(session.storage.confirm).not.toBeNull())
    session.storage.respond(true)
    await vi.waitFor(() => expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam]))
    expect(session.dispatcher.host.dirty()).toBe(false)
    expect(webs[0].push.mock.calls.length).toBe(pushes + 1)
    expect(session.storage.confirm).toBeNull()
  })

  it('a project.new takes the name an agent gives it', async () => {
    const session = newSession()
    session.dispatcher.run({ type: 'project.new', name: 'Night drive' })
    await vi.waitFor(() => expect(session.project.view?.project.name).toBe('Night drive'))
  })

  it('a project.new on a project with nothing to lose asks nothing, and works before audio starts', async () => {
    const session = newSession()
    session.dispatcher.run({ type: 'project.new' })
    await vi.waitFor(() => expect(session.project.view?.project.name).toMatch(/^Sketch /))
    expect(session.storage.confirm).toBeNull()
  })

  it('two project.new in a row ask one question after the other, and the second sees the first one done', async () => {
    const session = newSession()
    await session.dispatcher.start()
    session.dispatcher.run(setParamCommand(firstParam, 0.6))
    session.dispatcher.run({ type: 'project.new' })
    session.dispatcher.run({ type: 'project.new' })
    await vi.waitFor(() => expect(session.storage.confirm).not.toBeNull())
    session.storage.respond(true)
    // The first replaced the project: nothing is left to lose, so the second asks nothing.
    await vi.waitFor(() => expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam]))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(session.storage.confirm).toBeNull()
  })
})

describe('the commands for the projects the page keeps (#323)', () => {
  beforeEach(() => {
    webs = []
    nativeEngine = null
    midiOn = false
    midiReleaseAll = () => Promise.resolve()
    localStorage.clear()
  })

  const ids = (name: string) => `${name}-id`

  it('each command reaches the storage action it names, with its arguments, even when no engine plays', async () => {
    const session = newSession()
    await session.dispatcher.openProject('song', readFolder(SONG_FOLDER))
    const spies = {
      reopenLast: vi.spyOn(session.storage, 'reopenLast').mockResolvedValue(true),
      openFolder: vi.spyOn(session.storage, 'openFolder').mockResolvedValue(true),
      openRecent: vi.spyOn(session.storage, 'openRecent').mockResolvedValue(true),
      openBrowserProject: vi.spyOn(session.storage, 'openBrowserProject').mockResolvedValue(true),
      deleteBrowserProject: vi.spyOn(session.storage, 'deleteBrowserProject').mockResolvedValue(true),
      keepMine: vi.spyOn(session.storage, 'keepMine').mockResolvedValue(true),
      loadDisk: vi.spyOn(session.storage, 'loadDisk').mockResolvedValue(true),
      resume: vi.spyOn(session.storage, 'resume').mockResolvedValue(true),
    }
    session.dispatcher.run({ type: 'project.reopen_last' })
    session.dispatcher.run({ type: 'project.open_folder' })
    session.dispatcher.run({ type: 'project.open_recent', id: ids('r') })
    session.dispatcher.run({ type: 'project.open_browser_project', dir: ids('d') })
    session.dispatcher.run({ type: 'project.delete_browser_project', dir: ids('x') })
    session.dispatcher.run({ type: 'project.keep_mine' })
    session.dispatcher.run({ type: 'project.load_folder_version' })
    session.dispatcher.run({ type: 'project.allow_access' })
    expect(spies.reopenLast).toHaveBeenCalledTimes(1)
    expect(spies.openFolder).toHaveBeenCalledTimes(1)
    expect(spies.openRecent).toHaveBeenCalledWith('r-id', false)
    expect(spies.openBrowserProject).toHaveBeenCalledWith('d-id', false)
    expect(spies.deleteBrowserProject).toHaveBeenCalledWith('x-id', false)
    expect(spies.keepMine).toHaveBeenCalledTimes(1)
    expect(spies.loadDisk).toHaveBeenCalledTimes(1)
    expect(spies.resume).toHaveBeenCalledTimes(1)
  })

  it('a command the project refuses (a name that names nothing) never reaches the storage', async () => {
    const session = newSession()
    await session.dispatcher.openProject('song', readFolder(SONG_FOLDER))
    const open = vi.spyOn(session.storage, 'openBrowserProject').mockResolvedValue(true)
    const remove = vi.spyOn(session.storage, 'deleteBrowserProject').mockResolvedValue(true)
    const recent = vi.spyOn(session.storage, 'openRecent').mockResolvedValue(true)
    session.dispatcher.run({ type: 'project.open_browser_project', dir: '' }, { quiet: true })
    session.dispatcher.run({ type: 'project.delete_browser_project', dir: 'x'.repeat(129) }, { quiet: true })
    session.dispatcher.run({ type: 'project.open_recent', id: '' }, { quiet: true })
    expect(open).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
    expect(recent).not.toHaveBeenCalled()
  })

  it('on a fresh page, before any project core exists, the commands that open a project make it and still run', async () => {
    const session = newSession()
    const reopen = vi.spyOn(session.storage, 'reopenLast').mockResolvedValue(true)
    const remove = vi.spyOn(session.storage, 'deleteBrowserProject').mockResolvedValue(true)
    expect(session.dispatcher.host.dirty()).toBeNull()
    session.dispatcher.run({ type: 'project.reopen_last' })
    session.dispatcher.run({ type: 'project.delete_browser_project', dir: 'draft' })
    await vi.waitFor(() => expect(reopen).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(remove).toHaveBeenCalledWith('draft', false))
    expect(session.dispatcher.host.dirty()).toBe(false)
    // A command that needs a project is still dropped by a page that has none.
    const fresh = newSession()
    const keep = vi.spyOn(fresh.storage, 'keepMine').mockResolvedValue(true)
    fresh.dispatcher.run({ type: 'project.keep_mine' })
    await Promise.resolve()
    expect(keep).not.toHaveBeenCalled()
  })

  it('project.open_url (#497) reaches the storage on a fresh page, and a link the project refuses never does', async () => {
    const session = newSession()
    const open = vi.spyOn(session.storage, 'openUrl').mockResolvedValue(true)
    const link = 'https://cdn.jsdelivr.net/gh/sprkl/faulk-journey@main/tracks/a/project.faulkpack'
    session.dispatcher.run({ type: 'project.open_url', url: link })
    await vi.waitFor(() => expect(open).toHaveBeenCalledWith(link, false))
    for (const url of ['', 'ftp://example.org/a.faulkpack', 'http://example.org/a.faulkpack', 'https://user:pw@example.org/a']) {
      session.dispatcher.run({ type: 'project.open_url', url }, { quiet: true })
    }
    await Promise.resolve()
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('in Boost these commands stay in the page too', async () => {
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    await session.dispatcher.enterBoost()
    vi.spyOn(session.storage, 'reopenLast').mockResolvedValue(true)
    vi.spyOn(session.storage, 'keepMine').mockResolvedValue(true)
    vi.spyOn(session.storage, 'resume').mockResolvedValue(true)
    const sent = nativeEngine.send.mock.calls.length
    session.dispatcher.run({ type: 'project.reopen_last' })
    session.dispatcher.run({ type: 'project.keep_mine' })
    session.dispatcher.run({ type: 'project.allow_access' })
    expect(helperBytesSince(sent)).toBe(0)
    expect(session.storage.reopenLast).toHaveBeenCalledTimes(1)
  })

  it('project.list_stored answers with what the storage read, and an empty list is not an old one', async () => {
    const session = newSession()
    const handle = { name: 'last' } as unknown as FileSystemDirectoryHandle
    vi.spyOn(session.storage, 'refreshStored').mockImplementation(async () => {
      session.storage.recent = [{ id: 'r1', name: 'last', handle, at: 1 }]
      session.storage.browserProjects = [{ dir: 'd1', id: 'p1', name: 'Draft', modified: 2 }]
    })
    expect(await session.dispatcher.listStored()).toEqual({
      recent: [{ id: 'r1', name: 'last' }],
      browser: [{ dir: 'd1', name: 'Draft' }],
    })
    vi.spyOn(session.storage, 'refreshStored').mockImplementation(async () => {
      session.storage.recent = []
      session.storage.browserProjects = []
    })
    expect(await session.dispatcher.listStored()).toEqual({ recent: [], browser: [] })
    // Through `run`, the command asks the storage to read again.
    const run = vi.spyOn(session.storage, 'refreshStored')
    session.dispatcher.run({ type: 'project.list_stored' })
    await vi.waitFor(() => expect(run).toHaveBeenCalled())
  })
})

describe('the recorder in the dispatcher (#513)', () => {
  const boostEngine = () =>
    (nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    })
  const startTake = { type: 'record.start', target: { at: 'arrangement' } } as Command
  /** A started session with the synth track armed and a take running. */
  async function recording() {
    const session = newSession()
    await session.dispatcher.start()
    expect(session.dispatcher.run({ type: 'track.arm', track: SYNTH_TRACK, armed: true } as Command)).toBe(true)
    expect(session.dispatcher.run(startTake)).toBe(true)
    expect(session.recorder.phase).toBe('recording')
    return session
  }
  const sentTypes = (mock: { mock: { calls: unknown[][] } }) => mock.mock.calls.map(([c]) => (c as Command).type)

  beforeEach(() => {
    webs = []
    nativeEngine = null
    midiOn = false
    midiReleaseAll = () => Promise.resolve()
    localStorage.clear()
  })

  it('follows a take in the core: one take at a time, until it is dropped', async () => {
    const session = await recording()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(session.recorder.take?.take).toBe(1)
    // The core refuses a second take: the recorder keeps the first.
    expect(session.dispatcher.run(startTake)).toBe(false)
    expect(session.recorder.take?.take).toBe(1)
    session.dispatcher.run({ type: 'record.discard_take' })
    expect(session.recorder.phase).toBe('idle')
    expect(session.dispatcher.run(startTake)).toBe(true)
    expect(session.recorder.take?.take).toBe(2)
  })

  it('drops the take, in the project too, when Boost takes over, and says so', async () => {
    const native = boostEngine()
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = await recording()
    await session.dispatcher.enterBoost()
    expect(session.engine.mode).toBe('native')
    expect(session.recorder.phase).toBe('idle')
    expect(session.recorder.take).toBeNull()
    expect(session.recorder.dropped).toBe('engine')
    // The discard went to the Web engine that captured the take, before the helper became current: the helper never saw it.
    expect(sentTypes(webs[0].send)).toContain('record.discard_take')
    expect(sentTypes(native.send)).not.toContain('record.discard_take')
    // Back in the page a new take starts (a snapshot gives the core a fresh engine context too: the `send` assertion above is the proof of the discard).
    await session.dispatcher.enterWeb()
    expect(session.dispatcher.run(startTake)).toBe(true)
    expect(session.recorder.phase).toBe('recording')
  })

  it('refuses record.start in Boost, whoever asks, with the reason, and sends nothing to the helper', async () => {
    const native = boostEngine()
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    session.dispatcher.run({ type: 'track.arm', track: SYNTH_TRACK, armed: true } as Command)
    await session.dispatcher.enterBoost()
    expect(session.engine.mode).toBe('native')
    const sent = native.send.mock.calls.length
    // A click, an agent's tool call and a quiet run all reach the same entry point.
    for (const run of [
      () => session.dispatcher.run(startTake),
      () => session.dispatcher.run(startTake, { author: 'agent:test' }),
      () => session.dispatcher.run(startTake, { quiet: true }),
    ]) {
      session.engine.notice = null
      expect(run()).toBe(false)
      expect(session.engine.notice).toBe('transport.recordBoost')
      expect(session.recorder.phase).toBe('idle')
    }
    expect(native.send.mock.calls.length).toBe(sent)
    expect(sentTypes(native.send).filter((type) => type.startsWith('record.'))).toEqual([])
    // Only the start is refused: another command still reaches the helper.
    session.dispatcher.run(setParamCommand(firstParam, 0.2))
    expect(native.send.mock.calls.at(-1)![0]).toMatchObject({ type: 'device.set_param' })
  })

  it('drops the take when another project replaces the project (an opened folder, a new project), and says so', async () => {
    const opened = await recording()
    expect(await opened.dispatcher.openProject('song', readFolder(SONG_FOLDER))).toEqual({ status: 'opened', name: 'Song "one"' })
    expect(opened.recorder.phase).toBe('idle')
    expect(opened.recorder.take).toBeNull()
    expect(opened.recorder.dropped).toBe('engine')

    const fresh = await recording()
    expect(await fresh.dispatcher.newProject()).toBe(true)
    expect(fresh.recorder.phase).toBe('idle')
    expect(fresh.recorder.take).toBeNull()
    expect(fresh.recorder.dropped).toBe('engine')
    // The new project holds no take: arm a track of it and record.
    const tracks = fresh.project.view!.project.tracks
    const track = Object.keys(tracks).find((id) => tracks[id]?.kind === 'midi')!
    fresh.dispatcher.run({ type: 'track.arm', track, armed: true } as Command)
    expect(fresh.dispatcher.run(startTake)).toBe(true)
    expect(fresh.recorder.phase).toBe('recording')
  })

  it('drops the take when the engine stops on a refused stream, also one waiting to be written, and when it starts over from a snapshot', async () => {
    const waiting = await recording()
    waiting.dispatcher.run({ type: 'record.stop' })
    expect(waiting.recorder.phase).toBe('closing')
    webEvents?.onStreamRefused?.(-3, 128)
    // No report will ever settle it: it does not wait for audio to start again.
    expect(waiting.recorder.phase).toBe('idle')
    expect(waiting.recorder.dropped).toBe('engine')

    const session = await recording()
    webEvents?.onStreamRefused?.(-3, 128)
    expect(session.recorder.phase).toBe('idle')
    await session.dispatcher.start()
    expect(session.recorder.phase).toBe('idle')
    expect(session.recorder.dropped).toBe('engine')
  })
})

describe('the preset library (#191)', () => {
  const kept = '01HZY00000000000000000AAAA'
  const file = `{"format": 1, "device": "faulk.osc_synth", "version": 1, "name": "Kept", "params": {"attack": 0.5}}`

  async function started(files: { id: string; text: string }[], write = vi.fn(() => Promise.resolve())) {
    const session = newSession()
    const remove = vi.fn(() => Promise.resolve())
    const read = vi.fn(() => Promise.resolve(files))
    session.dispatcher.presetLibrary = { available: true, read, write, remove } as unknown as PresetLibrary
    await session.dispatcher.start()
    await vi.waitFor(() => expect(read).toHaveBeenCalled())
    await vi.waitFor(() => expect(session.project.presetsRev).toBeGreaterThan(0))
    return { session, read, write, remove }
  }

  it('reads the library when the core is made, writes a preset saved there and removes a deleted one', async () => {
    const { session, write, remove } = await started([{ id: kept, text: file }])
    expect(session.dispatcher.run({ type: 'preset.save', device: SYNTH_DEVICE, name: 'Mine', location: 'library' })).toBe(true)
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(1))
    const [id, bytes] = write.mock.calls[0] as unknown as [string, Uint8Array]
    expect(new TextDecoder().decode(bytes)).toContain('"name": "Mine"')
    // The device shows it, unmodified.
    const shown = session.dispatcher.listPresets(SYNTH_DEVICE)
    expect(shown?.current?.name).toBe('Mine')
    expect(shown?.modified).toBe(false)
    // A library change is not a project change.
    session.dispatcher.run({ type: 'preset.delete', preset: { location: 'library', id } })
    await vi.waitFor(() => expect(remove).toHaveBeenCalledWith(id))
    // Its undo writes the file again.
    session.dispatcher.run({ type: 'history.undo' })
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(2))
  })

  it('says so when a write fails, keeps the preset in the tab, and writes it on the next try', async () => {
    let fail = true
    const write = vi.fn(() => (fail ? Promise.reject(new DOMException('full', 'QuotaExceededError')) : Promise.resolve()))
    const { session, read } = await started([], write)
    session.dispatcher.run({ type: 'preset.save', device: SYNTH_DEVICE, name: 'Mine', location: 'library' })
    await vi.waitFor(() => expect(session.engine.notice).toBe('presets.writeFailed'))
    // A read of the library while a write waits does not take the preset back.
    const reads = read.mock.calls.length
    await session.dispatcher.loadLibrary()
    expect(read.mock.calls.length).toBe(reads)
    expect(session.dispatcher.listPresetsOfKind('faulk.osc_synth')?.presets.some((p) => p.name === 'Mine')).toBe(true)
    fail = false
    session.dispatcher.retryPresets()
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(2))
    await session.dispatcher.loadLibrary()
    expect(read.mock.calls.length).toBe(reads + 1)
  })
})

describe('the preset library and its reads (#191)', () => {
  it('a read that a save overtook is read again: the saved preset stays, and so do the files on disk', async () => {
    const session = newSession()
    const onDisk: { id: string; text: string }[] = [
      { id: '01HZY00000000000000000AAAA', text: `{"format": 1, "device": "faulk.osc_synth", "version": 1, "name": "Kept", "params": {}}` },
    ]
    let release: (() => void) | null = null
    const read = vi.fn(async () => {
      // The first read is held until a save has run; the later ones answer at once.
      if (read.mock.calls.length === 1) await new Promise<void>((resolve) => (release = resolve))
      return [...onDisk]
    })
    const write = vi.fn(async (id: string, bytes: Uint8Array) => {
      onDisk.push({ id, text: new TextDecoder().decode(bytes) })
    })
    session.dispatcher.presetLibrary = { available: true, read, write, remove: vi.fn() } as unknown as PresetLibrary
    await session.dispatcher.start()
    await vi.waitFor(() => expect(release).not.toBeNull())
    // A save while the first read is out: the listing it gets is stale.
    session.dispatcher.run({ type: 'preset.save', device: SYNTH_DEVICE, name: 'Mine', location: 'library' })
    release!()
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(1))
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2))
    await vi.waitFor(() => {
      const names = session.dispatcher.listPresetsOfKind('faulk.osc_synth')?.presets.map((p) => p.name) ?? []
      expect(names).toContain('Mine')
      expect(names).toContain('Kept')
    })
  })

  it('a failed write does not hide another notice, and a successful retry clears its own', async () => {
    const session = newSession()
    let fail = true
    const write = vi.fn(() => (fail ? Promise.reject(new DOMException('full', 'QuotaExceededError')) : Promise.resolve()))
    session.dispatcher.presetLibrary = { available: true, read: vi.fn(() => Promise.resolve([])), write, remove: vi.fn() } as unknown as PresetLibrary
    await session.dispatcher.start()
    session.engine.notice = 'helper.lost'
    session.dispatcher.run({ type: 'preset.save', device: SYNTH_DEVICE, name: 'A', location: 'library' })
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(1))
    await Promise.resolve()
    expect(session.engine.notice).toBe('helper.lost')
    session.engine.notice = null
    session.dispatcher.retryPresets()
    await vi.waitFor(() => expect(session.engine.notice).toBe('presets.writeFailed'))
    fail = false
    session.dispatcher.retryPresets()
    await vi.waitFor(() => expect(session.engine.notice).toBeNull())
  })
})

describe("an agent's calls in Boost (AG-1)", () => {
  beforeEach(() => {
    webs = []
    controls.length = 0
    midiOn = false
    midiReleaseAll = () => Promise.resolve()
    localStorage.clear()
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
  })

  async function boosted() {
    const session = newSession()
    await session.dispatcher.start()
    await session.dispatcher.enterBoost()
    expect(session.engine.mode).toBe('native')
    return session
  }

  /** Hands the helper's `agent.call` to the page and waits for its answer. */
  async function call(agent: string, command: unknown) {
    const answer = vi.fn()
    nativeEvents!.onAgentCall!(agent, command, answer, new AbortController().signal)
    await vi.waitFor(() => expect(answer).toHaveBeenCalledTimes(1))
    return answer.mock.calls[0][0]
  }

  it("runs the agent's command like the user's: the engine gets it, the history names the agent, the user can undo it", async () => {
    const session = await boosted()
    const sends = nativeEngine!.send.mock.calls.length
    const result = await call('claude-code', setParamCommand(firstParam, 0.3))
    expect(result).toMatchObject({ status: 'applied', output: { type: 'device.set_param' } })
    expect(session.project.params[firstParam]).toBe(0.3)
    expect(nativeEngine!.send.mock.calls.length).toBe(sends + 1)
    expect(session.dispatcher.history().undo.at(-1)).toMatchObject({ name: 'device.set_param', author: 'agent:claude-code' })
    session.dispatcher.run({ type: 'history.undo' } as Command)
    expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam])
    // The user's own edit after it is the user's.
    session.dispatcher.run(setParamCommand(firstParam, 0.6))
    expect(session.dispatcher.history().undo.at(-1)?.author).toBe('user')
  })

  it("makes an agent's consecutive calls one turn that one undo undoes, and keeps a user's gesture out of it (AG-3)", async () => {
    const session = await boosted()
    const second = Object.keys(DEFAULT_PARAMS)[1] as keyof typeof DEFAULT_PARAMS
    const before = session.dispatcher.history().undo.length
    await call('claude-code', setParamCommand(firstParam, 0.3))
    await call('claude-code', setParamCommand(second, 0.4))
    const turn = session.dispatcher.history().undo.slice(before)
    expect(turn).toHaveLength(1)
    expect(turn[0]).toMatchObject({ author: 'agent:claude-code', edits: 2 })
    expect(turn[0]!.group).not.toBeNull()
    // The user's gesture in the middle of a turn is its own entry, and the agent's next call starts a new turn.
    session.dispatcher.run(setParamCommand(firstParam, 0.5))
    await call('claude-code', setParamCommand(second, 0.6))
    const rows = session.dispatcher.history().undo.slice(before)
    expect(rows.map((e) => [e.author, e.edits])).toEqual([
      ['agent:claude-code', 2],
      ['user', 1],
      ['agent:claude-code', 1],
    ])
    expect(rows[2]!.group).not.toBe(rows[0]!.group)
    session.dispatcher.run({ type: 'history.undo' } as Command)
    session.dispatcher.run({ type: 'history.undo' } as Command)
    expect(session.project.params[firstParam]).toBe(0.3)
    session.dispatcher.run({ type: 'history.undo' } as Command)
    expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam])
    expect(session.project.params[second]).toBe(DEFAULT_PARAMS[second])
  })

  it('shows a device for an agent, selecting its track and asking the page to open the card, and does nothing for a refused pair (#1141)', async () => {
    const session = await boosted()
    const shown: string[] = []
    session.dispatcher.deviceShown = (device) => shown.push(device)
    const view = session.project.view!.project
    const track = Object.keys(view.tracks)[0]!
    const device = Object.keys(view.tracks[track]!.devices)[0]!
    expect(await call('a', { type: 'view.show_device', track, device })).toMatchObject({ status: 'applied', output: { type: 'view.show_device' } })
    expect(shown).toEqual([device])
    expect(session.project.selected?.id).toBe(track)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await call('a', { type: 'view.show_device', track, device: '00000000000000000000000009' })).toMatchObject({
      status: 'refused',
      error: { code: 'not_found' },
    })
    expect(shown).toEqual([device])
  })

  it('answers a refusal with the command error, without a toast for the user', async () => {
    const session = await boosted()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const result = await call('a', { type: 'device.set_param', device: '00000000000000000000000009', param: firstParam, value: 1 })
    expect(result).toMatchObject({ status: 'refused', error: { code: 'not_found' } })
    expect(session.engine.refusal).toBeNull()
    expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam])
  })

  it('answers invalid for what is not a command of this page, and unavailable for a command that needs a click', async () => {
    await boosted()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await call('a', { type: 'nope.nothing' })).toMatchObject({ status: 'invalid' })
    const sends = nativeEngine!.send.mock.calls.length
    expect(await call('a', { type: 'project.save_as' })).toMatchObject({ status: 'unavailable' })
    expect(nativeEngine!.send.mock.calls.length).toBe(sends)
  })

  it('answers unavailable before audio starts, and runs nothing later', async () => {
    const session = newSession()
    const result = await session.dispatcher.runForAgent({ type: 'project.reopen_last' } as Command, 'agent:a')
    expect(result).toMatchObject({ status: 'unavailable' })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(session.dispatcher.history().undo).toEqual([])
  })

  it('answers an agent that cancels an import with what was stopped, and refuses when it came too late (#735)', async () => {
    const session = newSession()
    const cancel = vi.spyOn(session.storage, 'cancelImport')
    // Nothing runs, and no project is needed to ask: nothing was stopped, and it is no failure.
    cancel.mockReturnValueOnce({ cancelled: 0, tooLate: 0 })
    expect(await session.dispatcher.runForAgent({ type: 'project.cancel_import_pack' }, 'agent:a')).toEqual({
      status: 'applied',
      output: { type: 'project.cancel_import_pack', cancelled: 0, too_late: 0 },
    })
    // An import stopped.
    cancel.mockReturnValueOnce({ cancelled: 2, tooLate: 0 })
    expect(await session.dispatcher.runForAgent({ type: 'project.cancel_import_pack' }, 'agent:a')).toEqual({
      status: 'applied',
      output: { type: 'project.cancel_import_pack', cancelled: 2, too_late: 0 },
    })
    // One stopped and one too late: applied, and it says so.
    cancel.mockReturnValueOnce({ cancelled: 1, tooLate: 1 })
    expect(await session.dispatcher.runForAgent({ type: 'project.cancel_import_pack' }, 'agent:a')).toMatchObject({
      status: 'applied',
      output: { cancelled: 1, too_late: 1 },
    })
    // Only an import whose project started to open: nothing was cancelled, and the agent is told so.
    cancel.mockReturnValueOnce({ cancelled: 0, tooLate: 1 })
    const late = await session.dispatcher.runForAgent({ type: 'project.cancel_import_pack' }, 'agent:a')
    expect(late).toMatchObject({ status: 'refused', error: { code: 'not_done' } })
    expect(JSON.stringify(late)).toContain('too late')
    expect(session.dispatcher.history().undo).toEqual([])
  })

  it('sets the theme for an agent (#687): applied in the page, nothing in the project, the history or the engine', async () => {
    const session = await boosted()
    const sends = nativeEngine!.send.mock.calls.length
    const before = session.dispatcher.history()
    expect(await call('a', { type: 'view.set_theme', theme: 'light' })).toEqual({ status: 'applied', output: { type: 'view.set_theme' } })
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(session.ui.theme.choice).toBe('light')
    expect(localStorage.getItem('faulk.theme')).toBe('light')
    expect(nativeEngine!.send.mock.calls.length).toBe(sends)
    expect(session.dispatcher.history()).toEqual(before)
    // The core does not check this path: a theme the command does not take is refused here, and nothing changes.
    expect(await call('a', { type: 'view.set_theme', theme: 'sepia' })).toMatchObject({ status: 'invalid' })
    expect(await call('a', { type: 'view.set_theme' })).toMatchObject({ status: 'invalid' })
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(await call('a', { type: 'view.set_theme', theme: 'dark' })).toMatchObject({ status: 'applied' })
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('sets the snapping before audio starts once there is a project, and nothing else (#194)', async () => {
    const session = newSession()
    const beat = { type: 'view.set_snap', view: 'arrangement', snap: 'beat' } as Command
    expect(session.dispatcher.run(beat)).toBe(false)
    expect(await session.dispatcher.runForAgent(beat, 'agent:a')).toMatchObject({ status: 'unavailable' })
    await session.dispatcher.newProject('Song')
    expect(session.dispatcher.run(beat)).toBe(true)
    expect(session.project.snap).toEqual({ arrangement: 'beat', piano_roll: 'auto' })
    expect(await session.dispatcher.runForAgent({ type: 'view.set_snap', view: 'piano_roll', snap: 'off' }, 'agent:a')).toEqual({
      status: 'applied',
      output: expect.objectContaining({ previous: 'auto' }),
    })
    expect(session.project.snap.piano_roll).toBe('off')
    expect(session.dispatcher.history().undo).toEqual([])
    expect(session.dispatcher.run({ type: 'arrangement.marker.add', tick: 0 })).toBe(false)
  })

  it('shows a device before audio starts once there is a project, so the chips work without an engine (#1141)', async () => {
    const session = newSession()
    const shown: string[] = []
    session.dispatcher.deviceShown = (device) => shown.push(device)
    await session.dispatcher.newProject('Song')
    const view = session.project.view!.project
    const track = Object.keys(view.tracks)[0]!
    const device = Object.keys(view.tracks[track]!.devices)[0]!
    const show = { type: 'view.show_device', track, device } as Command
    expect(session.dispatcher.run(show)).toBe(true)
    expect(shown).toEqual([device])
    expect(session.dispatcher.run({ type: 'view.show_device', track, device: '00000000000000000000000009' } as Command)).toBe(false)
    expect(shown).toEqual([device])
    expect(session.dispatcher.run({ type: 'view.select_track', track } as Command)).toBe(false)
  })

  it('sets the export name before audio starts once there is a project, and the dialog proposes it (#1078)', async () => {
    const session = newSession()
    const name = { type: 'view.set_export_name', name: 'Mix 2' } as Command
    expect(session.dispatcher.run(name)).toBe(false)
    await session.dispatcher.newProject('Song')
    expect(session.dispatcher.exportHost.exportName()).toBeNull()
    expect(session.dispatcher.run(name)).toBe(true)
    expect(session.dispatcher.exportHost.exportName()).toBe('Mix 2')
    expect(await session.dispatcher.runForAgent({ type: 'view.set_export_name', name: null }, 'agent:a')).toEqual({
      status: 'applied',
      output: expect.objectContaining({ previous: 'Mix 2' }),
    })
    expect(session.dispatcher.exportHost.exportName()).toBeNull()
    expect(session.dispatcher.history().undo).toEqual([])
  })

  it('keeps the export range and the two last names before audio starts, and the host reads them (#1083)', async () => {
    const session = newSession()
    const range = { type: 'view.set_export_range', range: { region: 'bars', from_bar: 29, to_bar: 32 } } as Command
    expect(session.dispatcher.run(range)).toBe(false)
    await session.dispatcher.newProject('Song')
    const host = session.dispatcher.exportHost
    expect(host.exportRange()).toBeNull()
    expect(session.dispatcher.run(range)).toBe(true)
    expect(host.exportRange()).toEqual({ region: 'bars', from_bar: 29, to_bar: 32 })
    session.dispatcher.run({ type: 'view.set_export_name', name: 'Song' } as Command)
    session.dispatcher.run({ type: 'view.set_export_name', name: 'Song - no lead' } as Command)
    expect([host.exportName(), host.exportNameBefore()]).toEqual(['Song - no lead', 'Song'])
    expect(
      await session.dispatcher.runForAgent({ type: 'view.set_export_range', range: { region: 'bars', from_bar: 3, to_bar: 2 } } as Command, 'agent:a'),
    ).toMatchObject({
      status: 'refused',
    })
    expect(host.exportRange()).toEqual({ region: 'bars', from_bar: 29, to_bar: 32 })
    expect(host.masterGainDb()).toBe(0)
    expect(session.dispatcher.history().undo).toEqual([])
  })

  it('sets the theme before audio starts, for the menu and for an agent (#687)', async () => {
    const session = newSession()
    expect(session.dispatcher.run({ type: 'view.set_theme', theme: 'light' })).toBe(true)
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(await session.dispatcher.runForAgent({ type: 'view.set_theme', theme: 'dark' }, 'agent:a')).toMatchObject({ status: 'applied' })
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
  })

  it('answers the stored projects for project.list_stored', async () => {
    await boosted()
    expect(await call('a', { type: 'project.list_stored' })).toEqual({
      status: 'applied',
      output: { recent: [], browser: [] },
    })
  })

  it('answers unavailable, at once, a call that reaches a session the page no longer plays', async () => {
    const session = await boosted()
    const events = nativeEvents!
    await session.dispatcher.enterWeb()
    const answer = vi.fn()
    events.onAgentCall!('a', setParamCommand(firstParam, 0.3), answer, new AbortController().signal)
    expect(answer).toHaveBeenCalledWith(expect.objectContaining({ status: 'unavailable' }))
    expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam])
  })

  /** The agent `agent` opens a history group and edits in it; the user cannot undo meanwhile. */
  async function groupOpenedBy(session: Awaited<ReturnType<typeof boosted>>, agent: string) {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await call(agent, { type: 'history.begin_group' })).toMatchObject({ status: 'applied' })
    expect(await call(agent, setParamCommand(firstParam, 0.3))).toMatchObject({ status: 'applied' })
    session.dispatcher.run({ type: 'history.undo' } as Command)
    expect(session.project.params[firstParam], 'undo is refused while the group is open').toBe(0.3)
  }

  it('closes the group of an agent that left: the user undoes it at once (#641)', async () => {
    const session = await boosted()
    await groupOpenedBy(session, 'claude-code')
    nativeEvents!.onAgentLeft!('claude-code')
    session.dispatcher.run({ type: 'history.undo' } as Command)
    expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam])
  })

  it("leaves an agent's group open when another agent leaves, or when Boost ends while the control link stays (#641)", async () => {
    const session = await boosted()
    await vi.waitFor(() => expect(controls).toHaveLength(1))
    await groupOpenedBy(session, 'a')
    nativeEvents!.onAgentLeft!('b')
    controls[0].events.onAgentLeft('b')
    await session.dispatcher.enterWeb()
    session.dispatcher.run({ type: 'history.undo' } as Command)
    expect(session.project.params[firstParam]).toBe(0.3)
    // Its calls now come on the control link, and it closes its own group.
    expect(await call2(controls[0], 'a', { type: 'history.end_group' })).toMatchObject({ status: 'applied' })
    session.dispatcher.run({ type: 'history.undo' } as Command)
    expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam])
  })

  it("closes an agent's group when the page loses both its Boost session and its control link (#641)", async () => {
    const session = await boosted()
    await vi.waitFor(() => expect(controls).toHaveLength(1))
    await groupOpenedBy(session, 'a')
    controls[0].events.onClosed(false)
    session.dispatcher.run({ type: 'history.undo' } as Command)
    expect(session.project.params[firstParam], 'the Boost session still links the page').toBe(0.3)
    nativeEvents!.onClosed()
    session.dispatcher.run({ type: 'history.undo' } as Command)
    expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam])
  })

  async function call2(link: FakeControl, agent: string, command: unknown) {
    const answer = vi.fn()
    link.events.onAgentCall(agent, command, answer, new AbortController().signal)
    await vi.waitFor(() => expect(answer).toHaveBeenCalledTimes(1))
    return answer.mock.calls[0][0]
  }
})

describe("an agent's calls on the control link, in Web mode and without an output (#608)", () => {
  beforeEach(() => {
    webs = []
    controls.length = 0
    nativeEngine = null
    midiOn = false
    localStorage.clear()
    controlOpen.mockClear()
    probeHelper.mockReset()
    probeHelper.mockResolvedValue({ status: 'available', audioOutput: true })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  /** A started page, paired, that probed the helper: its control link is open. */
  async function linked() {
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    await session.dispatcher.checkHelper()
    await vi.waitFor(() => expect(controls).toHaveLength(1))
    return session
  }

  async function call(link: FakeControl, agent: string, command: unknown) {
    const answer = vi.fn()
    link.events.onAgentCall(agent, command, answer, new AbortController().signal)
    await vi.waitFor(() => expect(answer).toHaveBeenCalledTimes(1))
    return answer.mock.calls[0][0]
  }

  /** The agent `agent` opens a history group on the control link and edits in it; the user cannot undo meanwhile. */
  async function groupOpenedBy(session: Awaited<ReturnType<typeof linked>>, agent: string) {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await call(controls[0], agent, { type: 'history.begin_group' })).toMatchObject({ status: 'applied' })
    expect(await call(controls[0], agent, setParamCommand(firstParam, 0.3))).toMatchObject({ status: 'applied' })
    session.dispatcher.run({ type: 'history.undo' } as Command)
    expect(session.project.params[firstParam], 'undo is refused while the group is open').toBe(0.3)
  }

  it('closes the group of an agent that left, in Web mode (#641)', async () => {
    const session = await linked()
    await groupOpenedBy(session, 'claude-code')
    controls[0].events.onAgentLeft('claude-code')
    session.dispatcher.run({ type: 'history.undo' } as Command)
    expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam])
  })

  it("closes an agent's group when the helper drops the page's only link (#641)", async () => {
    const session = await linked()
    await groupOpenedBy(session, 'a')
    controls[0].events.onClosed(false)
    session.dispatcher.run({ type: 'history.undo' } as Command)
    expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam])
  })

  it("closes an agent's group when the page itself replaces its only link for another helper's (#641)", async () => {
    pairHelper.mockResolvedValue({ status: 'paired', token: 'second' })
    const session = await linked()
    await groupOpenedBy(session, 'a')
    await session.dispatcher.pair('12345678')
    await vi.waitFor(() => expect(controls.map((c) => c.token)).toEqual(['x', 'second']))
    expect(controls[0].close).toHaveBeenCalled()
    session.dispatcher.run({ type: 'history.undo' } as Command)
    expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam])
  })

  it('runs the call in Web mode like the user, through the Web engine: history author, undo, refusal', async () => {
    const session = await linked()
    expect(controls[0].token).toBe('x')
    expect(session.engine.mode).toBe('web')
    const sends = webs[0].send.mock.calls.length
    expect(await call(controls[0], 'claude-code', setParamCommand(firstParam, 0.3))).toMatchObject({ status: 'applied' })
    expect(session.project.params[firstParam]).toBe(0.3)
    expect(webs[0].send.mock.calls.length).toBe(sends + 1)
    expect(session.dispatcher.history().undo.at(-1)).toMatchObject({ name: 'device.set_param', author: 'agent:claude-code' })
    session.dispatcher.run({ type: 'history.undo' } as Command)
    expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam])
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const refused = await call(controls[0], 'a', { type: 'device.set_param', device: '00000000000000000000000009', param: firstParam, value: 1 })
    expect(refused).toMatchObject({ status: 'refused', error: { code: 'not_found' } })
    expect(await call(controls[0], 'a', { type: 'project.save_as' })).toMatchObject({ status: 'unavailable' })
  })

  it('serves while the helper has no output: the page waits for it in Web mode and the link still runs the call', async () => {
    probeHelper.mockResolvedValue({ status: 'available', audioOutput: false })
    const session = await linked()
    vi.spyOn(NativeEngine, 'connect').mockImplementationOnce(() => Promise.reject(new NoOutputError()))
    await session.dispatcher.enterBoost()
    expect(session.engine.awaitingOutput).toBe(true)
    expect(await call(controls[0], 'a', setParamCommand(firstParam, 0.4))).toMatchObject({ status: 'applied' })
    expect(session.engine.mode).toBe('web')
    session.dispatcher.stayInWeb()
  })

  it('answers unavailable before audio starts, and links nothing without a pairing or a helper', async () => {
    const unpaired = newSession()
    await unpaired.dispatcher.checkHelper()
    expect(controlOpen).not.toHaveBeenCalled()

    localStorage.setItem(TOKEN_KEY, 'x')
    probeHelper.mockResolvedValueOnce({ status: 'absent' })
    const absent = newSession()
    await absent.dispatcher.checkHelper()
    expect(controlOpen).not.toHaveBeenCalled()

    const early = newSession()
    await early.dispatcher.checkHelper()
    await vi.waitFor(() => expect(controls).toHaveLength(1))
    expect(await call(controls[0], 'a', setParamCommand(firstParam, 0.3))).toMatchObject({ status: 'unavailable' })
  })

  it('opens one link for two requests at once, and none again while it is open', async () => {
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await Promise.all([session.dispatcher.checkHelper(), session.dispatcher.checkHelper(), session.dispatcher.linkControl()])
    await session.dispatcher.linkControl()
    expect(controlOpen).toHaveBeenCalledTimes(1)
  })

  it('links once paired, and relinks with a new token after another pairing', async () => {
    pairHelper.mockResolvedValue({ status: 'paired', token: 'first' })
    const session = newSession()
    await session.dispatcher.start()
    await session.dispatcher.pair('12345678')
    await vi.waitFor(() => expect(controls.map((c) => c.token)).toEqual(['first']))
    pairHelper.mockResolvedValue({ status: 'paired', token: 'second' })
    await session.dispatcher.pair('12345678')
    await vi.waitFor(() => expect(controls.map((c) => c.token)).toEqual(['first', 'second']))
    expect(controls[0].close).toHaveBeenCalled()
  })

  it('forgets the pairing when the running helper refuses the link, and keeps it when the helper is gone', async () => {
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    controlOpen.mockRejectedValueOnce(new Error('refused'))
    await session.dispatcher.linkControl()
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull()
    expect(session.engine.paired).toBe(false)

    localStorage.setItem(TOKEN_KEY, 'x')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    controlOpen.mockRejectedValueOnce(new Error('gone'))
    probeHelper.mockResolvedValueOnce({ status: 'absent' })
    await session.dispatcher.linkControl()
    expect(localStorage.getItem(TOKEN_KEY)).toBe('x')
    // Tried again: the helper is back.
    await vi.advanceTimersByTimeAsync(CONTROL_RETRY_MS[0])
    await vi.waitFor(() => expect(controls).toHaveLength(1))
  })

  it('a lost link is tried again, slower and slower, without end, until the helper is back', async () => {
    const session = await linked()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    probeHelper.mockResolvedValue({ status: 'absent' })
    probeHelper.mockClear()
    controls[0].events.onClosed(false)
    // The delays of CONTROL_RETRY_MS, then its last one again: well past two minutes.
    const delays = [...CONTROL_RETRY_MS, ...Array(6).fill(CONTROL_RETRY_MS.at(-1))]
    for (const [i, delay] of delays.entries()) {
      await vi.advanceTimersByTimeAsync(delay - 1)
      expect(probeHelper).toHaveBeenCalledTimes(i)
      await vi.advanceTimersByTimeAsync(1)
      expect(probeHelper).toHaveBeenCalledTimes(i + 1)
    }
    expect(session.engine.helper).not.toBe('checking')
    probeHelper.mockResolvedValue({ status: 'available', audioOutput: true })
    await vi.advanceTimersByTimeAsync(CONTROL_RETRY_MS.at(-1)!)
    await vi.waitFor(() => expect(controls).toHaveLength(2))
    expect(session.engine.helper).toBe('available')
    // Linked again: no more tries, and the next loss starts from the first delay.
    probeHelper.mockClear()
    await vi.advanceTimersByTimeAsync(5 * CONTROL_RETRY_MS.at(-1)!)
    expect(probeHelper).not.toHaveBeenCalled()
    probeHelper.mockResolvedValue({ status: 'absent' })
    controls[1].events.onClosed(false)
    await vi.advanceTimersByTimeAsync(CONTROL_RETRY_MS[0])
    expect(probeHelper).toHaveBeenCalledTimes(1)
  })

  it('a link closed after a newer one replaced it does not start the tries', async () => {
    pairHelper.mockResolvedValue({ status: 'paired', token: 'first' })
    const session = newSession()
    await session.dispatcher.start()
    await session.dispatcher.pair('12345678')
    pairHelper.mockResolvedValue({ status: 'paired', token: 'second' })
    await session.dispatcher.pair('12345678')
    await vi.waitFor(() => expect(controls).toHaveLength(2))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    probeHelper.mockClear()
    controls[0].events.onClosed(false)
    await vi.advanceTimersByTimeAsync(CONTROL_RETRY_MS[0] * 2)
    expect(probeHelper).not.toHaveBeenCalled()
  })

  it('a link the helper pushed out for newer ones is not tried again on its own, a later probe links it', async () => {
    const session = await linked()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    probeHelper.mockClear()
    controls[0].events.onClosed(true)
    await vi.advanceTimersByTimeAsync(10 * CONTROL_RETRY_MS.at(-1)!)
    expect(probeHelper).not.toHaveBeenCalled()
    expect(controls).toHaveLength(1)
    await session.dispatcher.checkHelper()
    await vi.waitFor(() => expect(controls).toHaveLength(2))
    // Or the user turns to it: it links again, as the newest.
    controls[1].events.onClosed(true)
    session.dispatcher.toFront()
    await vi.waitFor(() => expect(controls).toHaveLength(3))
    session.dispatcher.toFront()
    expect(controls[2].front).toHaveBeenCalledTimes(1)
    expect(controls).toHaveLength(3)
  })

  it('a helper of another protocol on the link is shown as incompatible, keeps the pairing and is not retried (#658)', async () => {
    const { ControlIncompatible } = await import('../agents/control-link')
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    controlOpen.mockRejectedValueOnce(new ControlIncompatible(PROTOCOL_VERSION + 1))
    await session.dispatcher.linkControl()
    expect(session.engine.helper).toBe('incompatible')
    expect(session.engine.helperProtocol).toBe(PROTOCOL_VERSION + 1)
    expect(localStorage.getItem(TOKEN_KEY)).toBe('x')
    await vi.advanceTimersByTimeAsync(CONTROL_RETRY_MS[0] * 2)
    expect(controls).toHaveLength(0)
  })

  it('a link too slow to open keeps the pairing and is tried again', async () => {
    const { ControlTimeout } = await import('../agents/control-link')
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    controlOpen.mockRejectedValueOnce(new ControlTimeout())
    await session.dispatcher.linkControl()
    expect(localStorage.getItem(TOKEN_KEY)).toBe('x')
    expect(session.engine.paired).toBe(true)
    await vi.advanceTimersByTimeAsync(CONTROL_RETRY_MS[0])
    await vi.waitFor(() => expect(controls).toHaveLength(1))
  })

  it('a link lost in Boost is opened again while the session plays on', async () => {
    const session = await linked()
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    await session.dispatcher.enterBoost()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    controls[0].events.onClosed(false)
    await vi.advanceTimersByTimeAsync(CONTROL_RETRY_MS[0])
    await vi.waitFor(() => expect(controls).toHaveLength(2))
    expect(session.engine.mode).toBe('native')
    expect(session.engine.helper).toBe('connected')
  })

  it('tells the helper when the page comes to the front', async () => {
    const session = await linked()
    session.dispatcher.toFront()
    expect(controls[0].front).toHaveBeenCalledTimes(1)
  })

  it('keeps the link through Boost and back, where the session takes the calls', async () => {
    const session = await linked()
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    await session.dispatcher.enterBoost()
    expect(session.engine.mode).toBe('native')
    await session.dispatcher.enterWeb()
    expect(controls).toHaveLength(1)
    expect(controls[0].close).not.toHaveBeenCalled()
    expect(await call(controls[0], 'a', setParamCommand(firstParam, 0.5))).toMatchObject({ status: 'applied' })
  })
})

describe('audio files imported by the page (AU-1)', () => {
  beforeEach(() => {
    webs = []
    nativeEngine = null
    midiOn = false
    midiReleaseAll = () => Promise.resolve()
    localStorage.clear()
  })

  it('clip.choose_audio reaches the import; a file imported becomes a clip by clip.import_audio, and in Boost no byte of it goes to the helper', async () => {
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    await session.dispatcher.enterBoost()
    session.dispatcher.run({ type: 'track.create', kind: 'audio' } as Command)
    const track = Object.entries(session.project.view!.project.tracks).find(([, t]) => t?.kind === 'audio')![0]
    const choose = vi.spyOn(session.audioImport, 'choose').mockImplementation(() => {})
    expect(session.dispatcher.run({ type: 'clip.choose_audio', track })).toBe(true)
    expect(choose).toHaveBeenCalledWith(track)
    const cancel = vi.spyOn(session.audioImport, 'cancel')
    expect(session.dispatcher.run({ type: 'clip.cancel_audio_import' })).toBe(true)
    expect(cancel).toHaveBeenCalledTimes(1)
    // The store's import (its own tests run the pipeline): the metadata of a file it kept.
    const hash = '9e'.repeat(32)
    vi.spyOn(session.storage, 'importAudio').mockResolvedValue({ hash, sample_rate: 44_100, channels: 2, frames: 22_050, name: 'kick.wav' })
    const sent = nativeEngine.send.mock.calls.length
    const pushed = nativeEngine.push.mock.calls.length
    const file = new File([new Uint8Array(1 << 16).fill(0x5a)], 'kick.wav')
    expect(await session.audioImport.importFiles(track, [file])).toEqual([hash])
    const clips = Object.values(session.project.view!.project.tracks[track]!.clips)
    expect(clips).toHaveLength(1)
    expect(clips[0]).toMatchObject({ name: 'kick', content: { audio: { media: { hash, name: 'kick.wav', frames: 22_050 } } } })
    expect(session.dispatcher.history().undo.at(-1)).toBeDefined()
    // Whatever reached the helper is engine messages, a few bytes, never the file's.
    const reached = [
      ...nativeEngine.send.mock.calls.slice(sent).map((call) => call[1] as Uint8Array),
      ...nativeEngine.push.mock.calls.slice(pushed).map((call) => call[0] as Uint8Array),
    ]
    const total = reached.reduce((n, bytes) => n + bytes.length, 0)
    expect(total).toBeLessThan(1024)
    for (const bytes of reached)
      expect(bytes.some((_, i) => bytes.subarray(i, i + 64).length === 64 && bytes.subarray(i, i + 64).every((b) => b === 0x5a))).toBe(false)
    // Undo takes the clip away; the file stays where the store put it (no store call).
    session.dispatcher.run({ type: 'history.undo' })
    expect(Object.values(session.project.view!.project.tracks[track]!.clips)).toHaveLength(0)
  })
})

describe("an agent's destructive calls wait for the user's answer in the page (AG-4)", () => {
  beforeEach(() => {
    webs = []
    nativeEngine = null
    midiOn = false
    midiReleaseAll = () => Promise.resolve()
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  async function started() {
    const session = newSession()
    await session.dispatcher.start()
    return session
  }

  /** The storage actions, mocked to say they were done: none may be called before the user allows it. */
  function storageSpies(session: ReturnType<typeof newSession>) {
    return {
      newProject: vi.spyOn(session.storage, 'newProject'),
      openRecent: vi.spyOn(session.storage, 'openRecent').mockResolvedValue(true),
      openBrowserProject: vi.spyOn(session.storage, 'openBrowserProject').mockResolvedValue(true),
      reopenLast: vi.spyOn(session.storage, 'reopenLast').mockResolvedValue(true),
      openUrl: vi.spyOn(session.storage, 'openUrl').mockResolvedValue(true),
      deleteBrowserProject: vi.spyOn(session.storage, 'deleteBrowserProject').mockResolvedValue(true),
      keepMine: vi.spyOn(session.storage, 'keepMine').mockResolvedValue(true),
      loadDisk: vi.spyOn(session.storage, 'loadDisk').mockResolvedValue(true),
    }
  }

  /** A valid call of each command an agent must be allowed to run: every destructive command and every guarded storage action. */
  function guardedCalls(): Command[] {
    const calls: Record<string, Command> = {
      'project.new': { type: 'project.new' },
      'project.open': { type: 'project.open', folder: 'elsewhere' },
      'project.open_recent': { type: 'project.open_recent', id: 'r1' },
      'project.open_browser_project': { type: 'project.open_browser_project', dir: 'd1' },
      'project.reopen_last': { type: 'project.reopen_last' },
      'project.open_url': { type: 'project.open_url', url: 'https://cdn.jsdelivr.net/gh/sprkl/faulk-journey@main/tracks/a/project.faulkpack' },
      'project.delete_browser_project': { type: 'project.delete_browser_project', dir: 'd1' },
      'project.keep_mine': { type: 'project.keep_mine' },
      'project.load_folder_version': { type: 'project.load_folder_version' },
    }
    // Enumerated from the generated lists, never from memory: a command added to either must get a call here.
    const types = [...new Set([...DESTRUCTIVE_COMMANDS, ...Object.keys(STORAGE_GUARDED)])]
    expect(types.filter((type) => !(type in calls))).toEqual([])
    return types.map((type) => calls[type]!)
  }

  it('asks before every destructive command and every guarded storage action; a refusal runs nothing', async () => {
    const session = await started()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(session.storage, 'inConflict', 'get').mockReturnValue(true)
    const spies = storageSpies(session)
    session.dispatcher.run(setParamCommand(firstParam, 0.6))
    const history = session.dispatcher.history().undo.length
    const id = session.project.view!.project.id
    for (const command of guardedCalls()) {
      const answer = session.dispatcher.runForAgent(command, 'agent:claude-code')
      await vi.waitFor(() => expect(session.dispatcher.confirmations.current, command.type).not.toBeNull())
      expect(session.dispatcher.confirmations.current?.agent).toBe('agent:claude-code')
      session.dispatcher.confirmations.answer(false)
      expect(await answer, command.type).toMatchObject({ status: 'refused', error: { code: 'confirmation.declined' } })
    }
    for (const [name, spy] of Object.entries(spies)) expect(spy, name).not.toHaveBeenCalled()
    expect(session.project.view!.project.id).toBe(id)
    expect(session.project.params[firstParam]).toBe(0.6)
    expect(session.dispatcher.history().undo).toHaveLength(history)
    expect(session.storage.confirm).toBeNull()
  })

  it('answers mixer.levels from the meters held since the last call, in dBFS, and changes nothing (#665)', async () => {
    const session = await started()
    const slots = session.project.view!.slots
    const slot = slots.tracks[SINGLE_SYNTH.track]!
    const m = (peak: number) => ({ peakL: peak, peakR: peak, rmsL: peak / 2, rmsR: peak / 2, gainReductionDb: 0 })
    const tracks = Array.from({ length: slot + 1 }, (_, i) => m(i === slot ? 0.5 : 0))
    session.engine.started = true
    session.dispatcher.levelHold.feed({ epoch: slots.epoch, transport: 'playing', tracks, master: m(1) } as never, performance.now())
    const history = session.dispatcher.history().undo.length
    const first = await session.dispatcher.runForAgent({ type: 'mixer.levels' }, 'agent:a')
    if (first.status !== 'applied') throw new Error(JSON.stringify(first))
    const out = first.output as { playing: boolean; tracks: { track: string; peak_db: number | null }[]; master: { peak_db: number | null } }
    expect(out.playing).toBe(true)
    expect(out.master.peak_db).toBeCloseTo(0, 6)
    expect(out.tracks.find((t) => t.track === SINGLE_SYNTH.track)!.peak_db).toBeCloseTo(20 * Math.log10(0.5), 6)
    expect(session.dispatcher.history().undo).toHaveLength(history)
    // Taken: nothing heard since.
    const second = await session.dispatcher.runForAgent({ type: 'mixer.levels' }, 'agent:a')
    expect(second).toMatchObject({ status: 'applied', output: { playing: true, master: { peak_db: null } } })
    expect((first.output as { silenced_frames: number }).silenced_frames).toBe(0)
  })

  it('tells an agent through mixer.levels how many frames the output protection silenced (#667)', async () => {
    const session = await started()
    session.engine.silencedFrames = 131
    const answer = await session.dispatcher.runForAgent({ type: 'mixer.levels' }, 'agent:a')
    expect(answer).toMatchObject({ status: 'applied', output: { silenced_frames: 131 } })
  })

  it('tells an agent through mixer.levels the device latency the engine compensates (#749)', async () => {
    const session = await started()
    session.engine.latencyFrames = 72
    session.engine.status = { kind: 'web', sampleRate: 48_000, estimatedLatencyMs: null }
    const answer = await session.dispatcher.runForAgent({ type: 'mixer.levels' }, 'agent:a')
    expect(answer).toMatchObject({ status: 'applied', output: { latency_frames: 72, latency_ms: 1.5, latency_capped: false } })
    session.engine.latencyCapped = true
    const capped = await session.dispatcher.runForAgent({ type: 'mixer.levels' }, 'agent:a')
    expect(capped).toMatchObject({ status: 'applied', output: { latency_capped: true } })
  })

  describe('project.analyze_render (#665)', () => {
    const levels = {
      frames: 192_000,
      tracks: [{ peak_l: 0.5, peak_r: 0.5, rms_l: 0.1, rms_r: 0.1 }],
      master: { peak_l: 0.5, peak_r: 0.5, rms_l: 0.1, rms_r: 0.1 },
      silenced: 2,
      reduction: 0,
    }
    async function withSong(outcome: (...args: never[]) => Promise<unknown>) {
      const session = await started()
      const run = (command: Command) => session.dispatcher.run(command, { quiet: true })
      run({ type: 'clip.create', track: SINGLE_SYNTH.track, at: { at: 'arrangement', start: 0 }, length: 7680 } as Command)
      const analyzer = { busy: false, run: vi.fn(outcome) }
      session.dispatcher.analyzer = analyzer as never
      return { session, analyzer }
    }

    it('renders offline, stages what it measured and answers, changing nothing', async () => {
      const { session, analyzer } = await withSong(async () => ({ status: 'done', levels }))
      const history = session.dispatcher.history().undo.length
      const result = await session.dispatcher.runForAgent({ type: 'project.analyze_render' }, 'agent:a')
      if (result.status !== 'applied') throw new Error(JSON.stringify(result))
      expect(analyzer.run).toHaveBeenCalledTimes(1)
      const out = result.output as { silenced_frames: number; master: { peak_db: number }; tracks: { peak_db: number | null }[] }
      expect(out.silenced_frames).toBe(2)
      expect(out.master.peak_db).toBeCloseTo(20 * Math.log10(0.5), 6)
      expect(out.tracks[0].peak_db).toBeCloseTo(20 * Math.log10(0.5), 6)
      expect(session.dispatcher.history().undo).toHaveLength(history)
      // Nothing is left staged for a later call.
      expect(await session.dispatcher.runForAgent({ type: 'project.analyze_render' }, 'agent:a')).toMatchObject({ status: 'applied' })
    })

    it('refuses an empty range before any render, and a bound range over the limit', async () => {
      const { session, analyzer } = await withSong(async () => ({ status: 'done', levels }))
      const refused = await session.dispatcher.runForAgent({ type: 'project.analyze_render', from_bar: 90, to_bar: 91 } as Command, 'agent:a')
      expect(refused).toMatchObject({ status: 'refused', error: { code: 'invalid' } })
      const bad = await session.dispatcher.runForAgent({ type: 'project.analyze_render', from_bar: 2 } as Command, 'agent:a')
      expect(bad).toMatchObject({ status: 'refused' })
      expect(analyzer.run).not.toHaveBeenCalled()
    })

    it('answers unavailable, with nothing staged, when the render is busy, cancelled, or failed', async () => {
      for (const outcome of [{ status: 'busy' }, { status: 'aborted' }, { status: 'failed', reason: 'boom' }]) {
        const { session } = await withSong(async () => outcome)
        const result = await session.dispatcher.runForAgent({ type: 'project.analyze_render' }, 'agent:a')
        expect(result, outcome.status).toMatchObject({ status: 'unavailable' })
        // A later call with a working render still measures.
        session.dispatcher.analyzer = { busy: false, run: async () => ({ status: 'done', levels }) } as never
        expect(await session.dispatcher.runForAgent({ type: 'project.analyze_render' }, 'agent:a')).toMatchObject({ status: 'applied' })
      }
    })

    it('does not start while another analysis runs or the page exports a file', async () => {
      const { session, analyzer } = await withSong(async () => ({ status: 'done', levels }))
      analyzer.busy = true
      expect(await session.dispatcher.runForAgent({ type: 'project.analyze_render' }, 'agent:a')).toMatchObject({ status: 'unavailable' })
      expect(analyzer.run).not.toHaveBeenCalled()
    })
  })

  describe('project.measure_audio (#1005)', () => {
    const level = (peak: number, rms: number) => ({
      frames: 96_000,
      tracks: [],
      master: { peak_l: peak, peak_r: peak, rms_l: rms, rms_r: rms },
      silenced: 0,
      reduction: 0,
    })
    type Job = { setup: Uint8Array; tracks: string[] }
    async function withSong(outcome: (jobs: Job[]) => Promise<unknown>) {
      const session = await started()
      const run = (command: Command) => session.dispatcher.run(command, { quiet: true })
      run({ type: 'clip.create', track: SINGLE_SYNTH.track, at: { at: 'arrangement', start: 0 }, length: 7680 } as Command)
      const analyzer = { busy: false, run: vi.fn(), runAll: vi.fn(outcome) }
      session.dispatcher.analyzer = analyzer as never
      return { session, analyzer }
    }
    const measure = (fields: object) => ({ type: 'project.measure_audio', from_bar: 1, to_bar: 2, ...fields }) as Command
    /** The dispatcher's core, read directly: the project as it is, and a command run with nothing staged. */
    const coreOf = (session: { dispatcher: unknown }) =>
      (session.dispatcher as { core: { project(): unknown; run(command: Command): { report: { status: string } } } | null }).core

    it('renders the range, then again with the tracks muted, and answers the gap, changing nothing', async () => {
      const { session, analyzer } = await withSong(async (jobs) => ({
        status: 'done',
        levels: jobs.map((_, i) => (i === 0 ? level(0.5, 0.2) : level(0.25, 0.1))),
      }))
      const before = JSON.stringify(coreOf(session)?.project())
      const history = session.dispatcher.history().undo.length
      const result = await session.dispatcher.runForAgent(measure({ without: [SINGLE_SYNTH.track, SINGLE_SYNTH.track] }), 'agent:a')
      if (result.status !== 'applied') throw new Error(JSON.stringify(result))
      expect(analyzer.runAll).toHaveBeenCalledTimes(1)
      const jobs = analyzer.runAll.mock.calls[0][0] as Job[]
      expect(jobs).toHaveLength(2)
      // The same tracks, the second snapshot holding the mute.
      expect(jobs[1].tracks).toEqual(jobs[0].tracks)
      expect(jobs[1].setup).not.toEqual(jobs[0].setup)
      const out = result.output as { mix: { rms_db: number }; without: string[]; without_mix: { rms_db: number }; rms_gap_db: number }
      expect(out.without).toEqual([SINGLE_SYNTH.track])
      expect(out.mix.rms_db).toBeCloseTo(20 * Math.log10(0.2), 6)
      expect(out.rms_gap_db).toBeCloseTo(20 * Math.log10(2), 6)
      expect(JSON.stringify(coreOf(session)?.project())).toBe(before)
      expect(session.dispatcher.history().undo).toHaveLength(history)
    })

    it('renders once without tracks to mute', async () => {
      const { session, analyzer } = await withSong(async (jobs) => ({ status: 'done', levels: jobs.map(() => level(0.5, 0.2)) }))
      const result = await session.dispatcher.runForAgent(measure({}), 'agent:a')
      expect(result).toMatchObject({ status: 'applied', output: { without: [], without_mix: null, rms_gap_db: null } })
      expect((analyzer.runAll.mock.calls[0][0] as Job[]).length).toBe(1)
    })

    it('refuses a bad range, an unknown track, a missing bar or an unknown field before any render', async () => {
      const { session, analyzer } = await withSong(async () => ({ status: 'done', levels: [] }))
      for (const fields of [
        { from_bar: 3, to_bar: 2 },
        { from_bar: 90, to_bar: 91 },
        { without: ['t-0000000000000000000000000000'] },
        { to_bar: undefined },
        { colour: 1 },
        { muted: true, without: [SINGLE_SYNTH.track] },
        { muted: false },
        { measure: false },
        { analysis: false },
        { region: null },
        { bit_depth: null },
        { sample_rate: null },
      ]) {
        const result = await session.dispatcher.runForAgent(measure(fields), 'agent:a')
        expect(['refused', 'invalid'], JSON.stringify(fields)).toContain(result.status)
      }
      expect(analyzer.runAll).not.toHaveBeenCalled()
    })

    it('answers unavailable, with nothing staged, when busy, cancelled, failed, or while a render runs', async () => {
      for (const outcome of [{ status: 'busy' }, { status: 'aborted' }, { status: 'failed', reason: 'boom' }]) {
        const { session } = await withSong(async () => outcome)
        expect(await session.dispatcher.runForAgent(measure({}), 'agent:a'), outcome.status).toMatchObject({ status: 'unavailable' })
        // Nothing was staged: the command alone does not answer.
        expect(coreOf(session)?.run(measure({})).report.status).toBe('refused')
      }
      const { session, analyzer } = await withSong(async () => ({ status: 'done', levels: [] }))
      analyzer.busy = true
      expect(await session.dispatcher.runForAgent(measure({}), 'agent:a')).toMatchObject({ status: 'unavailable' })
      // The user's export is running: no second render beside it.
      analyzer.busy = false
      session.dispatcher.audioExport = { busy: true } as never
      expect(await session.dispatcher.runForAgent(measure({}), 'agent:a')).toMatchObject({
        status: 'unavailable',
        reason: expect.stringContaining('exporting'),
      })
      expect(analyzer.runAll).not.toHaveBeenCalled()
    })

    it('is what the user\'s "Measure level" runs (#201): one render, the mute of the moment in it, nothing in the history', async () => {
      const { session, analyzer } = await withSong(async (jobs) => ({ status: 'done', levels: jobs.map(() => level(0.5, 0.2)) }))
      const history = session.dispatcher.history().undo.length
      const first = await session.dispatcher.measureLevel(1, 2)
      expect(first).toMatchObject({ status: 'applied', output: { start_tick: 0, end_tick: 7680, without: [], without_mix: null } })
      expect(session.dispatcher.history().undo).toHaveLength(history)
      session.dispatcher.run({ type: 'mixer.set_mute', track: SINGLE_SYNTH.track, mute: true }, { quiet: true })
      const muted = session.dispatcher.history().undo.length
      expect(await session.dispatcher.measureLevel(1, 2)).toMatchObject({ status: 'applied' })
      expect(session.dispatcher.history().undo).toHaveLength(muted)
      const [[a], [b]] = analyzer.runAll.mock.calls as unknown as Job[][][]
      expect(a).toHaveLength(1)
      expect(b).toHaveLength(1)
      // The render follows the mute as it is: its snapshot is not the first one's.
      expect(b[0].setup).not.toEqual(a[0].setup)
      // A range past the song is the command's refusal, before any render.
      expect(await session.dispatcher.measureLevel(90, 91)).toMatchObject({ status: 'refused' })
      expect(analyzer.runAll).toHaveBeenCalledTimes(2)
    })

    it('"Measure without" of the user (#1139) leaves a track out of a second render only, the mixer and the history untouched', async () => {
      const { session, analyzer } = await withSong(async (jobs) => ({
        status: 'done',
        levels: jobs.map((_, i) => (i === 0 ? level(0.5, 0.2) : level(0.25, 0.1))),
      }))
      const before = JSON.stringify(coreOf(session)?.project())
      const history = session.dispatcher.history().undo.length
      const result = await session.dispatcher.measureLevel(1, 2, undefined, [SINGLE_SYNTH.track])
      expect(result).toMatchObject({ status: 'applied', output: { without: [SINGLE_SYNTH.track] } })
      expect((analyzer.runAll.mock.calls[0][0] as Job[]).length).toBe(2)
      expect(JSON.stringify(coreOf(session)?.project())).toBe(before)
      expect(session.dispatcher.history().undo).toHaveLength(history)
    })

    it('says a render is busy while an analysis or an export runs (#201)', async () => {
      const { session, analyzer } = await withSong(async () => ({ status: 'done', levels: [] }))
      expect(session.dispatcher.renderBusy()).toBe(false)
      analyzer.busy = true
      expect(session.dispatcher.renderBusy()).toBe(true)
      analyzer.busy = false
      session.dispatcher.audioExport = { busy: true } as never
      expect(session.dispatcher.renderBusy()).toBe(true)
    })
  })

  it('runs at once what can be undone, track.delete included: one undo brings it back', async () => {
    const session = await started()
    const result = await session.dispatcher.runForAgent({ type: 'track.delete', track: SINGLE_SYNTH.track } as Command, 'agent:a')
    expect(result).toMatchObject({ status: 'applied' })
    expect(session.dispatcher.confirmations.pending).toEqual([])
  })

  it('asks project.new once: allowed, it replaces the project even with changes the page cannot keep, with no second question', async () => {
    const session = await started()
    session.dispatcher.run(setParamCommand(firstParam, 0.6))
    const id = session.project.view!.project.id
    const answer = session.dispatcher.runForAgent({ type: 'project.new', name: 'Night drive' }, 'agent:a')
    await vi.waitFor(() => expect(session.dispatcher.confirmations.current?.question).toEqual({ kind: 'new' }))
    // Nothing replaced while the question waits.
    expect(session.project.view!.project.id).toBe(id)
    session.dispatcher.confirmations.answer(true)
    expect(await answer).toEqual({ status: 'applied', output: { name: 'Night drive' } })
    expect(session.project.view!.project.id).not.toBe(id)
    expect(session.project.params[firstParam]).toBe(DEFAULT_PARAMS[firstParam])
    expect(session.storage.confirm).toBeNull()
  })

  it("leaves the user's own project.new as it was: no agent question", async () => {
    const session = await started()
    session.dispatcher.run({ type: 'project.new' })
    await vi.waitFor(() => expect(session.project.view?.project.name).toMatch(/^Sketch /))
    expect(session.dispatcher.confirmations.pending).toEqual([])
  })

  it('answers confirmation.timeout when nobody answers within AGENT_CONFIRM_MS, and nothing runs', async () => {
    const session = await started()
    const spies = storageSpies(session)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const answer = session.dispatcher.runForAgent({ type: 'project.new' }, 'agent:a')
    expect(session.dispatcher.confirmations.current).not.toBeNull()
    vi.advanceTimersByTime(AGENT_CONFIRM_MS)
    expect(await answer).toMatchObject({ status: 'refused', error: { code: 'confirmation.timeout' } })
    expect(session.dispatcher.confirmations.pending).toEqual([])
    expect(spies.newProject).not.toHaveBeenCalled()
  })

  it('withdraws the question when the call can no longer be answered, and runs nothing', async () => {
    const session = await started()
    const spies = storageSpies(session)
    const link = new AbortController()
    const answer = session.dispatcher.runForAgent({ type: 'project.reopen_last' }, 'agent:a', link.signal)
    await vi.waitFor(() => expect(session.dispatcher.confirmations.current).not.toBeNull())
    link.abort()
    expect(await answer).toMatchObject({ status: 'unavailable' })
    expect(session.dispatcher.confirmations.pending).toEqual([])
    expect(spies.reopenLast).not.toHaveBeenCalled()
  })

  it('withdraws the questions of an agent that left, and runs nothing for it (#641)', async () => {
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = await started()
    controls.length = 0
    await session.dispatcher.linkControl()
    const link = controls[0]
    const spies = storageSpies(session)
    const answer = session.dispatcher.runForAgent({ type: 'project.reopen_last' }, 'agent:a')
    const other = session.dispatcher.runForAgent({ type: 'project.new' }, 'agent:b')
    await vi.waitFor(() => expect(session.dispatcher.confirmations.pending).toHaveLength(2))
    link.events.onAgentLeft('a')
    expect(await answer).toMatchObject({ status: 'unavailable' })
    expect(session.dispatcher.confirmations.pending.map((p) => p.agent)).toEqual(['agent:b'])
    expect(spies.reopenLast).not.toHaveBeenCalled()
    session.dispatcher.confirmations.answer(false)
    expect(await other).toMatchObject({ status: 'refused' })
  })

  it('answers an allowed storage action once the storage did it, told it was allowed', async () => {
    const session = await started()
    let finish: (done: boolean) => void = () => {}
    const remove = vi.spyOn(session.storage, 'deleteBrowserProject').mockImplementation(() => new Promise((resolve) => (finish = resolve)))
    session.storage.browserProjects = [{ dir: 'd1', id: 'p1', name: 'Old draft', modified: 1 }]
    let answered: unknown = null
    void session.dispatcher.runForAgent({ type: 'project.delete_browser_project', dir: 'd1' }, 'agent:a').then((r) => (answered = r))
    await vi.waitFor(() => expect(session.dispatcher.confirmations.current?.question).toEqual({ kind: 'delete', target: 'Old draft' }))
    session.dispatcher.confirmations.answer(true)
    await vi.waitFor(() => expect(remove).toHaveBeenCalledWith('d1', true))
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(answered).toBeNull()
    finish(true)
    await vi.waitFor(() => expect(answered).toMatchObject({ status: 'applied' }))
  })

  it('answers not_done, with the notice as a hint, an allowed storage action the storage did not do', async () => {
    const session = await started()
    vi.spyOn(session.storage, 'openRecent').mockImplementation(async () => {
      session.storage.notice = 'storage.recentGone'
      return false
    })
    const answer = session.dispatcher.runForAgent({ type: 'project.open_recent', id: 'r1' }, 'agent:a')
    await vi.waitFor(() => expect(session.dispatcher.confirmations.current).not.toBeNull())
    session.dispatcher.confirmations.answer(true)
    expect(await answer).toEqual({
      status: 'refused',
      error: { code: 'not_done', message: expect.any(String), notice: 'storage.recentGone' },
    })
  })

  it('asks nothing for a way out of a conflict when there is none, and never hands it to the storage', async () => {
    const session = await started()
    const spies = storageSpies(session)
    for (const type of ['project.keep_mine', 'project.load_folder_version'] as const) {
      const result = await session.dispatcher.runForAgent({ type }, 'agent:a')
      expect(result, type).toMatchObject({ status: 'refused', error: { code: 'not_done', notice: 'storage.noConflict' } })
    }
    expect(session.dispatcher.confirmations.pending).toEqual([])
    expect(spies.keepMine).not.toHaveBeenCalled()
    expect(spies.loadDisk).not.toHaveBeenCalled()
  })
})

describe('the project folder in Boost (AU-7)', () => {
  beforeEach(() => {
    webs = []
    nativeEngine = null
    midiOn = false
    midiReleaseAll = () => Promise.resolve()
    localStorage.clear()
  })

  afterEach(() => vi.restoreAllMocks())

  async function boosted() {
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      close: vi.fn(() => Promise.resolve()),
    }
    localStorage.setItem(TOKEN_KEY, 'x')
    const session = newSession()
    await session.dispatcher.start()
    return session
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
  const folder = (name: string) => ({ name }) as FileSystemDirectoryHandle

  it('names the project and a marker written in its real folder, once per folder, and closes for a browser project', async () => {
    const session = await boosted()
    const nonces: string[] = []
    const write = vi.spyOn(session.storage, 'writeHelperLink').mockImplementation((nonce) => {
      nonces.push(nonce)
      return Promise.resolve({ status: 'written' as const, name: 'Song' })
    })
    const song = folder('Song')
    session.dispatcher.host.folderChanged!(song)
    await session.dispatcher.enterBoost()
    await settle()
    const id = session.project.view!.project.id
    expect(nativeEngine!.place).toHaveBeenLastCalledWith({ project: id, nonce: nonces[0], name: 'Song' })
    expect(nonces[0]).toMatch(/^[0-9a-f]{32}$/)
    // The same folder again (a second attach of it): the same marker, not written again.
    session.dispatcher.host.folderChanged!(song)
    await settle()
    expect(write).toHaveBeenCalledTimes(1)
    // Another folder: a new marker.
    session.dispatcher.host.folderChanged!(folder('Other'))
    await settle()
    expect(write).toHaveBeenCalledTimes(2)
    expect(nonces[1]).not.toBe(nonces[0])
    // A project kept in the browser (the store writes no marker there): the helper closes its folder.
    write.mockResolvedValue({ status: 'no_folder' })
    session.dispatcher.host.folderChanged!(folder('draft-dir'))
    await settle()
    expect(nativeEngine!.place).toHaveBeenLastCalledWith(null)
  })

  it('keeps the helper state of the project open only, and forgets it back in Web', async () => {
    const session = await boosted()
    await session.dispatcher.enterBoost()
    const id = session.project.view!.project.id
    nativeEvents!.onFolderState!(id, { status: 'unknown' })
    expect(session.engine.helperFolder).toEqual({ project: id, state: { status: 'unknown' } })
    // About another project (the page opened one since): stale.
    nativeEvents!.onFolderState!('01J0000000000000000000000B', { status: 'open', name: 'Old' })
    expect(session.engine.helperFolder?.state).toEqual({ status: 'unknown' })
    nativeEvents!.onFolderState!(null, { status: 'closed' })
    expect(session.engine.helperFolder).toEqual({ project: null, state: { status: 'closed' } })
    await session.dispatcher.enterWeb()
    expect(session.engine.helperFolder).toBeNull()
  })

  it('hands the export to the helper only in Boost, with its folder open for this project, and ends it with the session (#319)', async () => {
    const session = await boosted()
    const host = session.dispatcher.exportHost
    // Web mode: the page renders.
    expect(host.helperExport()).toBeNull()
    nativeEngine!.capabilities = { midi: false, disk: true, export: true }
    await session.dispatcher.enterBoost()
    const id = session.project.view!.project.id
    expect(host.projectId()).toBe(id)
    // The helper has no folder for the project yet.
    expect(host.helperExport()).toBeNull()
    nativeEvents!.onFolderState!(id, { status: 'unknown' })
    expect(host.helperExport()).toBeNull()
    nativeEvents!.onFolderState!(id, { status: 'open', name: 'Song' })
    const port = host.helperExport()
    expect(port).not.toBeNull()
    // A helper that does not export: the page renders.
    nativeEngine!.capabilities = { midi: false, disk: true, export: false }
    expect(host.helperExport()).toBeNull()
    nativeEngine!.capabilities = { midi: false, disk: true, export: true }
    // The port sends on the session and hears its export messages; another session's or a stale one's are dropped.
    const heard: unknown[] = []
    const unlisten = port!.listen((message) => heard.push(message))
    port!.cancel(3)
    expect(nativeEngine!.exportCancel).toHaveBeenCalledWith(3)
    const progress = { type: 'export.progress', id: 3, rendered: 1, body: 2, tail: false } as const
    nativeEvents!.onExport!(progress)
    expect(heard).toEqual([progress])
    // The session ends: the export hears it once, and nothing after.
    nativeEvents!.onClosed()
    expect(heard).toEqual([progress, null])
    nativeEvents!.onExport!(progress)
    expect(heard).toHaveLength(2)
    unlisten()
    expect(host.helperExport()).toBeNull()
  })

  it('project.choose_helper_folder asks the helper with the place, and says why when it cannot', async () => {
    const session = await boosted()
    const write = vi.spyOn(session.storage, 'writeHelperLink').mockResolvedValue({ status: 'no_folder' })
    // In Web mode: a notice.
    expect(session.dispatcher.run({ type: 'project.choose_helper_folder' })).toBe(true)
    await settle()
    expect(session.engine.notice).toBe('helper.folderNotBoost')
    await session.dispatcher.enterBoost()
    // No real folder: a notice, nothing asked.
    session.dispatcher.host.folderChanged!(folder('draft-dir'))
    await settle()
    expect(session.dispatcher.run({ type: 'project.choose_helper_folder' })).toBe(true)
    await settle()
    expect(session.engine.notice).toBe('helper.folderInBrowser')
    expect(nativeEngine!.chooseFolder).not.toHaveBeenCalled()
    write.mockResolvedValue({ status: 'written', name: 'Song' })
    session.dispatcher.host.folderChanged!(folder('Song'))
    await settle()
    expect(session.dispatcher.run({ type: 'project.choose_helper_folder' })).toBe(true)
    await settle()
    expect(nativeEngine!.chooseFolder).toHaveBeenCalledWith(expect.objectContaining({ project: session.project.view!.project.id, name: 'Song' }))
    // Without a click behind it (an agent's call): the helper's window is not opened.
    const activation = Object.getOwnPropertyDescriptor(navigator, 'userActivation')
    Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: false } })
    try {
      expect(session.dispatcher.run({ type: 'project.choose_helper_folder' })).toBe(true)
      await settle()
      expect(session.engine.notice).toBe('helper.folderNeedsClick')
      expect(nativeEngine!.chooseFolder).toHaveBeenCalledTimes(1)
    } finally {
      if (activation) Object.defineProperty(navigator, 'userActivation', activation)
      else delete (navigator as { userActivation?: unknown }).userActivation
    }
  })

  it('a marker the folder refused closes the helper folder, says so, and is tried again once the access is allowed', async () => {
    const session = await boosted()
    const write = vi.spyOn(session.storage, 'writeHelperLink').mockResolvedValue({ status: 'written', name: 'Old' })
    const resume = vi.spyOn(session.storage, 'resume').mockResolvedValue(true)
    await session.dispatcher.enterBoost()
    session.dispatcher.host.folderChanged!(folder('Old'))
    await settle()
    expect(nativeEngine!.place).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Old' }))
    write.mockResolvedValue({ status: 'failed' })
    session.dispatcher.host.folderChanged!(folder('Song'))
    await settle()
    // The helper stops reading the folder the page left; the Clips panel says why (not taken for a browser project).
    expect(nativeEngine!.place).toHaveBeenLastCalledWith(null)
    expect(session.engine.helperLinkFailed).toBe(true)
    session.dispatcher.run({ type: 'project.choose_helper_folder' })
    await settle()
    expect(session.engine.notice).toBe('helper.folderNoMarker')
    expect(nativeEngine!.chooseFolder).not.toHaveBeenCalled()
    // The user allows the access again: the marker is written, and the helper told.
    write.mockResolvedValue({ status: 'written', name: 'Song' })
    session.dispatcher.run({ type: 'project.allow_access' })
    await settle()
    await settle()
    expect(resume).toHaveBeenCalled()
    expect(session.engine.helperLinkFailed).toBe(false)
    expect(nativeEngine!.place).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Song' }))
  })

  it('two callers for one new folder share one marker write: the nonce told is the one written', async () => {
    const session = await boosted()
    await session.dispatcher.enterBoost()
    let finish: (value: { status: 'written'; name: string }) => void = () => {}
    const nonces: string[] = []
    const write = vi.spyOn(session.storage, 'writeHelperLink').mockImplementation((nonce) => {
      nonces.push(nonce)
      return new Promise((resolve) => (finish = resolve))
    })
    session.dispatcher.host.folderChanged!(folder('Song'))
    // The click comes before the write of the attach is done.
    session.dispatcher.run({ type: 'project.choose_helper_folder' })
    await settle()
    finish({ status: 'written', name: 'Song' })
    await settle()
    await settle()
    expect(write).toHaveBeenCalledTimes(1)
    expect(nativeEngine!.chooseFolder).toHaveBeenCalledWith(expect.objectContaining({ nonce: nonces[0] }))
    for (const call of nativeEngine!.place!.mock.calls) if (call[0]) expect(call[0]).toMatchObject({ nonce: nonces[0] })
  })
})

describe("an agent's audio file from a link waits for the user's answer, then imports as the user would (#664)", () => {
  const HASH = '7c'.repeat(32)
  const LINK = 'https://example.org/loops/kick%2001.wav'

  beforeEach(() => {
    webs = []
    nativeEngine = null
    midiOn = false
    midiReleaseAll = () => Promise.resolve()
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  /** A started page with an audio track, a host serving `body`, and the store's import of a file mocked. */
  async function withAudioTrack(body: Uint8Array = new Uint8Array(64).fill(1)) {
    const session = newSession()
    await session.dispatcher.start()
    session.dispatcher.run({ type: 'track.create', kind: 'audio' } as Command)
    const view = session.project.view!.project
    const track = Object.entries(view.tracks).find(([, t]) => t?.kind === 'audio')![0]
    const midiTrack = Object.entries(view.tracks).find(([, t]) => t?.kind !== 'audio')![0]
    const serve = async () => new Response(body.slice() as Uint8Array<ArrayBuffer>, { headers: { 'content-length': String(body.length) } })
    const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(serve)
    vi.stubGlobal('fetch', fetch)
    const imported: File[] = []
    vi.spyOn(session.storage, 'importAudio').mockImplementation(async (file) => {
      imported.push(file)
      return { hash: HASH, sample_rate: 44_100, channels: 2, frames: 22_050, name: file.name }
    })
    const history = session.dispatcher.history().undo.length
    const clips = () => Object.values(session.project.view!.project.tracks[track]!.clips)
    return { session, track, midiTrack, fetch, imported, history, clips }
  }

  const call = (track: string, url = LINK): Command => ({ type: 'clip.import_audio_url', track, url })

  it("asks with the link's host, the file's name and the track, sends nothing before Allow, then makes the clip as the agent", async () => {
    const { session, track, fetch, imported, history, clips } = await withAudioTrack()
    const answer = session.dispatcher.runForAgent(call(track), 'agent:claude-code')
    await vi.waitFor(() => expect(session.dispatcher.confirmations.current).not.toBeNull())
    // A new audio track is named by the command (#1100): the question gives that name.
    expect(session.dispatcher.confirmations.current).toMatchObject({
      agent: 'agent:claude-code',
      question: { kind: 'importAudio', host: 'example.org', name: 'kick 01.wav', track: { name: 'Audio 1', index: 1 } },
    })
    // Nothing reached the host while the user reads the question.
    expect(fetch).not.toHaveBeenCalled()
    session.dispatcher.confirmations.answer(true)
    const result = await answer
    expect(result).toMatchObject({ status: 'applied', output: { media: HASH } })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith(new URL(LINK).href, expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors' }))
    // The file the store imported is the download, as a picked file would be; one clip, one entry of the agent's.
    expect(imported.map((f) => [f.name, f.size, f.type])).toEqual([['kick 01.wav', 64, '']])
    expect(clips()).toHaveLength(1)
    expect((result as { output: { clip: string } }).output.clip).toBe(Object.keys(session.project.view!.project.tracks[track]!.clips)[0])
    expect(session.dispatcher.history().undo).toHaveLength(history + 1)
    expect(session.dispatcher.history().undo.at(-1)).toMatchObject({ name: 'clip.import_audio', author: 'agent:claude-code' })
    // The user can undo it.
    session.dispatcher.run({ type: 'history.undo' })
    expect(clips()).toHaveLength(0)
  })

  it('a refusal, a timeout or a call that ended download nothing and change nothing, each answered typed', async () => {
    for (const end of ['declined', 'timeout', 'withdrawn'] as const) {
      const { session, track, fetch, imported, history, clips } = await withAudioTrack()
      const link = new AbortController()
      if (end === 'timeout') vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
      const answer = session.dispatcher.runForAgent(call(track), 'agent:a', link.signal)
      await vi.waitFor(() => expect(session.dispatcher.confirmations.current).not.toBeNull())
      if (end === 'declined') session.dispatcher.confirmations.answer(false)
      else if (end === 'timeout') vi.advanceTimersByTime(AGENT_CONFIRM_MS)
      else link.abort()
      const result = await answer
      if (end === 'withdrawn') expect(result, end).toMatchObject({ status: 'unavailable' })
      else expect(result, end).toMatchObject({ status: 'refused', error: { code: `confirmation.${end}` } })
      expect(fetch, end).not.toHaveBeenCalled()
      expect(imported, end).toEqual([])
      expect(clips(), end).toEqual([])
      expect(session.dispatcher.history().undo, end).toHaveLength(history)
      vi.useRealTimers()
    }
  })

  it('a call whose deadline passed before its question is a timeout, not a download', async () => {
    const { session, track, fetch } = await withAudioTrack()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    const ask = vi.spyOn(session.dispatcher.confirmations, 'ask')
    // The page is slow to reach the question (a busy tab): the call's deadline, set when it arrived, has passed.
    const clock = vi.spyOn(session.dispatcher.confirmations.clock, 'now')
    clock.mockReturnValueOnce(0).mockReturnValue(AGENT_CONFIRM_MS + 1)
    expect(await session.dispatcher.runForAgent(call(track), 'agent:a')).toMatchObject({ status: 'refused', error: { code: 'confirmation.timeout' } })
    expect(ask).toHaveBeenCalledTimes(1)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('refuses a wrong track or a link the core or the page refuses before asking anything', async () => {
    const { session, track, midiTrack, fetch } = await withAudioTrack()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const refusals: [Command, string][] = [
      [call(midiTrack), 'invalid'],
      [call(track, 'file:///C:/kick.wav'), 'invalid'],
      [call(track, 'http://example.org/kick.wav'), 'invalid'],
      [call(track, 'https://user:pw@example.org/kick.wav'), 'invalid'],
      [call(track, 'data:audio/wav;base64,UklGRg=='), 'invalid'],
    ]
    for (const [command, code] of refusals) {
      expect(await session.dispatcher.runForAgent(command, 'agent:a'), JSON.stringify(command)).toMatchObject({ status: 'refused', error: { code } })
    }
    // A link the core takes but the page does not: plain http to this computer from a page that is not served by it.
    vi.spyOn(session.audioImport, 'checkLink').mockReturnValue({ status: 'refused' })
    expect(await session.dispatcher.runForAgent(call(track, 'http://localhost:5491/kick.wav'), 'agent:a')).toMatchObject({
      status: 'refused',
      error: { code: 'url.refused' },
    })
    expect(session.dispatcher.confirmations.pending).toEqual([])
    expect(fetch).not.toHaveBeenCalled()
  })

  it("a user's run of the command, or the dev hook's, never downloads without the question", async () => {
    const { session, track, fetch } = await withAudioTrack()
    expect(session.dispatcher.run(call(track))).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(fetch).not.toHaveBeenCalled()
    expect(session.dispatcher.confirmations.pending).toEqual([])
  })

  it('answers download.too_big, download.unreachable and import.<reason> typed, with nothing changed', async () => {
    const cases: [Response | Error, string][] = [
      [new Response(new Uint8Array(4), { headers: { 'content-length': String(MAX_AUDIO_URL_BYTES + 1) } }), 'download.too_big'],
      [new Response(null, { status: 403 }), 'download.unreachable'],
      [new TypeError('Failed to fetch'), 'download.unreachable'],
    ]
    for (const [served, code] of cases) {
      const { session, track, fetch, imported, history, clips } = await withAudioTrack()
      fetch.mockImplementation(async () => {
        if (served instanceof Error) throw served
        return served
      })
      const answer = session.dispatcher.runForAgent(call(track), 'agent:a')
      await vi.waitFor(() => expect(session.dispatcher.confirmations.current).not.toBeNull())
      session.dispatcher.confirmations.answer(true)
      expect(await answer, code).toMatchObject({ status: 'refused', error: { code } })
      expect(imported).toEqual([])
      expect(clips()).toEqual([])
      expect(session.dispatcher.history().undo).toHaveLength(history)
    }
    // A page of HTML under an audio name: the decoder refuses it (`audio-import`'s own tests); the agent hears why.
    const { session, track, clips } = await withAudioTrack(new TextEncoder().encode('<!doctype html><p>404</p>'))
    vi.spyOn(session.storage, 'importAudio').mockRejectedValue(new ImportError('unsupported_format', 'not an audio file'))
    const answer = session.dispatcher.runForAgent(call(track), 'agent:a')
    await vi.waitFor(() => expect(session.dispatcher.confirmations.current).not.toBeNull())
    session.dispatcher.confirmations.answer(true)
    expect(await answer).toMatchObject({ status: 'refused', error: { code: 'import.unsupported_format' } })
    expect(clips()).toEqual([])
  })

  it('answers a retry of a finished call with its clip, without asking or downloading, while the clip is there and for 10 minutes', async () => {
    const { session, track, fetch, clips } = await withAudioTrack()
    const allow = async () => {
      const answer = session.dispatcher.runForAgent(call(track), 'agent:a')
      await vi.waitFor(() => expect(session.dispatcher.confirmations.current).not.toBeNull())
      session.dispatcher.confirmations.answer(true)
      return answer
    }
    const first = (await allow()) as { status: string; output: { clip: string; media: string } }
    expect(first.status).toBe('applied')
    // The agent heard `page.timeout` and calls again: the same answer, nothing asked, fetched or made.
    expect(await session.dispatcher.runForAgent(call(track), 'agent:a')).toEqual(first)
    expect(session.dispatcher.confirmations.pending).toEqual([])
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(clips()).toHaveLength(1)
    // Its clip undone: the call asks and imports again.
    session.dispatcher.run({ type: 'history.undo' })
    expect(await allow()).toMatchObject({ status: 'applied' })
    expect(fetch).toHaveBeenCalledTimes(2)
    // Ten minutes later, the same: a new question.
    const clock = vi.spyOn(session.dispatcher.confirmations.clock, 'now')
    clock.mockReturnValue(Date.now() + LINK_IMPORT_KEPT_MS + 1)
    const later = session.dispatcher.runForAgent(call(track), 'agent:a')
    await vi.waitFor(() => expect(session.dispatcher.confirmations.current).not.toBeNull())
    session.dispatcher.confirmations.answer(false)
    expect(await later).toMatchObject({ status: 'refused', error: { code: 'confirmation.declined' } })
  })

  it('two calls for one link asked at once: the second allowed after the first imported answers its clip, one download', async () => {
    const { session, track, fetch, clips } = await withAudioTrack()
    const first = session.dispatcher.runForAgent(call(track), 'agent:a')
    const second = session.dispatcher.runForAgent(call(track), 'agent:a')
    await vi.waitFor(() => expect(session.dispatcher.confirmations.pending).toHaveLength(2))
    session.dispatcher.confirmations.answer(true)
    const made = (await first) as { status: string; output: { clip: string } }
    expect(made.status).toBe('applied')
    session.dispatcher.confirmations.answer(true)
    expect(await second).toEqual(made)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(clips()).toHaveLength(1)
  })

  it('imports nothing into a project opened after the user allowed it', async () => {
    const { session, track, imported } = await withAudioTrack()
    const answer = session.dispatcher.runForAgent(call(track), 'agent:a')
    await vi.waitFor(() => expect(session.dispatcher.confirmations.current).not.toBeNull())
    // Another project is open by the time the file's turn comes.
    const view = session.project.view!
    session.project.view = { ...view, project: { ...view.project, id: 'another-project' } }
    session.dispatcher.confirmations.answer(true)
    expect(await answer).toMatchObject({ status: 'refused', error: { code: 'import.project_changed' } })
    expect(imported).toEqual([])
  })

  it('refuses a second call for a link under way without asking again, and stops on clip.cancel_audio_import', async () => {
    const { session, track, fetch, clips } = await withAudioTrack()
    // A host that answers and then sends nothing more.
    fetch.mockImplementation(
      async (...[, init]: [string, RequestInit?]) =>
        new Response(
          new ReadableStream({
            start(controller) {
              init?.signal?.addEventListener('abort', () => controller.error(init?.signal?.reason), { once: true })
            },
          }),
        ),
    )
    const first = session.dispatcher.runForAgent(call(track), 'agent:a')
    await vi.waitFor(() => expect(session.dispatcher.confirmations.current).not.toBeNull())
    session.dispatcher.confirmations.answer(true)
    await vi.waitFor(() => expect(session.audioImport.downloads).toHaveLength(1))
    expect(await session.dispatcher.runForAgent(call(track), 'agent:a')).toMatchObject({ status: 'refused', error: { code: 'import.busy' } })
    expect(session.dispatcher.confirmations.pending).toEqual([])
    expect(await session.dispatcher.runForAgent({ type: 'clip.cancel_audio_import' }, 'agent:a')).toMatchObject({ status: 'applied' })
    expect(await first).toMatchObject({ status: 'refused', error: { code: 'import.cancelled' } })
    expect(clips()).toEqual([])
    expect(session.audioImport.downloads).toEqual([])
  })
})

describe("an agent's audio file of the project's folder is imported by the helper in Boost (#778)", () => {
  const HASH = '5e'.repeat(32)

  beforeEach(() => {
    webs = []
    nativeEngine = null
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  /** A started page with an audio track; `boost`: paired, the helper importing, the project's folder open in it. */
  async function page(boost: boolean) {
    nativeEngine = {
      kind: 'native',
      status: { kind: 'native', sampleRate: 48000, estimatedLatencyMs: 5 },
      send: vi.fn(),
      push: vi.fn(),
      epoch: 0,
      capabilities: { midi: false, disk: true, export: true, import: true },
      close: vi.fn(() => Promise.resolve()),
    }
    const session = newSession()
    await session.dispatcher.start()
    session.dispatcher.run({ type: 'track.create', kind: 'audio' } as Command)
    const view = session.project.view!.project
    const track = Object.entries(view.tracks).find(([, t]) => t?.kind === 'audio')![0]
    if (boost) {
      localStorage.setItem(TOKEN_KEY, 'x')
      await session.dispatcher.enterBoost()
      nativeEvents!.onFolderState!(view.id, { status: 'open', name: 'Song' })
    }
    // The storage's queue runs the helper's task as is (its folder side: `storage.test.ts`).
    const adopted = vi.spyOn(session.storage, 'importWithHelper').mockImplementation(async (task) => (await task()).media)
    const clips = () => Object.values(session.project.view!.project.tracks[track]!.clips)
    return { session, track, adopted, clips, history: session.dispatcher.history().undo.length }
  }

  const call = (track: string, path = 'imports/kick.wav'): Command => ({ type: 'clip.import_audio_file', track, path })

  /** Answers the next `import.start` the helper gets with `answer`. */
  function helperAnswers(answer: (id: number) => object) {
    nativeEngine!.importStart!.mockImplementation((start: { id: number }) => {
      queueMicrotask(() => nativeEvents!.onImport!(answer(start.id) as never))
    })
  }

  it('without the helper or its folder the call is refused, typed, and nothing is sent', async () => {
    const { session, track, clips } = await page(false)
    expect(session.dispatcher.helperImportPort()).toBeNull()
    expect(await session.dispatcher.runForAgent(call(track), 'agent:a')).toMatchObject({ status: 'refused', error: { code: 'import.no_folder' } })
    expect(clips()).toEqual([])
    // In Boost, but the helper does not import, or has no folder for this project.
    const boosted = await page(true)
    nativeEngine!.capabilities = { midi: false, disk: true, export: true, import: false }
    expect(boosted.session.dispatcher.helperImportPort()).toBeNull()
    expect(await boosted.session.dispatcher.runForAgent(call(boosted.track), 'agent:a')).toMatchObject({
      status: 'refused',
      error: { code: 'import.no_folder' },
    })
    nativeEngine!.capabilities = { midi: false, disk: true, export: true, import: true }
    nativeEvents!.onFolderState!(boosted.session.project.view!.project.id, { status: 'unknown' })
    expect(await boosted.session.dispatcher.runForAgent(call(boosted.track), 'agent:a')).toMatchObject({
      status: 'refused',
      error: { code: 'import.no_folder' },
    })
    expect(nativeEngine!.importStart).not.toHaveBeenCalled()
  })

  it('hands the path to the helper, stages what it decoded and makes the clip as the agent, one entry the user can undo', async () => {
    const { session, track, clips, history, adopted } = await page(true)
    helperAnswers((id) => ({
      type: 'import.done',
      id,
      hash: HASH,
      sample_rate: 44_100,
      channels: 2,
      frames: 22_050,
      name: 'kick.wav',
      direct: false,
      created: true,
      peaks: true,
    }))
    const result = await session.dispatcher.runForAgent(call(track), 'agent:claude-code')
    expect(result).toMatchObject({ status: 'applied', output: { type: 'clip.import_audio_file', media: HASH } })
    expect(nativeEngine!.importStart).toHaveBeenCalledTimes(1)
    expect(nativeEngine!.importStart!.mock.calls[0][0]).toMatchObject({
      project: session.project.view!.project.id,
      source: { kind: 'folder', path: 'imports/kick.wav' },
    })
    expect(adopted).toHaveBeenCalledTimes(1)
    expect(clips()).toHaveLength(1)
    expect(clips()[0]).toMatchObject({ content: { audio: { media: { hash: HASH, name: 'kick.wav', frames: 22_050 } } } })
    expect(session.dispatcher.history().undo).toHaveLength(history + 1)
    expect(session.dispatcher.history().undo.at(-1)).toMatchObject({ name: 'clip.import_audio', author: 'agent:claude-code' })
    // The same call again soon after (an answer lost to `page.timeout`): the clip made, nothing sent again.
    expect(await session.dispatcher.runForAgent(call(track), 'agent:claude-code')).toEqual(result)
    expect(nativeEngine!.importStart).toHaveBeenCalledTimes(1)
    session.dispatcher.run({ type: 'history.undo' })
    expect(clips()).toHaveLength(0)
  })

  it("passes the helper's refusal on, typed, and makes no clip; a wrong track or path never reaches the helper", async () => {
    const { session, track, clips } = await page(true)
    for (const [code, expected] of [
      ['import.path', 'import.path'],
      ['import.unreadable', 'import.unreadable'],
      ['import.too_large', 'import.too_large'],
      ['import.folder_changed', 'import.folder_changed'],
    ]) {
      helperAnswers((id) => ({ type: 'import.failed', id, code, message: 'x' }))
      expect(await session.dispatcher.runForAgent(call(track, `imports/${code}.wav`), 'agent:a'), code).toMatchObject({
        status: 'refused',
        error: { code: expected },
      })
    }
    expect(clips()).toEqual([])
    const sent = nativeEngine!.importStart!.mock.calls.length
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const midi = Object.entries(session.project.view!.project.tracks).find(([, t]) => t?.kind !== 'audio')![0]
    for (const command of [call(midi), call(track, '../kick.wav'), call(track, '/etc/kick.wav'), call(track, 'C:\\kick.wav')]) {
      expect(await session.dispatcher.runForAgent(command, 'agent:a'), JSON.stringify(command)).toMatchObject({ status: 'refused', error: { code: 'invalid' } })
    }
    expect(nativeEngine!.importStart!.mock.calls.length).toBe(sent)
  })

  it('the helper gone mid-import ends it typed, and the port and its listeners go with the session', async () => {
    const { session, track, clips } = await page(true)
    const result = session.dispatcher.runForAgent(call(track), 'agent:a')
    await vi.waitFor(() => expect(nativeEngine!.importStart).toHaveBeenCalledTimes(1))
    nativeEvents!.onClosed()
    expect(await result).toMatchObject({ status: 'refused', error: { code: 'import.helper_lost' } })
    expect(clips()).toEqual([])
    expect(session.dispatcher.helperImportPort()).toBeNull()
  })
})
