import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #1096: transposing by degrees of the scale in the piano roll. Ctrl+Alt+Up and Down move the selection by one degree of the
// project's scale (one `clip.notes.transpose` with `degrees`, one history entry, undone in one step) in the key in force at each note,
// a note out of the scale following its neighbour; Alt+Up and Down stay a semitone. The notes out of the scale are counted in the status
// line ("5 notes · 2 out of scale", a status read out by assistive technology) and nothing is ever corrected on its own. English and
// French; real worklet, engine and project core.

test.use({ storageState: { cookies: [], origins: [] } })
test.describe.configure({ timeout: 120_000 })

const roll = (page: Page) => page.getByTestId('piano-roll')
const said = (page: Page) => page.getByTestId('roll-said')
const count = (page: Page) => page.getByTestId('roll-count')
const pitches = async (page: Page): Promise<number[]> =>
  (JSON.parse((await roll(page).getAttribute('data-selection'))!) as { pitch: number }[]).map((c) => c.pitch).sort((a, b) => a - b)
const n = (start: number, pitch: number) => ({ start, pitch, length: 480, velocity: 100, cents: 0, chance: 100, repeat: 1 })
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): boolean }).__faulkRun(c), command)

// C, E, G and a F sharp (out of C major).
const NOTES = [n(0, 60), n(960, 64), n(1920, 67), n(2880, 66)]

async function open(page: Page, lang: 'en' | 'fr') {
  const seen = watch(page)
  await page.addInitScript((l) => {
    localStorage.setItem('faulk.lang', l)
    localStorage.setItem('faulk.theme', 'dark')
  }, lang)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
  test.skip((await page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)) !== 'function', 'the dev server only')
  await page.getByTestId('panel-piano-roll').click()
  await page.getByTestId('roll-create-clip').click()
  await expect(roll(page)).toHaveAttribute('data-note-count', '0')
  await expect.poll(async () => Number(await roll(page).getByTestId('timegrid').getAttribute('data-draw-count'))).toBeGreaterThan(0)
  const id = (await roll(page).getAttribute('data-clip'))!
  await run(page, { type: 'clip.notes.add', clip: id, notes: NOTES })
  await expect(roll(page)).toHaveAttribute('data-note-count', '4')
  await page.getByTestId('roll-items').locator('[tabindex="0"]').focus()
  await page.keyboard.press('Control+a')
  await expect(roll(page)).toHaveAttribute('data-selected-count', '4')
  return { seen, id }
}

for (const lang of ['en', 'fr'] as const) {
  test(`Ctrl+Alt+Up and Down move by a degree of the scale, Alt+Up by a semitone, an undo gives it back, the status counts the notes out of the scale (${lang})`, async ({
    page,
  }) => {
    const { seen } = await open(page, lang)
    const off = lang === 'en' ? 'out of scale' : 'hors gamme'

    // No scale: nothing counted, and a degree says so and moves nothing.
    await expect(count(page)).toHaveText('4 notes')
    await expect(count(page)).toHaveAttribute('role', 'status')
    await page.keyboard.press('Control+Alt+ArrowUp')
    await expect(said(page)).toContainText(lang === 'en' ? 'No scale' : 'Pas de gamme')
    expect(await pitches(page)).toEqual([60, 64, 66, 67])

    // C major: the F sharp is out of it, counted and hatched; nothing is moved or corrected.
    await run(page, { type: 'project.set_scale', root: 0, mode: 'major' })
    await expect(count(page)).toHaveText(`4 notes · 1 ${off}`)
    await expect(count(page)).toHaveAttribute('data-off-scale', '1')
    expect(await pitches(page)).toEqual([60, 64, 66, 67])

    // A degree up: C to D, E to F, G to A, and the F sharp follows its neighbour (G to A, so a semitone under the A).
    await page.keyboard.press('Control+Alt+ArrowUp')
    await expect.poll(() => pitches(page)).toEqual([62, 65, 68, 69])
    await expect(said(page)).toContainText(lang === 'en' ? 'Up one scale degree' : 'Un degré plus haut')
    await expect(count(page)).toHaveText(`4 notes · 1 ${off}`)
    // One history entry, undone in one step, by degrees back.
    await page.keyboard.press('Control+z')
    await page.getByTestId('roll-items').locator('[tabindex="0"]').focus()
    await page.keyboard.press('Control+a')
    await expect.poll(() => pitches(page)).toEqual([60, 64, 66, 67])

    // A degree down, then a semitone up with Alt: the semitone is the same as before.
    await page.keyboard.press('Control+Alt+ArrowDown')
    await expect.poll(() => pitches(page)).toEqual([59, 62, 64, 65])
    await expect(said(page)).toContainText(lang === 'en' ? 'Down one scale degree' : 'Un degré plus bas')
    await page.keyboard.press('Alt+ArrowUp')
    await expect.poll(() => pitches(page)).toEqual([60, 63, 65, 66])

    expect(seen.errors).toEqual([])
  })
}
