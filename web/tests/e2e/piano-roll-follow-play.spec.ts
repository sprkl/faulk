import { expect, test, type Page } from '@playwright/test'
import { engineUp, skipWithoutDevHooks, watch } from './support'

// #1093: the piano roll follows the play position, by the arrangement's rule (#315): the view turns the page when the
// head leaves it, a hand scroll stops the following (a mark on the edge says where the head is), Follow and the next Play
// start it again, and a looped clip brings the view back with the head at each pass. Real worklet, engine and core.
// The play is at 480 BPM, four times the default (a bar is half a second), as the arrangement's follow tests do (#848).

const startAudio = (page: Page) =>
  page
    .getByTestId('engine-state')
    .getByRole('button', { name: /Start audio|Démarrer/ })
    .click()
const transport = (page: Page, name: string) => page.getByTestId('transport').getByRole('button', { name, exact: true })
const roll = (page: Page) => page.getByTestId('piano-roll')
const grid = (page: Page) => page.getByTestId('roll-stage').getByTestId('timegrid')

test('piano roll: follow the play position through a clip longer than the view, a hand scroll, Play and the clip loop', async ({ page }) => {
  test.setTimeout(120_000)
  const seen = watch(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/app')
  await startAudio(page)
  await engineUp(page)
  await skipWithoutDevHooks(page)
  const tempo = page.getByTestId('transport-tempo')
  await tempo.fill('480')
  await tempo.press('Enter')
  await expect(tempo).toHaveValue('480')
  await page.getByTestId('panel-piano-roll').click()
  await page.getByTestId('roll-create-clip').click()
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')

  // A clip of 8 bars: longer than the view (about two and a half bars wide).
  const length = page.getByTestId('roll-length')
  await length.fill('8')
  await length.press('Enter')
  await expect(roll(page)).toHaveAttribute('data-clip-length', String(8 * 3840))
  const num = async (attribute: string) => Number(await grid(page).getAttribute(attribute))
  const scroll = () => num('data-scroll-tick')
  const width = (await page.getByTestId('roll-stage').boundingBox())!.width
  expect(width / (await num('data-px-per-tick'))).toBeLessThan(4 * 3840)
  await expect(roll(page)).toHaveAttribute('data-follow', 'true')
  await expect(page.getByTestId('roll-follow')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('roll-offscreen')).toHaveCount(0)

  // Play: the view turns the page when the head leaves it; the head is in the window.
  await transport(page, 'Play').click()
  await expect.poll(scroll, { timeout: 20_000 }).toBeGreaterThan(0)
  const turned = await scroll()
  await expect.poll(async () => (await grid(page).getAttribute('data-playhead-x')) ?? '').not.toBe('')
  const x = Number(await grid(page).getAttribute('data-playhead-x'))
  expect(x).toBeGreaterThanOrEqual(-2)
  expect(x).toBeLessThanOrEqual(width + 2)

  // A hand scroll (Shift + wheel) stops the following; the view stays while the head runs on past the window, and the edge says so.
  const box = (await page.getByTestId('roll-stage').boundingBox())!
  await page.mouse.move(box.x + 300, box.y + 100)
  await page.keyboard.down('Shift')
  await page.mouse.wheel(0, 120)
  await page.keyboard.up('Shift')
  await expect(roll(page)).toHaveAttribute('data-follow', 'false')
  await expect(page.getByTestId('roll-follow')).toHaveAttribute('aria-pressed', 'false')
  const held = await scroll()
  expect(held).toBeGreaterThan(turned)
  await expect(page.getByTestId('roll-offscreen')).toHaveAttribute('data-side', /before|after/, { timeout: 20_000 })
  // Past the window: the mark says so on one edge (the loop of the clip is off: the head runs to the clip's end and stops there).
  expect(await scroll()).toBe(held)
  // Another tab and back, while the transport runs: the roll built again keeps what the hand left.
  await page.getByTestId('panel-devices').click()
  await page.getByTestId('panel-piano-roll').click()
  await expect(roll(page)).toHaveAttribute('data-follow', 'false')
  expect(await scroll()).toBe(held)

  // Follow: the following is back, the mark is gone and the head is in the window.
  await page.getByTestId('roll-follow').click()
  await expect(roll(page)).toHaveAttribute('data-follow', 'true')
  await expect(page.getByTestId('roll-offscreen')).toHaveCount(0)
  // The button turned the page: the head was out of the window held by the hand, so the scroll moved.
  await expect.poll(scroll).not.toBe(held)

  // Stop, scroll by hand, Play: the next Play follows again.
  await transport(page, 'Stop').click()
  await expect(page.getByTestId('feedback')).toHaveAttribute('data-transport', 'stopped')
  await grid(page).focus()
  await page.keyboard.press('Home')
  await expect.poll(scroll).toBe(0)
  await expect(roll(page)).toHaveAttribute('data-follow', 'false')
  // Another tab and back: the roll is built again, with the following and the scroll the hand left.
  await page.mouse.move(box.x + 300, box.y + 100)
  await page.keyboard.down('Shift')
  await page.mouse.wheel(0, 150)
  await page.keyboard.up('Shift')
  await expect.poll(scroll).toBeGreaterThan(0)
  const away = await scroll()
  await page.getByTestId('panel-devices').click()
  await page.getByTestId('panel-piano-roll').click()
  await expect(roll(page)).toHaveAttribute('data-follow', 'false')
  expect(await scroll()).toBe(away)
  await transport(page, 'Play').click()
  await expect(roll(page)).toHaveAttribute('data-follow', 'true')
  await transport(page, 'Stop').click()

  // The loop of the clip: at each pass the head goes back to the start and the view turns back with it.
  await page.getByTestId('roll-loop').click()
  await expect(page.getByTestId('roll-loop')).toHaveAttribute('aria-pressed', 'true')
  // The placement runs for four passes of the clip (the dev server's command hook): the arrangement repeats a looped clip inside it.
  await page.evaluate(() => {
    const w = window as unknown as {
      __faulkRun(c: object): boolean
      __faulkView(): { project: { tracks: Record<string, { placements?: Record<string, unknown> }> } }
    }
    const placements = Object.values(w.__faulkView().project.tracks).flatMap((t) => Object.keys(t.placements ?? {}))
    w.__faulkRun({ type: 'arrangement.resize', placement: placements[0], edge: 'end', to: 4 * 8 * 3840 })
  })
  await transport(page, 'Play').click()
  await expect.poll(scroll, { timeout: 20_000 }).toBeGreaterThan(turned)
  await expect.poll(scroll, { timeout: 20_000 }).toBeLessThan(turned)
  await expect(roll(page)).toHaveAttribute('data-follow', 'true')
  await transport(page, 'Stop').click()

  expect(seen.errors).toEqual([])
})
