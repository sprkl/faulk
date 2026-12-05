import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #1101: the save state tells the truth, down to the tab. A click on a track and a zoom are the view and the
// session, never "Unsaved changes"; an edit is, and the tab says so with a dot in front of the project's name; a
// draft that is reopened says "Draft", not "Saved".

test.describe.configure({ timeout: 90_000 })
test.use({ storageState: { cookies: [], origins: [] } })

const state = (page: Page) => page.getByTestId('save-state')

async function start(page: Page) {
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
}

async function addTrack(page: Page, item: string) {
  await page.getByTestId('add-track').click()
  await page.getByRole('menuitem', { name: item, exact: true }).click()
}

/** The text of the state, read again for a while: it must never show `text`, not only not now. */
async function neverShows(page: Page, text: string, ms = 2500) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    expect(await state(page).innerText()).not.toContain(text)
    await page.waitForTimeout(100)
  }
}

test('a click and a zoom are not changes; an edit is, in the bar and in the tab; a reopened draft says Draft', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await start(page)
  // A new project has its draft name from the start, and nothing is unsaved yet: no dot.
  await expect(page).toHaveTitle(/^Sketch .+ — Faulk$/)

  // An edit: the tab carries the dot until the draft is written.
  await addTrack(page, 'Drums')
  await expect(page).toHaveTitle(/^● .+ — Faulk$/)
  await expect(state(page)).toHaveText(/^Draft saved at/, { timeout: 20_000 })
  const name = (await page.title()).replace(/ — Faulk$/, '')
  expect(name).not.toContain('●')

  // After a reload the draft is reopened: it says so.
  await page.reload()
  await expect(page.getByTestId('track-header')).toHaveCount(2)
  await expect(state(page)).toHaveText('Draft')
  await expect(page).toHaveTitle(`${name} — Faulk`)

  // A click on a track and a zoom: neither is "Unsaved changes", neither puts the dot in the tab.
  await start(page)
  // The selection really moves (the click is a command that changes the session), and the session is written.
  const other = page.getByTestId('track-header').nth(0)
  await expect(other).not.toHaveAttribute('aria-current', 'true')
  await other.getByTestId('arr-track').click()
  await expect(other).toHaveAttribute('aria-current', 'true')
  // A solo is session state too: saved with the project, never a change to it.
  await other.getByTestId('arr-solo').click()
  await expect(other.getByTestId('arr-solo')).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('arr-zoom-in').click()
  await page.getByTestId('arr-zoom-out').click()
  await neverShows(page, 'Unsaved')
  expect(await page.title()).not.toContain('●')

  // A change to the project is, and the tab says so until it is written.
  await addTrack(page, 'Oscillator')
  await expect(page).toHaveTitle(`● ${name} — Faulk`)
  await expect(state(page)).toHaveText(/^Draft saved at/, { timeout: 20_000 })
  await expect(page).toHaveTitle(`${name} — Faulk`)
  expect(errors).toEqual([])
})
