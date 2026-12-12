import { expect, test, type Page } from '@playwright/test'
import { engineUp } from './support'

// #1178: the arrangement fills the main area exactly; nothing of it (a marker sticking out of the ruler's right edge, a
// screen-reader text) makes the area scroll, so its scrollbars never appear and disappear in a loop.

test.describe.configure({ timeout: 120_000 })
test.use({ storageState: { cookies: [], origins: [] } })

const BAR = 3840
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): void }).__faulkRun(c), command)

type Sample = { overflowX: number; overflowY: number; clientHeight: number }

/** The main area's sizes over `frames` animation frames: any overflow means a scrollbar can appear. */
const sample = (page: Page, frames: number) =>
  page.evaluate(
    (n) =>
      new Promise<Sample[]>((resolve) => {
        const main = document.querySelector('main.main') as HTMLElement
        const out: Sample[] = []
        const step = () => {
          out.push({ overflowX: main.scrollWidth - main.clientWidth, overflowY: main.scrollHeight - main.clientHeight, clientHeight: main.clientHeight })
          if (out.length < n) requestAnimationFrame(step)
          else resolve(out)
        }
        requestAnimationFrame(step)
      }),
    frames,
  )

/** One sample of the main area per size of a sweep: the window is resized, then the area is read over several frames. */
test('the arrangement never overflows the main area while the window is resized, with a marker at the right edge and an automation lane open', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  test.skip((await page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)) !== 'function', 'dev server only')
  await page.getByTestId('nav-arrangement').click()
  await expect(page.getByTestId('arrangement')).toBeVisible()
  const toggle = page.getByTestId('arr-automation-toggle').first()
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  await page.getByTestId('arr-add-lane').first().selectOption({ label: 'Volume' })
  await expect(page.getByTestId('arr-lane')).toHaveCount(1)
  // A marker near the right end of the ruler: its button reaches past the stage.
  await run(page, { type: 'arrangement.marker.add', tick: BAR * 15 + 3000, name: 'A marker with a long name' })
  await run(page, { type: 'arrangement.marker.add', tick: BAR * 4, name: 'Verse' })
  await expect(page.getByTestId('arr-marker').first()).toBeVisible()
  // The setup holds: the long marker's button reaches past the ruler's right edge, so only the clip keeps it out of main's overflow.
  const sticksOut = await page
    .getByTestId('arr-marker')
    .filter({ hasText: 'A marker with a long name' })
    .evaluate((el) => el.getBoundingClientRect().right > el.parentElement!.getBoundingClientRect().right)
  expect(sticksOut).toBe(true)
  const bad: string[] = []
  for (const height of [520, 600, 720, 900]) {
    for (let width = 1500; width >= 761; width -= 61) {
      await page.setViewportSize({ width, height })
      const samples = await sample(page, 6)
      if (samples.some((s) => s.overflowX > 0 || s.overflowY > 0) || new Set(samples.map((s) => s.clientHeight)).size !== 1) bad.push(`${width}x${height}`)
    }
  }
  expect(bad).toEqual([])
})

test('the other views and the one-column layout keep their scroll', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  const overflow = () => page.evaluate(() => getComputedStyle(document.querySelector('main.main') as HTMLElement).overflow)
  for (const nav of ['nav-grid', 'nav-mixer', 'nav-arrangement']) {
    await page.getByTestId(nav).click()
    expect(await overflow()).toBe('auto')
  }
  await page.setViewportSize({ width: 700, height: 720 })
  expect(await overflow()).toBe('visible')
  const arr = await page.getByTestId('arrangement').evaluate((el) => getComputedStyle(el).overflow)
  expect(arr).toBe('visible')
})
