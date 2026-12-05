import { expect, test, type Page } from '@playwright/test'
import { engineUp, skipWithoutDevHooks, watch } from './support'

// #473: one clip pool per track. A clip no longer dies with its last placement (the PO's case of 2026-11-02): it stays
// in the Clips panel, from where it goes back to the arrangement or into the grid, by a drag or a button. A stretched
// clip repeats its content, and a linked clip is marked.

test.describe.configure({ timeout: 120_000 })

const hooks = (page: Page) => page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): void }).__faulkRun(c), command)
type View = {
  project: {
    scenes: Record<string, { name: string }>
    tracks: Record<
      string,
      { name: string; clips: Record<string, { name: string; slot: string | null }>; placements: Record<string, { clip: string; start: number }> }
    >
  }
}
const view = (page: Page) => page.evaluate(() => (window as unknown as { __faulkView(): View }).__faulkView())

async function start(page: Page) {
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await engineUp(page)
}

test('a clip outlives its last placement, comes back from the pool, and repeats when stretched', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  test.skip((await hooks(page)) !== 'function', 'the command hook exists in the dev server only')
  const track = Object.keys((await view(page)).project.tracks)[0]!

  // The PO's steps: a clip with notes in the arrangement, all its placements deleted.
  await run(page, { type: 'clip.create', track, at: { at: 'arrangement', start: 0 } })
  await expect.poll(async () => Object.keys((await view(page)).project.tracks[track]!.clips).length).toBe(1)
  const clip = Object.keys((await view(page)).project.tracks[track]!.clips)[0]!
  await run(page, { type: 'clip.notes.add', clip, notes: [{ start: 0, pitch: 60, length: 480, velocity: 100 }] })
  const placements = Object.keys((await view(page)).project.tracks[track]!.placements)
  await run(page, { type: 'arrangement.delete', placements })
  await expect.poll(async () => Object.keys((await view(page)).project.tracks[track]!.placements).length).toBe(0)
  // The clip is still there, in the pool.
  expect(Object.keys((await view(page)).project.tracks[track]!.clips)).toEqual([clip])
  await page.getByTestId('panel-clips').click()
  const row = page.locator(`[data-testid=pool-clip][data-clip="${clip}"]`)
  await expect(row).toContainText((await view(page)).project.tracks[track]!.clips[clip]!.name)
  await expect(row).toContainText('Not placed')
  await expect(row).toHaveAttribute('data-uses', '0')

  // Dragged back onto the lane, at bar 2: the clip itself (it was used nowhere).
  await page.getByTestId('nav-arrangement').click()
  const stage = page.getByTestId('arr-stage')
  const grid = stage.getByTestId('timegrid')
  await expect.poll(async () => Number(await grid.getAttribute('data-draw-count'))).toBeGreaterThan(0)
  const ppt = Number(await grid.getAttribute('data-px-per-tick'))
  const header = page.locator(`[data-testid=track-header][data-track="${track}"]`)
  const headerBox = (await header.boundingBox())!
  const stageBox = (await stage.boundingBox())!
  await row.getByTestId('pool-handle').dragTo(stage, { targetPosition: { x: 3840 * ppt + 10, y: headerBox.y - stageBox.y + headerBox.height / 2 } })
  await expect.poll(async () => Object.values((await view(page)).project.tracks[track]!.placements).map((p) => p.clip)).toEqual([clip])
  // At the snapped tick under the pointer, in bar 2.
  const at = Object.values((await view(page)).project.tracks[track]!.placements)[0]!.start
  expect(at).toBeGreaterThanOrEqual(3840)
  expect(at).toBeLessThan(3840 * 2)
  await expect(row).toContainText('1 in the arrangement')

  // Stretched to four bars by its end: the content repeats, said and drawn.
  const placement = Object.keys((await view(page)).project.tracks[track]!.placements)[0]!
  await run(page, { type: 'arrangement.resize', placement, edge: 'end', to: at + 3840 * 4 })
  await expect(page.locator(`[data-testid=arr-item][data-block="${placement}"]`)).toHaveAccessibleName(/plays its content 4 times/)
  // Three bars and a half: said as such, not as four passes (#1105).
  await run(page, { type: 'arrangement.resize', placement, edge: 'end', to: at + 3840 * 3 + 1920 })
  await expect(page.locator(`[data-testid=arr-item][data-block="${placement}"]`)).toHaveAccessibleName(/plays its content 3 times, then part of it again/)
  await run(page, { type: 'arrangement.resize', placement, edge: 'end', to: at + 3840 * 4 })

  // Placed again from the button (#624): a linked clip, marked in the panel and on the block; the new placement is the
  // selection and holds the keyboard focus, so that the next key applies to it.
  await page.getByTestId('panel-clips').click()
  await row.getByTestId('pool-place').click()
  await expect(row).toHaveAttribute('data-uses', '2')
  await expect(row.getByTestId('link-mark')).toBeVisible()
  await expect(page.locator(`[data-testid=arr-item][data-block="${placement}"]`)).toHaveAccessibleName(/linked/)
  const made = Object.keys((await view(page)).project.tracks[track]!.placements).filter((id) => id !== placement)
  expect(made).toHaveLength(1)
  expect(Object.keys((await view(page)).project.tracks[track]!.clips)).toEqual([clip])
  await expect(page.locator(`[data-testid=arr-item][data-block="${made[0]}"]`)).toBeFocused()
  // Ctrl+Shift+R acts on that placement (the repeat field), with no click in between.
  await page.keyboard.press('Control+Shift+R')
  await expect(page.getByTestId('repeat-field')).toBeVisible()
  await page.keyboard.press('Escape')

  // The "Place a copy" button (and Alt on Place) copies a used clip instead: a new, independent clip, selected too. It refuses a
  // place that is taken (#805), so the playhead goes to free ground first.
  await run(page, { type: 'transport.seek', tick: 3840 * 20 })
  await expect(page.getByTestId('feedback')).toHaveAttribute('data-tick', String(3840 * 20))
  await page.getByTestId('panel-clips').click()
  await row.getByTestId('pool-place-copy').click()
  await expect.poll(async () => Object.keys((await view(page)).project.tracks[track]!.clips).length).toBe(2)
  const copied = Object.keys((await view(page)).project.tracks[track]!.placements).filter((id) => id !== placement && id !== made[0])
  expect(copied).toHaveLength(1)
  await expect(page.locator(`[data-testid=arr-item][data-block="${copied[0]}"]`)).toBeFocused()

  // Into the grid: the copy goes in a free cell; a cell of the track takes a drag from the pool.
  await run(page, { type: 'scene.create' })
  await run(page, { type: 'scene.create' })
  await page.getByTestId('nav-grid').click()
  await expect(page.getByTestId('grid')).toBeVisible()
  const cell = page.locator('[data-testid=cell][data-ti="0"][data-si="1"]')
  await row.getByTestId('pool-handle').dragTo(cell)
  await expect.poll(async () => Object.values((await view(page)).project.tracks[track]!.clips).filter((c) => c.slot !== null).length).toBe(1)

  // Deleted from the pool: undoable.
  const before = Object.keys((await view(page)).project.tracks[track]!.clips).length
  await row.getByTestId('pool-delete').click()
  await expect.poll(async () => Object.keys((await view(page)).project.tracks[track]!.clips).length).toBe(before - 1)
  expect(errors).toEqual([])
})

// #781: a track without a name of its own is called in the Clips panel as the track list calls it, not by an empty name.
for (const lang of ['en', 'fr'] as const) {
  test(`the Clips panel names a track without a name like the track list, ${lang}`, async ({ page }) => {
    const { errors } = watch(page)
    const x = {
      en: { empty: 'Track 2 has no clip yet.', label: 'Clips of Track 2' },
      fr: { empty: "Piste 2 n'a pas encore de clip.", label: 'Clips de Piste 2' },
    }[lang]
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.addInitScript((l) => localStorage.setItem('faulk.lang', l), lang)
    await start(page)
    await skipWithoutDevHooks(page)
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    // A new track is named after its instrument (#1100); a project saved before had tracks without
    // a name: a second track is added, selected, and its name cleared to be one of those.
    await page.getByTestId('add-track').click()
    await page.getByRole('menuitem', { name: 'Drums', exact: true }).click()
    const second = Object.entries((await view(page)).project.tracks)[1]!
    expect(second[1].name).toBe('Drums')
    await run(page, { type: 'track.rename', track: second[0], name: '' })
    expect((await view(page)).project.tracks[second[0]]!.name).toBe('')

    await page.getByTestId('panel-clips').click()
    await expect(page.getByText(x.empty, { exact: true })).toBeVisible()

    // With a clip, the list's label names the track the same way.
    const track = Object.keys((await view(page)).project.tracks)[1]!
    await run(page, { type: 'clip.create', track, at: { at: 'arrangement', start: 0 } })
    await expect(page.getByRole('list', { name: x.label, exact: true })).toBeVisible()
    expect(errors).toEqual([])
  })
}

test('Place a copy refuses an occupied place, says so, and leaves the neighbour whole (#805)', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  test.skip((await hooks(page)) !== 'function', 'the command hook exists in the dev server only')
  const track = Object.keys((await view(page)).project.tracks)[0]!
  const starts = async () =>
    Object.values((await view(page)).project.tracks[track]!.placements)
      .map((p) => p.start)
      .sort((a, b) => a - b)

  // A clip at bar 1 and another at bar 2; the playhead is at bar 1, so the copy of the first goes right after it, onto the second.
  await run(page, { type: 'clip.create', track, at: { at: 'arrangement', start: 0 } })
  await run(page, { type: 'clip.create', track, at: { at: 'arrangement', start: 3840 } })
  await expect.poll(starts).toEqual([0, 3840])
  await page.getByTestId('panel-clips').click()
  const first = Object.values((await view(page)).project.tracks[track]!.placements).find((p) => p.start === 0)!.clip
  const copy = page.locator(`[data-testid=pool-clip][data-clip="${first}"]`).getByTestId('pool-place-copy')
  await expect(copy).toBeEnabled()
  await copy.click()
  // The page names the clip in the way and its bars (#933) and sends nothing.
  await expect(page.getByTestId('clip-new-said')).toContainText(/Not placed: .*, bars 1 to 1, is in the way/)
  expect(await starts()).toEqual([0, 3840])
  expect(Object.keys((await view(page)).project.tracks[track]!.clips)).toHaveLength(2)
  expect(errors).toEqual([])
})

test('Place a copy puts one pass of the clip, named with a number, where the clip fits (#933)', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  test.skip((await hooks(page)) !== 'function', 'the command hook exists in the dev server only')
  const track = Object.keys((await view(page)).project.tracks)[0]!
  const bar = 3840
  const placements = async () =>
    Object.values((await view(page)).project.tracks[track]!.placements as Record<string, { clip: string; start: number; span: { ticks: { length: number } } }>)
  const sorted = async () => (await placements()).sort((a, b) => a.start - b.start)

  // "Hook" is 4 bars; it plays 12 bars from bar 5 (3 passes), and again at bars 49 and 73.
  await run(page, { type: 'clip.create', track, at: { at: 'arrangement', start: bar * 4 }, length: bar * 4, name: 'Hook' })
  const placement = Object.keys((await view(page)).project.tracks[track]!.placements)[0]!
  const hook = (await placements())[0]!.clip
  await run(page, { type: 'arrangement.place', clip: hook, start: bar * 48 })
  await run(page, { type: 'arrangement.place', clip: hook, start: bar * 72 })
  await run(page, { type: 'arrangement.resize', placement, edge: 'end', to: bar * 16 })
  await page.getByTestId('panel-clips').click()
  const copy = page.locator(`[data-testid=pool-clip][data-clip="${hook}"]`).getByTestId('pool-place-copy')

  // Bar 65 (64 bars in): 65 to 72 is free, the clip is 4 bars, so the copy fits, whatever the first placement's 12 bars.
  await run(page, { type: 'transport.seek', tick: bar * 64 })
  await expect(page.getByTestId('feedback')).toHaveAttribute('data-tick', String(bar * 64))
  await copy.click()
  await expect.poll(async () => (await placements()).length).toBe(4)
  const made = (await sorted()).find((p) => p.start === bar * 64)!
  expect(made.span.ticks.length).toBe(bar * 4)
  const clips = (await view(page)).project.tracks[track]!.clips
  expect(clips[made.clip]!.name).toBe('Hook 2')
  expect(clips[hook]!.name).toBe('Hook')

  // One undo takes the placement and the copy away.
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await placements()).length).toBe(3)
  expect(Object.keys((await view(page)).project.tracks[track]!.clips)).toEqual([hook])

  // Bar 70: one pass would end at bar 74, over the clip of bar 73: refused, naming it and its bars.
  await run(page, { type: 'transport.seek', tick: bar * 69 })
  await expect(page.getByTestId('feedback')).toHaveAttribute('data-tick', String(bar * 69))
  await copy.click()
  await expect(page.getByTestId('clip-new-said')).toContainText('Hook, bars 73 to 76, is in the way')
  expect(await placements()).toHaveLength(3)
  expect(errors).toEqual([])
})
