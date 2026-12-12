import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #1171: the loop region set from the keyboard (Ctrl+Shift+G), from the command palette and from the arrangement's "…" menu,
// said on the Loop button, undone in one step. Both page languages.

test.describe.configure({ timeout: 120_000 })
test.use({ storageState: { cookies: [], origins: [] } })

const RULER = 28
const LANE = 44
const BAR = 3840
type Block = { id: string; row: number; start: number; length: number; clip: string }
const blocks = async (page: Page): Promise<Block[]> => JSON.parse((await page.getByTestId('arrangement').getAttribute('data-blocks')) ?? '[]')

const TEXTS = {
  en: {
    bare: 'Loop',
    bars: 'Loop, bars 33 to 40',
    bar: 'Loop, bar 12',
    clips: 'Loop, bars 3 to 6',
    last: 'Loop, bar 6',
    history: 'Loop: bars 33 to 40',
    palette: 'Loop bars',
    span: 'Loop, from 20.3 to 22.1',
  },
  fr: {
    bare: 'Boucle',
    bars: 'Boucle, mesures 33 à 40',
    bar: 'Boucle, mesure 12',
    clips: 'Boucle, mesures 3 à 6',
    last: 'Boucle, mesure 6',
    history: 'Boucle : mesures 33 à 40',
    palette: 'Boucler des mesures',
    span: 'Boucle, de 20.3 à 22.1',
  },
} as const

async function start(page: Page, lang: 'en' | 'fr') {
  await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await expect(page.getByTestId('engine-mode')).toBeVisible()
}

for (const lang of ['en', 'fr'] as const) {
  test(`the loop region is typed in bars, said on the Loop button and undone in one step (${lang})`, async ({ page }) => {
    const { errors } = watch(page)
    const x = TEXTS[lang]
    await start(page, lang)
    const loop = page.getByTestId('transport-loop')
    const dialog = page.getByTestId('loop-dialog')
    await expect(loop).toHaveAccessibleName(x.bare)
    await expect(loop).toHaveAttribute('aria-pressed', 'false')

    // The shortcut opens the dialog on the first field; two bars set the region and turn the loop on.
    await page.keyboard.press('Control+Shift+g')
    await expect(dialog).toBeVisible()
    await expect(page.getByTestId('loop-from')).toBeFocused()
    await page.getByTestId('loop-from').fill('33')
    await page.getByTestId('loop-to').fill('40')
    await page.keyboard.press('Enter')
    await expect(dialog).toBeHidden()
    await expect(loop).toHaveAccessibleName(x.bars)
    await expect(loop).toHaveAttribute('title', x.bars)
    await expect(loop).toHaveAttribute('aria-pressed', 'true')

    // Another modal open: the key does nothing behind it.
    await page.keyboard.press('Control+g')
    await expect(page.getByTestId('goto-dialog')).toBeVisible()
    await page.keyboard.press('Control+Shift+g')
    await expect(dialog).toBeHidden()
    await page.keyboard.press('Escape')

    // The history says the range.
    await page.getByTestId('panel-history').click()
    await expect(page.getByTestId('history-entry').first()).toHaveText(new RegExp(`^${x.history}`))

    // An end before the start is said and keeps the dialog open.
    await page.keyboard.press('Control+Shift+g')
    await expect(page.getByTestId('loop-from')).toHaveValue('33')
    await expect(page.getByTestId('loop-to')).toHaveValue('40')
    await page.getByTestId('loop-to').fill('20')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('loop-error')).toBeVisible()
    await page.getByTestId('loop-from').fill('x')
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('loop-error')).toBeVisible()
    await expect(page.getByTestId('loop-from')).toHaveAttribute('aria-invalid', 'true')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(loop).toHaveAccessibleName(x.bars)

    // One undo gives back the region and the switch.
    await page.getByTestId('history-undo').click()
    await expect(loop).toHaveAccessibleName(x.bare)
    await expect(loop).toHaveAttribute('aria-pressed', 'false')
    expect(errors).toEqual([])
  })

  test(`the arrangement's "…" menu opens the dialog and the command palette asks the same two bars (${lang})`, async ({ page }) => {
    const { errors } = watch(page)
    const x = TEXTS[lang]
    await start(page, lang)
    const dialog = page.getByTestId('loop-dialog')

    await page.getByTestId('arr-more').click()
    await expect(page.getByTestId('ctx-more-loop-selection')).toBeDisabled()
    await page.getByTestId('ctx-more-loop-bars').click()
    await expect(dialog).toBeVisible()
    await page.getByTestId('loop-from').fill('12')
    await page.getByTestId('loop-to').fill('12')
    await page.getByTestId('loop-submit').click()
    await expect(page.getByTestId('transport-loop')).toHaveAccessibleName(x.bar)

    // The palette asks the same two bars itself, starting on the region in force, and the keys of the dialog are listed beside it.
    await page.keyboard.press('Control+k')
    await page.keyboard.type(x.palette)
    await expect(page.getByTestId('palette-list').getByRole('option').first()).toContainText(x.palette)
    await expect(page.getByTestId('palette-keys').first()).toHaveText(/Ctrl\+Shift\+G|Ctrl\+Maj\+G/)
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('palette-form')).toBeVisible()
    await expect(page.locator('#palette-field-from')).toHaveValue('12')
    await expect(page.locator('#palette-field-to')).toHaveValue('12')
    await page.locator('#palette-field-from').fill('20.3')
    await page.locator('#palette-field-to').fill('22.1')
    await page.getByTestId('palette-run').click()
    await expect(page.getByTestId('palette-dialog')).toBeHidden()
    await expect(page.getByTestId('transport-loop')).toHaveAccessibleName(x.span)
    expect(errors).toEqual([])
  })
}

for (const lang of ['en', 'fr'] as const) {
  test(`"Loop the selection" loops the bars the selected clips span, from the key and from the menu (${lang})`, async ({ page }) => {
    const { errors } = watch(page)
    const x = TEXTS[lang]
    await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/app')
    await page.getByTestId('engine-state').getByRole('button').click()
    await engineUp(page, 'Web')
    await expect.poll(async () => Number(await page.getByTestId('arr-stage').getByTestId('timegrid').getAttribute('data-px-per-tick'))).toBeGreaterThan(0)
    await page.getByTestId('arr-zoom-out').click()
    const stage = page.getByTestId('arr-stage')
    const box = (await stage.boundingBox())!
    const ppt = Number(await stage.getByTestId('timegrid').getAttribute('data-px-per-tick'))
    // Two one-bar clips, in bars 3 and 6.
    for (const [n, barIndex] of [
      [1, 2],
      [2, 5],
    ] as const) {
      await page.mouse.dblclick(box.x + (barIndex * BAR + BAR / 2) * ppt, box.y + RULER + LANE / 2)
      await expect.poll(async () => (await blocks(page)).length).toBe(n)
    }
    const loop = page.getByTestId('transport-loop')

    // The clip just drawn is the selection: the key loops its bar.
    await page.keyboard.press('Alt+Shift+G')
    await expect(loop).toHaveAccessibleName(x.last)
    await page.getByTestId('panel-history').click()
    await page.getByTestId('history-undo').click()
    await expect(loop).toHaveAccessibleName(x.bare)

    // Both clips selected (Shift+click adds): the key loops bars 3 to 6 and turns the loop on.
    const at = (barIndex: number) => ({ x: box.x + (barIndex * BAR + BAR / 2) * ppt, y: box.y + RULER + LANE / 2 })
    await page.mouse.click(at(2).x, at(2).y)
    await page.keyboard.down('Shift')
    await page.mouse.click(at(5).x, at(5).y)
    await page.keyboard.up('Shift')
    await page.keyboard.press('Alt+Shift+G')
    await expect(loop).toHaveAccessibleName(x.clips)
    await expect(loop).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('history-undo').click()
    await expect(loop).toHaveAccessibleName(x.bare)

    // The menu does the same.
    await page.getByTestId('arr-more').click()
    await page.getByTestId('ctx-more-loop-selection').click()
    await expect(loop).toHaveAccessibleName(x.clips)
    expect(errors).toEqual([])
  })
}
