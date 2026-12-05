import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #1105: Home and End on a placement go to the first and the last placement of its track; Alt+Shift+Left and Right from the free
// cursor act on the selection, or say why they cannot. Real worklet, engine and project core.

test.use({ storageState: { cookies: [], origins: [] } })

const RULER = 28
const LANE = 44
const BAR = 3840
type Block = { id: string; row: number; start: number; length: number; clip: string }
const blocks = async (page: Page): Promise<Block[]> => JSON.parse((await page.getByTestId('arrangement').getAttribute('data-blocks')) ?? '[]')

async function start(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button', { name: 'Start audio' }).click()
  await engineUp(page, 'Web')
  await page.getByTestId('add-track').click()
  await page.getByTestId('add-track-menu').getByRole('menuitem', { name: 'Drums', exact: true }).click()
  await expect(page.getByTestId('track-header')).toHaveCount(2)
  await expect.poll(async () => Number(await page.getByTestId('arr-stage').getByTestId('timegrid').getAttribute('data-px-per-tick'))).toBeGreaterThan(0)
  await page.getByTestId('arr-zoom-out').click()
  await page.getByTestId('arr-zoom-out').click()
}

async function clipAt(page: Page, row: number, barIndex: number) {
  const stage = page.getByTestId('arr-stage')
  const box = (await stage.boundingBox())!
  const ppt = Number(await stage.getByTestId('timegrid').getAttribute('data-px-per-tick'))
  const before = (await blocks(page)).length
  await page.mouse.dblclick(box.x + (barIndex * BAR + BAR / 2) * ppt, box.y + RULER + row * LANE + LANE / 2)
  await expect.poll(async () => (await blocks(page)).length).toBe(before + 1)
}

const cell = async (page: Page, row: number, barIndex: number) => {
  const target = (await blocks(page)).find((b) => b.row === row && b.start === barIndex * BAR)!
  return page.locator(`[data-testid=arr-item][data-block="${target.id}"]`)
}

test('Home and End on a placement go to the first and the last placement of its track', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  const said = page.getByTestId('arr-said')
  await clipAt(page, 0, 0)
  await clipAt(page, 0, 3)
  await clipAt(page, 0, 6)
  await clipAt(page, 1, 4)
  await (await cell(page, 0, 3)).focus()

  await page.keyboard.press('End')
  await expect(await cell(page, 0, 6)).toBeFocused()
  await page.keyboard.press('End')
  await expect(said).toHaveText('Already the last placement of the track')
  await page.keyboard.press('Home')
  await expect(await cell(page, 0, 0)).toBeFocused()
  await page.keyboard.press('Home')
  await expect(said).toHaveText('Already the first placement of the track')
  // The other track keeps its own: it is alone on its row.
  await (await cell(page, 1, 4)).focus()
  await page.keyboard.press('End')
  await expect(said).toHaveText('Already the last placement of the track')
  expect(errors).toEqual([])
})

test('Alt+Shift+Right from the free cursor lengthens the selection, and says why when nothing is selected', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  const said = page.getByTestId('arr-said')
  await page.getByTestId('arr-snap').selectOption('bar')
  await clipAt(page, 0, 0)
  await clipAt(page, 1, 0)
  await (await cell(page, 0, 0)).focus()
  // Shift+Down extends the selection to the clip below; Escape frees the cursor and the selection stays.
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Alt+Shift+ArrowRight')
  await expect.poll(async () => (await blocks(page)).map((b) => b.length)).toEqual([BAR * 2, BAR * 2])
  await expect(said).toContainText('2 clips')

  // Left from the cursor shortens them back, the same way.
  await page.keyboard.press('Alt+Shift+ArrowLeft')
  await expect.poll(async () => (await blocks(page)).map((b) => b.length)).toEqual([BAR, BAR])

  // Escape again clears the selection: the gesture says why it does nothing.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Alt+Shift+ArrowRight')
  await expect(said).toHaveText('Nothing to resize: select the clips first')
  expect(errors).toEqual([])
})
