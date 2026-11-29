import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { engineUp, watch } from './support'

// #996: a scene whose audio clip has a loop is sent to the arrangement as one placement that plays its start once, then its
// loop, to the end of the section; "Lengthen to" prolongs the loop in one history entry and one undo gives the end back. The
// loop's returns are marked on the placement (`data-loop-marks` of the arrangement, the marks drawn on the canvas). Real worklet,
// engine and project core; the console stays clean.

test.describe.configure({ timeout: 240_000 })

const FIXTURES = fileURLToPath(new URL('../../../crates/audio-import/tests/fixtures/', import.meta.url))
const BAR = 3840

type Placement = { clip: string; start: number; span: { frames?: { length: number; offset: number } } }
type View = { project: { tracks: Record<string, { kind: string; clips: Record<string, { slot: string | null }>; placements: Record<string, Placement> }> } }
const view = (page: Page) => page.evaluate(() => (window as unknown as { __faulkView(): View }).__faulkView())
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): boolean }).__faulkRun(c), command)
const done = (page: Page) => page.evaluate(() => (window as unknown as { __faulkHistory(): { undo: unknown[] } }).__faulkHistory().undo.length)

test('a looped audio clip sent with its scene is one placement, lengthened round its loop, one undo', async ({ page }) => {
  const seen = watch(page)
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button', { name: 'Start audio' }).click()
  await engineUp(page, 'Web')
  test.skip(
    (await page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)) !== 'function',
    'the command hooks exist in the dev server only',
  )

  await page.getByTestId('add-track').click()
  await page.getByTestId('add-track-menu').getByRole('menuitem', { name: 'Audio track' }).click()
  const track = Object.entries((await view(page)).project.tracks).find(([, t]) => t.kind === 'audio')![0]
  await run(page, { type: 'view.select_track', track })
  await run(page, { type: 'scene.create', name: 'A' })
  await page.getByTestId('panel-clips').click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByTestId('audio-import-button').click()
  await (await chooser).setFiles(`${FIXTURES}sine-s16.wav`)
  await expect(page.getByTestId('pool-clip')).toHaveCount(1)
  const clip = Object.keys((await view(page)).project.tracks[track]!.clips)[0]!
  // The file is 22 050 frames: the loop is its middle half, so the placement has an intro.
  await run(page, { type: 'clip.audio.set_loop', clip, looping: { start: 5_000, end: 15_000 } })
  await page.getByTestId('pool-grid').click()
  await expect.poll(async () => (await view(page)).project.tracks[track]!.clips[clip]!.slot).not.toBeNull()
  const scene = Object.keys(
    (await page.evaluate(() => (window as unknown as { __faulkView(): { project: { scenes: object } } }).__faulkView().project.scenes)) as object,
  )[0]!

  const before = await done(page)
  await page.getByTestId('nav-arrangement').click()
  await run(page, { type: 'arrangement.place_scene', scene, start: 0, length: 2 * BAR })
  const placements = async () => Object.values((await view(page)).project.tracks[track]!.placements).map((p) => p.span.frames!)
  await expect.poll(async () => (await placements()).length).toBe(1)
  // Two bars at 120 bpm are 4 s: 176 400 frames at 44.1 kHz (a few more: counted by the ticks they round to).
  const [first] = await placements()
  expect(first!.offset).toBe(0)
  expect(first!.length).toBeGreaterThan(176_300)
  expect(first!.length).toBeLessThan(176_500)
  expect(await done(page)).toBe(before + 1)

  // The placement shows where the loop starts again, and is drawn with its waveform.
  await expect.poll(async () => Number(await page.getByTestId('arr-stage').getAttribute('data-waveforms')), { timeout: 15_000 }).toBe(1)
  // The intro once, then the loop returns about every 0.23 s: well over three marks in the four seconds.
  await expect.poll(async () => Number(await page.getByTestId('arr-stage').getAttribute('data-loop-marks'))).toBeGreaterThan(3)
  await page.screenshot({ path: test.info().outputPath('looped-section.png') })

  // "Lengthen to" bar 5 prolongs the loop: still one placement, longer, one entry; one undo gives the end back.
  const entries = await done(page)
  const item = page.locator('[data-testid=arr-item]').first()
  await item.focus()
  await page.keyboard.press('Control+Shift+l')
  await page.getByTestId('lengthen-field').fill('5')
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await placements())[0]!.length).toBeGreaterThan(2 * 176_300)
  expect((await placements()).length).toBe(1)
  expect(await done(page)).toBe(entries + 1)
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await placements())[0]!.length).toBe(first!.length)
  expect(seen.errors).toEqual([])
})
