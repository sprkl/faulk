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

// #1157: the board holds what was copied. A source lengthened or deleted after Ctrl+C still pastes as it was copied; Ctrl+Shift+V
// pastes linked while the clip exists and says why when it is gone; Ctrl+X cuts in one undo step. Both page languages.
for (const [locale, w] of [
  [
    'en-US',
    {
      copied: /^Copied: 1 clip,/,
      pasted: /^Pasted: 1 clip at bar 1/,
      gone: /^Not pasted: the copied clip “.+” no longer exists.*Ctrl\+V pastes an independent copy/,
      cut: /^Cut: 1 clip, ready to paste/,
      menuCut: 'Cut',
      line: /Cut the selected clips to paste them elsewhere/,
    },
  ],
  [
    'fr-FR',
    {
      copied: /^Copié : 1 clip,/,
      pasted: /^Collé : 1 clip à la mesure 1/,
      gone: /^Non collé : le clip copié « .+ » n’existe plus.*Ctrl\+V colle une copie indépendante/,
      cut: /^Coupé : 1 clip, prêt à coller/,
      menuCut: 'Couper pour coller',
      line: /Couper les clips sélectionnés pour les coller ailleurs/,
    },
  ],
] as const) {
  test(`(${locale}) a copy pastes as it was copied after the source changed or went, Ctrl+Shift+V says why when the clip is gone, Ctrl+X cuts in one undo`, async ({
    browser,
  }, info) => {
    test.setTimeout(120_000)
    const context = await browser.newContext({ locale, baseURL: info.project.use.baseURL, storageState: { cookies: [], origins: [] } })
    const page = await context.newPage()
    const { errors } = watch(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await page
      .getByTestId('engine-state')
      .getByRole('button', { name: /Start audio|Démarrer/ })
      .click()
    await engineUp(page, 'Web')
    test.skip((await page.evaluate(() => typeof (window as unknown as { __faulkHistory?: unknown }).__faulkHistory)) !== 'function', 'the dev server only')
    for (let i = 0; i < 2; i++) {
      await page.getByTestId('add-track').click()
      await page.getByTestId('add-track-menu').getByRole('menuitem', { name: 'Drums', exact: true }).click()
    }
    await expect(page.getByTestId('track-header')).toHaveCount(3)
    await page.getByTestId('arr-zoom-out').click()
    await page.getByTestId('arr-zoom-out').click()
    const said = page.getByTestId('arr-said')
    const run = (command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): boolean }).__faulkRun(c), command)
    const lengths = async () =>
      (await blocks(page))
        .map((b) => `${b.row}@${b.start}+${(b as unknown as { length: number }).length}`)
        .sort()
        .join(' ')

    // A one-bar clip on track 1 is copied, then lengthened to four bars: the paste is the one bar copied.
    await clipAt(page, 0, 0)
    const source = (await blocks(page))[0]! as unknown as { id: string; clip: string }
    await focusClip(page, 0, 0)
    await page.keyboard.press('Control+c')
    await expect(said).toHaveText(w.copied)
    expect(await run({ type: 'arrangement.resize', placement: source.id, edge: 'end', to: 4 * BAR })).toBe(true)
    await expect.poll(lengths).toBe(`0@0+${4 * BAR}`)
    await selectTrack(page, 1)
    await page.keyboard.press('Control+v')
    await expect(said).toHaveText(w.pasted)
    await expect.poll(lengths).toBe(`0@0+${4 * BAR} 1@0+${BAR}`)

    // The source is deleted: Ctrl+V still pastes the copy, and Ctrl+Shift+V a linked one, its clip being still in the track.
    await focusClip(page, 0, 0)
    await page.keyboard.press('Delete')
    await expect.poll(lengths).toBe(`1@0+${BAR}`)
    await selectTrack(page, 2)
    await page.keyboard.press('Control+v')
    await expect(said).toHaveText(w.pasted)
    await selectTrack(page, 0)
    await page.keyboard.press('Control+Shift+v')
    await expect(said).toHaveText(w.pasted)
    await expect.poll(lengths).toBe(`0@0+${BAR} 1@0+${BAR} 2@0+${BAR}`)
    expect((await blocks(page)).find((b) => b.row === 0) as unknown as { clip: string }).toMatchObject({ clip: source.clip })

    // The clip itself is deleted: a linked paste has nothing to follow, said; nothing changes.
    expect(await run({ type: 'clip.delete', clip: source.clip })).toBe(true)
    await expect.poll(lengths).toBe(`1@0+${BAR} 2@0+${BAR}`)
    const before = await done(page)
    await page.keyboard.press('Control+Shift+v')
    await expect(said).toHaveText(w.gone)
    expect(await done(page)).toBe(before)

    // The clip menu offers the cut; Ctrl+X cuts the clip of track 2 (one history entry), Ctrl+V pastes it on track 1, and two
    // undos bring everything back.
    const stage = page.getByTestId('arr-stage')
    const box = (await stage.boundingBox())!
    const ppt = Number(await stage.getByTestId('timegrid').getAttribute('data-px-per-tick'))
    await page.mouse.click(box.x + (BAR / 2) * ppt, box.y + RULER + LANE + LANE / 2, { button: 'right' })
    await expect(page.getByTestId('context-menu').getByText(w.menuCut, { exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await focusClip(page, 1, 0)
    await page.keyboard.press('Control+x')
    await expect(said).toHaveText(w.cut)
    await expect.poll(lengths).toBe(`2@0+${BAR}`)
    expect(await done(page)).toBe(before + 1)
    // The free cursor took the focus where the clip was: Ctrl+V right away puts it back there, Ctrl+Z takes that back.
    await expect(page.getByTestId('arr-cursor')).toBeFocused()
    await page.keyboard.press('Control+v')
    await expect(said).toHaveText(w.pasted)
    await expect.poll(lengths).toBe(`1@0+${BAR} 2@0+${BAR}`)
    await page.keyboard.press('Control+z')
    await expect.poll(lengths).toBe(`2@0+${BAR}`)
    await selectTrack(page, 0)
    await page.keyboard.press('Control+v')
    await expect(said).toHaveText(w.pasted)
    await expect.poll(lengths).toBe(`0@0+${BAR} 2@0+${BAR}`)
    await page.keyboard.press('Control+z')
    await expect.poll(lengths).toBe(`2@0+${BAR}`)
    await page.keyboard.press('Control+z')
    await expect.poll(lengths).toBe(`1@0+${BAR} 2@0+${BAR}`)

    // The shortcut list has the line of Ctrl+X.
    await page.getByTestId('shortcuts-open').click()
    await expect(page.getByTestId('shortcuts-dialog')).toContainText(w.line)

    expect(errors).toEqual([])
    await context.close()
  })
}
