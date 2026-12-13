import { expect, test, type Page } from '@playwright/test'
import { chooseMidiInput, engineUp, fakeWebMidi, watch } from './support'

// #470: MIDI recording. The armed tracks record what the computer keyboard or a MIDI input plays, the engine stamps the
// notes, and the take becomes clips through one command, one history entry, which one undo removes. Real worklet,
// engine and project core; the project is read back through the dev server's hooks.

interface View {
  project: {
    scenes: Record<string, { name: string; order: string }>
    tracks: Record<
      string,
      {
        kind: string
        clips: Record<string, { slot: string | null; content: { midi?: { notes: { start: number; pitch: number; length: number }[]; length: number } } }>
        placements: Record<string, { clip: string; start: number }>
      }
    >
  }
  session: { armed: string[]; selected_track: string | null }
}

const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): boolean }).__faulkRun(c), command)
const view = (page: Page) => page.evaluate(() => (window as unknown as { __faulkView(): View }).__faulkView())
const done = (page: Page) => page.evaluate(() => (window as unknown as { __faulkHistory(): { undo: unknown[] } }).__faulkHistory().undo.length)
const hooks = (page: Page) => page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)
const record = (page: Page) => page.getByTestId('transport-record')
const feedback = (page: Page) => page.getByTestId('feedback')
const send = (page: Page, bytes: number[]) => page.evaluate((b) => (window as unknown as { __fakeMidi: { send(b: number[]): void } }).__fakeMidi.send(b), bytes)

/** The first MIDI track and the clips of a track, sorted by id. */
const synth = (v: View) => Object.entries(v.project.tracks).find(([, t]) => t.kind === 'midi')![0]
const clips = (v: View, track: string) => Object.entries(v.project.tracks[track]!.clips)
const notesOf = (v: View, track: string, clip: string) => v.project.tracks[track]!.clips[clip]!.content.midi!.notes

async function start(page: Page, lang: 'en' | 'fr' = 'en') {
  await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  test.skip((await hooks(page)) !== 'function', 'the project is read through the hooks of the dev server')
  // No count-in: the takes start at once (the count-in is the engine's, tested in crates/engine/tests/recorder.rs).
  await run(page, { type: 'transport.set_metronome', count_in_bars: 0 })
}

/** Arms the first MIDI track from its row in the arrangement (the Rec button). */
async function arm(page: Page, label: RegExp) {
  await page.getByTestId('nav-arrangement').click()
  const rec = page.getByTestId('arr-arm').first()
  await expect(rec).toHaveText('Rec')
  await expect(rec).toHaveAccessibleName(label)
  await rec.click()
  await expect(rec).toHaveAttribute('aria-pressed', 'true')
}

/** Plays a key of the computer keyboard for a moment. */
async function play(page: Page, code: string, ms = 150) {
  await page.keyboard.down(code)
  await page.waitForTimeout(ms)
  await page.keyboard.up(code)
  await page.waitForTimeout(60)
}

test('records a take from the computer keyboard into an empty grid cell; one undo removes it', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  // Nothing armed: the button says why it cannot record.
  await expect(record(page)).toBeDisabled()
  await expect(record(page)).toHaveAttribute('title', 'Arm a MIDI track (Rec) to record it.')
  await arm(page, /^Arm .+ to record$/)
  if (Object.keys((await view(page)).project.scenes).length < 2) {
    await run(page, { type: 'scene.create' })
    await run(page, { type: 'scene.create' })
  }
  // Back to the grid: a click on the empty cell of the second scene makes it the target, shown before the take.
  await page.getByTestId('nav-grid').click()
  const cell = page.getByTestId('cell').and(page.locator('[data-si="1"][data-ti="0"]'))
  await cell.click()
  await expect(cell).toHaveAttribute('data-state', 'empty')
  await expect(page.getByTestId('transport-record-target')).toHaveText(/^Into /)
  const before = await done(page)
  const v0 = await view(page)
  const track = synth(v0)
  const clipsBefore = clips(v0, track).length

  await record(page).click()
  await expect(record(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(feedback(page)).toHaveAttribute('data-transport', 'recording')
  await page.waitForTimeout(300)
  await play(page, 'KeyA')
  await play(page, 'KeyD')
  await play(page, 'KeyG', 250)
  await record(page).click()
  // The take is written once the engine returned its last notes: a new clip in the cell, three notes, one entry.
  await expect.poll(async () => clips(await view(page), track).length).toBe(clipsBefore + 1)
  await expect(record(page)).toHaveAttribute('aria-pressed', 'false')
  const v1 = await view(page)
  const [clipId, clip] = clips(v1, track).find(([id]) => !v0.project.tracks[track]!.clips[id])!
  expect(clip.slot).toBe(Object.entries(v1.project.scenes).sort(([, a], [, b]) => (a.order < b.order ? -1 : 1))[1]![0])
  const notes = notesOf(v1, track, clipId)
  expect(notes.map((n) => n.pitch)).toEqual([60, 64, 67])
  expect(notes.every((n) => n.length > 0 && n.start >= 0)).toBe(true)
  // Ascending, a key after the other.
  expect(notes[1]!.start).toBeGreaterThan(notes[0]!.start)
  expect(await done(page)).toBe(before + 1)

  // One undo removes the whole take.
  await page.keyboard.press('Control+z')
  await expect.poll(async () => clips(await view(page), track).length).toBe(clipsBefore)
  await page.getByTestId('transport-stop').click()
  expect(errors).toEqual([])
})

test('overdubs a looping grid clip: the take is heard over it, drawn live in the piano roll, and joins its notes', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await arm(page, /^Arm .+ to record$/)
  await page.getByTestId('nav-grid').click()
  const v0 = await view(page)
  const track = synth(v0)
  if (Object.keys(v0.project.scenes).length === 0) await run(page, { type: 'scene.create' })
  // A clip of two bars in the first cell, looping, with one note: created like a click in the grid does.
  await page.getByTestId('cell').and(page.locator('[data-si="0"][data-ti="0"]')).dblclick()
  await expect.poll(async () => clips(await view(page), track).length).toBe(1)
  const [clipId] = clips(await view(page), track)[0]!
  await run(page, { type: 'clip.notes.add', clip: clipId, notes: [{ start: 0, pitch: 48, length: 480, velocity: 100 }] })
  await expect(page.getByTestId('piano-roll')).toHaveAttribute('data-note-count', '1')
  const cell = page.getByTestId('cell').and(page.locator('[data-si="0"][data-ti="0"]'))
  // The cell is the target: a click would launch it, so it gets the focus from the keyboard.
  await cell.focus()
  await expect(page.getByTestId('transport-record-target')).toHaveText(/^Into /)

  // From a stopped transport the take launches the cell's clip and plays over it.
  await record(page).click()
  await expect(cell).toHaveAttribute('data-state', 'playing')
  await page.waitForTimeout(200)
  await page.keyboard.down('KeyH')
  await page.waitForTimeout(300)
  await page.keyboard.up('KeyH')
  // The finished note is drawn in the piano roll during the take, before it is written.
  await expect(page.getByTestId('piano-roll')).toHaveAttribute('data-taking', '1')
  await expect(page.getByTestId('piano-roll')).toHaveAttribute('data-note-count', '1')
  await record(page).click()
  await expect.poll(async () => notesOf(await view(page), track, clipId).length).toBe(2)
  const notes = notesOf(await view(page), track, clipId)
  expect(notes.map((n) => n.pitch).sort()).toEqual([48, 69])
  await expect(page.getByTestId('piano-roll')).toHaveAttribute('data-note-count', '2')
  await expect(page.getByTestId('piano-roll')).toHaveAttribute('data-taking', '0')
  await page.getByTestId('transport-stop').click()
  expect(errors).toEqual([])
})

test('records a simulated MIDI controller into the arrangement, in French; an undo during a take drops it', async ({ page }) => {
  const { errors } = watch(page)
  await fakeWebMidi(page)
  await start(page, 'fr')
  await chooseMidiInput(page, 'E2E Keys')
  await arm(page, /^Armer .+ pour l’enregistrer$/)
  // The arrangement was shown last: the take goes where it is played, from the play position.
  await expect(page.getByTestId('transport-record-target')).toHaveText('À la mesure 1')
  const v0 = await view(page)
  const track = synth(v0)
  const placed = Object.keys(v0.project.tracks[track]!.placements).length
  const before = await done(page)

  // A take dropped by an undo while it runs: nothing is written, nothing enters the history.
  await record(page).click()
  await expect(feedback(page)).toHaveAttribute('data-transport', 'recording')
  await send(page, [0x90, 62, 100])
  await page.waitForTimeout(150)
  await send(page, [0x80, 62, 0])
  await page.keyboard.press('Control+z')
  await expect(record(page)).toHaveAttribute('aria-pressed', 'false')
  await page.getByTestId('transport-stop').click()
  await page.waitForTimeout(300)
  expect(Object.keys((await view(page)).project.tracks[track]!.placements).length).toBe(placed)
  expect(await done(page)).toBe(before)

  // A take from the controller: a new clip placed where it was played.
  await record(page).click()
  await expect(feedback(page)).toHaveAttribute('data-transport', 'recording')
  await page.waitForTimeout(200)
  // The target stays the one of the start while the play position moves on.
  await page.waitForTimeout(2100)
  await expect(page.getByTestId('transport-record-target')).toHaveText('À la mesure 1')
  for (const pitch of [60, 64, 67, 72]) {
    await send(page, [0x90, pitch, 90])
    await page.waitForTimeout(120)
    await send(page, [0x80, pitch, 0])
  }
  // The transport's Stop ends the take too.
  await page.getByTestId('transport-stop').click()
  await expect.poll(async () => Object.keys((await view(page)).project.tracks[track]!.placements).length).toBe(placed + 1)
  const v1 = await view(page)
  const [, placement] = Object.entries(v1.project.tracks[track]!.placements).find(([id]) => !v0.project.tracks[track]!.placements[id])!
  // Played in the second bar (after more than 2 s at 120 BPM): the clip starts at that bar.
  expect(placement.start).toBe(3840)
  expect(notesOf(v1, track, placement.clip).map((n) => n.pitch)).toEqual([60, 64, 67, 72])
  expect(await done(page)).toBe(before + 1)
  await page.keyboard.press('Control+z')
  await expect.poll(async () => Object.keys((await view(page)).project.tracks[track]!.placements).length).toBe(placed)
  expect(errors).toEqual([])
})

test('the default count-in of one bar is shown and its notes are heard, not recorded', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await run(page, { type: 'transport.set_metronome', count_in_bars: 1 })
  await arm(page, /^Arm .+ to record$/)
  const v0 = await view(page)
  const track = synth(v0)
  const placed = Object.keys(v0.project.tracks[track]!.placements).length
  await record(page).click()
  await expect(page.getByTestId('transport-record-target')).toHaveText('Count-in')
  // Played during the count-in: not part of the take.
  await play(page, 'KeyA')
  // The count-in is one bar (2 s at 120 BPM); then the target comes back and the take records.
  await expect(page.getByTestId('transport-record-target')).toHaveText('At bar 1', { timeout: 5000 })
  await play(page, 'KeyD')
  await record(page).click()
  await expect.poll(async () => Object.keys((await view(page)).project.tracks[track]!.placements).length).toBe(placed + 1)
  const v1 = await view(page)
  const [, placement] = Object.entries(v1.project.tracks[track]!.placements).find(([id]) => !v0.project.tracks[track]!.placements[id])!
  expect(notesOf(v1, track, placement.clip).map((n) => n.pitch)).toEqual([64])
  await page.getByTestId('transport-stop').click()
  expect(errors).toEqual([])
})

type Midi = { send(b: number[], t?: number | null): void }

// #499: a MIDI note carries its time (`MIDIMessageEvent.timeStamp`); the page turns it into the audio context's frame
// and the engine records the note there, not at the block that takes it. Method: notes whose times are exactly one
// beat apart, sent in the same instant (so they reach the engine in one block), are recorded one beat apart within
// ±1 ms; and a note stamped with the instant it is sent, sent together with an unstamped one, is placed apart from it
// by the time the note took to reach the engine, less the error of the latency estimate (the stamp is the frame heard
// plus the estimated output latency; measured 31 to 42 ms of real lead for 42 ms estimated in Chromium on Windows).
// The gap is printed; a stamp off by the whole latency or more (a lost estimate, a sign error, a wrong origin) falls
// outside -25 to 50 ms.
test('places a MIDI note where its time says it was played', async ({ page }) => {
  const { errors } = watch(page)
  await fakeWebMidi(page)
  await start(page)
  await chooseMidiInput(page, 'E2E Keys')
  await arm(page, /^Arm .+ to record$/)
  const v0 = await view(page)
  const track = synth(v0)
  const placed = Object.keys(v0.project.tracks[track]!.placements).length
  await record(page).click()
  await expect(feedback(page)).toHaveAttribute('data-transport', 'recording')
  await page.waitForTimeout(300)
  // A beat at 120 BPM is 500 ms: 60 is played now, 64 one beat later; both are sent 600 ms after the first.
  await page.evaluate(`(async () => {
    const midi = window.__fakeMidi
    const t0 = performance.now()
    await new Promise((resolve) => setTimeout(resolve, 600))
    midi.send([0x90, 60, 100], t0)
    midi.send([0x90, 64, 100], t0 + 500)
    await new Promise((resolve) => setTimeout(resolve, 100))
    midi.send([0x80, 60, 0], t0 + 600)
    midi.send([0x80, 64, 0], t0 + 600)
  })()`)
  // Pairs sent in one instant: stamped with that instant (72 + i) and unstamped (48 + i).
  const pairs = 6
  for (let i = 0; i < pairs; i++) {
    await page.evaluate((i) => {
      const m = (window as unknown as { __fakeMidi: Midi }).__fakeMidi
      m.send([0x90, 72 + i, 100], performance.now())
      m.send([0x90, 48 + i, 100], null)
    }, i)
    await page.waitForTimeout(90)
    await page.evaluate((i) => {
      const m = (window as unknown as { __fakeMidi: Midi }).__fakeMidi
      m.send([0x80, 72 + i, 0])
      m.send([0x80, 48 + i, 0], null)
    }, i)
    await page.waitForTimeout(60)
  }
  await record(page).click()
  await page.getByTestId('transport-stop').click()
  await expect.poll(async () => Object.keys((await view(page)).project.tracks[track]!.placements).length).toBe(placed + 1)
  const v1 = await view(page)
  const [, placement] = Object.entries(v1.project.tracks[track]!.placements).find(([id]) => !v0.project.tracks[track]!.placements[id])!
  const notes = notesOf(v1, track, placement.clip)
  const startOf = (pitch: number) => notes.find((n) => n.pitch === pitch)!.start
  // 120 BPM: 960 ticks a beat, a tick is 0.52 ms.
  const msPerTick = 500 / 960
  const beat = (startOf(64) - startOf(60)) * msPerTick
  console.log(`one beat apart: ${beat.toFixed(2)} ms (500 expected)`)
  expect(Math.abs(beat - 500)).toBeLessThanOrEqual(1)
  const lateness = Array.from({ length: pairs }, (_, i) => (startOf(48 + i) - startOf(72 + i)) * msPerTick)
  console.log(`unstamped minus stamped: ${lateness.map((ms) => ms.toFixed(1)).join(', ')} ms`)
  for (const ms of lateness) {
    expect(ms).toBeGreaterThanOrEqual(-25)
    expect(ms).toBeLessThanOrEqual(50)
  }
  await run(page, { type: 'history.undo' })
  expect(errors).toEqual([])
})

// #725: RE-2 aims at +-1 ms for a simulated input with a known time. Each note of a sweep is measured against its own
// stamp, not against the first note. The tempo is the default 120 BPM: the project floors each start to a tick (0.52 ms),
// so the gaps spread over one tick. First the one constant offset of the take (the median gap) is taken out: what is left
// is the spread of the conversion from `timeStamp` to the engine's frame, note by note, plus that tick. Measured in Chromium on Windows, 40 runs of 60 notes: worst 0.42 ms with
// the smoothed clock (`OutputClock`, #725); 10 runs of 40 beyond 1 ms (worst 3.5 ms) when each note was converted with
// the pair of the moment. Then the absolute error is measured with no median (#733, the engine's report carries the
// context frame its playhead sits at): 15 runs, worst 0.52 ms.
// The batch must not start in the sixteenth before a bar with only an early downbeat there: `record.commit_take` then
// starts the clip on that bar and puts that downbeat on its first tick (#732; at 999 BPM, where a bar lasts 240 ms and a
// sixteenth 15 ms, 6 takes of 30 had their first notes 3 to 14 ms late that way). Here it starts about 0.75 s into a
// take whose first bar lasts 2 s; checked below.
// The worst gaps are printed.
test('each simulated MIDI note lands within 1 ms of its own time', async ({ page }) => {
  const { errors } = watch(page)
  await fakeWebMidi(page)
  await start(page)
  await chooseMidiInput(page, 'E2E Keys')
  expect(await run(page, { type: 'transport.set_tempo', bpm: 120 })).toBe(true)
  await arm(page, /^Arm .+ to record$/)
  const v0 = await view(page)
  const track = synth(v0)
  const placed = Object.keys(v0.project.tracks[track]!.placements).length
  await record(page).click()
  await expect(feedback(page)).toHaveAttribute('data-transport', 'recording')
  await page.evaluate(() => {
    // The engine's playhead as each report shows it, with the context frame it sits at (#733).
    const w = window as unknown as {
      __faulkClock(): { playheadFrame: number | null; hostFrame: number | null }
      __takeReports: [number, number][]
      __takePoll: number
    }
    w.__takeReports = []
    w.__takePoll = window.setInterval(() => {
      const c = w.__faulkClock()
      const last = w.__takeReports[w.__takeReports.length - 1]
      if (c.playheadFrame !== null && c.hostFrame !== null && (!last || last[0] !== c.playheadFrame)) w.__takeReports.push([c.playheadFrame, c.hostFrame])
    }, 5)
  })
  await page.waitForTimeout(300)
  // 60 notes 10 ms apart, stamped from 300 ms ago and sent at once, in one batch.
  const { times, heard, sampleRate } = await page.evaluate(async () => {
    const w = window as unknown as {
      __fakeMidi: { send(b: number[], t?: number | null): void }
      __faulkClock(): { sampleRate: number; heard(times: number[]): (number | null)[] }
    }
    await new Promise((resolve) => setTimeout(resolve, 700))
    const from = performance.now() - 300
    const out: number[] = []
    for (let k = 0; k < 60; k++) {
      const t = from + k * 10
      w.__fakeMidi.send([0x90, 20 + k, 100], t)
      w.__fakeMidi.send([0x80, 20 + k, 0], t + 5)
      out.push(t)
    }
    // The context frame the output played at each stamp, by the clock the stamps were converted with (no latency).
    const clock = w.__faulkClock()
    return { times: out, heard: clock.heard(out), sampleRate: clock.sampleRate }
  })
  await page.waitForTimeout(200)
  const reports: [number, number][] = await page.evaluate(() => {
    const w = window as unknown as { __takeReports: [number, number][]; __takePoll: number }
    clearInterval(w.__takePoll)
    return w.__takeReports
  })
  await record(page).click()
  await page.getByTestId('transport-stop').click()
  await expect.poll(async () => Object.keys((await view(page)).project.tracks[track]!.placements).length).toBe(placed + 1)
  const v1 = await view(page)
  const [, placement] = Object.entries(v1.project.tracks[track]!.placements).find(([id]) => !v0.project.tracks[track]!.placements[id])!
  const notes = notesOf(v1, track, placement.clip)
  expect(notes.length).toBe(times.length)
  // Off the bar the clip starts on: no note was moved onto it (#732).
  expect(notes.every((n) => n.start > 0)).toBe(true)
  const msPerTick = 60000 / (120 * 960)
  const gaps = times.map((t, k) => (placement.start + notes.find((n) => n.pitch === 20 + k)!.start) * msPerTick - t)
  const offset = [...gaps].sort((a, b) => a - b)[gaps.length >> 1]!
  const off = gaps.map((g) => g - offset)
  console.log(
    `per-note gap to its stamp, ${times.length} notes: min ${Math.min(...off).toFixed(3)}, max ${Math.max(...off).toFixed(3)}, worst |gap| ${Math.max(...off.map(Math.abs)).toFixed(3)} ms (take offset ${offset.toFixed(2)} ms)`,
  )
  for (const ms of off) expect(Math.abs(ms)).toBeLessThanOrEqual(1)

  // The absolute error (#733), with no median taken. Every report pairs the playhead's frame (samples since the Play, the
  // take's first frame at 0: no count-in, no loop, one tempo, asserted below) with the context frame it sits at, so the
  // context frame of the take's first sample is the difference, and each note belongs at the context frame the output
  // played at its stamp. LIMIT: both ends use the correspondence `getOutputTimestamp()` gives (`OutputClock`), so this checks
  // the chain from the stamp to the recorded tick (latency added then taken back, rounding, the host's clock, the anchors),
  // not the operating system's word about when a sample is heard: no browser test can, without an audio loopback.
  expect(reports.length).toBeGreaterThanOrEqual(20) // about 35 over the take: a report every 35 ms
  const origins = reports.map(([frame, host]) => host - frame)
  expect(Math.max(...origins) - Math.min(...origins)).toBeLessThanOrEqual(2) // the same origin in every report
  const takeStart = origins[0]!
  const absolute = times.map(
    (_, k) => (placement.start + notes.find((n) => n.pitch === 20 + k)!.start) * msPerTick - ((heard[k]! - takeStart) / sampleRate) * 1000,
  )
  const sorted = [...absolute].sort((a, b) => a - b)
  console.log(
    `absolute error to its stamp, ${times.length} notes: min ${sorted[0]!.toFixed(3)}, median ${sorted[sorted.length >> 1]!.toFixed(3)}, max ${sorted[sorted.length - 1]!.toFixed(3)} ms (${reports.length} reports, origin spread ${Math.max(...origins) - Math.min(...origins)} frames)`,
  )
  for (const ms of absolute) expect(Math.abs(ms)).toBeLessThanOrEqual(1)
  expect(errors).toEqual([])
})

// #560: the engine moves the notes back by the take's shift on its own clock, where it knows the loop. The playhead
// enters a loop from before it; a sweep of short notes 10 ms apart around that entry, stamped in the past and sent at
// once, keeps their time apart on the line (within 2 ms, below): a note heard just before the loop's start stays before it,
// none is folded to the loop's end.
test('a note played just before the playhead enters a loop stays before the loop', async ({ page }) => {
  const { errors } = watch(page)
  await fakeWebMidi(page)
  await start(page)
  await chooseMidiInput(page, 'E2E Keys')
  // A bar at 120 BPM is 3840 ticks, 2 s: the loop is the second bar, entered 2 s after the take starts.
  expect(await run(page, { type: 'transport.set_loop', loop_region: { start: 3840, end: 7680 }, enabled: true })).toBe(true)
  await arm(page, /^Arm .+ to record$/)
  const v0 = await view(page)
  const track = synth(v0)
  const placed = Object.keys(v0.project.tracks[track]!.placements).length
  const clicked = await page.evaluate(() => performance.now())
  await record(page).click()
  await expect(feedback(page)).toHaveAttribute('data-transport', 'recording')
  const recording = await page.evaluate(() => performance.now())
  const from = clicked + 2000 - 250
  const to = recording + 2000 + 250
  const times: number[] = await page.evaluate(
    async ({ from, to }) => {
      const midi = (window as unknown as { __fakeMidi: { send(b: number[], t?: number | null): void } }).__fakeMidi
      while (performance.now() < to + 40) await new Promise((resolve) => setTimeout(resolve, 10))
      const out: number[] = []
      for (let t = from, k = 0; t <= to && k < 100; t += 10, k++) {
        midi.send([0x90, 20 + k, 100], t)
        midi.send([0x80, 20 + k, 0], t + 5)
        out.push(t)
      }
      return out
    },
    { from, to },
  )
  await page.waitForTimeout(200)
  await record(page).click()
  await page.getByTestId('transport-stop').click()
  await expect.poll(async () => Object.keys((await view(page)).project.tracks[track]!.placements).length).toBe(placed + 1)
  const v1 = await view(page)
  const [, placement] = Object.entries(v1.project.tracks[track]!.placements).find(([id]) => !v0.project.tracks[track]!.placements[id])!
  const notes = notesOf(v1, track, placement.clip)
  expect(notes.length).toBe(times.length)
  const startOf = (k: number) => placement.start + notes.find((n) => n.pitch === 20 + k)!.start
  const msPerTick = 500 / 960
  const off = times.map((t, k) => (startOf(k) - startOf(0)) * msPerTick - (t - times[0]!))
  console.log(`sweep of ${times.length} notes, worst gap to the line: ${Math.max(...off.map(Math.abs)).toFixed(2)} ms`)
  // Each gap compares two floored starts (up to one tick, 0.52 ms, of rounding each way, and the first note's own
  // conversion): 2 ms. The conversion alone is held to 1 ms per note by the test above (#725). The defect this guards
  // against moves a note by the latency (42 ms) or the whole loop (2 s).
  for (const ms of off) expect(Math.abs(ms)).toBeLessThanOrEqual(2)
  // The sweep crossed the entry: notes on both sides of the loop's start, none past its end.
  const starts = times.map((_, k) => startOf(k))
  expect(starts.some((t) => t < 3840)).toBe(true)
  expect(starts.some((t) => t >= 3840)).toBe(true)
  expect(starts.every((t) => t < 7680)).toBe(true)
  await run(page, { type: 'history.undo' })
  expect(errors).toEqual([])
})

/** Opens the engine dialog, runs `change` on it, and closes it again. */
async function inDialog(page: Page, change: () => Promise<void>) {
  await page.getByTestId('engine-mode').click()
  await expect(page.getByTestId('engine-dialog')).toBeVisible()
  await change()
  await page.getByTestId('engine-dialog-close').click()
  await expect(page.getByTestId('engine-dialog')).toBeHidden()
}

// #500: replace mode, set from the recording settings; one undo gives the replaced notes back.
test('replace mode removes the clip notes of the recorded range; one undo gives them back', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await arm(page, /^Arm .+ to record$/)
  await page.getByTestId('nav-grid').click()
  const v0 = await view(page)
  const track = synth(v0)
  if (Object.keys(v0.project.scenes).length === 0) await run(page, { type: 'scene.create' })
  await page.getByTestId('cell').and(page.locator('[data-si="0"][data-ti="0"]')).dblclick()
  await expect.poll(async () => clips(await view(page), track).length).toBe(1)
  const [clipId] = clips(await view(page), track)[0]!
  // One note at the start of the clip, one a beat and a half into it (tick 1440 at 960 a beat).
  await run(page, {
    type: 'clip.notes.add',
    clip: clipId,
    notes: [
      { start: 0, pitch: 48, length: 480, velocity: 100 },
      { start: 1440, pitch: 50, length: 480, velocity: 100 },
    ],
  })
  await inDialog(page, async () => {
    await page.getByTestId('engine-record-replace').check()
    await expect.poll(async () => (await view(page)).session).toMatchObject({ record: { replace: true } })
  })
  const cell = page.getByTestId('cell').and(page.locator('[data-si="0"][data-ti="0"]'))
  await cell.focus()
  const entries = await done(page)
  await record(page).click()
  await expect(cell).toHaveAttribute('data-state', 'playing')
  await page.waitForTimeout(150)
  // Held for 1.2 s (about 2300 ticks, less than the clip's bar): the range covers tick 1440 and not the clip's start.
  await play(page, 'KeyH', 1200)
  await record(page).click()
  await expect.poll(async () => notesOf(await view(page), track, clipId).some((n) => n.pitch === 69)).toBe(true)
  const notes = notesOf(await view(page), track, clipId)
  expect(notes.map((n) => n.pitch).sort()).toEqual([48, 69])
  expect(await done(page)).toBe(entries + 1)
  await page.keyboard.press('Control+z')
  await expect
    .poll(async () =>
      notesOf(await view(page), track, clipId)
        .map((n) => n.pitch)
        .sort(),
    )
    .toEqual([48, 50])
  await page.getByTestId('transport-stop').click()
  expect(errors).toEqual([])
})

// #500: quantization on input, in French, with a simulated Web MIDI keyboard whose events carry their time.
test('quantize on input puts the notes of a take on the grid at the end of the take', async ({ page }) => {
  const { errors } = watch(page)
  await fakeWebMidi(page)
  await start(page, 'fr')
  await chooseMidiInput(page, 'E2E Keys')
  await arm(page, /^Armer .+ pour l’enregistrer$/)
  await inDialog(page, async () => {
    await expect(page.getByTestId('engine-record-quantize')).toBeVisible()
    await expect(page.getByText('Quantification à l’enregistrement', { exact: true })).toBeVisible()
    await page.getByTestId('engine-record-quantize').selectOption('quarter')
    await expect.poll(async () => (await view(page)).session).toMatchObject({ record: { quantize_on_input: 'quarter' } })
  })
  const v0 = await view(page)
  const track = synth(v0)
  const placed = Object.keys(v0.project.tracks[track]!.placements).length
  await record(page).click()
  await expect(feedback(page)).toHaveAttribute('data-transport', 'recording')
  await page.waitForTimeout(300)
  // Three notes 300 ms apart (a beat is 500 ms): none of them lands on a beat.
  await page.evaluate(`(async () => {
    const midi = window.__fakeMidi
    const t0 = performance.now()
    await new Promise((resolve) => setTimeout(resolve, 900))
    for (const [i, pitch] of [60, 62, 64].entries()) {
      midi.send([0x90, pitch, 100], t0 + i * 300)
      midi.send([0x80, pitch, 0], t0 + i * 300 + 100)
    }
  })()`)
  await record(page).click()
  await page.getByTestId('transport-stop').click()
  await expect.poll(async () => Object.keys((await view(page)).project.tracks[track]!.placements).length).toBe(placed + 1)
  const v1 = await view(page)
  const [, placement] = Object.entries(v1.project.tracks[track]!.placements).find(([id]) => !v0.project.tracks[track]!.placements[id])!
  const notes = notesOf(v1, track, placement.clip)
  expect(notes.length).toBeGreaterThanOrEqual(3)
  for (const n of notes) expect(n.start % 960, `note ${n.pitch} at ${n.start}`).toBe(0)
  await run(page, { type: 'history.undo' })
  expect(errors).toEqual([])
})

// #1192: step entry stays armed from clip to clip, so a take played on the computer keyboard used to write its letters into the open
// clip too. A take (count-in included) suspends it: the letters play and are recorded, the open clip keeps its notes.
test('step entry armed with a clip open: a take of two notes leaves the open clip unchanged', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await arm(page, /^Arm .+ to record$/)
  if (Object.keys((await view(page)).project.scenes).length < 2) {
    await run(page, { type: 'scene.create' })
    await run(page, { type: 'scene.create' })
  }
  await page.getByTestId('nav-grid').click()
  await page.getByTestId('panel-piano-roll').click()
  await page.getByTestId('roll-create-clip').click()
  const roll = page.getByTestId('piano-roll')
  await page.getByTestId('roll-step-entry').click()
  await expect(page.getByTestId('roll-letters')).toHaveAttribute('data-mode', 'write')
  await page.keyboard.press('KeyA')
  await page.keyboard.press('KeyS')
  await expect(roll).toHaveAttribute('data-note-count', '2')
  const v0 = await view(page)
  const track = synth(v0)
  const clipsBefore = clips(v0, track).length

  const cell = page.getByTestId('cell').and(page.locator('[data-si="1"][data-ti="0"]'))
  await cell.click()
  await expect(cell).toHaveAttribute('data-state', 'empty')
  await record(page).click()
  await expect(feedback(page)).toHaveAttribute('data-transport', 'recording')
  await expect(page.getByTestId('roll-letters')).toHaveAttribute('data-mode', 'take')
  await page.waitForTimeout(300)
  await play(page, 'KeyD')
  await play(page, 'KeyF')
  // With the focus in the roll, where these keys would rest, lengthen and remove the last step if step entry still wrote.
  const cursor = page.getByTestId('roll-cursor')
  const tick = await cursor.getAttribute('data-tick')
  await cursor.focus()
  await page.keyboard.press('Period')
  await page.keyboard.press('Comma')
  await page.keyboard.press('Backspace')
  await expect(cursor).toHaveAttribute('data-tick', tick!)
  await expect(roll).toHaveAttribute('data-note-count', '2')
  await record(page).click()
  await expect.poll(async () => clips(await view(page), track).length).toBe(clipsBefore + 1)
  const v1 = await view(page)
  const [clipId] = clips(v1, track).find(([id]) => !v0.project.tracks[track]!.clips[id])!
  expect(notesOf(v1, track, clipId).map((n) => n.pitch)).toEqual([64, 65])
  // The clip open in the roll still has its two notes, and the mode is back.
  await expect(roll).toHaveAttribute('data-note-count', '2')
  const opened = clips(v1, track).find(([id]) => id !== clipId && v0.project.tracks[track]!.clips[id])!
  expect(notesOf(v1, track, opened[0]).map((n) => n.pitch)).toEqual([60, 62])
  await expect(page.getByTestId('roll-letters')).toHaveAttribute('data-mode', 'write')
  await page.getByTestId('transport-stop').click()
  expect(errors).toEqual([])
})
