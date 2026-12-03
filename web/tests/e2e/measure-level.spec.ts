import { expect, test, type Page } from '@playwright/test'
import { engineUp, skipWithoutDevHooks, watch } from './support'

// #201 (first slice): "Measure level" reads the peak and RMS of a range of bars without exporting a file. The range is the
// time selection (Shift+drag on the ruler); the arrangement's "…" menu and Alt+Shift+M run `project.measure_audio`, which
// renders the range offline with the mutes and solos as they are. The panel keeps the readings, so muting a track and
// measuring again gives the lead check: the second reading is quieter and says by how much. Real worklet, engine, export
// Worker and project core; nothing enters the history; the console stays clean.

test.use({ storageState: { cookies: [], origins: [] } })

const RULER = 28
const LANE = 44
const BAR = 3840
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): void }).__faulkRun(c), command)
const done = (page: Page) => page.evaluate(() => (window as unknown as { __faulkHistory(): { undo: unknown[] } }).__faulkHistory().undo.length)
type Block = { id: string; row: number; start: number; clip: string }
const blocks = async (page: Page): Promise<Block[]> => JSON.parse((await page.getByTestId('arrangement').getAttribute('data-blocks')) ?? '[]')
const stage = (page: Page) => page.getByTestId('arr-stage')

/** A clip of one bar by a double click on a track's row, at a bar (counted from 0). */
async function clipAt(page: Page, row: number, barIndex: number): Promise<string> {
  const box = (await stage(page).boundingBox())!
  const ppt = Number(await stage(page).getByTestId('timegrid').getAttribute('data-px-per-tick'))
  const before = (await blocks(page)).length
  await page.mouse.dblclick(box.x + (barIndex * BAR + BAR / 2) * ppt, box.y + RULER + row * LANE + LANE / 2)
  await expect.poll(async () => (await blocks(page)).length).toBe(before + 1)
  return (await blocks(page)).find((b) => b.row === row && b.start === barIndex * BAR)!.clip
}

/** Shift+drag on the ruler from one bar boundary to another (counted from 0): a time selection. */
async function selectTime(page: Page, fromBar: number, toBar: number) {
  const box = (await stage(page).boundingBox())!
  const ppt = Number(await stage(page).getByTestId('timegrid').getAttribute('data-px-per-tick'))
  const y = box.y + RULER / 2
  await page.keyboard.down('Shift')
  await page.mouse.move(box.x + fromBar * BAR * ppt + 1, y)
  await page.mouse.down()
  await page.mouse.move(box.x + ((fromBar + toBar) / 2) * BAR * ppt, y, { steps: 4 })
  await page.mouse.move(box.x + toBar * BAR * ppt, y, { steps: 4 })
  await page.mouse.up()
  await page.keyboard.up('Shift')
}

const notes = (pitch: number) => Array.from({ length: 8 }, (_, i) => ({ start: i * 480, pitch, length: 440, velocity: 110, cents: 0, chance: 100, repeat: 1 }))

const readings = (page: Page) => page.getByTestId('level-reading')
const rmsOf = async (page: Page, index: number) => Number(await readings(page).nth(index).getAttribute('data-rms'))

test('measures the selected bars, then again with a track muted: the panel compares the two', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button', { name: 'Start audio' }).click()
  await engineUp(page, 'Web')
  await skipWithoutDevHooks(page)
  await page.getByTestId('add-track').click()
  await page.getByTestId('add-track-menu').getByRole('menuitem', { name: 'Drums', exact: true }).click()
  await expect(page.getByTestId('track-header')).toHaveCount(2)
  await expect.poll(async () => Number(await stage(page).getByTestId('timegrid').getAttribute('data-px-per-tick'))).toBeGreaterThan(0)

  // Bars 2 and 3 sound on both tracks: the synth plays a line, the drums a kick.
  for (const bar of [1, 2]) {
    await run(page, { type: 'clip.notes.add', clip: await clipAt(page, 0, bar), notes: notes(60) })
    await run(page, { type: 'clip.notes.add', clip: await clipAt(page, 1, bar), notes: notes(36) })
  }
  await selectTime(page, 1, 3)
  const entries = await done(page)

  // From the "…" menu.
  await page.getByTestId('arr-more').click()
  const entry = page.getByTestId('ctx-more-measure')
  await expect(entry).toHaveText('Measure level Alt+Shift+M')
  await entry.click()
  const panel = page.getByTestId('level-panel')
  await expect(panel).toBeVisible()
  await expect(readings(page)).toHaveCount(1, { timeout: 30_000 })
  await expect(readings(page).first()).toContainText('Bars 2–3')
  const full = await rmsOf(page, 0)
  expect(full).toBeGreaterThan(-60)
  expect(await done(page)).toBe(entries)

  // The synth muted, measured again with the key: the drums alone are quieter, and the panel says by how much.
  await page.getByTestId('arr-mute').first().click()
  await page.keyboard.press('Alt+Shift+KeyM')
  await expect(readings(page)).toHaveCount(2, { timeout: 30_000 })
  await expect(readings(page).first()).toContainText('Bars 2–3')
  // Each reading says what it was measured with: the muted track named as its header names it.
  const muted = (await page.getByTestId('track-name').first().textContent())!.trim()
  expect(muted).not.toBe('')
  await expect(readings(page).first()).toContainText(`Muted: ${muted}`)
  await expect(readings(page).nth(1)).toContainText('All tracks')
  const without = await rmsOf(page, 0)
  expect(without).toBeLessThan(full - 0.5)
  const delta = (await readings(page).first().getByTestId('level-delta').textContent())!.trim()
  expect(delta).toMatch(/^−\d+\.\d$/)
  expect(Number(delta.replace('−', '-'))).toBeCloseTo(without - full, 0)
  // The mute is one entry of the history; the measures none.
  expect(await done(page)).toBe(entries + 1)

  // "Measure again" re-reads the newest range with the mute of the moment; Escape closes the panel, keeping nothing open.
  await page.getByTestId('arr-mute').first().click()
  await page.getByTestId('level-again').click()
  await expect(readings(page)).toHaveCount(3, { timeout: 30_000 })
  expect(await rmsOf(page, 0)).toBeCloseTo(full, 1)
  await page.getByTestId('level-again').focus()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()

  console.log(`measure-level: full ${full.toFixed(2)} dBFS RMS, synth muted ${without.toFixed(2)} dBFS RMS, delta ${delta}`)
  expect(errors).toEqual([])
})
