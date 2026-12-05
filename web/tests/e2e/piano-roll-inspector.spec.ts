import { expect, test, type Page } from '@playwright/test'
import { engineUp, skipWithoutDevHooks, watch } from './support'

// #192: the note inspector of the piano roll. The start, length, pitch and velocity of the selected notes, one value or a dash,
// typed absolute or relative, one history entry for all the notes. Real worklet, engine and project core: the notes are read
// back from the roll's data attributes (the project store's view), the console stays clean. `FAULK_E2E_SHOTS=<folder>` keeps captures.

test.use({ storageState: { cookies: [], origins: [] } })
test.describe.configure({ timeout: 120_000 })

const BAR = 3840
const SHOTS = process.env.FAULK_E2E_SHOTS

interface Note {
  start: number
  pitch: number
  length: number
  velocity: number
}
type Field = 'start' | 'length' | 'pitch' | 'velocity'

const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): boolean }).__faulkRun(c), command)
const undoCount = (page: Page) => page.evaluate(() => (window as unknown as { __faulkHistory(): { undo: { name: string }[] } }).__faulkHistory().undo.length)
const lastName = (page: Page) =>
  page.evaluate(() => (window as unknown as { __faulkHistory(): { undo: { name: string }[] } }).__faulkHistory().undo.at(-1)?.name)
const roll = (page: Page) => page.getByTestId('piano-roll')
const field = (page: Page, name: Field) => page.getByTestId(`roll-inspector-${name}`)
const said = (page: Page) => page.getByTestId('roll-said')
const notes = async (page: Page): Promise<Note[]> => JSON.parse((await roll(page).getAttribute('data-notes'))!)
const selection = async (page: Page): Promise<Note[]> => JSON.parse((await roll(page).getAttribute('data-selection'))!)
const n = (start: number, pitch: number, length = 960, velocity = 100) => ({ start, pitch, length, velocity, cents: 0, chance: 100, repeat: 1 })

interface Options {
  lang?: 'en' | 'fr'
  theme?: 'light' | 'dark'
  width?: number
  /** The notes of the clip, at the bar `at` of the arrangement. */
  clip?: ReturnType<typeof n>[]
}

async function open(page: Page, { lang = 'en', theme = 'dark', width = 1280, clip = [] }: Options = {}) {
  const seen = watch(page)
  await page.addInitScript(
    ([l, th]) => {
      localStorage.setItem('faulk.lang', l!)
      localStorage.setItem('faulk.theme', th!)
    },
    [lang, theme],
  )
  await page.setViewportSize({ width, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  test.skip((await page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)) !== 'function', 'the dev server only')
  await page.getByTestId('panel-piano-roll').click()
  await page.getByTestId('roll-create-clip').click()
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')
  await expect.poll(async () => Number(await roll(page).getByTestId('timegrid').getAttribute('data-draw-count'))).toBeGreaterThan(0)
  const id = (await roll(page).getAttribute('data-clip'))!
  if (clip.length > 0) {
    await run(page, { type: 'clip.notes.add', clip: id, notes: clip })
    await expect(roll(page)).toHaveAttribute('data-note-count', String(clip.length))
  }
  return { seen, id }
}

async function spot(page: Page) {
  const box = (await page.getByTestId('roll-stage').boundingBox())!
  const ppt = Number(await roll(page).getByTestId('timegrid').getAttribute('data-px-per-tick'))
  const scrollY = Number(await page.getByTestId('roll-stage').getAttribute('data-scroll-y'))
  return { x: (tick: number) => box.x + tick * ppt, y: (pitch: number) => box.y + 28 + (127 - pitch) * 16 - scrollY + 8 }
}

/** Nothing selected any more: Escape frees the cursor from a note, then clears the selection. */
async function clearSelection(page: Page) {
  await page.getByTestId('roll-items').locator('[tabindex="0"]').focus()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '0')
}

async function clickNote(page: Page, tick: number, pitch: number) {
  const g = await spot(page)
  await page.mouse.click(g.x(tick) + 6, g.y(pitch))
}

/** Every note selected, by the keyboard, the focus on a cell of the grid. */
async function selectAll(page: Page) {
  await page.getByTestId('roll-items').locator('[tabindex="0"]').focus()
  await page.keyboard.press('Control+a')
}

async function enter(page: Page, name: Field, text: string) {
  await field(page, name).fill(text)
  await field(page, name).press('Enter')
}

const CHORD = [n(0, 60, 960, 100), n(0, 64, 960, 90), n(1920, 62, 480, 80)]

test('the fields show one value or a dash, take a value or a move, and many notes are one history entry', async ({ page }) => {
  const { seen } = await open(page, { clip: CHORD })
  // Nothing selected: the row is folded away (#1086), whose room goes to the notes.
  await expect(page.getByTestId('roll-inspector')).toHaveCount(0)

  // One note: its values, in bars, beats, note name.
  await clickNote(page, 1920, 62)
  await expect(field(page, 'start')).toHaveValue('1.3')
  await expect(field(page, 'length')).toHaveValue('0.5')
  await expect(field(page, 'pitch')).toHaveValue('D4')
  await expect(field(page, 'velocity')).toHaveValue('80')

  // All three: a dash where they differ, and the name says so.
  await selectAll(page)
  for (const name of ['start', 'length', 'pitch', 'velocity'] as const) await expect(field(page, name)).toHaveValue('—')
  await expect(field(page, 'pitch')).toHaveAttribute('aria-label', 'Pitch, several values')

  // A value goes to every note, as one entry; the notes stay selected and the keyboard is back on them, so that undo is one key.
  const before = await undoCount(page)
  await enter(page, 'velocity', '64')
  expect((await notes(page)).map((x) => x.velocity)).toEqual([64, 64, 64])
  expect(await undoCount(page)).toBe(before + 1)
  expect(await lastName(page)).toBe('clip.notes.update')
  await expect(field(page, 'velocity')).toHaveValue('64')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '3')
  await expect(said(page)).toContainText('Velocity 64')
  await expect(page.getByTestId('roll-items').locator(':focus')).toHaveCount(1)

  // A move keeps the differences, and is heard.
  await expect.poll(async () => Number(await page.getByTestId('top-meter').getAttribute('aria-valuenow')), { timeout: 10_000 }).toBe(-60)
  await enter(page, 'pitch', '+1')
  await expect.poll(async () => Number(await page.getByTestId('top-meter').getAttribute('aria-valuenow'))).toBeGreaterThan(-60)
  expect((await notes(page)).map((x) => x.pitch)).toEqual([61, 65, 63])
  await expect(said(page)).toContainText('Pitch: notes changed, 3')
  await enter(page, 'start', '+0.5')
  expect((await notes(page)).map((x) => x.start)).toEqual([480, 480, 2400])
  await enter(page, 'length', '-0.25')
  expect((await notes(page)).map((x) => x.length)).toEqual([720, 720, 240])
  await enter(page, 'start', '1.2')
  expect((await notes(page)).map((x) => x.start)).toEqual([960, 960, 960])
  await expect(field(page, 'start')).toHaveValue('1.2')
  expect(await undoCount(page)).toBe(before + 5)

  // Each undo takes a whole edit back; the first one from the key the focus is on.
  await page.keyboard.press('Control+z')
  expect((await notes(page)).map((x) => x.start)).toEqual([480, 480, 2400])
  for (let i = 0; i < 4; i++) await run(page, { type: 'history.undo' })
  expect((await notes(page)).map((x) => [x.start, x.pitch, x.length, x.velocity])).toEqual(CHORD.map((x) => [x.start, x.pitch, x.length, x.velocity]))

  // The velocity lane and the field show the same value.
  await clickNote(page, 1920, 62)
  const box = (await page.getByTestId('roll-lane').boundingBox())!
  const g = await spot(page)
  await page.mouse.move(g.x(1920) + 1, box.y + 30)
  await page.mouse.down()
  await page.mouse.move(g.x(1920) + 1, box.y + 8, { steps: 5 })
  await page.mouse.up()
  const now = (await selection(page))[0]!.velocity
  expect(now).toBeGreaterThan(80)
  await expect(field(page, 'velocity')).toHaveValue(String(now))
  expect(seen.errors).toEqual([])
})

test('what cannot be done changes nothing and is said; what goes past a limit stops there and is said', async ({ page }) => {
  const { seen } = await open(page, { clip: [n(0, 60), n(0, 64), n(3600, 120, 240)] })
  const before = await undoCount(page)
  const start = await notes(page)
  await selectAll(page)
  for (const [name, text, message] of [
    ['pitch', 'H9', 'Pitch: a note'],
    ['pitch', '+12', 'Nothing changed: a note would leave the keyboard'],
    ['length', '-0.25', 'Nothing changed: a note would have no length left'],
    ['velocity', '1.5', 'Velocity: 1 to 127'],
    ['start', '1.5', 'Start: a bar'],
  ] as const) {
    await enter(page, name, text)
    await expect(page.getByTestId('roll-inspector-said')).toContainText(message)
    // The text stays to be corrected; the next key clears the mark, Escape drops it and goes back to the notes.
    await expect(field(page, name)).toHaveAttribute('aria-invalid', 'true')
    await expect(field(page, name)).toBeFocused()
    await field(page, name).press('Escape')
    await expect(field(page, name)).toHaveValue(name === 'velocity' ? '100' : '—')
    await expect(field(page, name)).not.toBeFocused()
  }
  // A chord to one pitch would make two notes one.
  await clearSelection(page)
  await clickNote(page, 0, 60)
  await enter(page, 'pitch', 'E4')
  await expect(page.getByTestId('roll-inspector-said')).toContainText('two notes would become the same')
  // A click elsewhere drops a text that means nothing.
  await field(page, 'pitch').fill('zzz')
  await field(page, 'velocity').click()
  await expect(field(page, 'pitch')).toHaveValue('C4')
  expect(await notes(page)).toEqual(start)
  expect(await undoCount(page)).toBe(before)
  await expect(roll(page)).toHaveAttribute('data-selected-count', '1')

  // The text a field shows is no entry: nothing is sent.
  await field(page, 'velocity').press('Enter')
  expect(await undoCount(page)).toBe(before)

  // Past the end of the clip, the note stops there; a velocity past 127 is 127.
  await selectAll(page)
  await enter(page, 'velocity', '200')
  await expect(page.getByTestId('roll-inspector-said')).toContainText('Velocity 127, as far as it goes')
  await run(page, { type: 'history.undo' })
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await selectAll(page)
  await enter(page, 'length', '9')
  expect((await notes(page)).map((x) => x.length)).toEqual([BAR, BAR, 240])
  await enter(page, 'start', '1.4')
  expect((await notes(page)).map((x) => x.start)).toEqual([0, 0, 2880])
  expect(seen.errors).toEqual([])
})

test('a text belongs to the notes it was typed for: another selection, an undo, a deletion or another clip meanwhile', async ({ page }) => {
  const { seen, id } = await open(page, { clip: CHORD })
  // Typed for D4, then C4 is clicked: D4 takes the velocity, C4 is the selection.
  await clickNote(page, 1920, 62)
  await field(page, 'velocity').fill('33')
  await clickNote(page, 0, 60)
  await expect.poll(async () => (await notes(page)).find((x) => x.pitch === 62)!.velocity).toBe(33)
  expect((await selection(page)).map((x) => x.pitch)).toEqual([60])
  await expect(field(page, 'velocity')).toHaveValue('100')

  // The selection changes with the field left open (Tab keeps the edit apart): the other field shows the new notes.
  await field(page, 'velocity').fill('44')
  await field(page, 'velocity').press('Shift+Tab')
  await expect(field(page, 'pitch')).toBeFocused()
  expect((await notes(page)).find((x) => x.pitch === 60)!.velocity).toBe(44)
  await expect(field(page, 'velocity')).toHaveValue('44')

  // Undone while the field is open: the note typed for is no longer there, nothing is sent and it is said.
  await field(page, 'pitch').fill('+1')
  await run(page, { type: 'history.undo' })
  const count = await undoCount(page)
  await field(page, 'pitch').press('Enter')
  await expect(page.getByTestId('roll-inspector-said')).toContainText('these notes are no longer there')
  expect(await undoCount(page)).toBe(count)
  expect((await notes(page)).map((x) => x.pitch)).toEqual([60, 64, 62])

  // Deleted while the field is open.
  await clickNote(page, 0, 60)
  await field(page, 'pitch').fill('48')
  await run(page, { type: 'clip.notes.remove', clip: id, notes: [n(0, 60, 960, 100)] })
  await field(page, 'pitch').press('Enter')
  await expect(page.getByTestId('roll-inspector-said')).toContainText('these notes are no longer there')
  expect((await notes(page)).map((x) => x.pitch)).toEqual([64, 62])

  // Dragging right after typing: the note edited is the one that was grabbed, nothing is lost or doubled.
  await clickNote(page, 0, 64)
  await field(page, 'velocity').fill('55')
  const g = await spot(page)
  await page.mouse.move(g.x(0) + 6, g.y(64))
  await page.mouse.down()
  await page.mouse.move(g.x(960) + 6, g.y(64), { steps: 6 })
  await page.mouse.up()
  await expect(roll(page)).toHaveAttribute('data-note-count', '2')
  // The drag goes on with the note as edited: both are applied, each one entry.
  expect((await notes(page)).find((x) => x.pitch === 64)).toMatchObject({ velocity: 55, start: 960 })
  await field(page, 'velocity').fill('56')
  const lane = (await page.getByTestId('roll-lane').boundingBox())!
  await page.mouse.move(g.x(960) + 1, lane.y + 30)
  await page.mouse.down()
  await page.mouse.move(g.x(960) + 1, lane.y + 6, { steps: 6 })
  await page.mouse.up()
  expect((await notes(page)).find((x) => x.pitch === 64)!.velocity).toBeGreaterThan(90)
  // Shift-click takes one note out of the selection: the other stays selected, with the entry.
  await selectAll(page)
  await field(page, 'velocity').fill('70')
  const held = await spot(page)
  await page.keyboard.down('Shift')
  await page.mouse.click(held.x(960) + 6, held.y(64))
  await page.keyboard.up('Shift')
  expect((await notes(page)).map((x) => x.velocity)).toEqual([70, 70])
  expect((await selection(page)).map((x) => x.pitch)).toEqual([62])
  // The window losing the focus applies nothing: the text is still there on the return.
  const entries = await undoCount(page)
  await field(page, 'velocity').fill('1')
  await field(page, 'velocity').evaluate((el) => el.dispatchEvent(new FocusEvent('blur')))
  expect(await undoCount(page)).toBe(entries)
  await expect(field(page, 'velocity')).toHaveValue('1')
  await field(page, 'velocity').press('Escape')
  await clearSelection(page)

  // The track (and its clip) goes while the field is open: nothing breaks.
  await clickNote(page, 960, 64)
  await field(page, 'pitch').fill('+1')
  await run(page, { type: 'clip.delete', clip: id })
  await expect(roll(page)).toHaveCount(0)
  expect(seen.errors).toEqual([])
})

test('positions and lengths count in the signature in force where the clip is placed', async ({ page }) => {
  const { seen } = await open(page)
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 6, denominator: 8 })
  const track = await page.evaluate(
    () => (window as unknown as { __faulkView(): { project: { tracks: Record<string, unknown> } } }).__faulkView().project.tracks,
  )
  const trackId = Object.keys(track)[0]!
  await run(page, { type: 'clip.create', track: trackId, at: { at: 'arrangement', start: 2 * BAR }, length: 2 * 2880, name: 'six' })
  const list = page.getByTestId('roll-clip')
  await expect(list.locator('option')).toHaveCount(2)
  await list.selectOption({ index: (await list.locator('option').allTextContents()).findIndex((x) => x.startsWith('six')) })
  const clip = (await roll(page).getAttribute('data-clip'))!
  await run(page, { type: 'clip.notes.add', clip, notes: [n(2880, 60, 480)] })
  await expect(roll(page)).toHaveAttribute('data-note-count', '1')
  await selectAll(page)
  // 2880 ticks are three quarters of a 4/4 bar, and one 6/8 bar; a beat is an eighth note.
  await expect(field(page, 'start')).toHaveValue('2.1')
  await expect(field(page, 'length')).toHaveValue('1')
  await enter(page, 'start', '1.6')
  expect((await notes(page))[0]!.start).toBe(2400)
  await enter(page, 'start', '+1')
  expect((await notes(page))[0]!.start).toBe(2880)
  await enter(page, 'length', '3')
  expect((await notes(page))[0]!.length).toBe(1440)
  // A seventh beat is no place in 6/8.
  await enter(page, 'start', '1.7')
  await expect(field(page, 'start')).toHaveAttribute('aria-invalid', 'true')
  expect(seen.errors).toEqual([])
})

test('on a drum kit the pitch is the sound, read and typed by its name, and it fits', async ({ page }) => {
  const { seen } = await open(page)
  await page.getByTestId('add-track').click()
  await page.getByTestId('add-track-menu').getByRole('menuitem', { name: 'Drums', exact: true }).click()
  await page.getByTestId('panel-piano-roll').click()
  await page.getByTestId('roll-create-clip').click()
  const clip = (await roll(page).getAttribute('data-clip'))!
  const names = JSON.parse((await roll(page).getAttribute('data-key-names'))!) as Record<string, string>
  expect(Object.values(names)).toContain('Closed Hat')
  await run(page, { type: 'clip.notes.add', clip, notes: [n(0, 36)] })
  await expect(roll(page)).toHaveAttribute('data-note-count', '1')
  for (const [key, name] of Object.entries(names)) {
    await selectAll(page)
    await enter(page, 'pitch', name.toLowerCase())
    expect((await notes(page))[0]!.pitch).toBe(Number(key))
    await expect(field(page, 'pitch')).toHaveValue(name)
    expect(await field(page, 'pitch').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
  expect(seen.errors).toEqual([])
})

for (const [lang, theme, width] of [
  ['en', 'dark', 1280],
  ['fr', 'light', 1280],
  ['fr', 'dark', 800],
  ['en', 'light', 1920],
] as const) {
  test(`a selection moves neither the toolbar nor the top of the notes, every field is in sight (${lang}, ${theme}, ${width} px)`, async ({ page }) => {
    const { seen } = await open(page, { lang, theme, width, clip: [n(0, 61), n(1000, 60, 333)] })
    const toolbar = roll(page).locator('.toolbar')
    const stage = page.getByTestId('roll-stage')
    const before = { toolbar: (await toolbar.boundingBox())!, stage: (await stage.boundingBox())! }
    await selectAll(page)
    await expect(field(page, 'pitch')).toHaveValue('—')
    await clearSelection(page)
    await clickNote(page, 1000, 60)
    await expect(field(page, 'start')).toHaveValue('1.2.1.40')
    const bar = (await toolbar.boundingBox())!
    // The row comes in under the notes (#1086): the toolbar keeps its size and the notes keep their place under it, their bottom edge goes up by the
    // row's height. (A roll narrow enough to wrap the row asks the panel for more room, which moves both up together.)
    expect({ x: bar.x, width: bar.width, height: bar.height }).toEqual({ x: before.toolbar.x, width: before.toolbar.width, height: before.toolbar.height })
    const selected = (await stage.boundingBox())!
    expect({ x: selected.x, dy: selected.y - bar.y, width: selected.width }).toEqual({
      x: before.stage.x,
      dy: before.stage.y - before.toolbar.y,
      width: before.stage.width,
    })
    if (width >= 1280) expect(selected.height).toBeLessThan(before.stage.height)
    const bounds = (await roll(page).boundingBox())!
    for (const name of ['start', 'length', 'pitch', 'velocity'] as const) {
      const box = (await field(page, name).boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(bounds.x)
      expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width)
      // What the field shows fits in it.
      expect(await field(page, name).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
    await expect(page.getByTestId('roll-inspector')).toHaveAttribute('aria-label', lang === 'fr' ? 'Notes sélectionnées' : 'Selected notes')
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/inspector-${lang}-${theme}-${width}.png` })
    await enter(page, 'pitch', '+99')
    await expect(page.getByTestId('roll-inspector-said')).toContainText(lang === 'fr' ? 'Rien n’a changé' : 'Nothing changed')
    const bubble = (await page.getByTestId('roll-inspector-said').boundingBox())!
    expect(bubble.x + bubble.width).toBeLessThanOrEqual(width)
    expect(await stage.boundingBox()).toEqual(selected)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/inspector-${lang}-${theme}-${width}-refused.png` })
    expect(seen.errors).toEqual([])
  })
}

// #1086: the row folds away with no selection, the note written in step entry is the selection, the "?" list explains the inspector.
const stage = (page: Page) => page.getByTestId('roll-stage')
const stageBox = async (page: Page) => (await stage(page).boundingBox())!
const scrollY = async (page: Page) => Number(await stage(page).getAttribute('data-scroll-y'))

async function openRoll(page: Page, lang: 'en' | 'fr' = 'en') {
  const seen = watch(page)
  await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  await page.getByTestId('panel-piano-roll').click()
  await page.getByTestId('roll-create-clip').click()
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')
  return seen
}

for (const lang of ['en', 'fr'] as const) {
  test(`with no selection the inspector row is folded and the notes get its height; a selection brings it back without moving the scroll (${lang}, 1440 x 900)`, async ({
    page,
  }) => {
    const seen = await openRoll(page, lang)
    await skipWithoutDevHooks(page)
    const id = (await roll(page).getAttribute('data-clip'))!
    await run(page, { type: 'clip.notes.add', clip: id, notes: [{ start: 0, pitch: 60, length: 960, velocity: 100, cents: 0, chance: 100, repeat: 1 }] })
    await expect(roll(page)).toHaveAttribute('data-note-count', '1')

    await expect(roll(page)).toHaveAttribute('data-selected-count', '0')
    await expect(page.getByTestId('roll-inspector')).toHaveCount(0)
    const folded = await stageBox(page)
    const scrolled = await scrollY(page)

    await page.getByTestId('roll-items').locator('[tabindex="0"]').focus()
    await page.keyboard.press('Control+a')
    await expect(page.getByTestId('roll-inspector')).toBeVisible()
    const unfolded = await stageBox(page)
    // The row is the inspector's (about 33 px): the notes lose that much, and only that.
    expect(folded.height - unfolded.height).toBeGreaterThanOrEqual(25)
    expect(folded.height - unfolded.height).toBeLessThanOrEqual(40)
    // Their top edge does not move, whatever the toolbar does.
    expect(unfolded.y).toBe(folded.y)
    expect(await scrollY(page)).toBe(scrolled)

    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('roll-inspector')).toHaveCount(0)
    expect(await stageBox(page)).toEqual(folded)
    expect(await scrollY(page)).toBe(scrolled)
    expect(seen.errors).toEqual([])
  })
}

test('in step entry the note just written is the selection, shown in the inspector', async ({ page }) => {
  const seen = await openRoll(page)
  await page.getByTestId('roll-step-entry').click()
  await expect(page.getByTestId('roll-cursor')).toBeFocused()
  await page.keyboard.press('KeyA')
  await expect(roll(page)).toHaveAttribute('data-note-count', '1')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '1')
  await expect(page.getByTestId('roll-inspector-pitch')).toHaveValue('C4')
  await page.keyboard.press('KeyS')
  await expect(roll(page)).toHaveAttribute('data-note-count', '2')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '1')
  await expect(page.getByTestId('roll-inspector-pitch')).toHaveValue('D4')
  expect(seen.errors).toEqual([])
})

for (const [lang, text] of [
  ['en', /Note inspector.*signed offset/s],
  ['fr', /Inspecteur de notes.*décalage signé/s],
] as const) {
  test(`the "?" list explains the note inspector (${lang})`, async ({ page }) => {
    const seen = await openRoll(page, lang)
    await page.getByTestId('shortcuts-open').click()
    await expect(page.getByTestId('shortcuts-dialog')).toContainText(text)
    expect(seen.errors).toEqual([])
  })
}
