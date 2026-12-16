import { describe, expect, it } from 'vitest'
import type { Clip, Placement, Track } from '../../lib/generated/protocol'
import type { TrackEntry } from '../../lib/project/tracks'
import { MAX_PX_PER_TICK, MIN_PX_PER_TICK, SNAP_SETTINGS, snapIn } from '../../lib/components/timegrid/grid'
import { RULER_HEIGHT } from '../../lib/components/timegrid/render'
import {
  LANE_HEIGHT,
  MAX_TICK,
  blocksOf,
  clampScrollY,
  copyShift,
  blocksInBox,
  drawnSpan,
  hitBlock,
  isFree,
  laneTop,
  moveDelta,
  moved,
  clampRows,
  trackTargets,
  freeRows,
  copyBlocked,
  landingOn,
  repeatCovers,
  pasteShift,
  pasteBlocker,
  pasteFits,
  boardOf,
  boardBlocks,
  stillPlays,
  withRowsNow,
  playsAt,
  resizeTo,
  resized,
  rowAt,
  passesOf,
  passCount,
  passRun,
  startBeat,
  followsPlacement,
  markerJump,
  openingView,
  wholeSongView,
  viewBars,
  SPARE_BARS,
  clipPosition,
  splittable,
  audioPasses,
  audioPassCount,
  audioLastPassCut,
  songEndOf,
  type Block,
} from './arrangement'
import { barsUntil } from '../transport/time'
import { layoutOf } from './automation/layout'

/** The layout of `n` tracks with no automation shown: one row of clips each. */
const plain = (n: number) =>
  layoutOf(
    Array.from({ length: n }, (_, i) => ({ id: `t${i}` })),
    new Set(),
    () => [],
  )

const midi = (length = 3840, looping: { start: number; end: number } | null = null, name = ''): Clip =>
  ({ name, content: { midi: { length, notes: [], ...(looping ? { looping } : {}) } } }) as unknown as Clip
const place = (clip: string, start: number, length: number, offset = 0) => ({ clip, start, span: { ticks: { length, offset } } })
const entry = (id: string, index: number, clips: Record<string, Clip>, placements: Record<string, ReturnType<typeof place>>): TrackEntry => ({
  id,
  index,
  track: { clips, placements, color: '#ff0000' } as unknown as Track,
})

const entries = [
  entry(
    't0',
    0,
    { a: midi(), b: midi(1920, { start: 480, end: 1920 }) },
    { p2: place('a', 3840, 3840), p1: place('a', 0, 3840), p3: place('b', 8000, 960, 100) },
  ),
  entry('t1', 1, { c: midi() }, { q1: place('c', 960, 1920) }),
]
const blocks = blocksOf(entries)
const get = (id: string): Block => blocks.find((b) => b.id === id)!

describe('blocks', () => {
  it('lists the placements by lane, then by start, with what is drawn of their clip', () => {
    expect(blocks.map((b) => b.id)).toEqual(['p1', 'p2', 'p3', 'q1'])
    expect(get('p3')).toMatchObject({
      row: 0,
      track: 't0',
      clip: 'b',
      start: 8000,
      length: 960,
      end: 8960,
      offset: 100,
      clipLength: 1920,
      looping: { start: 480, end: 1920 },
    })
    expect(get('q1').row).toBe(1)
    expect(get('p1').color).toBe('#ff0000')
  })

  it('leaves out a frame span on a MIDI clip and a placement of a missing clip', () => {
    const t = entry('t', 0, { a: midi() }, { ok: place('a', 0, 10), gone: place('zz', 0, 10) })
    ;(t.track.placements as Record<string, unknown>).audio = { clip: 'a', start: 0, span: { frames: { length: 10, offset: 0 } } }
    expect(blocksOf([t]).map((b) => b.id)).toEqual(['ok'])
  })
})

describe('audio blocks (AU-6)', () => {
  // One second of a 44.1 kHz clip: 1920 ticks at 120 bpm.
  const sound = (looping: { start: number; end: number } | null = null): Clip =>
    ({
      name: 'Take',
      content: {
        audio: {
          media: { hash: 'f'.repeat(64), sample_rate: 44100, channels: 2, frames: 88200, name: 'take.wav' },
          start: 100,
          frames: 44100,
          gain_db: -3,
          looping,
        },
      },
    }) as unknown as Clip
  const framed = (clip: string, start: number, length: number, offset = 0) => ({ clip, start, span: { frames: { length, offset } } })
  const audioEntry = (looping: { start: number; end: number } | null = null) =>
    entry('a', 0, { s: sound(looping) }, { w: framed('s', 3840, 22050, 11025) } as unknown as Record<string, ReturnType<typeof place>>)

  it('measures an audio placement in ticks at the tempo, as the project does', () => {
    const [b] = blocksOf([audioEntry()], 120)
    expect(b).toMatchObject({ start: 3840, length: 960, end: 4800, offset: 480, clipLength: 1920, notes: [] })
    expect(b!.audio).toMatchObject({ clipStart: 100, clipFrames: 44100, offset: 11025, frames: 22050, gain: -3 })
    // Twice the tempo: twice the ticks.
    expect(blocksOf([audioEntry()], 240)[0]).toMatchObject({ length: 1920, end: 5760 })
  })

  it('reads an audio clip through its loop, as the player does', () => {
    const [plain] = blocksOf([audioEntry()], 120)
    expect(audioPasses(plain!.audio!)).toEqual([{ at: 0, from: 11025, frames: 22050 }])
    const [looped] = blocksOf([audioEntry({ start: 0, end: 4410 })], 120)
    const passes = audioPasses(looped!.audio!)
    // The offset is past the loop's end: the read starts inside the loop (11 025 = 2 × 4 410 + 2 205).
    expect(passes[0]).toEqual({ at: 0, from: 2205, frames: 2205 })
    expect(passes[1]).toEqual({ at: 2205, from: 0, frames: 4410 })
    expect(passes.reduce((n, p) => n + p.frames, 0)).toBe(22050)
  })

  it('counts the passes of an audio clip through its loop without walking them (#1085)', () => {
    const [plain] = blocksOf([audioEntry()], 120)
    expect(audioPassCount(plain!.audio!)).toBe(1)
    const [looped] = blocksOf([audioEntry({ start: 0, end: 4410 })], 120)
    // The same read as above: 2 205 frames, then four whole loops, then 2 205 of a fifth.
    expect(audioPassCount(looped!.audio!)).toBe(audioPasses(looped!.audio!).length)
    expect(audioPassCount(looped!.audio!)).toBe(6)
    // A placement that ends inside the loop's first pass plays no more than one.
    expect(audioPassCount({ ...looped!.audio!, frames: 1000 })).toBe(1)
    // A very long placement of a short loop is counted, not capped at the walk's limit.
    expect(audioPassCount({ ...looped!.audio!, frames: 2205 + 4410 * 1000 })).toBe(1001)
  })

  it('says when the last loop pass of an audio clip stops short, as for a MIDI clip (#1105)', () => {
    const [looped] = blocksOf([audioEntry({ start: 0, end: 4410 })], 120)
    const from0 = { ...looped!.audio!, offset: 0 }
    // Three whole passes: no part of one more.
    expect(audioPassCount({ ...from0, frames: 4410 * 3 })).toBe(3)
    expect(audioLastPassCut({ ...from0, frames: 4410 * 3 })).toBe(false)
    // Three passes and a bit: cut.
    expect(audioPassCount({ ...from0, frames: 4410 * 3 + 100 })).toBe(4)
    expect(audioLastPassCut({ ...from0, frames: 4410 * 3 + 100 })).toBe(true)
    // One pass and a bit.
    expect(audioLastPassCut({ ...from0, frames: 4410 + 100 })).toBe(true)
    // A single pass, a clip with no loop, and a first pass that itself starts inside the loop are never "then part of it again".
    expect(audioLastPassCut({ ...from0, frames: 1000 })).toBe(false)
    expect(audioLastPassCut(blocksOf([audioEntry()], 120)[0]!.audio!)).toBe(false)
    expect(audioLastPassCut(looped!.audio!)).toBe(false)
  })

  it('counts whole loop passes when the loop is not a whole number of frames (#1205)', () => {
    // 108 bpm at 48 kHz: four bars last 426 666.67 frames, the loop is typed as 426 667 and eight bars place 853 333 frames.
    const base = { ...blocksOf([audioEntry({ start: 0, end: 426667 })], 108)[0]!.audio!, clipFrames: 614400 }
    const at = (frames: number) => ({ ...base, offset: 0, frames })
    expect(audioPassCount(at(853333))).toBe(2)
    expect(audioLastPassCut(at(853333))).toBe(false)
    expect(audioPassCount(at(1280000))).toBe(3)
    expect(audioLastPassCut(at(1280000))).toBe(false)
    // A drift of a frame the other way is still whole passes; a real remainder is still a cut pass.
    expect(audioPassCount(at(853335))).toBe(2)
    expect(audioLastPassCut(at(853335))).toBe(false)
    expect(audioPassCount(at(853334 + 1000))).toBe(3)
    expect(audioLastPassCut(at(853334 + 1000))).toBe(true)
    // A short loop placed many times keeps its real remainder: 300 passes of 200 frames and 150 more is a cut pass.
    const short = { ...base, offset: 0, looping: { start: 0, end: 200 }, frames: 200 * 300 + 150 }
    expect(audioPassCount(short)).toBe(301)
    expect(audioLastPassCut(short)).toBe(true)
  })

  it('stops an edge at the clip: the end at its last frame, the start at its first', () => {
    const [b] = blocksOf([audioEntry()], 120)
    expect(resizeTo(b!, 'end', 100_000, null)).toBe(3840 + (1920 - 480))
    expect(resizeTo(b!, 'start', 0, null)).toBe(3840 - 480)
    expect(resized(b!, 'end', 4320).audio).toMatchObject({ offset: 11025, frames: 11025 })
    expect(resized(b!, 'start', 4320).audio).toMatchObject({ offset: 22050, frames: 11025 })
  })

  it('stops an edge at the clip end in every snapping mode, though the end is off the grid (#194)', () => {
    const [b] = blocksOf([audioEntry()], 120)
    const meter = [{ tick: 0, signature: { numerator: 4, denominator: 4 } }]
    // The clip's last frame is a tick no bar or half bar is on.
    const last = 3840 + (1920 - 480)
    for (const setting of SNAP_SETTINGS) {
      for (const px of [MIN_PX_PER_TICK, 0.1, MAX_PX_PER_TICK]) {
        const by = (tick: number) => snapIn(tick, setting, meter, px)
        expect(resizeTo(b!, 'end', 100_000, by), `${setting} ${px}`).toBe(last)
        const back = resizeTo(b!, 'start', 0, by)
        expect(back, `${setting} ${px}`).toBe(3840 - 480)
      }
    }
  })

  it('lets the end of a looped audio placement go past the clip, round its loop (#996)', () => {
    const [b] = blocksOf([audioEntry({ start: 4410, end: 22050 })], 120)
    // The clip ends 1440 ticks after the placement's start without a loop; with one, nothing stops the end.
    expect(resizeTo(b!, 'end', 3840 + 10_000, null)).toBe(3840 + 10_000)
    // The preview plays that many frames: 10 000 ticks of 22.97 frames, more than the clip holds.
    const frames = resized(b!, 'end', 3840 + 10_000).audio!.frames
    expect(frames).toBeGreaterThan(44100)
    // The passes show where the loop starts again: the intro once, then each return to the loop.
    const passes = audioPasses(resized(b!, 'end', 3840 + 10_000).audio!)
    expect(passes[0]).toEqual({ at: 0, from: 11025, frames: 11025 })
    expect(passes[1]).toEqual({ at: 11025, from: 4410, frames: 17640 })
    expect(passes[2]!.from).toBe(4410)
  })

  it('counts the passes of a long looped placement from the first one in sight (#996)', () => {
    // A 0.1 s loop played for 10 minutes: far more than 256 passes, of which the view sees the one at 8 minutes.
    const [b] = blocksOf([audioEntry({ start: 0, end: 4410 })], 120)
    const long = { ...b!.audio!, offset: 0, frames: 44100 * 600 }
    const seen = 44100 * 480
    const passes = audioPasses(long, 256, seen)
    expect(passes.length).toBeLessThanOrEqual(256)
    // The first pass listed is the one that holds the frame, whole loops from there on.
    expect(passes[0]!.at).toBeLessThanOrEqual(seen)
    expect(passes[0]!.at + passes[0]!.frames).toBeGreaterThan(seen)
    expect(passes[0]!.from).toBe(0)
    expect(passes[1]!.at).toBe(passes[0]!.at + 4410)
    // Without `seen`, the first 256 passes only.
    expect(audioPasses(long).at(-1)!.at).toBeLessThan(256 * 4410)
  })

  it('moves an audio clip to an audio track only, a MIDI clip to a MIDI track only', () => {
    const blocksBoth = blocksOf([entry('m', 0, { c: midi() }, { p: place('c', 0, 3840) }), { ...audioEntry(), id: 'a', index: 1 }], 120)
    const tracks = [
      { id: 'm', midi: true },
      { id: 'a', midi: false },
      { id: 'a2', midi: false },
    ]
    const audioBlock = blocksBoth.find((b) => b.audio)!
    expect(trackTargets([audioBlock], 1, tracks)).toEqual({ moves: [{ placement: 'w', track: 'a2' }] })
    expect(trackTargets([audioBlock], -1, tracks)).toEqual({ refused: 'incompatible', track: 'm' })
    const midiBlock = blocksBoth.find((b) => !b.audio)!
    expect(trackTargets([midiBlock], 1, tracks)).toEqual({ refused: 'incompatible', track: 'a' })
  })
})

describe('lanes', () => {
  it('puts the first lane under the ruler and scrolls it away', () => {
    expect(laneTop(plain(2), 0, 0)).toBe(RULER_HEIGHT)
    expect(laneTop(plain(3), 2, 10)).toBe(RULER_HEIGHT + 2 * LANE_HEIGHT - 10)
  })

  it('finds the lane under a y, none on the ruler or past the last one', () => {
    expect(rowAt(plain(2), RULER_HEIGHT - 1, 0)).toBeNull()
    expect(rowAt(plain(2), RULER_HEIGHT, 0)?.track).toBe(0)
    expect(rowAt(plain(2), RULER_HEIGHT + LANE_HEIGHT, 0)?.track).toBe(1)
    expect(rowAt(plain(2), RULER_HEIGHT + 2 * LANE_HEIGHT, 0)).toBeNull()
    expect(rowAt(plain(2), RULER_HEIGHT + 5, LANE_HEIGHT)?.track).toBe(1)
  })

  it('keeps the scroll between the top and the end of the lanes, and survives a NaN', () => {
    expect(clampScrollY(-5, 10 * LANE_HEIGHT, 300)).toBe(0)
    expect(clampScrollY(9999, 10 * LANE_HEIGHT, 300)).toBe(10 * LANE_HEIGHT - (300 - RULER_HEIGHT))
    expect(clampScrollY(50, LANE_HEIGHT, 300)).toBe(0)
    expect(clampScrollY(Number.NaN, 10 * LANE_HEIGHT, 300)).toBe(0)
  })
})

describe('hit test', () => {
  const view = { pxPerTick: 0.1, scrollTick: 0 }
  const y = RULER_HEIGHT + LANE_HEIGHT / 2
  it('tells the body from the two edges', () => {
    // p1 covers ticks 0..3840: x 0..384.
    expect(hitBlock(blocks, plain(3), 200, y, view, 0)).toMatchObject({ zone: 'body', block: { id: 'p1' } })
    expect(hitBlock(blocks, plain(3), 2, y, view, 0)?.zone).toBe('start')
    expect(hitBlock(blocks, plain(3), 383, y, view, 0)?.zone).toBe('end')
  })

  it('gives a short clip a comfortable grab zone at each end, and keeps its middle for moving (#612)', () => {
    // A 40 px clip (x 400..440 at 0.1 px/tick): 10 px zones, and the middle 20 px still moves.
    const short = [{ ...blocks[0]!, id: 's1', start: 4000, end: 4400, length: 400 }]
    const zoneAt = (x: number) => hitBlock(short, plain(3), x, y, view, 0)?.zone
    expect(zoneAt(401)).toBe('start')
    expect(zoneAt(409)).toBe('start')
    expect(zoneAt(420)).toBe('body')
    expect(zoneAt(431)).toBe('end')
    expect(zoneAt(439)).toBe('end')
    // Outside the clip is not the clip: a double-click there makes a new one.
    expect(zoneAt(397)).toBeUndefined()
    expect(zoneAt(443)).toBeUndefined()
    // A narrow clip keeps at least 6 px at each end, and a middle while it has room for one.
    const narrow = [{ ...blocks[0]!, id: 't1', start: 4000, end: 4150, length: 150 }]
    const narrowAt = (x: number) => hitBlock(narrow, plain(3), x, y, view, 0)?.zone
    expect(narrowAt(405)).toBe('start')
    expect(narrowAt(406)).toBe('start')
    expect(narrowAt(407)).toBe('body')
    expect(narrowAt(408)).toBe('body')
    expect(narrowAt(409)).toBe('end')
    // Under 12 px a clip is all edges.
    const tiny = [{ ...blocks[0]!, id: 't2', start: 4000, end: 4100, length: 100 }]
    expect(hitBlock(tiny, plain(3), 404, y, view, 0)?.zone).toBe('start')
    expect(hitBlock(tiny, plain(3), 407, y, view, 0)?.zone).toBe('end')
  })

  it('finds a block in the second lane and nothing between blocks, on the ruler or in the inset', () => {
    expect(hitBlock(blocks, plain(3), 150, y + LANE_HEIGHT, view, 0)?.block.id).toBe('q1')
    expect(hitBlock(blocks, plain(3), 780, y, view, 0)).toBeNull()
    expect(hitBlock(blocks, plain(3), 200, RULER_HEIGHT - 2, view, 0)).toBeNull()
    expect(hitBlock(blocks, plain(3), 200, RULER_HEIGHT + 1, view, 0)).toBeNull()
    expect(hitBlock(blocks, plain(3), 200, y + 3 * LANE_HEIGHT, view, 0)).toBeNull()
  })

  it('uses each track row its own height', () => {
    const tall = layoutOf(
      [{ id: 't0' }, { id: 't1' }],
      new Set(),
      () => [],
      (id) => (id === 't0' ? 120 : 28),
    )
    // Deep in the tall first row: still its block.
    expect(hitBlock(blocks, tall, 200, RULER_HEIGHT + 100, view, 0)?.block.id).toBe('p1')
    // The second row starts at 120 and is 28 high: its inset leaves 20 px of block.
    expect(hitBlock(blocks, tall, 150, RULER_HEIGHT + 120 + 14, view, 0)?.block.id).toBe('q1')
    expect(hitBlock(blocks, tall, 150, RULER_HEIGHT + 120 + 26, view, 0)).toBeNull()
  })

  it('follows the scroll of the grid and of the lanes', () => {
    expect(hitBlock(blocks, plain(3), 100, y - 10, { pxPerTick: 0.1, scrollTick: 960 }, 10)?.block.id).toBe('p1')
    expect(hitBlock(blocks, plain(3), 50, y, { pxPerTick: 0.1, scrollTick: 3840 }, 0)?.block.id).toBe('p2')
  })

  it('keeps a body for a very short block', () => {
    const tiny: Block = { ...get('p1'), start: 0, end: 30, length: 30 }
    expect(hitBlock([tiny], plain(3), 1.5, y, view, 0)?.zone).toBe('body')
  })
})

describe('move', () => {
  const p1 = get('p1')
  const p2 = get('p2')

  it('follows the pointer on the snap step', () => {
    expect(moveDelta([p2], p2, 3840 + 1000, 3840 + 10, 960)).toBe(960)
    expect(moveDelta([p2], p2, 3840 + 1000, 3840 + 10, null)).toBe(990)
  })

  it('never takes a block of the selection before tick 0', () => {
    expect(moveDelta([p1, p2], p2, 0, 3840, 960)).toBe(0)
    expect(moveDelta([p2, get('p3')], p2, 0, 3840, 960)).toBe(-3840)
    expect(moveDelta([p1, p2], p1, -9999, 0, null)).toBe(0)
  })

  it('never takes a block past the last tick', () => {
    expect(moveDelta([p1], p1, MAX_TICK * 2, 0, null)).toBe(MAX_TICK - p1.end)
  })

  it('moves a whole selection by the same delta and keeps the lanes', () => {
    const shifted = moved([p1, get('q1')], 480)
    expect(shifted.map((b) => [b.row, b.start, b.end])).toEqual([
      [0, 480, 4320],
      [1, 1440, 3360],
    ])
    expect(moveDelta([], p1, 5, 0, null)).toBe(0)
  })
})

describe('moving to other tracks', () => {
  const tracks = [
    { id: 't0', midi: true },
    { id: 't1', midi: true },
    { id: 't2', midi: false },
  ]
  const onTrack0 = get('p1')
  const onTrack1 = get('q1')

  it('shifts the rows of the ghosts with the time', () => {
    expect(moved([onTrack0], 480, 1).map((b) => [b.row, b.start])).toEqual([[onTrack0.row + 1, onTrack0.start + 480]])
  })

  it('keeps the rows of a selection inside the tracks', () => {
    expect(clampRows([onTrack0, onTrack1], 5, 3)).toBe(1)
    expect(clampRows([onTrack0, onTrack1], -5, 3)).toBe(0)
    expect(clampRows([onTrack1], -1, 3)).toBe(-1)
    expect(clampRows([], 2, 3)).toBe(0)
  })

  it('pairs each clip with the track that many tracks away', () => {
    expect(trackTargets([onTrack0], 1, tracks)).toEqual({ moves: [{ placement: onTrack0.id, track: 't1' }] })
    expect(trackTargets([onTrack0, onTrack1], 0, tracks)).toEqual({
      moves: [
        { placement: onTrack0.id, track: 't0' },
        { placement: onTrack1.id, track: 't1' },
      ],
    })
  })

  it('refuses the whole move at the first or last track and for a track that is not MIDI', () => {
    expect(trackTargets([onTrack0], -1, tracks)).toEqual({ refused: 'edge' })
    expect(trackTargets([onTrack0, onTrack1], 1, tracks)).toEqual({ refused: 'incompatible', track: 't2' })
    expect(trackTargets([onTrack1], 5, tracks)).toEqual({ refused: 'edge' })
  })
})

describe('resize', () => {
  const p2 = get('p2') // 3840..7680, offset 0
  const p3 = get('p3') // 8000..8960, offset 100

  it('moves the end, which stays after the start', () => {
    expect(resizeTo(p2, 'end', 6000, 960)).toBe(5760)
    expect(resizeTo(p2, 'end', 0, null)).toBe(p2.start + 1)
    expect(resizeTo(p2, 'end', 7680, null)).toBeNull()
    expect(resizeTo(p2, 'end', MAX_TICK * 2, null)).toBe(MAX_TICK)
  })

  it('moves the start, which stays before the end and cannot show what is before the clip', () => {
    expect(resizeTo(p2, 'start', 4800, 960)).toBe(4800)
    expect(resizeTo(p2, 'start', 99999, null)).toBe(p2.end - 1)
    // At offset 0 the start cannot grow to the left.
    expect(resizeTo(p2, 'start', 100, null)).toBeNull()
    expect(resizeTo(p2, 'start', 3840, null)).toBeNull()
    // At offset 100 it can, by 100 ticks.
    expect(resizeTo(p3, 'start', 0, null)).toBe(p3.start - 100)
  })

  it('keeps the start edge inside the clip and the timeline', () => {
    // A placement of the 1920-long clip b, which has a loop: no upper bound but the end.
    expect(resizeTo(p3, 'start', 8900, null)).toBe(8900)
    // The start cannot go before the clip's first tick nor tick 0; a clip without a loop repeats (#473), so the start
    // may go past its last tick, up to the end.
    const far: Block = { ...get('p1'), start: 3000, end: 9000, length: 6000, offset: 1000 }
    expect(resizeTo(far, 'start', 0, null)).toBe(2000)
    expect(resizeTo(far, 'start', 8000, null)).toBe(8000)
    expect(resized(far, 'start', 8000)).toMatchObject({ start: 8000, offset: (1000 + 5000) % 3840 })
    const deep: Block = { ...far, start: 500, offset: 2000 }
    expect(resizeTo(deep, 'start', 0, null)).toBe(0)
  })

  it('previews what the project will hold', () => {
    expect(resized(p3, 'start', 7900)).toMatchObject({ start: 7900, end: 8960, length: 1060, offset: 0 })
    expect(resized(p3, 'start', 8100)).toMatchObject({ start: 8100, length: 860, offset: 200 })
    expect(resized(p3, 'end', 9000)).toMatchObject({ start: 8000, end: 9000, length: 1000, offset: 100 })
  })
})

describe('split', () => {
  const p1 = get('p1') // clip a, 3840 long, no loop
  const short: Block = { ...p1, id: 's', start: 0, end: 7680, length: 7680, offset: 0 } // longer than its clip
  const looped: Block = { ...short, id: 'l', clip: 'b', clipLength: 1920, looping: { start: 480, end: 1920 } }

  it('cuts strictly inside a block', () => {
    expect(splittable([p1], 1000).map((b) => b.id)).toEqual(['p1'])
    expect(splittable([p1], 0)).toEqual([])
    expect(splittable([p1], p1.end)).toEqual([])
    expect(splittable([p1, get('q1')], 2000).map((b) => b.id)).toEqual(['p1', 'q1'])
  })

  it('cuts anywhere inside a block: a clip repeats, its loop or the whole clip (#473)', () => {
    expect(playsAt(short, 3839)).toBe(true)
    expect(playsAt(short, 3840)).toBe(true)
    expect(splittable([short], 5000).map((b) => b.id)).toEqual(['s'])
    expect(splittable([looped], 5000).map((b) => b.id)).toEqual(['l'])
    expect(playsAt({ ...p1, offset: 3000 }, 1000)).toBe(true)
  })

  it('counts the passes and draws a boundary at each repeat', () => {
    // The whole clip (3840) twice in 7680.
    expect(passesOf(short)).toEqual([
      { at: 0, from: 0 },
      { at: 3840, from: 0 },
    ])
    // From an offset: the first pass is shorter.
    expect(passesOf({ ...short, offset: 1000 }).map((p) => p.at)).toEqual([0, 2840, 6680])
    // A loop [480, 1920): the first pass to 1920, then every 1440.
    expect(passesOf(looped).map((p) => p.at)).toEqual([0, 1920, 3360, 4800, 6240])
    expect(passesOf({ ...p1, end: p1.start + 100, length: 100 })).toHaveLength(1)
    // Counted without a walk, and listed from a tick in the middle.
    expect(passCount(short)).toBe(2)
    expect(passCount(looped)).toBe(5)
    expect(passCount({ ...short, end: 3840 * 400, length: 3840 * 400 })).toBe(400)
    expect(passesOf(looped, 256, 5000).map((p) => p.at)).toEqual([4800, 6240])
    // An offset past the loop's end plays from its place in the loop.
    const late = { ...looped, offset: 2400, end: 2880, length: 2880 }
    expect(passesOf(late)[0]).toEqual({ at: 0, from: 480 + ((2400 - 1920) % 1440) })
    expect(passCount(late)).toBe(3)
  })

  it('says when the last pass is cut short (#1105)', () => {
    expect(passRun(short)).toMatchObject({ whole: 2, rest: 0 })
    expect(passRun({ ...short, end: 3840 + 1920, length: 3840 + 1920 })).toMatchObject({ whole: 1, rest: 1920 })
    expect(passRun({ ...short, end: 100, length: 100 })).toMatchObject({ whole: 0, rest: 0 })
    // Starting inside the content and ending in the second pass: nothing whole, a part left.
    expect(passRun({ ...short, offset: 960, end: 2880 + 1000, length: 2880 + 1000 })).toEqual({ from: 960, whole: 0, rest: 1000 })
  })

  it('counts whole passes from an offset, then the rest, and names the offset (#1212)', () => {
    // A 1-bar content (3840) from beat 2 (offset 960) over 27 bars and a quarter: the first pass is partial (2880),
    // then 26 whole passes and half of one (the old count said 28 passes).
    const bar = 3840
    const length = 27 * bar + 960
    const run = passRun({ ...short, clipLength: bar, offset: 960, end: length, length })
    expect(run).toEqual({ from: 960, whole: 26, rest: 1920 })
    // From the top: whole passes include the first, and the same length reads 27 then a quarter.
    expect(passRun({ ...short, clipLength: bar, offset: 0, end: length, length })).toEqual({ from: 0, whole: 27, rest: 960 })
    // Ending exactly on a pass: no part left.
    expect(passRun({ ...short, clipLength: bar, offset: 960, end: 2880 + 3 * bar, length: 2880 + 3 * bar })).toEqual({ from: 960, whole: 3, rest: 0 })
    // Ending inside the first pass: nothing whole.
    expect(passRun({ ...short, clipLength: bar, offset: 960, end: 1000, length: 1000 })).toEqual({ from: 960, whole: 0, rest: 0 })
    // A loop: the offset is counted from the loop's start.
    expect(passRun({ ...looped, offset: 480 + 960, end: 5000, length: 5000 }).from).toBe(960)
    expect(startBeat(960)).toEqual({ beat: 2, onBeat: true })
    expect(startBeat(1000)).toEqual({ beat: 2, onBeat: false })
    expect(startBeat(0)).toEqual({ beat: 1, onBeat: true })
    // A compound meter's beat is an eighth (480): one eighth in is beat 2.
    expect(startBeat(480, 480)).toEqual({ beat: 2, onBeat: true })
  })

  it('knows which clips follow the length of their placement (#898)', () => {
    const empty = { ...short, notes: [], looping: null, offset: 0, uses: 1, audio: null }
    expect(followsPlacement(empty)).toBe(true)
    expect(followsPlacement({ ...empty, notes: [{ start: 0, length: 480, pitch: 60, velocity: 100 } as Block['notes'][number]] })).toBe(false)
    expect(followsPlacement({ ...empty, audio: {} as NonNullable<Block['audio']> })).toBe(false)
    expect(followsPlacement({ ...empty, uses: 2 })).toBe(false)
    expect(followsPlacement({ ...empty, offset: 480 })).toBe(false)
    expect(followsPlacement({ ...empty, looping: { start: 0, end: 480 } })).toBe(false)
  })

  it('finds the clip position round the clip or its loop', () => {
    expect(clipPosition(short, 5000)).toBe(5000 - 3840)
    expect(clipPosition(looped, 1920)).toBe(480)
    expect(clipPosition(looped, 3400)).toBe(480 + ((3400 - 1920) % 1440))
  })
})

describe('free place', () => {
  it('is free between placements and not under one', () => {
    expect(isFree(blocks, 0, 7680, 8000)).toBe(true)
    expect(isFree(blocks, 0, 7000, 8001)).toBe(false)
    expect(isFree(blocks, 0, 3840, 7680)).toBe(false)
    expect(isFree(blocks, 1, 0, 960)).toBe(true)
    expect(isFree(blocks, 1, 2880, 3000)).toBe(true)
    expect(isFree(blocks, 1, 2879, 3000)).toBe(false)
  })

  it('is not free before the start or past the last tick', () => {
    expect(isFree([], 0, -1, 10)).toBe(false)
    expect(isFree([], 0, MAX_TICK - 5, MAX_TICK + 5)).toBe(false)
  })
})

describe('copy shift', () => {
  it('puts the copies right after the selection', () => {
    expect(copyShift([get('p1')])).toBe(3840)
    expect(copyShift([get('p1'), get('q1')])).toBe(3840)
    expect(copyShift([get('p2'), get('p3')])).toBe(8960 - 3840)
  })

  it('is none for nothing, or when the copy would leave the timeline', () => {
    expect(copyShift([])).toBeNull()
    expect(copyShift([{ ...get('p1'), start: MAX_TICK - 10, end: MAX_TICK }])).toBeNull()
  })
})

describe('sections and zoom (#473)', () => {
  const marks = [
    { id: 'a', tick: 0, name: 'Intro' },
    { id: 'b', tick: 3840 * 8, name: 'Verse' },
    { id: 'c', tick: 3840 * 8, name: 'Fill' },
    { id: 'd', tick: 3840 * 16, name: 'Chorus' },
  ]

  it('jumps to the next marker after the playhead and the previous one before it', () => {
    expect(markerJump(marks, 0, 1)?.id).toBe('b')
    expect(markerJump(marks, 3840 * 8, 1)?.id).toBe('d')
    expect(markerJump(marks, 3840 * 16, 1)).toBeNull()
    expect(markerJump(marks, 3840 * 16, -1)?.id).toBe('c')
    expect(markerJump(marks, 0, -1)).toBeNull()
    expect(markerJump([], 100, 1)).toBeNull()
    // From the first of two markers on one tick, the next is the second, then the one after.
    expect(markerJump(marks, 3840 * 8, 1, 'b')?.id).toBe('c')
    expect(markerJump(marks, 3840 * 8, 1, 'c')?.id).toBe('d')
    expect(markerJump(marks, 3840 * 8, -1, 'c')?.id).toBe('b')
  })

  it('opens on 16 to 32 bars from bar 1', () => {
    const bar = 3840
    const bars = (v: { pxPerTick: number } | null) => (v ? Math.round(1000 / (v.pxPerTick * bar)) : null)
    expect(bars(openingView(0, bar, 1000))).toBe(16)
    expect(bars(openingView(bar * 20, bar, 1000))).toBe(20)
    expect(bars(openingView(bar * 200, bar, 1000))).toBe(32)
    expect(openingView(bar * 20, bar, 1000)?.scrollTick).toBe(0)
    // No width yet: no view (it waits).
    expect(openingView(bar * 20, bar, 0)).toBeNull()
  })

  it('shows the whole song and a bar more', () => {
    const bar = 3840
    const bars = (v: { pxPerTick: number } | null) => (v ? Math.round(1000 / (v.pxPerTick * bar)) : null)
    expect(bars(wholeSongView(bar * 40, bar, 1000))).toBe(41)
    expect(bars(wholeSongView(bar * 3, bar, 1000))).toBe(17)
    expect(wholeSongView(bar * 40, bar, Number.NaN)).toBeNull()
  })
})

describe('drawing a clip (#615)', () => {
  // Lane 0 holds p1 (0..3840), p2 (3840..7680) and p3 (8000..8960); lane 1 holds q1 (960..2880); lane 2 is empty.
  it('draws rightwards and leftwards from the press, on the step', () => {
    expect(drawnSpan(blocks, 2, 1000, 3000, 480)).toEqual({ start: 960, length: 1920 })
    expect(drawnSpan(blocks, 2, 3000, 1000, 480)).toEqual({ start: 960, length: 1920 })
    // Free: the ticks as they are.
    expect(drawnSpan(blocks, 2, 1000, 1500, null)).toEqual({ start: 1000, length: 500 })
    // A span of one tick is a clip (`clip.create` takes 1 to 2^40 ticks).
    expect(drawnSpan(blocks, 2, 1000, 1001, null)).toEqual({ start: 1000, length: 1 })
  })

  it('draws nothing for a click or a span under the step', () => {
    expect(drawnSpan(blocks, 2, 1000, 1000, 480)).toBeNull()
    expect(drawnSpan(blocks, 2, 1000, 1100, 480)).toBeNull()
  })

  it('stops at the neighbouring clips and at the first tick', () => {
    expect(drawnSpan(blocks, 0, 7800, 12000, 480)).toEqual({ start: 7680, length: 320 })
    expect(drawnSpan(blocks, 0, 7800, 0, 480)).toBeNull()
    expect(drawnSpan(blocks, 1, 100, 100000, null)).toEqual({ start: 100, length: 860 })
    expect(drawnSpan(blocks, 1, 3000, -500, null)).toEqual({ start: 2880, length: 120 })
    expect(drawnSpan(blocks, 2, 500, -500, null)).toEqual({ start: 0, length: 500 })
  })

  it('finds the clips a box touches, whichever corner it starts from', () => {
    const view = { pxPerTick: 0.1, scrollTick: 0 }
    const y = RULER_HEIGHT + LANE_HEIGHT / 2
    const box = { x0: 500, y0: y + LANE_HEIGHT, x1: 20, y1: y - 5 }
    // x 20..500 is ticks 200..5000: p1 and p2 of lane 0, q1 of lane 1.
    expect(blocksInBox(blocks, plain(3), view, 0, box).map((b) => b.id)).toEqual(['p1', 'p2', 'q1'])
    expect(blocksInBox(blocks, plain(3), view, 0, { x0: 20, y0: y, x1: 30, y1: y + 1 }).map((b) => b.id)).toEqual(['p1'])
    expect(blocksInBox(blocks, plain(3), view, 0, { x0: 900, y0: y, x1: 990, y1: y + 1 })).toEqual([])
  })
})

describe('moves and copies that never replace a clip (#805)', () => {
  const box = (id: string, row: number, start: number, end: number, audio = false): Block =>
    ({ id, track: `t${row}`, row, clip: `c${id}`, start, length: end - start, offset: 0, end, name: id, audio: audio ? {} : null }) as unknown as Block
  const tracks = [
    { id: 't0', midi: true },
    { id: 't1', midi: true },
    { id: 't2', midi: true },
    { id: 't3', midi: true },
  ]

  it('stays on the next track when its place is free', () => {
    const moving = box('m', 0, 0, 100)
    expect(freeRows([moving], 1, 0, tracks, [moving, box('x', 1, 200, 300)])).toBe(1)
    // Touching is not overlapping.
    expect(freeRows([moving], 1, 0, tracks, [moving, box('x', 1, 100, 300)])).toBe(1)
  })

  it('goes on past the occupied tracks, up or down, and gives up at the edge', () => {
    const moving = box('m', 1, 0, 100)
    const busy = [box('a', 0, 50, 150), box('b', 2, 0, 10), box('c', 3, 90, 120)]
    expect(freeRows([moving], 1, 0, tracks, [moving, busy[1]!])).toBe(2)
    expect(freeRows([moving], -1, 0, tracks, [moving, busy[0]!])).toBeNull()
    expect(freeRows([moving], 1, 0, tracks, [moving, busy[1]!, box('d', 3, 500, 600)])).toBe(2)
    expect(freeRows([moving], 1, 0, tracks, [moving, busy[1]!, busy[2]!])).toBeNull()
  })

  it('counts the shift in time, ignores the clips that move, and moves a group by one shift', () => {
    const [x, y] = [box('x', 0, 0, 100), box('y', 1, 0, 100)]
    // Both move one track down: x lands on y's place, which y leaves, so the shift is free.
    expect(freeRows([x, y], 1, 0, tracks, [x, y])).toBe(1)
    // With a clip on track 2 under x's new place the group needs a shift that the tracks do not have.
    expect(freeRows([x, y], 1, 0, tracks, [x, y, box('z', 2, 50, 60)])).toBeNull()
    expect(freeRows([x], 1, 500, tracks, [x, box('z', 1, 0, 100)])).toBe(1)
    expect(freeRows([x], 1, 50, tracks, [x, box('z', 1, 0, 100)])).toBe(2)
  })

  it('passes over a track of the other kind and never past the first or last track', () => {
    const mixed = [
      { id: 't0', midi: true },
      { id: 'a1', midi: false },
      { id: 't2', midi: true },
    ]
    const moving = box('m', 0, 0, 100)
    expect(freeRows([moving], 1, 0, mixed, [moving])).toBe(2)
    expect(freeRows([moving], 3, 0, mixed, [moving])).toBeNull()
    expect(freeRows([moving], 0, 0, mixed, [moving])).toBe(0)
  })

  it('blocks a copy that would land on the clip after it, not on free ground or another track', () => {
    const [hook, next] = [box('h', 0, 0, 100), box('n', 0, 100, 200)]
    expect(copyBlocked([hook], 100, [hook, next])).toBe(true)
    expect(copyBlocked([hook], 100, [hook, box('o', 1, 100, 200)])).toBe(false)
    expect(copyBlocked([hook], 100, [hook, box('n', 0, 200, 300)])).toBe(false)
    // A clip of the selection itself is not in the way.
    expect(copyBlocked([hook, next], 200, [hook, next])).toBe(false)
  })

  it('names the earliest clip a move or a copy would land on, on the track it stays in (#805)', () => {
    const [a, b, c] = [box('a', 0, 0, 100), box('b', 0, 100, 200), box('c', 0, 200, 300)]
    expect(landingOn([a], 150, [a, b, c])?.id).toBe('b')
    expect(landingOn([a], -50, [a, b, c])).toBeNull()
    expect(landingOn([a], 100, [a, b, box('o', 1, 100, 200)])?.id).toBe('b')
    expect(landingOn([a], 100, [a, box('o', 1, 100, 200)])).toBeNull()
    // The clips that move together do not stand in each other's way, but the one after them does.
    expect(landingOn([a, b], 100, [a, b, c])?.id).toBe('c')
    expect(landingOn([a, b], 100, [a, b])).toBeNull()
    // Touching is not landing on.
    expect(landingOn([a], 0, [a, b])).toBeNull()
  })

  it('puts the highest source track on the target row and keeps the gap of the others (#1094)', () => {
    const tracks = [
      { id: 't0', midi: true },
      { id: 't1', midi: true },
      { id: 'a2', midi: false },
      { id: 't3', midi: true },
    ]
    const [x, y] = [box('x', 0, 0, 100), box('y', 1, 0, 100)]
    expect(pasteShift([x, y], null, tracks)).toEqual({ shift: 0 })
    expect(pasteShift([y, x], 0, tracks)).toEqual({ shift: 0 })
    // x goes to t1, y to the audio track: refused, naming it.
    expect(pasteShift([x, y], 1, tracks)).toEqual({ refused: 'incompatible', track: 'a2' })
    // Falls off the list of tracks.
    expect(pasteShift([x, y], 3, tracks)).toEqual({ refused: 'edge' })
    expect(pasteShift([x], 3, tracks)).toEqual({ shift: 3 })
    expect(pasteShift([box('s', 2, 0, 50, true)], 2, tracks)).toEqual({ shift: 0 })
  })

  it('names the earliest clip a paste would land on, the copied clips included (#1094)', () => {
    const [a, b] = [box('a', 0, 100, 200), box('b', 0, 300, 400)]
    const other = box('o', 1, 1000, 1100)
    // a and b land 900 ticks later, from tick 1000: on `o` when one row down.
    expect(pasteBlocker([a, b], 1000, 1, [a, b, other])?.id).toBe('o')
    expect(pasteBlocker([a, b], 1000, 0, [a, b, other])).toBeNull()
    // On the sources themselves: pasting where they are.
    expect(pasteBlocker([a], 100, 0, [a, b])?.id).toBe('a')
    // Touching is not landing on.
    expect(pasteBlocker([a], 200, 0, [a, b])).toBeNull()
    expect(pasteBlocker([], 0, 0, [a])).toBeNull()
  })

  it('copies the placements and their clips as they are, then pastes them from that copy whatever happens to the sources (#1157)', () => {
    const tracks = Object.fromEntries(entries.map((e) => [e.id, e.track]))
    const board = boardOf([get('q1'), get('p1'), get('p2')], tracks)
    // Rows from the highest copied track; one clip per distinct clip.
    expect(board.placements.map((c) => [c.track, c.row, c.placement.start])).toEqual([
      ['t1', 1, 960],
      ['t0', 0, 0],
      ['t0', 0, 3840],
    ])
    expect(board.clips.map((c) => c.id)).toEqual(['c', 'a'])
    // A deep copy: lengthening the source afterwards leaves the board as it was.
    const live = tracks.t0!.placements.p1 as { span: { ticks: { length: number } } }
    const was = live.span.ticks.length
    live.span.ticks.length = 99_999
    expect((board.placements[1]!.placement.span as { ticks: { length: number } }).ticks.length).toBe(was)
    live.span.ticks.length = was
    // Blocks of the board: copied rows and spans, in the board's order.
    expect(boardBlocks(board).map((b) => [b.row, b.start, b.end, b.track])).toEqual([
      [1, 960, 2880, 't1'],
      [0, 0, 3840, 't0'],
      [0, 3840, 7680, 't0'],
    ])
    // A placement the project no longer holds is not copied.
    expect(boardOf([{ ...get('p1'), id: 'gone' }], tracks).placements).toEqual([])
  })

  it('takes the rows of a paste from the order of the tracks now while every copied track exists (#1157)', () => {
    const tracks = Object.fromEntries(entries.map((e) => [e.id, e.track]))
    const board = boardOf([get('p1'), get('q1')], tracks)
    expect(board.placements.map((c) => c.row)).toEqual([0, 1])
    // t1 moved above t0, with a track between them: the copies follow their tracks.
    expect(withRowsNow(board, ['t1', 'x', 't0']).placements.map((c) => c.row)).toEqual([2, 0])
    // t0 is gone: the gaps of the copy stay.
    expect(withRowsNow(board, ['t1', 'x']).placements.map((c) => c.row)).toEqual([0, 1])
    // The board itself is left as it was.
    expect(board.placements.map((c) => c.row)).toEqual([0, 1])
  })

  it('tells whether a clip as it is now still plays a copied placement, for a linked paste (#1157)', () => {
    const copied = place('a', 0, 960, 500) as Placement
    expect(stillPlays(copied, midi(3840))).toBe(true)
    expect(stillPlays(copied, midi(400))).toBe(false)
    const audio = (frames: number, looping: { start: number; end: number } | null = null) =>
      ({ name: '', content: { audio: { frames, looping, start: 0, gain_db: 0, media: {} } } }) as unknown as Clip
    const frames = { clip: 'a', start: 0, span: { frames: { length: 1000, offset: 100 } } } as Placement
    expect(stillPlays(frames, audio(1100))).toBe(true)
    expect(stillPlays(frames, audio(1000))).toBe(false)
    expect(stillPlays(frames, audio(1000, { start: 0, end: 500 }))).toBe(true)
    expect(stillPlays(frames, audio(100, { start: 0, end: 50 }))).toBe(false)
    // The other kind never plays it.
    expect(stillPlays(copied, audio(10_000))).toBe(false)
    expect(stillPlays(frames, midi())).toBe(false)
  })

  it('refuses a paste that would end past the last tick (#1094)', () => {
    const a = box('a', 0, 100, 200)
    expect(pasteFits([a], MAX_TICK - 100)).toBe(true)
    expect(pasteFits([a], MAX_TICK - 99)).toBe(false)
  })

  it('names the first clip a repeat up to a tick would cover (#805)', () => {
    const [a, b, c] = [box('a', 0, 0, 100), box('b', 0, 300, 400), box('c', 0, 500, 600)]
    expect(repeatCovers(a, 300, [a, b, c])).toBeNull()
    expect(repeatCovers(a, 301, [a, b, c])?.id).toBe('b')
    expect(repeatCovers(a, 900, [a, b, c])?.id).toBe('b')
    expect(repeatCovers(b, 900, [a, b, c])?.id).toBe('c')
    expect(repeatCovers(a, 300, [a, box('o', 1, 100, 200)])).toBeNull()
  })
})

describe('the length of the view (#1067)', () => {
  const COMMON = { numerator: 4, denominator: 4 }
  const BAR = 3840
  it('keeps the default length for a short song', () => {
    expect(viewBars(COMMON, 0)).toBe(200)
    expect(viewBars(COMMON, 10 * BAR)).toBe(200)
  })
  it('covers a marker, a key change or a signature change at bar 300 (tick 299 bars)', () => {
    expect(viewBars(COMMON, 299 * BAR)).toBe(299 + SPARE_BARS)
    expect(viewBars(COMMON, 299 * BAR)).toBeGreaterThan(300)
  })
  it('follows a meter with changes', () => {
    const meter = [
      { tick: 0, signature: { numerator: 4, denominator: 4 } },
      { tick: 4 * BAR, signature: { numerator: 3, denominator: 4 } },
    ]
    expect(viewBars(meter, 4 * BAR + 300 * 2880)).toBe(304 + SPARE_BARS)
  })
})

describe('songEndOf (#1065)', () => {
  const sound: Clip = {
    name: 'Take',
    content: {
      audio: {
        media: { hash: 'f'.repeat(64), sample_rate: 44100, channels: 2, frames: 441000, name: 'take.wav' },
        start: 0,
        frames: 441000,
        gain_db: 0,
        looping: null,
      },
    },
  } as unknown as Clip
  const track = (order: string, clips: Record<string, Clip>, placements: Record<string, unknown>) =>
    ({ order, clips, placements, color: '#ff0000' }) as unknown as Track
  const project = (tempo: number, ...tracks: Track[]) => ({
    tempo: [{ bpm: tempo }],
    tracks: Object.fromEntries(tracks.map((t, i) => [`t${i}`, t])),
  })

  it('is 0 for an empty song', () => {
    expect(songEndOf(project(120) as never)).toBe(0)
  })

  it('ends on a trailing audio placement, which the default export end must cover', () => {
    // A MIDI part of 2 bars, then one second of 44.1 kHz audio (44 100 frames at 120 bpm = 1920 ticks) from tick 26 880: the song ends with the audio.
    const midiTrack = track('a', { a: midi() }, { m: place('a', 0, 7680) })
    const audioTrack = track('b', { s: sound }, { w: { clip: 's', start: 26880, span: { frames: { length: 44100, offset: 0 } } } })
    const p = project(120, midiTrack, audioTrack)
    expect(songEndOf(p as never)).toBe(26880 + 1920)
    // The end, 28 800 ticks, closes bar 8 in 4/4 (3840 ticks per bar); the MIDI-only end was bar 2.
    expect(barsUntil([], songEndOf(p as never))).toBe(8)
  })

  it('follows the first tempo for audio and ignores a placement of a missing clip', () => {
    const t = track('a', { s: sound }, { w: { clip: 's', start: 0, span: { frames: { length: 44100, offset: 0 } } }, gone: place('zz', 0, 99999) })
    expect(songEndOf(project(240, t) as never)).toBe(3840)
    // Only the first tempo point counts, as the command's `arrangement_end` does.
    expect(songEndOf({ ...project(120, t), tempo: [{ bpm: 240 }, { bpm: 60 }] } as never)).toBe(3840)
  })
})
