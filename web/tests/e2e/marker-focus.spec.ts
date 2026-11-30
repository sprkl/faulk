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
