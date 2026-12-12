import { expect, test, type Page } from '@playwright/test'
import { watch } from './support'

// #1171: the loop region set from the keyboard (Ctrl+Shift+G), from the command palette and from the arrangement's "…" menu,
// said on the Loop button, undone in one step. Both page languages.

test.describe.configure({ timeout: 120_000 })
test.use({ storageState: { cookies: [], origins: [] } })

const TEXTS = {
  en: { bare: 'Loop', bars: 'Loop, bars 33 to 40', bar: 'Loop, bar 12', history: 'Loop: bars 33 to 40', palette: 'Loop bars…' },
  fr: { bare: 'Boucle', bars: 'Boucle, mesures 33 à 40', bar: 'Boucle, mesure 12', history: 'Boucle : mesures 33 à 40', palette: 'Boucler des mesures…' },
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
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(loop).toHaveAccessibleName(x.bars)

    // One undo gives back the region and the switch.
    await page.getByTestId('history-undo').click()
    await expect(loop).toHaveAccessibleName(x.bare)
    await expect(loop).toHaveAttribute('aria-pressed', 'false')
    expect(errors).toEqual([])
  })

  test(`the arrangement's "…" menu and the command palette open the same dialog (${lang})`, async ({ page }) => {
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

    await page.keyboard.press('Control+k')
    await page.keyboard.type(x.palette)
    await page.keyboard.press('Enter')
    await expect(dialog).toBeVisible()
    await expect(page.getByTestId('loop-from')).toHaveValue('12')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    expect(errors).toEqual([])
  })
}
