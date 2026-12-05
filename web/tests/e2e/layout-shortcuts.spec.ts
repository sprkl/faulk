import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #1090: the Alt shortcuts named by a letter follow the character of the user's layout. The browser's layout map is replaced
// by an AZERTY one before the page loads (`navigator.keyboard.getLayoutMap()`): "M" is then on the key whose position is
// `Semicolon`, and the key at the position `KeyM` types ",". Alt+M must act on the first and not on the second; without a
// map the position `KeyM` keeps working. Real browser, real engine.

const AZERTY: [string, string][] = [
  ['KeyQ', 'a'],
  ['KeyA', 'q'],
  ['KeyW', 'z'],
  ['KeyZ', 'w'],
  ['KeyM', ','],
  ['Semicolon', 'm'],
  ['Comma', ';'],
  ['Period', ':'],
]

async function start(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  await expect(page.getByTestId('track-inspector')).toBeVisible()
}

test('with an AZERTY layout map, Alt+M is the key that types M', async ({ page }) => {
  const { errors } = watch(page)
  await page.addInitScript((entries) => {
    const map = new Map(entries)
    Object.defineProperty(navigator, 'keyboard', {
      value: { getLayoutMap: () => Promise.resolve(map), addEventListener() {}, removeEventListener() {} },
      configurable: true,
    })
  }, AZERTY)
  await start(page)
  const maximize = page.getByTestId('bottom-panel-maximize')
  await expect(maximize).toHaveAttribute('title', /Alt\+M/)
  await expect(maximize).toHaveAttribute('aria-pressed', 'false')
  // The list says the letter of the key that acts, not the character the position has on AZERTY.
  await page.keyboard.press('Shift+Slash')
  const list = page.getByTestId('shortcuts-dialog')
  await expect(list).toContainText('Alt+Shift+M')
  await expect(list).not.toContainText('Alt+Shift+,')
  await page.keyboard.press('Escape')
  await expect(list).toBeHidden()
  // The position QWERTY calls M is the key marked "," here: nothing happens.
  await page.keyboard.press('Alt+KeyM')
  await expect(maximize).toHaveAttribute('aria-pressed', 'false')
  // The key marked M is at the position `Semicolon`.
  await page.keyboard.press('Alt+Semicolon')
  await expect(maximize).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Alt+Semicolon')
  await expect(maximize).toHaveAttribute('aria-pressed', 'false')
  expect(errors.filter((e) => !/helper|WebSocket|ERR_CONNECTION/i.test(e))).toEqual([])
})

test('without a layout map, Alt+M keeps its position', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'keyboard', { value: undefined, configurable: true }))
  await start(page)
  const maximize = page.getByTestId('bottom-panel-maximize')
  await page.keyboard.press('Alt+Semicolon')
  await expect(maximize).toHaveAttribute('aria-pressed', 'false')
  await page.keyboard.press('Alt+KeyM')
  await expect(maximize).toHaveAttribute('aria-pressed', 'true')
})
