import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #1098: selecting notes by time in the piano roll, by the keyboard. Alt+R selects the notes that start in the bar of the focused
// note and adds the next bar at each press; Alt+C selects the notes that start at the focused note's instant (the chord). Both say
// "n notes selected", are in the "?" list, and an undo gives the notes it brings back as the selection (#253). Real worklet, engine
// and project core; the selection is read back from the roll's data attributes. English and French.

test.use({ storageState: { cookies: [], origins: [] } })
test.describe.configure({ timeout: 120_000 })

const roll = (page: Page) => page.getByTestId('piano-roll')
const said = (page: Page) => page.getByTestId('roll-said')
const selection = async (page: Page): Promise<{ start: number; pitch: number }[]> => JSON.parse((await roll(page).getAttribute('data-selection'))!)
const n = (start: number, pitch: number, length = 480) => ({ start, pitch, length, velocity: 100, cents: 0, chance: 100, repeat: 1 })
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): boolean }).__faulkRun(c), command)

// One bar: four steps, the third one a two-note chord.
const BAR_NOTES = [n(0, 60), n(960, 62), n(1920, 64), n(1920, 67), n(2880, 65)]

async function open(page: Page, lang: 'en' | 'fr') {
  const seen = watch(page)
  await page.addInitScript((l) => {
    localStorage.setItem('faulk.lang', l)
    localStorage.setItem('faulk.theme', 'dark')
  }, lang)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  test.skip((await page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)) !== 'function', 'the dev server only')
  await page.getByTestId('panel-piano-roll').click()
  await page.getByTestId('roll-create-clip').click()
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')
  await expect.poll(async () => Number(await roll(page).getByTestId('timegrid').getAttribute('data-draw-count'))).toBeGreaterThan(0)
  const id = (await roll(page).getAttribute('data-clip'))!
  await run(page, { type: 'clip.notes.add', clip: id, notes: BAR_NOTES })
  await expect(roll(page)).toHaveAttribute('data-note-count', '5')
  // Two bars: the bar and its copy, one bar later (the copies are the selection afterwards).
  await page.getByTestId('roll-items').locator('[tabindex="0"]').focus()
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+d')
  await expect(roll(page)).toHaveAttribute('data-note-count', '10')
  await expect(roll(page)).toHaveAttribute('data-clip-length', '7680')
  return { seen }
}

/** The focus on the cell of the first note (the notes are listed in time), whatever the selection is. */
const focusFirstNote = (page: Page) => page.getByTestId('roll-items').locator('[data-note]').first().focus()

test('Alt+R selects the notes of the bar and adds the next bar at each press; Alt+C selects the chord; the undo gives the notes back as the selection', async ({
  page,
}) => {
  const { seen } = await open(page, 'en')
  await focusFirstNote(page)

  await page.keyboard.press('Alt+r')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '5')
  expect((await selection(page)).every((c) => c.start < 3840)).toBe(true)
  await expect(said(page)).toContainText('5 notes selected')

  // Pressed again, the next bar is added; at the clip's end it stays.
  await page.keyboard.press('Alt+r')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '10')
  await expect(said(page)).toContainText('10 notes selected')
  await page.keyboard.press('Alt+r')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '10')

  // The chord: the focus on one of the two notes that start together, then Alt+C.
  const cells = page.getByTestId('roll-items').locator('[data-note]')
  const count = await cells.count()
  let found = false
  for (let i = 0; i < count && !found; i++) {
    await page.keyboard.press('Escape')
    await cells.nth(i).focus()
    await page.keyboard.press('Alt+c')
    if ((await selection(page)).length === 2) found = true
  }
  expect(found).toBe(true)
  const chord = await selection(page)
  expect(new Set(chord.map((c) => c.start)).size).toBe(1)
  expect(chord.map((c) => c.pitch).sort()).toEqual([64, 67])
  await expect(said(page)).toContainText('2 notes selected')

  // One note alone says so, and a chord of one is that note.
  await cells.first().focus()
  await page.keyboard.press('Alt+c')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '1')
  await expect(said(page)).toContainText('Note selected')

  // The undo of a move gives the notes it brought back as the selection.
  await cells.nth(2).focus()
  await page.keyboard.press('Alt+c')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '2')
  const chordNow = await selection(page)
  await page.keyboard.press('Alt+ArrowUp')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '2')
  const moved = await selection(page)
  expect(moved.map((c) => c.pitch).sort()).toEqual(chordNow.map((c) => c.pitch + 1).sort())
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '0')
  // Undo: the two notes back where they were are the selection; redo: the two moved ones.
  await page.keyboard.press('Control+z')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '2')
  expect((await selection(page)).map((c) => c.pitch).sort()).toEqual(chordNow.map((c) => c.pitch).sort())
  await page.keyboard.press('Control+Shift+z')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '2')
  expect((await selection(page)).map((c) => c.pitch).sort()).toEqual(moved.map((c) => c.pitch).sort())

  // The two are in the "?" list.
  await page.getByTestId('shortcuts-open').click()
  const list = page.getByTestId('shortcuts-dialog')
  await expect(list).toContainText('Select the notes that start in the bar')
  await expect(list).toContainText('Select the notes that start at the same instant')
  expect(seen.errors).toEqual([])
})

test('from the page itself, the anchor is the first selected note', async ({ page }) => {
  const { seen } = await open(page, 'en')
  // After the duplicate the copies, in the second bar, are the selection; nothing is focused.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Alt+c')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '1')
  expect((await selection(page))[0]!.start).toBe(3840)
  await expect(said(page)).toContainText('Note selected')
  await page.keyboard.press('Alt+r')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '5')
  expect((await selection(page)).every((c) => c.start >= 3840)).toBe(true)
  expect(seen.errors).toEqual([])
})

test("from the free cursor, the bar and the instant are the cursor's", async ({ page }) => {
  const { seen } = await open(page, 'en')
  // The copies (second bar) are the selection. Escape on a note frees the cursor there; Home takes it to the clip's start.
  await page.getByTestId('roll-items').locator('[data-note]').nth(5).focus()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('roll-items').locator('[data-cursor]')).toBeFocused()
  await page.keyboard.press('Home')
  await page.keyboard.press('Alt+r')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '5')
  expect((await selection(page)).every((c) => c.start < 3840)).toBe(true)
  await expect(said(page)).toContainText('5 notes selected')
  // The cursor at the start of the chord's step (1920 is a multiple of the drawing step): the two notes that start there.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('roll-items').locator('[data-cursor]')).toBeFocused()
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Alt+c')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '2')
  expect((await selection(page)).map((c) => c.start)).toEqual([1920, 1920])
  expect(seen.errors).toEqual([])
})

test('the same keys, in French', async ({ page }) => {
  const { seen } = await open(page, 'fr')
  await focusFirstNote(page)
  await page.keyboard.press('Alt+r')
  await expect(said(page)).toContainText('notes sélectionnées')
  await page.keyboard.press('Alt+c')
  await expect(said(page)).toContainText(/Note sélectionnée|notes sélectionnées/)
  await page.getByTestId('shortcuts-open').click()
  await expect(page.getByTestId('shortcuts-dialog')).toContainText('Sélectionner les notes qui commencent dans la mesure')
  expect(seen.errors).toEqual([])
})
