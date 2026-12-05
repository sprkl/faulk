import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #990: time-signature changes placed at a bar. The arrangement's "More" menu adds one at the playhead's bar; the ruler shows
// each as a button (click: the playhead goes there; Alt+arrows move it by a bar; Delete removes it) and numbers the bars by the
// signatures in force; the transport's counter and "Go to" count by them; the transport's fields edit the signature in force at
// the playhead, and an edit that would leave a later change inside a bar is refused with the bar named; the piano roll counts in
// the signature where the open placement starts. Real engine and project core; the console stays clean.

test.use({ storageState: { cookies: [], origins: [] } })
test.describe.configure({ timeout: 120_000 })

const BAR = 3840
const BAR_6_8 = 2880
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): void }).__faulkRun(c), command)
type Point = { tick: number; signature: { numerator: number; denominator: number } }
const meter = (page: Page): Promise<Point[]> =>
  page.evaluate(() => (window as unknown as { __faulkView(): { project: { meter: Point[] } } }).__faulkView().project.meter)
const changes = (page: Page) => page.getByTestId('arr-signature-change')

async function start(page: Page, lang: 'en' | 'fr' = 'en') {
  await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page, 'Web')
  test.skip((await page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)) !== 'function', 'the dev server only')
}

const seek = async (page: Page, tick: number) => {
  await run(page, { type: 'transport.seek', tick })
  await expect(page.getByTestId('arrangement')).toHaveAttribute('data-position', String(tick))
}

async function more(page: Page, id: string) {
  await page.getByTestId('arr-more').click()
  await page.getByTestId(`ctx-${id}`).click()
}

test('a change added at a bar counts the bars after it, moves by a bar, is removed, and undo takes it back', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)

  // At bar 1 nothing is added: the first bar's signature is the starting one.
  await more(page, 'more-signature-change')
  await expect(changes(page)).toHaveCount(0)

  // 6/8 from bar 3: the change in the signature in force there, then the transport's fields edit it.
  await seek(page, 2 * BAR)
  await more(page, 'more-signature-change')
  await expect(changes(page)).toHaveCount(1)
  await expect(changes(page)).toHaveAttribute('data-tick', String(2 * BAR))
  await page.getByTestId('transport-numerator').fill('6')
  await page.getByTestId('transport-numerator').press('Enter')
  await page.getByTestId('transport-denominator').selectOption('8')
  await expect(changes(page)).toHaveText('6/8')
  await expect(page.getByTestId('transport-signature')).toHaveAttribute('aria-label', 'Time signature from bar 3')
  expect((await meter(page))[0]!.signature).toEqual({ numerator: 4, denominator: 4 })

  // The counter and "Go to" count in 6/8 from bar 3: bar 4 starts one 6/8 bar later, beat 4 is the fourth eighth.
  await seek(page, 2 * BAR + BAR_6_8 + 3 * 480)
  await expect(page.getByTestId('transport-position')).toHaveText('4.4.000')
  await page.getByTestId('timegrid').first().focus()
  await page.keyboard.press('Control+g')
  await expect(page.getByTestId('goto-field')).toBeFocused()
  await page.getByTestId('goto-field').fill('5')
  await page.getByTestId('goto-field').press('Enter')
  await expect(page.getByTestId('arrangement')).toHaveAttribute('data-position', String(2 * BAR + 2 * BAR_6_8))

  // Alt+Right moves it one 4/4 bar later, Delete removes it, undo brings it back.
  await changes(page).focus()
  await page.keyboard.press('Alt+ArrowRight')
  await expect(changes(page)).toHaveAttribute('data-tick', String(3 * BAR))
  await changes(page).focus()
  await page.keyboard.press('Delete')
  await expect(changes(page)).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(changes(page)).toHaveCount(1)
  await expect(changes(page)).toHaveAttribute('data-tick', String(3 * BAR))
  expect(errors).toEqual([])
})

test('an edit that would leave a later change inside a bar is refused and names its bar, in French too', async ({ page }) => {
  const { errors } = watch(page)
  await start(page, 'fr')
  // 6/8 at bar 3, 4/4 again at bar 5 (two 6/8 bars later).
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 6, denominator: 8 })
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR + 2 * BAR_6_8, numerator: 4, denominator: 4 })
  await expect(changes(page)).toHaveCount(2)
  // At bar 3, 5/8 would put the change of bar 5 inside a bar.
  await seek(page, 2 * BAR)
  await page.getByTestId('transport-numerator').fill('5')
  await page.getByTestId('transport-numerator').press('Enter')
  await expect(page.getByTestId('refusal-toast')).toContainText('mesure 5')
  expect((await meter(page))[1]!.signature).toEqual({ numerator: 6, denominator: 8 })
  expect(errors).toEqual([])
})

test('the piano roll counts in the signature where the open placement starts', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 6, denominator: 8 })
  await page.getByTestId('track-header').first().click()
  const track = await page.evaluate(
    () => Object.keys((window as unknown as { __faulkView(): { project: { tracks: Record<string, unknown> } } }).__faulkView().project.tracks)[0]!,
  )
  // No length: one bar of the signature in force where it starts, 6/8.
  await run(page, { type: 'clip.create', track, at: { at: 'arrangement', start: 2 * BAR } })
  const item = page.getByTestId('arr-item').first()
  await item.focus()
  await page.keyboard.press('Enter')
  const roll = page.getByTestId('piano-roll')
  await expect(roll).toBeVisible()
  // One 6/8 bar long (2880 ticks): the roll reads it as one bar, in 6/8, not as three quarters of a 4/4 bar.
  await expect(roll).toHaveAttribute('data-clip-length', String(BAR_6_8))
  await expect(page.getByTestId('roll-length')).toHaveValue('1')
  expect(errors).toEqual([])
})

test('Alt+arrows step a bar of the signature in force: a clip and a marker at a 6/8 change (#1000)', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 6, denominator: 8 })
  await page.getByTestId('arr-snap').selectOption('bar')
  await page.getByTestId('track-header').first().click()
  const track = await page.evaluate(
    () => Object.keys((window as unknown as { __faulkView(): { project: { tracks: Record<string, unknown> } } }).__faulkView().project.tracks)[0]!,
  )
  await run(page, { type: 'clip.create', track, at: { at: 'arrangement', start: 2 * BAR } })
  const starts = async (): Promise<number[]> =>
    (JSON.parse((await page.getByTestId('arrangement').getAttribute('data-blocks')) ?? '[]') as { start: number }[]).map((b) => b.start)
  await expect.poll(starts).toEqual([2 * BAR])
  await page.getByTestId('arr-item').first().focus()
  await page.keyboard.press('Alt+ArrowRight')
  // One 6/8 bar later (2880 ticks), not one 4/4 bar (3840).
  await expect.poll(starts).toEqual([2 * BAR + BAR_6_8])
  // Alt+Left from the first 6/8 bar goes back to the change; the steps are symmetrical.
  await page.getByTestId('arr-item').first().focus()
  await page.keyboard.press('Alt+ArrowLeft')
  await expect.poll(starts).toEqual([2 * BAR])

  // Alt+Shift+Right on the clip's end (one 6/8 bar long): the end goes to the next 6/8 bar line, counted from the change.
  const lengths = async (): Promise<number[]> =>
    (JSON.parse((await page.getByTestId('arrangement').getAttribute('data-blocks')) ?? '[]') as { length: number }[]).map((b) => b.length)
  await expect.poll(lengths).toEqual([BAR_6_8])
  await page.getByTestId('arr-item').first().focus()
  await page.keyboard.press('Alt+Shift+ArrowRight')
  await expect.poll(lengths).toEqual([2 * BAR_6_8])
  await page.keyboard.press('Alt+Shift+ArrowLeft')
  await expect.poll(lengths).toEqual([BAR_6_8])

  // A marker on the change: Alt+Right goes one 6/8 bar on (its tick, since the bar's name alone would not tell 3840 from 2880).
  await run(page, { type: 'arrangement.marker.add', tick: 2 * BAR, name: 'Verse' })
  const markerTicks = (): Promise<number[]> =>
    page.evaluate(() =>
      Object.values(
        (window as unknown as { __faulkView(): { project: { markers?: Record<string, { tick: number }> } } }).__faulkView().project.markers ?? {},
      ).map((m) => m.tick),
    )
  const marker = page.getByTestId('arr-marker').filter({ hasText: 'Verse' })
  await marker.focus()
  await page.keyboard.press('Alt+ArrowRight')
  await expect.poll(markerTicks).toEqual([2 * BAR + BAR_6_8])
  expect(errors).toEqual([])
})

test('the free cursor steps, is wide and is said by the signature in force at it, across a 6/8 change (#1003)', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 6, denominator: 8 })
  await page.getByTestId('arr-snap').selectOption('bar')
  // The cursor starts on the selected track (the first), at bar 1.
  const cursor = page.getByTestId('arr-cursor')
  await cursor.focus()
  await expect(cursor).toBeFocused()
  const at = (tick: number) => expect(cursor).toHaveAttribute('data-tick', String(tick))
  await at(0)
  const width = async () => (await cursor.boundingBox())!.width
  const w44 = await width()
  // Right goes by 4/4 bars up to the change, then by 6/8 bars (2880), counted from the change.
  await page.keyboard.press('ArrowRight')
  await at(BAR)
  await page.keyboard.press('ArrowRight')
  await at(2 * BAR)
  await expect(cursor).toHaveAccessibleName(/, bar 3$/)
  // Its cell is one 6/8 bar wide: 2880 of the 3840 ticks of a 4/4 bar.
  expect((await width()) / w44).toBeCloseTo(BAR_6_8 / BAR, 2)
  await page.keyboard.press('ArrowRight')
  await at(2 * BAR + BAR_6_8)
  await expect(cursor).toHaveAccessibleName(/, bar 4$/)
  await page.keyboard.press('ArrowRight')
  await at(2 * BAR + 2 * BAR_6_8)
  // The steps are symmetrical, and a bar (Shift) is a bar of the signature in force.
  await page.keyboard.press('ArrowLeft')
  await at(2 * BAR + BAR_6_8)
  await page.keyboard.press('Shift+ArrowLeft')
  await at(2 * BAR)
  await page.keyboard.press('Shift+ArrowRight')
  await at(2 * BAR + BAR_6_8)
  // On beats, a beat of 6/8 is an eighth (480), said as a beat of bar 4, never as a bar.
  await page.getByTestId('arr-snap').selectOption('beat')
  await cursor.focus()
  await page.keyboard.press('ArrowRight')
  await at(2 * BAR + BAR_6_8 + 480)
  await expect(cursor).toHaveAccessibleName(/, bar 4 beat 2$/)
  // Shift is a bar of the signature in force whatever the snap: from beat 2 of bar 4 it goes to the line of bar 5, and back.
  await page.keyboard.press('Shift+ArrowRight')
  await at(2 * BAR + 2 * BAR_6_8)
  await page.keyboard.press('Shift+ArrowLeft')
  await at(2 * BAR + BAR_6_8)
  // The ruler row: the same bar names and the same cell, a 6/8 bar wide.
  await page.keyboard.press('ArrowUp')
  await expect(cursor).toHaveAttribute('data-row', '-1')
  await expect(cursor).toHaveAccessibleName(/^Ruler, bar 4\./)
  expect((await width()) / w44).toBeCloseTo(BAR_6_8 / BAR, 2)
  await page.keyboard.press('ArrowRight')
  await at(2 * BAR + BAR_6_8 + 480)
  await expect(cursor).toHaveAccessibleName(/^Ruler, bar 4 beat 2\./)
  expect(errors).toEqual([])
})

// ---- time edits (#962) ----

const ticksOf = (page: Page, id: 'arr-signature-change' | 'arr-key-change'): Promise<number[]> =>
  page.getByTestId(id).evaluateAll((all) => all.map((e) => Number(e.getAttribute('data-tick'))))

/** 4/4, 6/8 and D dorian at bar 3, 4/4 again at bar 5. */
async function songWithChanges(page: Page) {
  await run(page, { type: 'arrangement.key_change.set', tick: 2 * BAR, root: 2, mode: 'dorian' })
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 6, denominator: 8 })
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR + 2 * BAR_6_8, numerator: 4, denominator: 4 })
  await expect.poll(() => ticksOf(page, 'arr-signature-change')).toEqual([2 * BAR, 2 * BAR + 2 * BAR_6_8])
  await expect.poll(() => ticksOf(page, 'arr-key-change')).toEqual([2 * BAR])
}

/** "Insert bars" from the "More" menu, at the playhead. */
async function insertBars(page: Page, count: number) {
  await more(page, 'more-insert-bars')
  await page.getByTestId('insert-field').fill(String(count))
  await page.getByTestId('insert-submit').click()
}

/** Shift+drag on the ruler from a tick to another, then "Delete selected bars". */
async function deleteTicks(page: Page, from: number, to: number) {
  const box = (await page.getByTestId('arr-stage').boundingBox())!
  const ppt = Number(await page.getByTestId('arr-stage').getByTestId('timegrid').getAttribute('data-px-per-tick'))
  const y = box.y + 14
  await page.keyboard.down('Shift')
  await page.mouse.move(box.x + from * ppt + 1, y)
  await page.mouse.down()
  await page.mouse.move(box.x + ((from + to) / 2) * ppt, y, { steps: 4 })
  await page.mouse.move(box.x + to * ppt, y, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await more(page, 'more-delete-bars')
}

test('inserted and deleted bars move the key and signature changes with the time, each one undo (#962)', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await page.getByTestId('arr-snap').selectOption('bar')
  await songWithChanges(page)
  const back = async () => {
    await page.keyboard.press('Control+z')
    await expect.poll(() => ticksOf(page, 'arr-signature-change')).toEqual([2 * BAR, 2 * BAR + 2 * BAR_6_8])
    await expect.poll(() => ticksOf(page, 'arr-key-change')).toEqual([2 * BAR])
  }

  // A bar inserted at bar 2: everything after moves one bar of 4/4.
  await seek(page, BAR)
  await insertBars(page, 1)
  await expect.poll(() => ticksOf(page, 'arr-signature-change')).toEqual([3 * BAR, 3 * BAR + 2 * BAR_6_8])
  await expect.poll(() => ticksOf(page, 'arr-key-change')).toEqual([3 * BAR])
  await back()

  // At the change itself: the 4/4 section grows by two of its bars, the change moves after them.
  await seek(page, 2 * BAR)
  await insertBars(page, 2)
  await expect.poll(() => ticksOf(page, 'arr-signature-change')).toEqual([4 * BAR, 4 * BAR + 2 * BAR_6_8])
  await expect.poll(() => ticksOf(page, 'arr-key-change')).toEqual([4 * BAR])
  await back()

  // Inside the 6/8 section, more bars than it has left: bars of 6/8, and only what follows moves.
  await seek(page, 2 * BAR + BAR_6_8)
  await insertBars(page, 3)
  await expect.poll(() => ticksOf(page, 'arr-signature-change')).toEqual([2 * BAR, 2 * BAR + 5 * BAR_6_8])
  await expect.poll(() => ticksOf(page, 'arr-key-change')).toEqual([2 * BAR])
  await back()

  // Bar 1 deleted: what follows moves back. Bars 1 and 2: the changes become the starting key and signature.
  await deleteTicks(page, 0, BAR)
  await expect.poll(() => ticksOf(page, 'arr-signature-change')).toEqual([BAR, BAR + 2 * BAR_6_8])
  await expect.poll(() => ticksOf(page, 'arr-key-change')).toEqual([BAR])
  await back()
  await deleteTicks(page, 0, 2 * BAR)
  await expect.poll(() => ticksOf(page, 'arr-signature-change')).toEqual([2 * BAR_6_8])
  await expect.poll(() => ticksOf(page, 'arr-key-change')).toEqual([])
  expect((await meter(page))[0]!.signature).toEqual({ numerator: 6, denominator: 8 })
  await back()
  expect((await meter(page))[0]!.signature).toEqual({ numerator: 4, denominator: 4 })

  // The first 6/8 bar, with both changes: what follows stays in 6/8 and in D dorian.
  await deleteTicks(page, 2 * BAR, 2 * BAR + BAR_6_8)
  await expect.poll(() => ticksOf(page, 'arr-signature-change')).toEqual([2 * BAR, 2 * BAR + BAR_6_8])
  expect(await ticksOf(page, 'arr-key-change')).toEqual([2 * BAR])
  await back()
  // From bar 2 to the middle of the 6/8 section: both changes move to the start of the cut.
  await deleteTicks(page, BAR, 2 * BAR + BAR_6_8)
  await expect.poll(() => ticksOf(page, 'arr-signature-change')).toEqual([BAR, BAR + BAR_6_8])
  expect(await ticksOf(page, 'arr-key-change')).toEqual([BAR])
  await back()
  // The whole 6/8 section: 4/4 goes on, nothing restates it; the key of what follows stays.
  await deleteTicks(page, 2 * BAR, 2 * BAR + 2 * BAR_6_8)
  await expect.poll(() => ticksOf(page, 'arr-signature-change')).toEqual([])
  expect(await ticksOf(page, 'arr-key-change')).toEqual([2 * BAR])
  await back()
  expect(errors).toEqual([])
})

test('deleting bars that would leave a later signature change inside a bar is refused and names its bar, in French too (#962)', async ({ page }) => {
  const { errors } = watch(page)
  await start(page, 'fr')
  await page.getByTestId('arr-snap').selectOption('beat')
  await songWithChanges(page)
  // From the second beat of bar 2 into the 6/8 section: its change would move inside a bar of 4/4.
  await deleteTicks(page, BAR + 960, 2 * BAR + BAR_6_8)
  await expect(page.getByTestId('refusal-toast')).toContainText('mesure 3')
  expect(await ticksOf(page, 'arr-signature-change')).toEqual([2 * BAR, 2 * BAR + 2 * BAR_6_8])
  expect(await ticksOf(page, 'arr-key-change')).toEqual([2 * BAR])
  expect(errors).toEqual([])
})

test('the ruler: a signature change keeps the focus through Alt+arrows and Delete, which hands it to the other change or the ruler (#964)', async ({
  page,
}) => {
  const { errors } = watch(page)
  await start(page)
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 6, denominator: 8 })
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR + 4 * BAR_6_8, numerator: 4, denominator: 4 })
  await expect(changes(page)).toHaveCount(2)
  const last = changes(page).last()
  await last.click()
  await expect(last).toBeFocused()
  const tickOf = async () => Number(await last.getAttribute('data-tick'))
  const from = await tickOf()
  // Two Alt+Right in a row, no click between: the marker is recreated at each new bar and keeps the focus.
  await page.keyboard.press('Alt+ArrowRight')
  await expect.poll(tickOf).toBeGreaterThan(from)
  await expect(last).toBeFocused()
  const moved = await tickOf()
  await page.keyboard.press('Alt+ArrowRight')
  await expect.poll(tickOf).toBeGreaterThan(moved)
  await expect(last).toBeFocused()
  // Delete hands the focus to the other change, then to the ruler.
  await page.keyboard.press('Delete')
  await expect(changes(page)).toHaveCount(1)
  await expect(changes(page).first()).toBeFocused()
  await page.keyboard.press('Delete')
  await expect(changes(page)).toHaveCount(0)
  await expect(page.getByTestId('timegrid').first()).toBeFocused()
  expect(errors).toEqual([])
})

test('a signature change refused at bar 1 keeps the focus; moved off the window the view follows it; the menu keeps the focus too (#964)', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await run(page, { type: 'arrangement.time_signature_change.set', tick: BAR, numerator: 4, denominator: 4 })
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 3, denominator: 4 })
  await expect(changes(page)).toHaveCount(2)
  const at = (tick: number) => page.locator(`[data-testid=arr-signature-change][data-tick="${tick}"]`)
  const said = page.getByTestId('arr-said')
  // Bar 1 is the starting signature: Alt+Left at bar 2 is refused, said, and the focus stays.
  await at(BAR).click()
  await page.keyboard.press('Alt+ArrowLeft')
  await expect(said).not.toHaveText('')
  await expect(at(BAR)).toBeFocused()
  // Bar 3 holds the other change: Alt+Right is refused too, and the focus stays.
  await page.keyboard.press('Alt+ArrowRight')
  await expect(at(BAR)).toBeFocused()
  await expect(changes(page)).toHaveCount(2)
  // The menu moves the last one a bar later and the focus follows it.
  await at(2 * BAR).click({ button: 'right' })
  await page.getByRole('menuitem', { name: /One bar later|Une mesure plus tard/ }).click()
  await expect(at(3 * BAR)).toBeFocused()
  // Zoomed in, a marker moved past the window scrolls the view and keeps the focus.
  for (let i = 0; i < 2; i++) await page.getByTestId('arr-zoom-in').click()
  await at(3 * BAR).focus()
  const ppt = Number(await page.getByTestId('timegrid').first().getAttribute('data-px-per-tick'))
  const width = (await page.getByTestId('arr-stage').boundingBox())!.width
  const bars = Math.ceil(width / (ppt * BAR)) + 2
  expect(bars).toBeLessThan(40)
  for (let i = 1; i <= bars; i++) {
    await page.keyboard.press('Alt+ArrowRight')
    await expect(at((3 + i) * BAR)).toBeFocused()
  }
  expect(errors).toEqual([])
})

// ---- edit a signature from its mark, "Go to" says the bar's real limit (#1084) ----

test('a signature is edited from its mark: the menu, a double-click and F2 open a field; Enter applies it through the command, undo takes it back', async ({
  page,
}) => {
  const { errors } = watch(page)
  await start(page)
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 6, denominator: 8 })
  await expect(changes(page)).toHaveCount(1)
  const mark = changes(page).first()
  const field = page.getByTestId('arr-signature-field')

  // The menu: "Edit the time signature..." opens a field on the mark, with its text selected.
  await mark.click({ button: 'right' })
  await page.getByTestId('ctx-sig-edit').click()
  await expect(field).toBeFocused()
  await expect(field).toHaveValue('6/8')
  await page.keyboard.type('7/8')
  await page.keyboard.press('Enter')
  await expect(field).toHaveCount(0)
  await expect(mark).toHaveText('7/8')
  await expect(mark).toBeFocused()
  expect((await meter(page))[1]).toEqual({ tick: 2 * BAR, signature: { numerator: 7, denominator: 8 } })
  await run(page, { type: 'history.undo' })
  await expect(mark).toHaveText('6/8')

  // A text that is no signature keeps the field open and says so; Escape drops it.
  await mark.dblclick()
  await expect(field).toBeFocused()
  await page.keyboard.type('4/3')
  await page.keyboard.press('Enter')
  await expect(field).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByTestId('arr-said')).toContainText('Type a time signature')
  await page.keyboard.press('Escape')
  await expect(field).toHaveCount(0)
  await expect(mark).toBeFocused()
  expect((await meter(page))[1]!.signature).toEqual({ numerator: 6, denominator: 8 })

  // F2 on the focused mark.
  await page.keyboard.press('F2')
  await expect(field).toBeFocused()
  await page.keyboard.type('3/4')
  await page.keyboard.press('Enter')
  await expect(mark).toHaveText('3/4')
  expect((await meter(page))[1]).toEqual({ tick: 2 * BAR, signature: { numerator: 3, denominator: 4 } })
  expect(errors).toEqual([])
})

test('a signature edit the core would refuse is refused with the bar named', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 6, denominator: 8 })
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR + 2 * BAR_6_8, numerator: 4, denominator: 4 })
  await expect(changes(page)).toHaveCount(2)
  await changes(page).first().dblclick()
  await page.keyboard.type('7/8')
  await page.keyboard.press('Enter')
  await expect(page.getByText(/bar 5 would no longer start a bar/)).toBeVisible()
  expect((await meter(page))[1]!.signature).toEqual({ numerator: 6, denominator: 8 })
  expect(errors).toEqual([])
})

test('"Go to" gives the real limit of the bar aimed at', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 2, denominator: 4 })
  await expect(changes(page)).toHaveCount(1)
  await page.getByTestId('timegrid').first().focus()
  await page.keyboard.press('Control+g')
  await page.getByTestId('goto-field').fill('3.3')
  await page.getByTestId('goto-field').press('Enter')
  await expect(page.getByTestId('goto-error')).toContainText('Bar 3 has only 2 beats.')
  await page.getByTestId('goto-field').fill('3.2')
  await page.getByTestId('goto-field').press('Enter')
  await expect(page.getByTestId('goto-dialog')).toBeHidden()
  expect(errors).toEqual([])
})

test('"Go to" gives the real limit of the bar aimed at, in French', async ({ page }) => {
  await start(page, 'fr')
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 63 * BAR, numerator: 2, denominator: 4 })
  await page.getByTestId('timegrid').first().focus()
  await page.keyboard.press('Control+g')
  await page.getByTestId('goto-field').fill('64.3')
  await page.getByTestId('goto-field').press('Enter')
  await expect(page.getByTestId('goto-error')).toContainText('La mesure 64 n’a que 2 temps.')
})

test('the signature field: leaving it applies a valid text and drops a wrong one; a change removed under it closes it; a press inside it does not move the playhead', async ({
  page,
}) => {
  const { errors } = watch(page)
  await start(page)
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 6, denominator: 8 })
  await expect(changes(page)).toHaveCount(1)
  const mark = changes(page).first()
  const field = page.getByTestId('arr-signature-field')
  await mark.dblclick()
  await expect(field).toBeFocused()
  // The double-click's own clicks put the playhead on the mark (a seek that lands late on a slow machine): wait for it, then
  // park the playhead at bar 1, far from the field, so that a press that reached the stage would move it.
  await expect(page.getByTestId('arrangement')).toHaveAttribute('data-position', String(2 * BAR))
  await seek(page, 0)
  await field.click()
  await expect(page.getByTestId('arrangement')).toHaveAttribute('data-position', '0')
  await page.keyboard.press('Control+a')
  await page.keyboard.type('4/3')
  await page.getByTestId('transport-numerator').focus()
  await expect(field).toHaveCount(0)
  expect((await meter(page))[1]!.signature).toEqual({ numerator: 6, denominator: 8 })

  await mark.dblclick()
  await page.keyboard.press('Control+a')
  await page.keyboard.type('5/4')
  await page.getByTestId('transport-numerator').focus()
  await expect(mark).toHaveText('5/4')

  // Another writer removes the change while the field is open: the field closes, and an undo does not bring it back by itself.
  await mark.dblclick()
  await expect(field).toBeFocused()
  await run(page, { type: 'arrangement.time_signature_change.remove', tick: 2 * BAR })
  await expect(field).toHaveCount(0)
  await run(page, { type: 'history.undo' })
  await expect(changes(page)).toHaveCount(1)
  await expect(field).toHaveCount(0)
  expect(errors).toEqual([])
})

test('"Go to" says a one-beat bar has 1 beat', async ({ page }) => {
  await start(page)
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 1, denominator: 4 })
  await expect(changes(page)).toHaveCount(1)
  await page.getByTestId('timegrid').first().focus()
  await page.keyboard.press('Control+g')
  await page.getByTestId('goto-field').fill('3.2')
  await page.getByTestId('goto-field').press('Enter')
  await expect(page.getByTestId('goto-error')).toContainText('Bar 3 has only 1 beat.')
})

test('"Go to" says a one-beat bar has one beat, in French', async ({ page }) => {
  await start(page, 'fr')
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 1, denominator: 4 })
  await page.getByTestId('timegrid').first().focus()
  await page.keyboard.press('Control+g')
  await page.getByTestId('goto-field').fill('3.2')
  await page.getByTestId('goto-field').press('Enter')
  await expect(page.getByTestId('goto-error')).toContainText('La mesure 3 n’a qu’un temps.')
})
