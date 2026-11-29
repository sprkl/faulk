import { mkdirSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { watch } from './support'

// #194: a section marker may have a colour: chosen in its context menu (mouse or keyboard), shown on the ruler and in the
// list of markers, kept by delete and undo, undone by one step. Real worklet, engine and core; both themes, both languages.

test.describe.configure({ timeout: 120_000 })
test.use({ storageState: { cookies: [], origins: [] } })

const SHOTS = '../.qa/194-marker-colors'
const BAR = 3840
const GREEN = '#4ac495'
const PINK = '#f08098'

interface Shown {
  project: { markers?: Record<string, { tick: number; name: string; color?: string | null }> }
}
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): void }).__faulkRun(c), command)
const view = (page: Page) => page.evaluate(() => (window as unknown as { __faulkView(): Shown }).__faulkView())
const colors = async (page: Page) =>
  Object.values((await view(page)).project.markers ?? {})
    .sort((a, b) => a.tick - b.tick)
    .map((m) => `${m.name}:${m.color ?? '-'}`)
const marker = (page: Page, name: string) => page.getByTestId('arr-marker').filter({ hasText: name })

async function start(page: Page) {
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await expect(page.getByTestId('engine-mode')).toBeVisible()
  const hook = await page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)
  test.skip(hook !== 'function', 'the command hook exists in the dev server only')
}

for (const [locale, theme, words] of [
  ['en-US', 'light', { title: 'Marker colour', none: 'No colour', green: 'Mint', history: 'Change the colour of marker Chorus' }],
  ['fr-FR', 'dark', { title: 'Couleur du marqueur', none: 'Aucune couleur', green: 'Menthe', history: 'Changer la couleur du marqueur Chorus' }],
] as const) {
  test.describe(`${locale}, ${theme}`, () => {
    test.use({ locale })

    test('the colour is chosen from the marker’s menu by the keyboard, shown, kept by delete and undone', async ({ page }) => {
      const { errors } = watch(page)
      await page.setViewportSize({ width: 1440, height: 900 })
      await start(page)
      await run(page, { type: 'view.set_theme', theme })
      await run(page, { type: 'arrangement.marker.add', tick: 4 * BAR, name: 'Verse' })
      await run(page, { type: 'arrangement.marker.add', tick: 8 * BAR, name: 'Chorus' })
      const menu = page.getByTestId('context-menu')
      const verse = marker(page, 'Verse')
      await expect(verse).not.toHaveClass(/colored/)

      // From the keyboard: the marker is focused, the menu key opens its menu, Colour opens the hues, Enter picks one.
      await verse.focus()
      await page.keyboard.press('Shift+F10')
      await expect(menu).toBeVisible()
      await page.getByTestId('ctx-marker-color').focus()
      await page.keyboard.press('Enter')
      await expect(menu).toHaveAttribute('aria-label', words.title)
      await expect(page.getByTestId('ctx-marker-color-none')).toContainText(words.none)
      await expect(page.getByTestId('ctx-marker-color-none')).toContainText('✓')
      await expect(page.getByTestId('ctx-marker-color-4ac495')).toContainText(words.green)
      await page.getByTestId('ctx-marker-color-4ac495').focus()
      await page.keyboard.press('Enter')
      await expect.poll(() => colors(page)).toEqual([`Verse:${GREEN}`, 'Chorus:-'])
      await expect(verse).toHaveClass(/colored/)
      await expect(verse).toHaveCSS('border-left-width', '3px')
      await expect(verse).toHaveCSS('border-left-color', 'rgb(74, 196, 149)')
      await page.waitForTimeout(300)
      mkdirSync(SHOTS, { recursive: true })
      await page.getByTestId('arr-stage').screenshot({ path: `${SHOTS}/ruler-${locale}-${theme}.png` })

      // The same menu with the mouse: the current colour is ticked; pink for the chorus.
      await marker(page, 'Chorus').click({ button: 'right' })
      await page.getByTestId('ctx-marker-color').click()
      await page.getByTestId('ctx-marker-color-f08098').click()
      await expect.poll(() => colors(page)).toEqual([`Verse:${GREEN}`, `Chorus:${PINK}`])

      // The list of the markers shows the colours.
      await page.getByTestId('arr-more').click()
      await page.getByTestId('ctx-more-markers').click()
      const entries = page.getByTestId('ctx-marker-go')
      await expect(entries).toHaveCount(2)
      await expect(entries.nth(0).locator('.swatch')).toHaveCSS('background-color', 'rgb(74, 196, 149)')
      await expect(entries.nth(1).locator('.swatch')).toHaveCSS('background-color', 'rgb(240, 128, 152)')
      await page.waitForTimeout(300)
      await page.screenshot({ path: `${SHOTS}/list-${locale}-${theme}.png` })
      await page.keyboard.press('Escape')

      // Delete then undo: the colour is back. One undo per colour change.
      await marker(page, 'Verse').focus()
      await page.keyboard.press('Delete')
      await expect.poll(() => colors(page)).toEqual([`Chorus:${PINK}`])
      await page.keyboard.press('Control+z')
      await expect.poll(() => colors(page)).toEqual([`Verse:${GREEN}`, `Chorus:${PINK}`])
      await page.keyboard.press('Control+z')
      await expect.poll(() => colors(page)).toEqual([`Verse:${GREEN}`, 'Chorus:-'])
      await page.keyboard.press('Control+z')
      await expect.poll(() => colors(page)).toEqual(['Verse:-', 'Chorus:-'])
      await expect(marker(page, 'Verse')).not.toHaveClass(/colored/)

      // "No colour" removes it, and the history names the change.
      const chorus = Object.entries((await view(page)).project.markers!).find(([, m]) => m.name === 'Chorus')![0]
      await run(page, { type: 'arrangement.marker.set_color', marker: chorus, color: PINK })
      await expect.poll(() => colors(page)).toEqual(['Verse:-', `Chorus:${PINK}`])
      await marker(page, 'Chorus').click({ button: 'right' })
      await page.getByTestId('ctx-marker-color').click()
      await expect(page.getByTestId('ctx-marker-color-f08098')).toContainText('✓')
      await page.getByTestId('ctx-marker-color-none').click()
      await expect.poll(() => colors(page)).toEqual(['Verse:-', 'Chorus:-'])
      await expect(marker(page, 'Chorus')).not.toHaveClass(/colored/)
      await page.getByTestId('panel-history').click()
      await expect(page.getByTestId('history-entry').filter({ hasText: words.history })).not.toHaveCount(0)
      expect(errors).toEqual([])
    })
  })
}

test('an agent’s colours are validated: a bad one is refused and changes nothing', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await run(page, { type: 'arrangement.marker.add', tick: BAR, name: 'Verse', color: GREEN })
  await expect.poll(() => colors(page)).toEqual([`Verse:${GREEN}`])
  const id = Object.keys((await view(page)).project.markers!)[0]
  await run(page, { type: 'arrangement.marker.set_color', marker: id, color: 'red' })
  // Commands run in order: a valid one sent after the refused one is applied, and the refused one changed nothing.
  await run(page, { type: 'arrangement.marker.set_color', marker: id, color: PINK })
  await expect.poll(() => colors(page)).toEqual([`Verse:${PINK}`])
  await page.keyboard.press('Control+z')
  await expect.poll(() => colors(page)).toEqual([`Verse:${GREEN}`])
  expect(errors).toEqual([])
})
