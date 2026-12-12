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

for (const [width, height] of [
  [1280, 720],
  [1165, 600],
  [1440, 900],
  [900, 560],
] as const) {
  test(`the arrangement never overflows the main area at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/app')
    await page.getByTestId('engine-state').getByRole('button').click()
    await engineUp(page)
    test.skip((await page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)) !== 'function', 'dev server only')
    await page.getByTestId('nav-arrangement').click()
    await expect(page.getByTestId('arrangement')).toBeVisible()
    // A marker at the right end of the visible ruler: its button reaches past the stage.
    await run(page, { type: 'arrangement.marker.add', tick: BAR * 15 + 3000, name: 'A marker with a long name' })
    await run(page, { type: 'arrangement.marker.add', tick: BAR * 4, name: 'Verse' })
    await expect(page.getByTestId('arr-marker').first()).toBeVisible()
    const samples = await sample(page, 20)
    for (const s of samples) {
      expect(s.overflowX).toBeLessThanOrEqual(0)
      expect(s.overflowY).toBeLessThanOrEqual(0)
    }
    expect(new Set(samples.map((s) => s.clientHeight)).size).toBe(1)
  })
}
