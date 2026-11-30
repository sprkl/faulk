import { expect, test, type Page } from '@playwright/test'
import { watch } from './support'

// #1055: Delete and Backspace on a section marker, a key change or a time-signature change remove that one item. The key used to
// bubble to the arrangement's own Delete, which also removed the clips or the automation points that were selected. One Undo brings
// the item back; Delete on a clip or on points keeps working.

test.describe.configure({ timeout: 180_000 })
test.use({ storageState: { cookies: [], origins: [] }, locale: 'en-US' })

const BAR = 3840
type Project = {
  tracks: Record<string, { clips: Record<string, unknown>; automation: Record<string, { points: Record<string, unknown> }> }>
  markers?: Record<string, unknown>
  key_changes?: unknown[]
  meter: unknown[]
}
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): void }).__faulkRun(c), command)
const project = (page: Page) => page.evaluate(() => (window as unknown as { __faulkView(): { project: Project } }).__faulkView().project)
const clipCount = async (page: Page) => Number(await page.getByTestId('arrangement').getAttribute('data-block-count'))
const pointCount = async (page: Page) => {
  const lanes = Object.values(Object.values((await project(page)).tracks)[0]!.automation)
  return lanes.reduce((n, l) => n + Object.keys(l.points).length, 0)
}

async function start(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').click()
  await expect(page.getByTestId('engine-mode')).toBeVisible()
  const hook = await page.evaluate(() => typeof (window as unknown as { __faulkRun?: unknown }).__faulkRun)
  test.skip(hook !== 'function', 'the command hook exists in the dev server only')
  await run(page, { type: 'track.create', kind: 'midi', instrument: 'faulk.osc_synth' })
  const track = Object.keys((await project(page)).tracks)[0]!
  await run(page, { type: 'clip.create', track, at: { at: 'arrangement', start: BAR }, length: BAR })
  await run(page, { type: 'clip.create', track, at: { at: 'arrangement', start: 3 * BAR }, length: BAR })
  // A Volume lane with two points.
  await page.getByTestId('arr-automation-toggle').first().click()
  await page.getByTestId('arr-add-lane').first().selectOption({ label: 'Volume' })
  await expect(page.getByTestId('arr-lane')).toHaveCount(1)
  const lane = Object.keys(Object.values((await project(page)).tracks)[0]!.automation)[0]!
  await run(page, {
    type: 'automation.points.add',
    lane,
    points: [
      { tick: 0, value: 0, shape: 'step' },
      { tick: BAR, value: -20, shape: 'step' },
    ],
  })
  await expect.poll(() => pointCount(page)).toBe(2)
  await run(page, { type: 'arrangement.marker.add', tick: 6 * BAR, name: 'Verse' })
  await run(page, { type: 'arrangement.marker.add', tick: 8 * BAR, name: 'Chorus' })
  await run(page, { type: 'arrangement.key_change.set', tick: 5 * BAR, root: 5, mode: 'major' })
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 10 * BAR, numerator: 6, denominator: 8 })
}

const KINDS = [
  { name: 'section marker', testid: 'arr-marker', count: async (p: Page) => Object.keys((await project(p)).markers ?? {}).length },
  { name: 'key change', testid: 'arr-key-change', count: async (p: Page) => ((await project(p)).key_changes ?? []).length },
  { name: 'time-signature change', testid: 'arr-signature-change', count: async (p: Page) => (await project(p)).meter.length },
] as const

/** Selects the clips (Ctrl+A on the grid) or the lane's points (Ctrl+A with the lane pointed at). */
async function select(page: Page, what: 'clips' | 'points') {
  const grid = page.getByTestId('arr-stage').getByTestId('timegrid')
  if (what === 'clips') {
    await page.mouse.move(2, 2)
    await grid.focus()
    await page.keyboard.press('Control+a')
    await expect(page.getByTestId('arrangement')).toHaveAttribute('data-selected-count', '2')
  } else {
    // A box drag over the lane selects both points (the grid is refocused so that keys reach its handler).
    await page.getByTestId('arr-tool-draw').click()
    const box = (await page.getByTestId('arr-stage').boundingBox())!
    const lane = (await page.getByTestId('arr-lane').first().boundingBox())!
    const ppt = Number(await grid.getAttribute('data-px-per-tick'))
    await page.mouse.move(box.x + BAR * ppt + 40, lane.y + lane.height - 4)
    await page.mouse.down()
    await page.mouse.move(box.x - 6, lane.y + 4, { steps: 8 })
    await page.mouse.up()
    await grid.focus()
  }
}

for (const kind of KINDS) {
  for (const key of ['Delete', 'Backspace']) {
    for (const what of ['clips', 'points'] as const) {
      test(`${key} on a ${kind.name} removes it alone, with ${what} selected; one Undo brings it back`, async ({ page }) => {
        const { errors } = watch(page)
        await start(page)
        const total = 2
        const item = page.getByTestId(kind.testid).first()
        await expect(item).toBeVisible()
        const before = await kind.count(page)
        await select(page, what)
        await item.focus()
        await page.keyboard.press(key)
        await expect.poll(() => kind.count(page)).toBe(before - 1)
        // Nothing else went: the clips and the points are all there, and the selection is as it was.
        expect(await clipCount(page)).toBe(2)
        expect(await pointCount(page)).toBe(total)
        if (what === 'clips') await expect(page.getByTestId('arrangement')).toHaveAttribute('data-selected-count', '2')
        // One Undo brings the item back, and nothing else changes.
        await page.keyboard.press('Control+z')
        await expect.poll(() => kind.count(page)).toBe(before)
        expect(await clipCount(page)).toBe(2)
        expect(await pointCount(page)).toBe(total)
        expect(errors).toEqual([])
      })
    }
  }
}

for (const what of ['clips', 'points'] as const) {
  test(`the ${what} stay selected after a ruler item went: Delete on the grid then removes them`, async ({ page }) => {
    await start(page)
    await select(page, what)
    await page.getByTestId('arr-key-change').first().focus()
    await page.keyboard.press('Delete')
    await expect.poll(async () => ((await project(page)).key_changes ?? []).length).toBe(0)
    await page.getByTestId('arr-stage').getByTestId('timegrid').focus()
    await page.keyboard.press('Delete')
    if (what === 'clips') await expect.poll(() => clipCount(page)).toBe(0)
    else await expect.poll(() => pointCount(page)).toBe(0)
  })
}

// The only item of its kind: the focus goes to the time grid, where the repeats of the held key arrive.
for (const kind of KINDS) {
  for (const what of ['clips', 'points'] as const) {
    test(`a held Delete on the only ${kind.name} removes it and leaves the ${what} selected`, async ({ page }) => {
      await start(page)
      if (kind.testid === 'arr-marker') {
        const [id] = Object.keys((await project(page)).markers ?? {})
        await run(page, { type: 'arrangement.marker.delete', marker: id })
        await expect.poll(() => kind.count(page)).toBe(1)
      }
      await select(page, what)
      await page.getByTestId(kind.testid).first().focus()
      const before = await kind.count(page)
      for (let i = 0; i < 4; i++) await page.keyboard.down('Delete')
      await page.keyboard.up('Delete')
      await expect.poll(() => kind.count(page)).toBe(before - 1)
      await page.waitForTimeout(300)
      expect(await clipCount(page)).toBe(2)
      expect(await pointCount(page)).toBe(2)
    })
  }
}

test('a held Delete on a marker removes one marker and leaves the selected clips', async ({ page }) => {
  await start(page)
  await select(page, 'clips')
  await page.getByTestId('arr-marker').first().focus()
  await page.keyboard.down('Delete')
  await page.keyboard.down('Delete')
  await page.keyboard.down('Delete')
  await page.keyboard.up('Delete')
  await expect.poll(async () => Object.keys((await project(page)).markers ?? {}).length).toBe(1)
  expect(await clipCount(page)).toBe(2)
})

test('Delete on the grid still removes the selected clips', async ({ page }) => {
  await start(page)
  await select(page, 'clips')
  await page.keyboard.press('Delete')
  await expect.poll(() => clipCount(page)).toBe(0)
})

test('Delete on the grid still removes the selected points', async ({ page }) => {
  await start(page)
  await select(page, 'points')
  await page.keyboard.press('Delete')
  await expect.poll(() => pointCount(page)).toBe(0)
})
