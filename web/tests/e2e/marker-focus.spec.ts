import { expect, test, type Page } from '@playwright/test'
import { watch } from './support'

// #1051: every action on a section marker (its menu, the colour, the rename field, the list of markers, the ruler's menu, the keys)
// leaves the keyboard on the marker, or on a neighbour of the ruler when the marker is gone: never on the page. Same family as
// #964 (key and signature changes). Real worklet, engine and core.

test.describe.configure({ timeout: 120_000 })
test.use({ storageState: { cookies: [], origins: [] }, locale: 'en-US' })

const BAR = 3840
type Marker = { tick: number; name: string; color?: string | null }
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): void }).__faulkRun(c), command)
const view = (page: Page) => page.evaluate(() => (window as unknown as { __faulkView(): { project: { markers?: Record<string, Marker> } } }).__faulkView())
const markers = async (page: Page) =>
  Object.values((await view(page)).project.markers ?? {})
    .sort((a, b) => a.tick - b.tick)
    .map((m) => `${m.name}@${m.tick / BAR + 1}${m.color ? `:${m.color}` : ''}`)
const marker = (page: Page, name: string) => page.getByTestId('arr-marker').filter({ hasText: name })

/** What holds the focus: the marker's name, the time grid, or the tag of anything else (`BODY` is the failure). */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement
    if (!el) return 'none'
    const id = el.getAttribute('data-testid')
    if (id === 'arr-marker') return `marker ${el.textContent}`
    if (id === 'timegrid') return 'timegrid'
    return `${el.tagName} ${id ?? ''}`.trim()
  })

async function start(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await expect(page.getByTestId('engine-mode')).toBeVisible()
  const hook = await page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)
  test.skip(hook !== 'function', 'the command hook exists in the dev server only')
  await run(page, { type: 'arrangement.marker.add', tick: 4 * BAR, name: 'Verse' })
  await run(page, { type: 'arrangement.marker.add', tick: 8 * BAR, name: 'Chorus' })
  await run(page, { type: 'arrangement.marker.add', tick: 12 * BAR, name: 'Bridge' })
  await expect(page.getByTestId('arr-marker')).toHaveCount(3)
}

/** A right click on the marker, then the entry of its menu (the one a musician reaches with the mouse). */
async function menu(page: Page, name: string, entry: string) {
  await marker(page, name).click({ button: 'right' })
  await page.getByTestId(entry).click()
}

test.describe('the marker keeps the keyboard', () => {
  test('colour: a hue, then "No colour", then F2 and Alt+Right and Delete without a click', async ({ page }) => {
    const { errors } = watch(page)
    await start(page)
    await menu(page, 'Chorus', 'ctx-marker-color')
    await page.getByTestId('ctx-marker-color-4ac495').click()
    await expect.poll(() => markers(page)).toEqual(['Verse@5', 'Chorus@9:#4ac495', 'Bridge@13'])
    await expect.poll(() => focused(page)).toBe('marker Chorus')
    await menu(page, 'Chorus', 'ctx-marker-color')
    await page.getByTestId('ctx-marker-color-none').click()
    await expect.poll(() => markers(page)).toEqual(['Verse@5', 'Chorus@9', 'Bridge@13'])
    await expect.poll(() => focused(page)).toBe('marker Chorus')

    // The whole sequence of the issue, with no click between the gestures.
    await menu(page, 'Chorus', 'ctx-marker-color')
    await page.getByTestId('ctx-marker-color-f08098').click()
    await page.keyboard.press('F2')
    await page.keyboard.press('Control+a')
    await page.keyboard.type('Peak')
    await page.keyboard.press('Enter')
    await expect.poll(() => markers(page)).toEqual(['Verse@5', 'Peak@9:#f08098', 'Bridge@13'])
    await expect.poll(() => focused(page)).toBe('marker Peak')
    // Enter validates the name, it does not press the marker's button: the playhead stays at bar 1.
    await expect(page.getByTestId('transport-position')).toContainText('1.1.000')
    await page.keyboard.press('Alt+ArrowRight')
    await expect.poll(() => markers(page)).not.toContain('Peak@9:#f08098')
    await expect.poll(() => focused(page)).toBe('marker Peak')
    await page.keyboard.press('Alt+ArrowLeft')
    await expect.poll(() => markers(page)).toEqual(['Verse@5', 'Peak@9:#f08098', 'Bridge@13'])
    await expect.poll(() => focused(page)).toBe('marker Peak')
    await page.keyboard.press('Delete')
    await expect.poll(() => markers(page)).toEqual(['Verse@5', 'Bridge@13'])
    await expect.poll(() => focused(page)).toBe('marker Bridge')
    expect(errors).toEqual([])
  })

  test('colour from the keyboard (Shift+F10)', async ({ page }) => {
    await start(page)
    await marker(page, 'Verse').focus()
    await page.keyboard.press('Shift+F10')
    await page.getByTestId('ctx-marker-color').focus()
    await page.keyboard.press('Enter')
    await page.getByTestId('ctx-marker-color-4ac495').focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => markers(page)).toEqual(['Verse@5:#4ac495', 'Chorus@9', 'Bridge@13'])
    await expect.poll(() => focused(page)).toBe('marker Verse')
  })

  test('rename: Enter and Escape in the field, the menu entry, a double click', async ({ page }) => {
    await start(page)
    const field = page.getByTestId('arr-marker-field')
    await marker(page, 'Verse').focus()
    await page.keyboard.press('F2')
    await page.keyboard.press('Control+a')
    await page.keyboard.type('Intro')
    await page.keyboard.press('Enter')
    await expect.poll(() => markers(page)).toEqual(['Intro@5', 'Chorus@9', 'Bridge@13'])
    await expect.poll(() => focused(page)).toBe('marker Intro')

    await page.keyboard.press('F2')
    await page.keyboard.press('Control+a')
    await page.keyboard.type('Never')
    await page.keyboard.press('Escape')
    await expect(field).toHaveCount(0)
    await expect.poll(() => markers(page)).toEqual(['Intro@5', 'Chorus@9', 'Bridge@13'])
    await expect.poll(() => focused(page)).toBe('marker Intro')

    await menu(page, 'Chorus', 'ctx-marker-rename')
    await page.keyboard.press('Control+a')
    await page.keyboard.type('Hook')
    await page.keyboard.press('Enter')
    await expect.poll(() => markers(page)).toEqual(['Intro@5', 'Hook@9', 'Bridge@13'])
    await expect.poll(() => focused(page)).toBe('marker Hook')

    await marker(page, 'Bridge').dblclick()
    await page.keyboard.press('Control+a')
    await page.keyboard.type('Outro')
    await page.keyboard.press('Enter')
    await expect.poll(() => markers(page)).toEqual(['Intro@5', 'Hook@9', 'Outro@13'])
    await expect.poll(() => focused(page)).toBe('marker Outro')

    // An empty or unchanged name is no command, and the focus still comes back.
    await page.keyboard.press('F2')
    await page.keyboard.press('Enter')
    await expect(field).toHaveCount(0)
    await expect.poll(() => focused(page)).toBe('marker Outro')
  })

  test('the entries of the marker’s menu: go to, earlier, later', async ({ page }) => {
    await start(page)
    await menu(page, 'Chorus', 'ctx-marker-jump')
    await expect.poll(() => focused(page)).toBe('marker Chorus')
    await menu(page, 'Chorus', 'ctx-marker-earlier')
    await expect.poll(() => markers(page)).not.toContain('Chorus@9')
    await expect.poll(() => focused(page)).toBe('marker Chorus')
    await menu(page, 'Chorus', 'ctx-marker-later')
    await expect.poll(() => markers(page)).toEqual(['Verse@5', 'Chorus@9', 'Bridge@13'])
    await expect.poll(() => focused(page)).toBe('marker Chorus')
    // From the keyboard, too: the menu key, then the entry.
    await page.keyboard.press('Shift+F10')
    await page.getByTestId('ctx-marker-later').focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => markers(page)).not.toContain('Chorus@9')
    await expect.poll(() => focused(page)).toBe('marker Chorus')
  })

  test('delete from the menu or Delete: the next marker, else the previous, else the time grid', async ({ page }) => {
    await start(page)
    await menu(page, 'Verse', 'ctx-marker-delete')
    await expect.poll(() => markers(page)).toEqual(['Chorus@9', 'Bridge@13'])
    await expect.poll(() => focused(page)).toBe('marker Chorus')
    await marker(page, 'Bridge').focus()
    await page.keyboard.press('Delete')
    await expect.poll(() => markers(page)).toEqual(['Chorus@9'])
    await expect.poll(() => focused(page)).toBe('marker Chorus')
    await page.keyboard.press('Backspace')
    await expect.poll(() => markers(page)).toEqual([])
    await expect.poll(() => focused(page)).toBe('timegrid')
    // Undo brings the marker back; the keyboard is still on the ruler.
    await page.keyboard.press('Control+z')
    await expect.poll(() => markers(page)).toEqual(['Chorus@9'])
  })

  test('a held Delete removes one marker', async ({ page }) => {
    await start(page)
    await marker(page, 'Verse').focus()
    await page.keyboard.down('Delete')
    await page.keyboard.down('Delete')
    await page.keyboard.down('Delete')
    await page.keyboard.up('Delete')
    await expect.poll(() => markers(page)).toEqual(['Chorus@9', 'Bridge@13'])
  })

  test('the list of markers: from the “…” menu and from the ruler’s menu, the chosen marker has the focus', async ({ page }) => {
    await start(page)
    await page.getByTestId('arr-more').click()
    await page.getByTestId('ctx-more-markers').click()
    await page.getByTestId('ctx-marker-go').nth(1).click()
    await expect.poll(() => focused(page)).toBe('marker Chorus')

    const box = (await page.getByTestId('arr-stage').boundingBox())!
    const ppt = Number(await page.getByTestId('arr-stage').getByTestId('timegrid').getAttribute('data-px-per-tick'))
    await page.mouse.click(box.x + 2 * BAR * ppt, box.y + 14, { button: 'right' })
    await page.getByTestId('ctx-ruler-markers').click()
    await page.getByTestId('ctx-marker-go').nth(2).click()
    await expect.poll(() => focused(page)).toBe('marker Bridge')

    // By the keyboard: the entry is chosen with Enter.
    await page.getByTestId('arr-more').focus()
    await page.keyboard.press('Enter')
    await page.getByTestId('ctx-more-markers').focus()
    await page.keyboard.press('Enter')
    await page.getByTestId('ctx-marker-go').nth(0).focus()
    await page.keyboard.press('Enter')
    await expect.poll(() => focused(page)).toBe('marker Verse')

    // Escape closes the list: the focus goes back to where it was, not to the page.
    await page.getByTestId('arr-more').focus()
    await page.keyboard.press('Enter')
    await page.getByTestId('ctx-more-markers').focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect.poll(() => focused(page)).toBe('BUTTON arr-more')
  })

  test('a click elsewhere ends the rename and keeps the name, and does not take the focus back', async ({ page }) => {
    await start(page)
    await marker(page, 'Verse').focus()
    await page.keyboard.press('F2')
    await page.keyboard.press('Control+a')
    await page.keyboard.type('Intro')
    await page.getByTestId('arr-more').focus()
    await expect.poll(() => markers(page)).toEqual(['Intro@5', 'Chorus@9', 'Bridge@13'])
    await expect.poll(() => focused(page)).toBe('BUTTON arr-more')
  })

  test('the ruler’s menu: “Add a marker here” puts the keyboard on the new marker', async ({ page }) => {
    await start(page)
    const box = (await page.getByTestId('arr-stage').boundingBox())!
    const ppt = Number(await page.getByTestId('arr-stage').getByTestId('timegrid').getAttribute('data-px-per-tick'))
    await page.mouse.click(box.x + 2 * BAR * ppt, box.y + 14, { button: 'right' })
    await page.getByTestId('ctx-ruler-marker').click()
    await expect(page.getByTestId('arr-marker')).toHaveCount(4)
    await expect.poll(() => focused(page)).toMatch(/^marker Section/)
    // The new marker answers to its keys at once.
    await page.keyboard.press('Delete')
    await expect(page.getByTestId('arr-marker')).toHaveCount(3)
  })

  test('a drag keeps the focus too (the mechanism the others share)', async ({ page }) => {
    await start(page)
    const b = (await marker(page, 'Chorus').boundingBox())!
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + b.width / 2 + 120, b.y + b.height / 2, { steps: 6 })
    await page.mouse.up()
    await expect.poll(() => markers(page)).not.toContain('Chorus@9')
    await expect.poll(() => focused(page)).toBe('marker Chorus')
  })
})

// #1060: the ruler (markers, time-signature changes, key changes) is one Tab stop (roving tabindex), not one per item.

const BAR_6_8 = 2880
/** The tabbable items of the ruler: one when the ruler is a single Tab stop. */
const stops = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-ruler]')].filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0).map((el) => el.textContent),
  )
const onRuler = (page: Page) => page.evaluate(() => document.activeElement?.hasAttribute('data-ruler') ?? false)
const activeText = (page: Page) => page.evaluate(() => document.activeElement?.textContent)
const firstTrack = (page: Page) =>
  page.evaluate(() => Object.keys((window as unknown as { __faulkView(): { project: { tracks: Record<string, unknown> } } }).__faulkView().project.tracks)[0]!)
/** Focus on the time grid, as if the keyboard came from the timeline. */
const fromTimeline = (page: Page) => page.getByTestId('arr-stage').getByTestId('timegrid').focus()

test.describe('the ruler is one Tab stop (#1060)', () => {
  test('markers, a signature change and a key change: one Tab reaches the ruler, a second one the clips; arrows, Home and End walk the whole ruler', async ({
    page,
  }) => {
    const { errors } = watch(page)
    await start(page)
    await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 6, denominator: 8 })
    await run(page, { type: 'arrangement.key_change.set', tick: 2 * BAR + 2 * BAR_6_8, root: 2, mode: 'natural_minor' })
    await run(page, { type: 'clip.create', track: await firstTrack(page), at: { at: 'arrangement', start: 0 }, length: BAR })
    await expect(page.getByTestId('arr-item')).toHaveCount(1)
    await expect(page.getByTestId('arr-signature-change')).toHaveCount(1)
    await expect(page.getByTestId('arr-key-change')).toHaveCount(1)
    // The whole ruler holds one tabbable item, the one nearest the playhead (bar 1): the signature change at bar 3.
    expect(await stops(page)).toHaveLength(1)

    await fromTimeline(page)
    await page.keyboard.press('Tab')
    expect(await onRuler(page)).toBe(true)
    await page.keyboard.press('Tab')
    await expect(page.locator('[data-testid=arr-item]:focus')).toHaveCount(1)
    // Shift+Tab from the clip comes back on the ruler, on one item.
    await page.keyboard.press('Shift+Tab')
    expect(await onRuler(page)).toBe(true)

    // Home: the first item of the ruler; the arrows walk markers, signature and key changes in timeline order.
    await page.keyboard.press('Home')
    const walk: (string | null | undefined)[] = [await activeText(page)]
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('ArrowRight')
      walk.push(await activeText(page))
    }
    await page.keyboard.press('End')
    const last = await activeText(page)
    await page.keyboard.press('Home')
    const first = await activeText(page)
    expect(walk).toEqual(['6/8', 'D min', 'Verse', 'Chorus', 'Bridge', 'Bridge'])
    expect(first).toBe('6/8')
    expect(last).toBe('Bridge')
    await page.keyboard.press('ArrowLeft')
    expect(await activeText(page)).toBe(first)
    await page.keyboard.press('End')
    await page.keyboard.press('ArrowRight')
    expect(await activeText(page)).toBe(last)
    // Arrows only move the focus: nothing moved and the playhead stayed.
    await expect.poll(() => markers(page)).toEqual(['Verse@5', 'Chorus@9', 'Bridge@13'])
    await expect(page.getByTestId('transport-position')).toContainText('1.1.000')

    // The stop is the item last focused, and Tab leaves the ruler.
    expect(await stops(page)).toEqual([last])
    await page.keyboard.press('Tab')
    expect(await onRuler(page)).toBe(false)
    await page.keyboard.press('Shift+Tab')
    expect(await activeText(page)).toBe(last)
    expect(errors).toEqual([])
  })

  test('six markers and a click in the timeline: two Tab at most to a clip, then the arrows go from marker to marker', async ({ page }) => {
    await start(page)
    await run(page, { type: 'arrangement.marker.add', tick: BAR, name: 'Intro' })
    await run(page, { type: 'arrangement.marker.add', tick: 2 * BAR, name: 'Build' })
    await run(page, { type: 'arrangement.marker.add', tick: 3 * BAR, name: 'Drop' })
    await expect(page.getByTestId('arr-marker')).toHaveCount(6)
    await run(page, { type: 'clip.create', track: await firstTrack(page), at: { at: 'arrangement', start: 0 }, length: BAR })
    await expect(page.getByTestId('arr-item')).toHaveCount(1)
    expect(await stops(page)).toHaveLength(1)
    // A click on the free ground of the time grid, then Tab.
    const box = (await page.getByTestId('arr-stage').getByTestId('timegrid').boundingBox())!
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height - 20)
    await page.keyboard.press('Tab')
    expect(await onRuler(page)).toBe(true)
    await page.keyboard.press('Tab')
    await expect(page.locator('[data-testid=arr-item]:focus')).toHaveCount(1)
    await page.keyboard.press('Shift+Tab')
    expect(await activeText(page)).toBe('Intro')
    for (const name of ['Build', 'Drop', 'Verse', 'Chorus', 'Bridge']) {
      await page.keyboard.press('ArrowRight')
      await expect.poll(() => activeText(page)).toBe(name)
    }
    await page.keyboard.press('Home')
    await expect.poll(() => activeText(page)).toBe('Intro')
  })

  test('the stop follows: F2, Alt+arrows and Delete are kept, the focus after a delete goes to the neighbour', async ({ page }) => {
    await start(page)
    await run(page, { type: 'arrangement.marker.add', tick: 16 * BAR, name: 'Outro' })
    await expect(page.getByTestId('arr-marker')).toHaveCount(4)
    await fromTimeline(page)
    await page.keyboard.press('Tab')
    await expect.poll(() => focused(page)).toBe('marker Verse')
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => focused(page)).toBe('marker Chorus')
    await page.keyboard.press('Alt+ArrowRight')
    await expect.poll(() => markers(page)).not.toContain('Chorus@9')
    await expect.poll(() => focused(page)).toBe('marker Chorus')
    await page.keyboard.press('Alt+ArrowLeft')
    await expect.poll(() => markers(page)).toEqual(['Verse@5', 'Chorus@9', 'Bridge@13', 'Outro@17'])
    await page.keyboard.press('F2')
    await page.keyboard.press('Control+a')
    await page.keyboard.type('Peak')
    await page.keyboard.press('Enter')
    await expect.poll(() => markers(page)).toEqual(['Verse@5', 'Peak@9', 'Bridge@13', 'Outro@17'])
    await expect.poll(() => focused(page)).toBe('marker Peak')
    expect(await stops(page)).toEqual(['Peak'])
    await page.keyboard.press('Delete')
    await expect.poll(() => markers(page)).toEqual(['Verse@5', 'Bridge@13', 'Outro@17'])
    await expect.poll(() => focused(page)).toBe('marker Bridge')
    expect(await stops(page)).toEqual(['Bridge'])
    await page.keyboard.press('ArrowLeft')
    await expect.poll(() => focused(page)).toBe('marker Verse')
    // A marker removed from outside while the stop is on another one: the ruler keeps exactly one stop.
    const entries = Object.entries((await view(page)).project.markers ?? {})
    await run(page, { type: 'arrangement.marker.delete', marker: entries.find(([, m]) => m.name === 'Bridge')![0] })
    await run(page, { type: 'arrangement.marker.delete', marker: entries.find(([, m]) => m.name === 'Outro')![0] })
    await expect.poll(() => markers(page)).toEqual(['Verse@5'])
    await expect.poll(() => stops(page)).toEqual(['Verse'])
  })

  test('with no item focused yet, the stop is the one nearest the playhead', async ({ page }) => {
    await start(page)
    await run(page, { type: 'transport.seek', tick: 8 * BAR + 100 })
    await expect(page.getByTestId('transport-position')).not.toContainText('1.1.000')
    await expect.poll(() => stops(page)).toEqual(['Chorus'])
    await fromTimeline(page)
    await page.keyboard.press('Tab')
    await expect.poll(() => focused(page)).toBe('marker Chorus')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => focused(page)).toBe('marker Chorus')
    // A seek after the first visit does not take the stop from the item last focused.
    await run(page, { type: 'transport.seek', tick: 12 * BAR })
    await expect.poll(() => stops(page)).toEqual(['Chorus'])
  })

  test('Home and End reach the ends of the whole song, drawn or not: the view follows', async ({ page }) => {
    await start(page)
    await run(page, { type: 'arrangement.marker.add', tick: 99 * BAR, name: 'Far' })
    await fromTimeline(page)
    await page.keyboard.press('Tab')
    await expect.poll(() => focused(page)).toBe('marker Verse')
    await page.keyboard.press('End')
    await expect.poll(() => focused(page)).toBe('marker Far')
    await page.keyboard.press('Home')
    await expect.poll(() => focused(page)).toBe('marker Verse')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await expect.poll(() => focused(page)).toBe('marker Verse')
  })

  // #1067: the view's length covers the last marker, so one beyond the default 200 bars can be reached.
  test('a marker at bar 300 is reached by "Go to a marker…" and by End', async ({ page }) => {
    const { errors } = watch(page)
    await start(page)
    await run(page, { type: 'arrangement.marker.add', tick: 299 * BAR, name: 'Faraway' })
    await expect.poll(() => markers(page)).toContain('Faraway@300')

    await page.getByTestId('arr-more').click()
    await page.getByTestId('ctx-more-markers').click()
    await page.getByTestId('ctx-marker-go').nth(3).click()
    await expect.poll(() => focused(page)).toBe('marker Faraway')
    await expect(marker(page, 'Faraway')).toBeInViewport()

    await page.getByTestId('arr-more').click()
    await page.getByTestId('ctx-more-markers').click()
    await page.getByTestId('ctx-marker-go').nth(0).click()
    await expect.poll(() => focused(page)).toBe('marker Verse')
    await page.keyboard.press('End')
    await expect.poll(() => focused(page)).toBe('marker Faraway')
    await expect(marker(page, 'Faraway')).toBeInViewport()
    expect(errors).toEqual([])
  })

  test('a key change and a signature change beyond bar 200 are reached by End and the arrow', async ({ page }) => {
    const { errors } = watch(page)
    await start(page)
    await run(page, { type: 'arrangement.key_change.set', tick: 299 * BAR, root: 2, mode: 'natural_minor' })
    await run(page, { type: 'arrangement.time_signature_change.set', tick: 304 * BAR, numerator: 6, denominator: 8 })
    await fromTimeline(page)
    await page.keyboard.press('Tab')
    await page.keyboard.press('End')
    await expect.poll(() => onRuler(page)).toBe(true)
    await expect(page.getByTestId('arr-signature-change')).toBeInViewport()
    await page.keyboard.press('ArrowLeft')
    await expect(page.getByTestId('arr-key-change')).toBeInViewport()
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe('arr-key-change')
    expect(errors).toEqual([])
  })
})

// #1229: a ruler mark reached with the arrows (a marker, a key change, a signature change): Enter puts the playhead on it, Space plays
// and pauses (it never presses the mark), the arrows alone move the focus and not the playhead.
test.describe('Space and Enter on a ruler mark (#1229)', () => {
  const feedback = (page: Page) => page.getByTestId('feedback')
  const tickOf = async (page: Page) => Number(await feedback(page).getAttribute('data-tick'))
  const state = (page: Page, s: 'playing' | 'stopped') => expect(feedback(page)).toHaveAttribute('data-transport', s)

  test('arrow, Enter (the playhead goes there), Space (plays), Space (pauses)', async ({ page }) => {
    const { errors } = watch(page)
    await start(page)
    await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 6, denominator: 8 })
    await run(page, { type: 'arrangement.key_change.set', tick: 2 * BAR + 2 * BAR_6_8, root: 2, mode: 'natural_minor' })
    await expect(page.getByTestId('arr-signature-change')).toHaveCount(1)
    await expect(page.getByTestId('arr-key-change')).toHaveCount(1)
    const marks: [string, string, number][] = [
      ['Verse', 'arr-marker', 4 * BAR],
      ['D min', 'arr-key-change', 2 * BAR + 2 * BAR_6_8],
      ['6/8', 'arr-signature-change', 2 * BAR],
    ]
    for (const [text, testid, at] of marks) {
      await test.step(text, async () => {
        await page.getByTestId('transport-rewind').click()
        await expect.poll(() => tickOf(page)).toBe(0)
        await fromTimeline(page)
        await page.keyboard.press('Tab')
        await page.keyboard.press('Home')
        for (let i = 0; i < 6 && (await activeText(page)) !== text; i++) await page.keyboard.press('ArrowRight')
        expect(await activeText(page)).toBe(text)
        // The arrows only moved the focus.
        expect(await tickOf(page)).toBe(0)
        await page.keyboard.press('Enter')
        await expect.poll(() => tickOf(page)).toBe(at)
        await expect(page.getByTestId(testid).filter({ hasText: text })).toBeFocused()
        await page.keyboard.press('Space')
        await state(page, 'playing')
        await expect.poll(() => tickOf(page)).toBeGreaterThan(at)
        await page.keyboard.press('Space')
        await state(page, 'stopped')
        // Arrows then Space, with no Enter: it plays from where the playhead is (the start), not from the mark.
        await page.getByTestId('transport-rewind').click()
        await expect.poll(() => tickOf(page)).toBe(0)
        await fromTimeline(page)
        await page.keyboard.press('Tab')
        await page.keyboard.press('Home')
        for (let i = 0; i < 6 && (await activeText(page)) !== text; i++) await page.keyboard.press('ArrowRight')
        expect(await activeText(page)).toBe(text)
        await page.keyboard.press('Space')
        await state(page, 'playing')
        await page.keyboard.press('Space')
        await state(page, 'stopped')
        expect(await tickOf(page)).toBeLessThan(at)
      })
    }
    expect(errors).toEqual([])
  })
})
