import { expect, test, type Page } from '@playwright/test'
import { engineUp, skipWithoutDevHooks, watch } from './support'

// #1095: with automation lanes open the tracks stay in reach. "Fold all automation lanes" and "Open them again" (the More menu, the
// palette, Alt+Shift+A), the track that takes the selection scrolls into the window, a click on a row in sight lands on its track.

const COUNT = 6

interface Cursor {
  run(command: object): Promise<void>
}
const core = (page: Page): Cursor => ({
  run: (command) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): void }).__faulkRun(c), command),
})
const rows = (page: Page) => page.getByTestId('track-header')
const ids = (page: Page) => rows(page).evaluateAll((list) => list.map((r) => r.getAttribute('data-track')!))

/** Whether the header of a track lies wholly inside the headers column, under the ruler. */
async function inSight(page: Page, track: string) {
  return page.evaluate((id) => {
    const column = document.querySelector<HTMLElement>('[data-testid=arr-heads]')!.getBoundingClientRect()
    const box = document.querySelector<HTMLElement>(`[data-testid=track-header][data-track="${id}"]`)!.getBoundingClientRect()
    return box.top >= column.top + 0.5 && box.bottom <= column.bottom + 0.5
  }, track)
}

/** The app on the arrangement with COUNT tracks, each with two lanes, every lane open (from the last track up, so the rows above do not move). */
async function start(page: Page) {
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button', { name: 'Start audio' }).click()
  await engineUp(page, 'Web')
  await skipWithoutDevHooks(page)
  await page.getByTestId('nav-arrangement').click()
  await expect(rows(page)).toHaveCount(1)
  await page.evaluate((n) => {
    const run = (window as unknown as { __faulkRun(c: object): void }).__faulkRun
    for (let i = 1; i < n; i++) run({ type: 'track.create', kind: 'midi', instrument: i % 2 ? 'faulk.drums' : 'faulk.osc_synth' })
  }, COUNT)
  await expect(rows(page)).toHaveCount(COUNT)
  const tracks = await ids(page)
  for (const track of tracks) {
    await core(page).run({ type: 'automation.lane.create', track, target: { mixer: { param: 'gain' } } })
    await core(page).run({ type: 'automation.lane.create', track, target: { mixer: { param: 'pan' } } })
  }
  for (const i of [5, 4, 3, 2, 1, 0]) await rows(page).nth(i).getByTestId('arr-automation-toggle').click()
  await expect(page.getByTestId('arr-lane')).toHaveCount(COUNT * 2)
  return tracks
}

test('the tracks stay in reach with lanes open: a selection scrolls its row in, a click on a row in sight lands', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 700 })
  const tracks = await start(page)
  const first = tracks[0]!
  const last = tracks.at(-1)!

  // The selection of a track by command (the mixer, an agent, the keys) brings its row into the window, at either end.
  await core(page).run({ type: 'view.select_track', track: last })
  await expect.poll(() => inSight(page, last)).toBe(true)
  await core(page).run({ type: 'view.select_track', track: first })
  await expect.poll(() => inSight(page, first)).toBe(true)

  // A click on a row in sight lands on its track, wherever the view stands.
  for (const track of [tracks[3]!, last, first, tracks[2]!]) {
    await core(page).run({ type: 'view.select_track', track: tracks[1]! })
    await expect.poll(() => inSight(page, tracks[1]!)).toBe(true)
    const header = page.locator(`[data-testid=track-header][data-track="${track}"]`)
    await header.getByTestId('track-name').click()
    await expect(header).toHaveAttribute('aria-current', 'true')
    await expect.poll(() => inSight(page, track)).toBe(true)
  }

  // The keys: the arrows walk the placements from the last track to the first, and the window follows the selection at each step.
  for (const track of tracks) await core(page).run({ type: 'clip.create', track, at: { at: 'arrangement', start: 0 }, length: 3840 })
  await expect(page.getByTestId('arrangement')).toHaveAttribute('data-block-count', String(COUNT))
  await core(page).run({ type: 'view.select_track', track: last })
  await expect.poll(() => inSight(page, last)).toBe(true)
  await page.locator(`[data-block]`).last().focus()
  for (let i = COUNT - 2; i >= 0; i--) {
    await page.keyboard.press('ArrowUp')
    await expect(page.locator(`[data-testid=track-header][data-track="${tracks[i]!}"]`)).toHaveAttribute('aria-current', 'true')
    await expect.poll(() => inSight(page, tracks[i]!)).toBe(true)
  }

  // A press on a clip whose row is half out of the window selects its track and leaves the view where it is (the gesture reads the rows at that scroll).
  await core(page).run({ type: 'view.select_track', track: first })
  await expect.poll(() => inSight(page, first)).toBe(true)
  const half = tracks[2]!
  const rowTop = await page.locator(`[data-testid=track-header][data-track="${half}"]`).evaluate((e) => (e as HTMLElement).offsetTop)
  const bar = page.getByTestId('arr-vscrollbar')
  await bar.evaluate((e, y) => (e.scrollTop = y), rowTop + 30)
  await expect(page.getByTestId('arr-stage')).toHaveAttribute('data-scroll-y', String(rowTop + 30))
  const header = (await page.locator(`[data-testid=track-header][data-track="${half}"]`).boundingBox())!
  const cell = (await page.locator(`[data-block]`).nth(2).boundingBox())!
  await page.mouse.click(cell.x + 20, header.y + header.height - 6)
  await expect(page.locator(`[data-testid=track-header][data-track="${half}"]`)).toHaveAttribute('aria-current', 'true')
  await expect(page.getByTestId('arr-stage')).toHaveAttribute('data-scroll-y', String(rowTop + 30))

  // Leaving the arrangement and coming back leaves the scroll where it was left (the selection is the same).
  await core(page).run({ type: 'view.select_track', track: first })
  await expect.poll(() => inSight(page, first)).toBe(true)
  const stage = page.getByTestId('arr-stage')
  await page.getByTestId('arr-vscrollbar').evaluate((e) => (e.scrollTop = 300))
  await expect(stage).toHaveAttribute('data-scroll-y', '300')
  await page.getByTestId('nav-mixer').click()
  await page.getByTestId('nav-arrangement').click()
  await expect(page.getByTestId('arr-stage')).toHaveAttribute('data-scroll-y', '300')
  expect(errors).toEqual([])
})

test('Fold all automation lanes and Open them again, from the More menu, the key and the palette', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 700 })
  const tracks = await start(page)
  const lanes = page.getByTestId('arr-lane')

  // The menu: folding is on offer, opening again is not.
  await page.getByTestId('arr-more').click()
  await expect(page.getByTestId('ctx-more-open-lanes')).toBeDisabled()
  await page.getByTestId('ctx-more-fold-lanes').click()
  await expect(lanes).toHaveCount(0)
  await expect(page.getByTestId('arr-said')).toContainText('Automation lanes folded: 12')
  // Every track is in reach again, the first and the last in the window together.
  for (const track of tracks) expect(await inSight(page, track)).toBe(true)
  for (const toggle of await page.getByTestId('arr-automation-toggle').all()) await expect(toggle).toHaveAttribute('aria-expanded', 'false')

  await page.getByTestId('arr-more').click()
  await expect(page.getByTestId('ctx-more-fold-lanes')).toBeDisabled()
  await page.getByTestId('ctx-more-open-lanes').click()
  await expect(lanes).toHaveCount(COUNT * 2)
  await expect(page.getByTestId('arr-said')).toContainText('Automation lanes opened again: 12')

  // The key folds, then opens again; a held key does it once.
  await page.getByTestId('arr-heads').getByTestId('track-name').first().click()
  await page.keyboard.press('Alt+Shift+KeyA')
  await expect(lanes).toHaveCount(0)
  await page.keyboard.press('Alt+Shift+KeyA')
  await expect(lanes).toHaveCount(COUNT * 2)
  await page.keyboard.down('Alt')
  await page.keyboard.down('Shift')
  await page.keyboard.down('KeyA')
  await page.keyboard.down('KeyA')
  await page.keyboard.down('KeyA')
  await page.keyboard.up('KeyA')
  await page.keyboard.up('Shift')
  await page.keyboard.up('Alt')
  await expect(lanes).toHaveCount(0)

  // The lanes remembered are those of the last fold: one opened by hand, then folded, is the one that comes back.
  await page.getByTestId('track-header').nth(2).getByTestId('arr-automation-toggle').click()
  await expect(lanes).toHaveCount(2)
  await page.getByTestId('arr-more').click()
  await expect(page.getByTestId('ctx-more-open-lanes')).toBeDisabled()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Alt+Shift+KeyA')
  await expect(lanes).toHaveCount(0)
  await page.keyboard.press('Alt+Shift+KeyA')
  await expect(lanes).toHaveCount(2)

  // The palette.
  await page.keyboard.press('Alt+Shift+KeyA')
  await expect(lanes).toHaveCount(0)
  await page.keyboard.press('Control+k')
  await page.getByTestId('palette-search').fill('automation lanes')
  await expect(page.locator('[role="option"]').first()).toContainText('Fold all automation lanes')
  await page.keyboard.press('Enter')
  await expect(lanes).toHaveCount(2)

  // The keyboard on a lane when the lanes fold goes to the track's row, not to the page.
  await lanes.first().getByTestId('arr-lane-delete').focus()
  await page.keyboard.press('Alt+Shift+KeyA')
  await expect(lanes).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[data-testid=track-header]') !== null)).toBe(true)
  await page.keyboard.press('Alt+Shift+KeyA')
  await expect(lanes).toHaveCount(2)

  // A lane deleted says so, and says that Undo brings it back (the crosses of the lanes in sight).
  await lanes.first().getByTestId('arr-lane-delete').click()
  await expect(lanes).toHaveCount(1)
  await expect(page.getByTestId('arr-said')).toContainText('Undo brings it back')

  // The lanes of folded tracks are not on screen: nothing to fold, and it says so; unfolding the tracks brings them back.
  await page.keyboard.press('Alt+Shift+KeyL')
  await expect(lanes).toHaveCount(0)
  await page.keyboard.press('Alt+Shift+KeyA')
  await expect(page.getByTestId('arr-said')).toContainText('No automation lane is open')
  await page.keyboard.press('Alt+Shift+KeyL')
  await expect(lanes).toHaveCount(1)
  expect(errors).toEqual([])
})
