import { expect, test, type Page } from '@playwright/test'
import { engineUp, skipWithoutDevHooks, watch } from './support'

// #1008: the loop of an audio clip is set, changed and removed from its row of the Clips panel, the grid's cell and the row say
// that it loops, a placement and a cell lead to the row, the palette asks for it filled from the clip, and the removal a
// placement forbids (#996) says which one to shorten. Real worklet, engine and project core; the console stays clean.

test.describe.configure({ timeout: 240_000 })

const BAR = 3840
const RATE = 44_100
/** Two bars at 120 bpm. */
const FRAMES = 4 * RATE

/** A mono 16-bit WAV of four seconds: one second of a held note, then ticks. */
function wav(): Buffer {
  const data = Buffer.alloc(FRAMES * 2)
  for (let i = 0; i < FRAMES; i++) {
    const t = i / RATE
    const level = t < 1 ? 0.4 : t % 0.5 < 0.02 ? 0.6 : 0
    data.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * t) * level * 32_000), i * 2)
  }
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + data.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(RATE, 24)
  head.writeUInt32LE(RATE * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(data.length, 40)
  return Buffer.concat([head, data])
}

type Loop = { start: number; end: number } | null
type Track = {
  kind: string
  clips: Record<string, { slot: string | null; content: { audio?: { looping?: Loop } } }>
  placements: Record<string, { clip: string; start: number; span: { frames?: { length: number; offset: number } } }>
}
type View = { project: { tracks: Record<string, Track>; scenes: Record<string, unknown> } }
const view = (page: Page) => page.evaluate(() => (window as unknown as { __faulkView(): View }).__faulkView())
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): boolean }).__faulkRun(c), command)
const done = (page: Page) => page.evaluate(() => (window as unknown as { __faulkHistory(): { undo: unknown[] } }).__faulkHistory().undo.length)
const row = (page: Page, clip: string) => page.locator(`[data-testid=pool-clip][data-clip="${clip}"]`)

/** An audio track with the file imported in its pool: the track and the clip. */
async function setUp(page: Page, lang: 'en' | 'fr') {
  await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page, 'Web')
  await skipWithoutDevHooks(page)
  await run(page, { type: 'track.create', kind: 'audio', name: 'Guitar' })
  const track = Object.entries((await view(page)).project.tracks).find(([, t]) => t.kind === 'audio')![0]
  await run(page, { type: 'view.select_track', track })
  await run(page, { type: 'scene.create', name: 'A' })
  await page.getByTestId('panel-clips').click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByTestId('audio-import-button').click()
  await (await chooser).setFiles({ name: 'riff.wav', mimeType: 'audio/wav', buffer: wav() })
  await expect(page.getByTestId('pool-clip')).toHaveCount(1)
  const clip = Object.keys((await view(page)).project.tracks[track]!.clips)[0]!
  const loop = async (id = clip) => (await view(page)).project.tracks[track]!.clips[id]!.content.audio!.looping ?? null
  return { track, clip, loop }
}

const TEXTS = {
  en: {
    looped: 'riff, Grid · A, looped',
    cell: 'Guitar, A: riff, audio clip, stopped, looped',
    past: 'Loop not changed: the clip ends at 3.1.',
    empty: 'Loop not changed: it must end after it starts.',
    passes: 'plays its loop 7 times, then part of it again',
    kept: 'Loop kept: on Guitar, the clip at bars 1 to 8 plays past the end of its audio. Shorten it in the arrangement first.',
    shown: ' shown in the Clips tab',
    uses: /^On the audio clip riff \(\d\)\.$/,
    label: 'Change an audio clip loop',
  },
  fr: {
    looped: 'riff, Grille · A, en boucle',
    cell: 'Guitar, A : riff, clip audio, à l’arrêt, en boucle',
    past: 'Boucle inchangée : le clip finit à 3.1.',
    empty: 'Boucle inchangée : elle doit finir après son début.',
    passes: 'joue sa boucle 7 fois, puis une partie de plus',
    kept: 'Boucle gardée : sur Guitar, le clip des mesures 1 à 8 joue au-delà de la fin de son audio. Raccourcis-le d’abord dans l’arrangement.',
    shown: ' montré dans l’onglet Clips',
    uses: /^Sur le clip audio riff \(\d\)\.$/,
    label: "Changer la boucle d'un clip audio",
  },
}

for (const lang of ['en', 'fr'] as const) {
  test(`a part of an audio clip is looped, sent with its scene, and its loop removed once the placement is shortened (${lang})`, async ({ page }) => {
    const seen = watch(page)
    const x = TEXTS[lang]
    const { track, clip, loop } = await setUp(page, lang)
    const button = row(page, clip).getByTestId('pool-loop')
    const start = row(page, clip).getByTestId('pool-loop-start')
    const end = row(page, clip).getByTestId('pool-loop-end')

    // No loop: the button says so and there is no bound. On: the whole clip, one history entry.
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    await expect(start).toHaveCount(0)
    const entries = await done(page)
    await button.click()
    expect(await loop()).toEqual({ start: 0, end: FRAMES })
    await expect(start).toHaveValue('1.1')
    await expect(end).toHaveValue('3.1')
    expect(await done(page)).toBe(entries + 1)

    // Both bounds typed, sent together when the focus leaves them: one more entry, undone and redone as one.
    await start.fill('1.3')
    await end.fill('2.3')
    expect(await loop()).toEqual({ start: 0, end: FRAMES })
    await page.getByTestId('clip-new-at-head').focus()
    expect(await loop()).toEqual({ start: RATE, end: 3 * RATE })
    expect(await done(page)).toBe(entries + 2)
    await page.keyboard.press('Control+z')
    expect(await loop()).toEqual({ start: 0, end: FRAMES })
    await expect(start).toHaveValue('1.1')
    await page.keyboard.press('Control+Shift+z')
    await expect(start).toHaveValue('1.3')

    // Leaving without typing sends nothing; Escape drops what was typed.
    await start.focus()
    await end.focus()
    await page.getByTestId('clip-new-at-head').focus()
    await start.fill('2.1')
    await start.press('Escape')
    await expect(start).toHaveValue('1.3')
    expect(await done(page)).toBe(entries + 2)

    // A bound off the sixteenths shows the one before; typing just that puts it there, and a bound nobody types in does not move.
    await run(page, { type: 'clip.audio.set_loop', clip, looping: { start: RATE, end: 3 * RATE + 3_000 } })
    await expect(end).toHaveValue('2.3')
    await start.fill('1.4')
    await start.press('Enter')
    expect(await loop()).toEqual({ start: 1.5 * RATE, end: 3 * RATE + 3_000 })
    await end.fill('2.3')
    await end.press('Enter')
    expect(await loop()).toEqual({ start: 1.5 * RATE, end: 3 * RATE })
    await start.fill('1.3')
    await start.press('Enter')
    expect(await loop()).toEqual({ start: RATE, end: 3 * RATE })
    const settled = await done(page)

    // A bound past the clip, an end before the start: said, nothing sent, the text kept to correct it, put back on leaving.
    const said = row(page, clip).getByTestId('pool-loop-said')
    await end.fill('3.2')
    await end.press('Enter')
    await expect(said).toHaveText(x.past)
    await expect(end).toHaveValue('3.2')
    await expect(end).toHaveAttribute('aria-invalid', 'true')
    await end.fill('1.2')
    await end.press('Enter')
    await expect(said).toHaveText(x.empty)
    await page.getByTestId('clip-new-at-head').focus()
    await expect(end).toHaveValue('2.3')
    await expect(said).toHaveText(x.empty)
    expect(await loop()).toEqual({ start: RATE, end: 3 * RATE })

    // The button pressed over a text being typed drops it: the loop goes, in one entry, and comes back whole by undo.
    await end.fill('2.1')
    await button.click()
    expect(await loop()).toBeNull()
    await expect(said).toHaveCount(0)
    expect(await done(page)).toBe(settled + 1)
    await page.keyboard.press('Control+z')
    expect(await loop()).toEqual({ start: RATE, end: 3 * RATE })

    // The row says it; so does the cell of the grid.
    await page.getByTestId('pool-grid').click()
    await expect(row(page, clip).getByTestId('pool-handle')).toHaveAccessibleName(x.looped)
    await expect(row(page, clip).getByTestId('loop-mark')).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('row.png') })
    await page.getByTestId('nav-grid').click()
    const cell = page.locator(`[data-cell][data-clip="${clip}"]`)
    await expect(cell).toHaveAccessibleName(x.cell)
    await expect(cell.getByTestId('loop-mark')).toBeVisible()

    // The scene, with a MIDI clip of eight bars, is sent: one audio placement over the eight bars, its loop's returns marked.
    const midi = Object.entries((await view(page)).project.tracks).find(([, t]) => t.kind === 'midi')![0]
    const scene = Object.keys((await view(page)).project.scenes)[0]!
    await run(page, { type: 'clip.create', track: midi, at: { at: 'slot', scene }, length: 8 * BAR })
    await page.screenshot({ path: test.info().outputPath('grid.png') })
    await page.getByTestId('scene-more').first().click()
    await page.getByTestId('scene-send').click()
    const placements = async () => Object.entries((await view(page)).project.tracks[track]!.placements)
    await expect.poll(async () => (await placements()).length).toBe(1)
    const [placement, sent] = (await placements())[0]!
    // Sixteen seconds (a few frames more: counted by the ticks they round to).
    expect(sent.span.frames!.offset).toBe(0)
    expect(sent.span.frames!.length).toBeGreaterThanOrEqual(16 * RATE)
    expect(sent.span.frames!.length).toBeLessThan(16 * RATE + 24)
    await page.getByTestId('nav-arrangement').click()
    // Three seconds played once, then two-second returns until sixteen: at 3, 5, … 15.
    await expect.poll(async () => Number(await page.getByTestId('arr-stage').getAttribute('data-loop-marks'))).toBe(7)

    // The placement's name says how many times it plays the loop, as a MIDI clip says its content's passes (#1085).
    await expect(page.locator(`[data-testid=arr-item][data-block="${placement}"]`)).toHaveAccessibleName(new RegExp(x.passes))

    // The placement leads to the row of its clip (a copy of the cell's), which takes the focus; Delete there deletes nothing.
    const copy = sent.clip
    await page.locator(`[data-testid=arr-item][data-block="${placement}"]`).focus()
    await page.keyboard.press('Enter')
    await expect(row(page, copy)).toBeFocused()
    // It says what happened: an audio clip has no piano roll, it is shown in the Clips tab (#1205).
    await expect(page.getByTestId('arr-said')).toContainText(x.shown)
    await page.keyboard.press('Delete')
    await page.keyboard.press('Enter')
    expect((await placements()).length).toBe(1)
    expect(Object.keys((await view(page)).project.tracks[track]!.clips)).toContain(copy)

    // Its loop cannot be removed: the row names the track and the bars, and says to shorten it. No toast says less.
    const before = await done(page)
    await row(page, copy).getByTestId('pool-loop').click()
    await expect(row(page, copy).getByTestId('pool-loop-said')).toHaveText(x.kept)
    await expect(row(page, copy).getByTestId('pool-loop-said')).toBeInViewport({ ratio: 1 })
    await expect(page.getByTestId('refusal-toast')).toHaveCount(0)
    expect(await loop(copy)).not.toBeNull()
    expect(await done(page)).toBe(before)
    await page.screenshot({ path: test.info().outputPath('kept.png') })
    // Narrower, the row wraps: the clip keeps its name, and no control leaves the panel.
    await page.setViewportSize({ width: 1100, height: 900 })
    await expect(row(page, copy).getByText(/^riff \(/)).toBeVisible()
    expect(
      (await row(page, copy)
        .getByText(/^riff \(/)
        .boundingBox())!.width,
    ).toBeGreaterThan(20)
    const last = (await row(page, copy).getByTestId('pool-delete').boundingBox())!
    expect(last.x + last.width).toBeLessThanOrEqual(1100)
    await page.screenshot({ path: test.info().outputPath('narrow.png') })
    await page.setViewportSize({ width: 1440, height: 900 })

    // The palette says the same, in its form, from the same clip.
    await page.keyboard.press('Escape')
    await row(page, copy).focus()
    await page.keyboard.press('Control+k')
    await page.getByTestId('palette-search').fill('clip.audio.set_loop')
    await expect(page.locator('[role="option"]').first()).toContainText(x.label)
    await page.keyboard.press('Enter')
    const form = page.getByTestId('palette-form')
    await expect(form.getByTestId('palette-uses')).toHaveText(x.uses)
    await expect(form.locator('#palette-field-loop_start')).toHaveValue('1.3')
    await expect(form.locator('#palette-field-loop_end')).toHaveValue('2.3')
    await page.screenshot({ path: test.info().outputPath('palette.png') })
    await form.locator('#palette-field-looped').selectOption('false')
    await expect(form.locator('#palette-field-loop_start')).toHaveCount(0)
    await page.getByTestId('palette-run').click()
    await expect(form.getByTestId('palette-refused')).toHaveText(x.kept)
    await expect(page.getByTestId('refusal-toast')).toHaveCount(0)
    // It changes it too; a bound it cannot have says why.
    await form.locator('#palette-field-looped').selectOption('true')
    await form.locator('#palette-field-loop_end').fill('3.2')
    await page.getByTestId('palette-run').click()
    await expect(form.getByRole('alert')).toHaveText(x.past)
    await form.locator('#palette-field-loop_end').fill('')
    await page.getByTestId('palette-run').click()
    await expect(form).toBeHidden()
    expect(await loop(copy)).toEqual({ start: RATE, end: FRAMES })

    // The other clip's row, then the placement selected already, clicked again: the palette acts on the placement's clip.
    const named = async (id: string) => {
      const text = await row(page, id)
        .getByText(/^riff \(/)
        .innerText()
      await page.keyboard.press('Control+k')
      await page.getByTestId('palette-search').fill('clip.audio.set_loop')
      await page.keyboard.press('Enter')
      await expect(form.getByTestId('palette-uses')).toContainText(`${text}.`)
      await page.keyboard.press('Escape')
      await expect(form).toBeHidden()
    }
    const box = (await page.locator(`[data-testid=arr-item][data-block="${placement}"]`).boundingBox())!
    for (let again = 0; again < 2; again++) {
      await row(page, clip).focus()
      await named(clip)
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      await named(copy)
    }

    // Shortened inside the clip, the placement no longer keeps the loop: the message goes, and the loop is removed.
    await run(page, { type: 'arrangement.resize', placement, edge: 'end', to: BAR })
    await expect.poll(async () => (await placements())[0]![1].span.frames!.length).toBeLessThan(FRAMES)
    await expect(row(page, copy).getByTestId('pool-loop-said')).toHaveCount(0)
    // Lengthened again without another try, it says nothing.
    await run(page, { type: 'history.undo' })
    await expect.poll(async () => (await placements())[0]![1].span.frames!.length).toBeGreaterThan(FRAMES)
    await expect(row(page, copy).getByTestId('pool-loop-said')).toHaveCount(0)
    await run(page, { type: 'history.redo' })
    await row(page, copy).getByTestId('pool-loop').click()
    expect(await loop(copy)).toBeNull()
    await expect(row(page, copy).getByTestId('loop-mark')).toHaveCount(0)
    expect(seen.errors).toEqual([])
  })
}

test('a cell leads to the row from its menus, and the palette acts on the cell the keyboard is on', async ({ page }) => {
  const seen = watch(page)
  const { track, clip, loop } = await setUp(page, 'en')
  await page.getByTestId('pool-grid').click()
  await run(page, { type: 'scene.create', name: 'B' })
  await run(page, { type: 'clip.duplicate', clip })
  await expect.poll(async () => Object.keys((await view(page)).project.tracks[track]!.clips).length).toBe(2)
  const other = Object.keys((await view(page)).project.tracks[track]!.clips).find((id) => id !== clip)!
  const scenes = (await view(page)).project.scenes
  if (!(await view(page)).project.tracks[track]!.clips[other]!.slot)
    await run(page, { type: 'clip.move', clip: other, slot: Object.keys(scenes)[1]!, track: null })

  await page.getByTestId('panel-piano-roll').click()
  await page.getByTestId('nav-grid').click()
  await page.locator(`[data-slot-clip="${clip}"]`).hover()
  await page.locator(`[data-slot-clip="${clip}"]`).getByTestId('clip-more').click()
  await page.getByTestId('clip-menu-show').click()
  await expect(row(page, clip)).toBeFocused()
  await page.getByTestId('panel-piano-roll').click()
  await page.locator(`[data-cell][data-clip="${other}"]`).click({ button: 'right' })
  await page.getByTestId('context-menu').getByRole('menuitem', { name: 'Show in the Clips panel' }).click()
  await expect(row(page, other)).toBeFocused()

  // The keyboard goes to the other cell: the palette loops that clip, not the one shown last.
  await page.locator(`[data-cell][data-clip="${clip}"]`).focus()
  await page.keyboard.press('Control+k')
  await page.getByTestId('palette-search').fill('audio clip loop')
  await page.locator('[data-command="clip.audio.set_loop"]').click()
  await page.getByTestId('palette-form').locator('#palette-field-loop_end').fill('2')
  await page.getByTestId('palette-run').click()
  expect(await loop(clip)).toEqual({ start: 0, end: 2 * RATE })
  expect(await loop(other)).toBeNull()

  // An undo while a bound is being typed: the loop is gone, and leaving the field does not bring it back.
  await page.getByTestId('panel-clips').click()
  await row(page, clip).getByTestId('pool-loop-end').fill('1.4')
  await run(page, { type: 'history.undo' })
  await expect(row(page, clip).getByTestId('pool-loop-end')).toHaveCount(0)
  expect(await loop(clip)).toBeNull()
  // A clip deleted while a bound is being typed: nothing is sent, nothing is said.
  await row(page, clip).getByTestId('pool-loop').click()
  await row(page, clip).getByTestId('pool-loop-end').fill('1.4')
  await run(page, { type: 'clip.delete', clip })
  await expect(row(page, clip)).toHaveCount(0)
  await expect(page.getByTestId('refusal-toast')).toHaveCount(0)
  // No audio clip is picked any more: the palette says what to select.
  await page.keyboard.press('Control+k')
  await page.getByTestId('palette-search').fill('clip.audio.set_loop')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('palette-needs')).toHaveText('Select an audio clip first, in the Clips panel, the grid or the timeline.')
  await page.keyboard.press('Escape')
  expect(seen.errors).toEqual([])
})

test('a scene that is the looped clip alone leaves a loop that goes without a word, and undoes (#1021)', async ({ page }) => {
  const seen = watch(page)
  const { track, clip, loop } = await setUp(page, 'en')
  const button = row(page, clip).getByTestId('pool-loop')
  await button.click()
  await page.getByTestId('pool-grid').click()
  const scene = Object.keys((await view(page)).project.scenes)[0]!
  const lengths = async () => Object.values((await view(page)).project.tracks[track]!.placements).map((p) => p.span.frames!.length)
  await run(page, { type: 'arrangement.place_scene', scene, start: 0, linked: true })
  expect(await lengths()).toEqual([FRAMES])
  await button.click()
  expect(await loop()).toBeNull()
  await run(page, { type: 'history.undo' })
  expect(await loop()).toEqual({ start: 0, end: FRAMES })
  await expect(row(page, clip).getByTestId('pool-loop-said')).toHaveCount(0)
  expect(seen.errors).toEqual([])
})
