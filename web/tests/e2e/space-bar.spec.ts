import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #332: Space plays and pauses from everywhere. A control the mouse clicked keeps the focus but not Space;
// a control the keyboard focused, and every text field, keep it. Real worklet and engine.

const feedback = (page: Page) => page.getByTestId('feedback')
const tick = async (page: Page) => Number(await feedback(page).getAttribute('data-tick'))
const transport = (page: Page, state: 'playing' | 'stopped') => expect(feedback(page)).toHaveAttribute('data-transport', state)

async function start(page: Page) {
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
}

/** Space plays, Space pauses where it is, Space resumes from there. */
async function playPauseResume(page: Page) {
  await page.keyboard.press('Space')
  await transport(page, 'playing')
  await expect.poll(() => tick(page)).toBeGreaterThan(2500)
  await page.keyboard.press('Space')
  await transport(page, 'stopped')
  // The pause is a stop and a seek to the playhead: give the seek time to show before reading the position.
  await page.waitForTimeout(300)
  const paused = await tick(page)
  expect(paused).toBeGreaterThan(2500)
  await page.waitForTimeout(300)
  expect(await tick(page)).toBe(paused)
  await page.keyboard.press('Space')
  await transport(page, 'playing')
  await page.waitForTimeout(400)
  expect(await tick(page)).toBeGreaterThanOrEqual(paused)
  await page.keyboard.press('Space')
  await transport(page, 'stopped')
}

// One boot for the three tabs (#848): back to the start between them, so each view's run starts from 0 as on a fresh page.
test('after a mouse click on the arrangement, grid or mixer tab, Space plays and pauses', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  for (const view of ['arrangement', 'grid', 'mixer']) {
    await test.step(view, async () => {
      await page.getByTestId('transport-rewind').click()
      await expect.poll(() => tick(page)).toBe(0)
      await page.getByTestId(`nav-${view}`).click()
      await expect(page.getByTestId('view')).toHaveAttribute('data-view', view)
      await playPauseResume(page)
    })
  }
  expect(errors).toEqual([])
})

test('after a mouse click on an arrangement track header, Space plays and pauses', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await page.getByTestId('nav-arrangement').click()
  await page.getByTestId('arr-track').first().click()
  await expect(page.getByTestId('arr-track').first()).toBeFocused()
  await playPauseResume(page)
  expect(errors).toEqual([])
})

// #809: the first track is selected from the start, so the test above never clicks a row that is not selected yet.
// Selecting a row, or pressing its M / S button, must not take Space from the transport either, right after the click.
test('after a mouse click on an unselected track header, or its M / S button, Space plays and pauses', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  for (let i = 0; i < 2; i++) {
    await page.getByTestId('add-track').click()
    await page.getByTestId('add-track-menu').getByRole('menuitem', { name: 'Drums', exact: true }).click()
  }
  await page.getByTestId('nav-arrangement').click()
  await expect(page.getByTestId('arr-track')).toHaveCount(3)
  const clicks: Record<string, () => Promise<void>> = {
    'second header': () => page.getByTestId('arr-track').nth(1).click(),
    'third header': () => page.getByTestId('arr-track').nth(2).click(),
    'first header again': () => page.getByTestId('arr-track').first().click(),
    'mute of the second row': () => page.getByTestId('arr-mute').nth(1).click(),
    'solo of the third row': () => page.getByTestId('arr-solo').nth(2).click(),
  }
  for (const [name, click] of Object.entries(clicks)) {
    await test.step(name, async () => {
      await page.getByTestId('transport-rewind').click()
      await expect.poll(() => tick(page)).toBe(0)
      await click()
      // No wait between the click and the key: a press right after the click is the user's case.
      await page.keyboard.press('Space')
      await transport(page, 'playing')
      await expect.poll(() => tick(page)).toBeGreaterThan(0)
      await page.keyboard.press('Space')
      await transport(page, 'stopped')
    })
  }
  expect(errors).toEqual([])
})

// #1223: a track row only selects with Enter, so it never keeps Space. After a dialog gave the focus back to the row
// (Ctrl+G, F2 then Enter, Ctrl+K then Escape: a script focus, which counts as the keyboard's), Space still plays and pauses.
test('after Ctrl+G, F2 then Enter, or Ctrl+K then Escape, Space on the track row plays and pauses', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await page.getByTestId('nav-arrangement').click()
  const row = page.getByTestId('arr-track').first()
  const cases: Record<string, () => Promise<void>> = {
    'Ctrl+G': async () => {
      await page.keyboard.press('Control+g')
      await expect(page.getByTestId('goto-field')).toBeFocused()
      await page.getByTestId('goto-field').fill('3')
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('goto-dialog')).not.toBeVisible()
    },
    'F2 then Enter': async () => {
      await page.keyboard.press('F2')
      await expect(page.getByRole('textbox', { name: 'Track name' })).toBeFocused()
      await page.keyboard.press('Enter')
    },
    'Ctrl+K then Escape': async () => {
      await page.keyboard.press('Control+k')
      await expect(page.getByRole('dialog')).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).not.toBeVisible()
    },
  }
  for (const [name, act] of Object.entries(cases)) {
    await test.step(name, async () => {
      await page.getByTestId('transport-rewind').click()
      await expect.poll(() => tick(page)).toBe(0)
      await row.focus()
      await act()
      await expect(row).toBeFocused()
      // Ctrl+G to bar 3 moved the playhead; the other two leave it at 0.
      if (name === 'Ctrl+G') await expect.poll(() => tick(page)).toBeGreaterThan(0)
      const from = await tick(page)
      await page.keyboard.press('Space')
      await transport(page, 'playing')
      await expect.poll(() => tick(page)).toBeGreaterThan(from)
      await page.keyboard.press('Space')
      await transport(page, 'stopped')
    })
  }
  // A row the keyboard focused but did not select: Space plays and leaves the selection where it is.
  await page.getByTestId('add-track').click()
  await page.getByTestId('add-track-menu').getByRole('menuitem', { name: 'Drums', exact: true }).click()
  await page.getByTestId('arr-track').first().click()
  const other = page.getByTestId('arr-track').nth(1)
  await expect(other).toHaveAttribute('aria-pressed', 'false')
  await page.getByTestId('transport-rewind').click()
  await other.focus()
  await page.keyboard.press('Space')
  await transport(page, 'playing')
  await page.keyboard.press('Space')
  await transport(page, 'stopped')
  await expect(other).toHaveAttribute('aria-pressed', 'false')
  // A mixer strip's name is a row head too.
  await page.getByTestId('nav-mixer').click()
  await page.getByTestId('mixer-name').first().focus()
  await page.keyboard.press('Space')
  await transport(page, 'playing')
  await page.keyboard.press('Space')
  await transport(page, 'stopped')
  expect(errors).toEqual([])
})

test('a control the keyboard focused keeps Space, and so does a text field', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await page.getByTestId('nav-arrangement').click()
  // Tab moves the focus to the next tab: Space presses it (the view changes) and does not play.
  await page.keyboard.press('Tab')
  await expect(page.getByTestId('nav-grid')).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.getByTestId('view')).toHaveAttribute('data-view', 'grid')
  await page.waitForTimeout(400)
  await transport(page, 'stopped')
  // The tempo field takes the space bar even after a mouse click.
  await page.getByTestId('transport-tempo').click()
  await page.keyboard.press('Space')
  await page.waitForTimeout(400)
  await transport(page, 'stopped')
  expect(errors).toEqual([])
})
