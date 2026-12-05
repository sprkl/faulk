import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #1094: Ctrl+C and Ctrl+V on placements of the arrangement. Several tracks keep their gap, a taken place refuses everything and names the clip,
// Ctrl+Shift+V pastes a linked copy, and one Ctrl+Z undoes a paste. Real worklet, engine and project core: every edit is a command, read back
// from the project, and the console stays clean.

test.use({ storageState: { cookies: [], origins: [] } })

const RULER = 28
const LANE = 44
const BAR = 3840
const done = (page: Page) => page.evaluate(() => (window as unknown as { __faulkHistory(): { undo: unknown[] } }).__faulkHistory().undo.length)
const blocks = async (page: Page): Promise<{ id: string; row: number; start: number }[]> =>
  JSON.parse((await page.getByTestId('arrangement').getAttribute('data-blocks')) ?? '[]')
const layout = async (page: Page) =>
  (await blocks(page))
    .map((b) => `${b.row}@${b.start}`)
    .sort()
    .join(' ')

async function start(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button', { name: 'Start audio' }).click()
  await engineUp(page, 'Web')
  for (let i = 0; i < 2; i++) {
    await page.getByTestId('add-track').click()
    await page.getByTestId('add-track-menu').getByRole('menuitem', { name: 'Drums', exact: true }).click()
  }
  await expect(page.getByTestId('track-header')).toHaveCount(3)
  await expect.poll(async () => Number(await page.getByTestId('arr-stage').getByTestId('timegrid').getAttribute('data-draw-count'))).toBeGreaterThan(0)
  await page.getByTestId('arr-zoom-out').click()
  await page.getByTestId('arr-zoom-out').click()
}

/** A clip of one bar by a double click on a track's row, at a bar. */
async function clipAt(page: Page, row: number, barIndex: number) {
  const stage = page.getByTestId('arr-stage')
  const box = (await stage.boundingBox())!
  const ppt = Number(await stage.getByTestId('timegrid').getAttribute('data-px-per-tick'))
  const before = (await blocks(page)).length
  await page.mouse.dblclick(box.x + (barIndex * BAR + BAR / 2) * ppt, box.y + RULER + row * LANE + LANE / 2)
  await expect.poll(async () => (await blocks(page)).length).toBe(before + 1)
}

/** Puts the keyboard focus on the clip of a track at a bar. */
async function focusClip(page: Page, row: number, barIndex: number) {
  const target = (await blocks(page)).find((b) => b.row === row && b.start === barIndex * BAR)!
  await page.locator(`[data-testid=arr-item][data-block="${target.id}"]`).focus()
}

/** Selects the track of a row (a click on its header) and gives the keyboard back to the timeline. */
async function selectTrack(page: Page, row: number) {
  const header = page.getByTestId('track-header').nth(row)
  await header.getByTestId('arr-track').click()
  await expect(header).toHaveAttribute('aria-current', 'true')
  await page.getByTestId('arr-stage').getByTestId('timegrid').focus()
}

test('Ctrl+C then Ctrl+V pastes clips of several tracks at the playhead keeping their gap, refuses a taken place naming the clip, and one Ctrl+Z undoes it', async ({
  page,
}) => {
  const { errors } = watch(page)
  await start(page)
  test.skip((await page.evaluate(() => typeof (window as unknown as { __faulkHistory?: unknown }).__faulkHistory)) !== 'function', 'the dev server only')
  const said = page.getByTestId('arr-said')

  // Track 1 holds a clip at bar 1, track 2 one at bar 2: one track and one bar apart. Both are copied.
  await clipAt(page, 0, 0)
  await clipAt(page, 1, 1)
  await expect.poll(() => layout(page)).toBe('0@0 1@3840')
  await focusClip(page, 0, 0)
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+c')
  await expect(said).toHaveText(/^Copied: 2 clips/)

  // The playhead is at bar 1: pasting on the selected track 2 puts the highest copy there and the other one a track and a bar below.
  await selectTrack(page, 1)
  const before = await done(page)
  await page.keyboard.press('Control+v')
  await expect(said).toHaveText(/^Pasted: 2 clips at bar 1/)
  await expect.poll(() => layout(page)).toBe('0@0 1@0 1@3840 2@3840')
  expect(await done(page)).toBe(before + 1)

  // Pasting again lands on the clips just pasted: refused, the clip in the way is named, nothing changes.
  await page.keyboard.press('Control+v')
  await expect(said).toHaveText(/^Not pasted: the place is taken by “.+” at bar 1, nothing changed/)
  expect(await layout(page)).toBe('0@0 1@0 1@3840 2@3840')
  expect(await done(page)).toBe(before + 1)

  // One undo takes the whole paste back.
  await page.keyboard.press('Control+z')
  await expect.poll(() => layout(page)).toBe('0@0 1@3840')
  expect(await done(page)).toBe(before)

  // A selection of two tracks pasted from the last track would fall off the list of tracks: refused, said.
  await selectTrack(page, 2)
  await page.keyboard.press('Control+v')
  await expect(said).toHaveText(/^No track there/)
  expect(await layout(page)).toBe('0@0 1@3840')

  expect(errors).toEqual([])
})

test('Ctrl+Shift+V pastes a linked copy on the same track, and refuses to take one to another track', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  test.skip((await page.evaluate(() => typeof (window as unknown as { __faulkHistory?: unknown }).__faulkHistory)) !== 'function', 'the dev server only')
  const said = page.getByTestId('arr-said')

  await clipAt(page, 0, 1)
  await focusClip(page, 0, 1)
  await page.keyboard.press('Control+c')
  await expect(said).toHaveText(/^Copied: 1 clip,/)

  // On another track a linked copy is refused: a clip belongs to its track.
  await selectTrack(page, 1)
  const before = await done(page)
  await page.keyboard.press('Control+Shift+v')
  await expect(said).toHaveText(/^Not pasted: a linked copy stays on its clip/)
  expect(await layout(page)).toBe('0@3840')
  expect(await done(page)).toBe(before)

  // On its own track, at the playhead (bar 1): a new placement of the same clip, which both then say they share.
  await selectTrack(page, 0)
  await page.keyboard.press('Control+Shift+v')
  await expect(said).toHaveText(/^Pasted: 1 clip at bar 1/)
  await expect.poll(() => layout(page)).toBe('0@0 0@3840')
  expect(await done(page)).toBe(before + 1)
  await expect(page.locator('[data-testid=arr-item]').first()).toHaveAttribute('aria-label', /linked/)

  // The independent paste on another track makes a clip of its own.
  await selectTrack(page, 2)
  await page.keyboard.press('Control+v')
  await expect(said).toHaveText(/^Pasted: 1 clip at bar 1/)
  await expect.poll(() => layout(page)).toBe('0@0 0@3840 2@0')
  await page.keyboard.press('Control+z')
  await expect.poll(() => layout(page)).toBe('0@0 0@3840')
  await page.keyboard.press('Control+z')
  await expect.poll(() => layout(page)).toBe('0@3840')

  expect(errors).toEqual([])
})

test('Ctrl+V pastes at the free cursor, on its track and its bar, when the cursor has the keyboard', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  test.skip((await page.evaluate(() => typeof (window as unknown as { __faulkHistory?: unknown }).__faulkHistory)) !== 'function', 'the dev server only')
  const said = page.getByTestId('arr-said')

  await clipAt(page, 0, 0)
  await focusClip(page, 0, 0)
  await page.keyboard.press('Control+c')
  // Escape frees the cursor at the clip's start; one track down and one bar to the right.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('arr-cursor')).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('Control+v')
  await expect(said).toHaveText(/^Pasted: 1 clip at bar 2/)
  await expect.poll(() => layout(page)).toBe('0@0 1@3840')

  // The cursor lost the keyboard (a click on a track's header): the paste goes to the playhead on that track, bar 1 where the clip is.
  await selectTrack(page, 0)
  await page.keyboard.press('Control+v')
  await expect(said).toHaveText(/^Not pasted: the place is taken by “.+” at bar 1/)

  // The menu of an empty part pastes there: track 3, bar 3.
  const stage = page.getByTestId('arr-stage')
  const box = (await stage.boundingBox())!
  const ppt = Number(await stage.getByTestId('timegrid').getAttribute('data-px-per-tick'))
  await page.mouse.click(box.x + (2 * BAR + BAR / 2) * ppt, box.y + RULER + 2 * LANE + LANE / 2, { button: 'right' })
  await page.getByTestId('context-menu').getByText('Paste here', { exact: true }).click()
  await expect.poll(() => layout(page)).toBe('0@0 1@3840 2@7680')

  expect(errors).toEqual([])
})
