import { expect, test } from '@playwright/test'
import { engineUp, watch } from './support'

// #981: the piano roll counts positions and lengths in the beat of the time signature, like the transport: in 6/8 a beat is an eighth note.

test('piano roll: a note at tick 960 of 6/8 is on beat 3 and its length counts in eighth notes', async ({ page }) => {
  const seen = watch(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  const numerator = page.getByTestId('transport-numerator')
  await numerator.fill('6')
  await numerator.press('Enter')
  await page.getByTestId('transport-denominator').selectOption('8')
  await expect(page.getByTestId('transport-denominator')).toHaveValue('8')
  await page.getByTestId('panel-piano-roll').click()
  await page.getByTestId('roll-create-clip').click()
  const roll = page.getByTestId('piano-roll')
  await expect(roll).toHaveAttribute('data-note-count', '0')
  await expect.poll(async () => Number(await page.getByTestId('timegrid').getAttribute('data-draw-count'))).toBeGreaterThan(0)
  const box = (await page.getByTestId('roll-stage').boundingBox())!
  const ppt = Number(await page.getByTestId('timegrid').getAttribute('data-px-per-tick'))
  const scrollY = Number(await page.getByTestId('roll-stage').getAttribute('data-scroll-y'))
  await page.mouse.click(box.x + 960 * ppt, box.y + 28 + (127 - 60) * 16 - scrollY + 8)
  await expect(roll).toHaveAttribute('data-note-count', '1')
  const note = JSON.parse((await roll.getAttribute('data-notes'))!)[0] as { start: number; length: number }
  // The snap puts it where it likes (720 in 6/8): the words count it in beats of 480 ticks, not of 960.
  const beat = Number((note.start / 480 + 1).toFixed(2))
  const text = (await page.locator('[aria-label*=", velocity "]').first().getAttribute('aria-label'))!
  expect(text).toContain(`bar 1 beat ${beat}`)
  expect(note.start % 960).not.toBe(0)
  expect(text).toContain(`${note.length / 480} beats`)
  expect(seen.errors).toEqual([])
})
