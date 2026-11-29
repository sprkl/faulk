import { mkdirSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { engineUp, skipWithoutDevHooks, STRICT_TIMING, watch } from './support'

// #198: tracks folded to one line (session state, `view.fold_track`) and heights by name, one track or all of them, in the
// arrangement. Real worklet, engine and project core. The row a header draws and the row the clips are drawn and hit on
// are read from the page, so that they stay level whatever the mix of heights.

const SHOTS = '../.qa/198-track-heights'
const BAR = 3840

interface Cursor {
  run(command: object): Promise<void>
  view(): Promise<{ project: { tracks: Record<string, { height?: number | null; automation: object }> }; session: { folded?: string[] } }>
}

function core(page: Page): Cursor {
  return {
    run: (command) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): void }).__faulkRun(c), command),
    view: () => page.evaluate(() => (window as unknown as { __faulkView(): never }).__faulkView()),
  }
}

const rows = (page: Page) => page.getByTestId('track-header')
const row = (page: Page, i: number) => rows(page).nth(i)
const ids = (page: Page) => rows(page).evaluateAll((list) => list.map((r) => r.getAttribute('data-track')!))
const heights = (page: Page) => rows(page).evaluateAll((list) => list.map((r) => Math.round(r.getBoundingClientRect().height)))

/** The app on the arrangement with `count` tracks, the engine running, and the dev hooks there. */
async function start(page: Page, count: number) {
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button', { name: 'Start audio' }).click()
  await engineUp(page, 'Web')
  await skipWithoutDevHooks(page)
  await page.getByTestId('nav-arrangement').click()
  await expect(rows(page)).toHaveCount(1)
  await page.evaluate((n) => {
    const run = (window as unknown as { __faulkRun(c: object): void }).__faulkRun
    for (let i = 1; i < n; i++) run({ type: 'track.create', kind: 'midi', instrument: i % 2 ? 'faulk.drums' : 'faulk.osc_synth' })
  }, count)
  await expect(rows(page)).toHaveCount(count)
  return ids(page)
}

/** The folded tracks of the session files the browser keeps (the draft's), sorted. */
function savedFolds(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    type Entry = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> }
    const found: string[] = []
    const walk = async (dir: Entry) => {
      for await (const entry of dir.values()) {
        if (entry.kind === 'directory') await walk(entry as Entry)
        else if (entry.name === 'session.json')
          found.push(...((JSON.parse(await (await (entry as FileSystemFileHandle).getFile()).text()) as { folded?: string[] }).folded ?? []))
      }
    }
    try {
      await walk((await navigator.storage.getDirectory()) as Entry)
    } catch {
      // A file being written: read again at the next poll.
      return []
    }
    return found.sort()
  })
}

/** Puts one clip of two bars on each track, at bar `1 + i`. */
async function clips(page: Page, tracks: string[]) {
  for (const [i, track] of tracks.entries()) await core(page).run({ type: 'clip.create', track, at: { at: 'arrangement', start: i * BAR }, length: 2 * BAR })
  await expect(page.getByTestId('arrangement')).toHaveAttribute('data-block-count', String(tracks.length))
}

/** Every header is level with its clip's cell (the geometry the canvas, the hit test and the cells share), and no control leaves its row. */
async function level(page: Page) {
  const found = await page.evaluate(() => {
    const blocks = JSON.parse(document.querySelector('[data-testid=arrangement]')!.getAttribute('data-blocks')!) as { id: string; track: string }[]
    const out: string[] = []
    for (const header of document.querySelectorAll<HTMLElement>('[data-testid=track-header]')) {
      const r = header.getBoundingClientRect()
      for (const b of blocks.filter((x) => x.track === header.dataset.track)) {
        const cell = document.querySelector(`[data-block="${b.id}"]`)?.getBoundingClientRect()
        if (cell && (cell.top < r.top - 0.5 || cell.bottom > r.bottom + 0.5)) out.push(`clip ${cell.top}-${cell.bottom} outside row ${r.top}-${r.bottom}`)
      }
      for (const child of header.querySelectorAll<HTMLElement>('button, input, [role=meter], .track-name, .kind')) {
        const c = child.getBoundingClientRect()
        if (c.width === 0 || c.height === 0) continue
        if (c.top < r.top - 0.5 || c.bottom > r.bottom + 0.5 || c.left < r.left - 0.5 || c.right > r.right + 0.5)
          out.push(`${child.dataset.testid ?? child.className} ${c.left},${c.top},${c.right},${c.bottom} outside row ${r.left},${r.top},${r.right},${r.bottom}`)
      }
    }
    return out
  })
  expect(found).toEqual([])
}

test('a track folds to one line by its chevron, its key, its menu and an agent, and its lanes come back as they were', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const [a, b, c] = await start(page, 3)
  await clips(page, [a, b, c])
  // The second track shows two lanes.
  await core(page).run({ type: 'automation.lane.create', track: b, target: { mixer: { param: 'gain' } } })
  await core(page).run({ type: 'automation.lane.create', track: b, target: { mixer: { param: 'pan' } } })
  await row(page, 1).getByTestId('arr-automation-toggle').click()
  await expect(page.getByTestId('arr-lane')).toHaveCount(2)
  await page.getByTestId('track-fold').nth(1).hover()
  const thirdBefore = (await row(page, 2).boundingBox())!.y

  // The chevron. One line: name, colour, M, S; the rest is not there; the lanes are not there either.
  const twist = row(page, 1).getByTestId('track-fold')
  await expect(twist).toHaveAttribute('aria-expanded', 'true')
  await expect(twist).toHaveAccessibleName(/^Fold /)
  await twist.click()
  await expect(twist).toHaveAttribute('aria-expanded', 'false')
  await expect(twist).toHaveAccessibleName(/^Unfold /)
  await expect(page.getByTestId('arr-lane')).toHaveCount(0)
  await expect(page.getByTestId('arr-add-lane')).toHaveCount(0)
  expect(await heights(page)).toEqual([44, 22, 44])
  const folded = row(page, 1)
  for (const here of ['track-name', 'arr-mute', 'arr-solo', 'track-grip']) await expect(folded.getByTestId(here)).toBeVisible()
  for (const gone of ['arr-arm', 'arr-meter', 'arr-automation-toggle', 'lane-resize', 'lane-volume']) await expect(folded.getByTestId(gone)).toHaveCount(0)
  expect((await row(page, 2).boundingBox())!.y).toBeLessThan(thirdBefore)
  await level(page)
  expect((await core(page).view()).session.folded).toEqual([b])
  // Nothing was recorded: the last edit is still the lane's, and the height is untouched.
  expect((await core(page).view()).project.tracks[b!]!.height ?? null).toBeNull()

  // Its M and S work, and an armed track keeps saying so.
  await folded.getByTestId('arr-mute').click()
  await expect(folded.getByTestId('arr-mute')).toHaveAttribute('aria-pressed', 'true')
  await folded.getByTestId('arr-mute').click()
  await core(page).run({ type: 'track.arm', track: b, armed: true })
  await expect(folded.getByTestId('arr-arm')).toBeVisible()
  await level(page)
  await folded.getByTestId('arr-arm').focus()
  await page.keyboard.press('Enter')
  await expect(folded.getByTestId('arr-arm')).toHaveCount(0)
  await expect(folded.getByTestId('arr-track')).toBeFocused()

  // Renamed on its one line, without leaving it.
  await folded.getByTestId('arr-track').focus()
  await page.keyboard.press('F2')
  await expect(folded.locator('input.rename')).toBeFocused()
  await level(page)
  await page.keyboard.press('Escape')

  // The key, on the selected track; a held key does not flip it again.
  await folded.getByTestId('arr-track').click()
  await page.keyboard.press('Alt+KeyL')
  await expect(twist).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByTestId('arr-lane')).toHaveCount(2)
  expect(await heights(page)).toEqual([44, 44, 44])
  await page.keyboard.down('Alt')
  await page.keyboard.down('KeyL')
  await page.keyboard.down('KeyL')
  await page.keyboard.down('KeyL')
  await page.keyboard.up('KeyL')
  await page.keyboard.up('Alt')
  await expect(twist).toHaveAttribute('aria-expanded', 'false')

  // The menu of the row.
  await folded.click({ button: 'right', position: { x: 60, y: 10 } })
  await page.getByTestId('ctx-fold').click()
  await expect(twist).toHaveAttribute('aria-expanded', 'true')

  // An agent, and all tracks at once, from the key then the More menu.
  await core(page).run({ type: 'view.fold_track', track: c, folded: true })
  await expect(row(page, 2)).toHaveAttribute('data-folded', 'true')
  await page.keyboard.press('Alt+Shift+KeyL')
  await expect.poll(() => heights(page)).toEqual([22, 22, 22])
  await expect(page.getByTestId('arr-said')).toContainText('All tracks folded')
  await level(page)
  await page.keyboard.press('Alt+Shift+KeyL')
  await expect.poll(() => heights(page)).toEqual([44, 44, 44])
  await page.getByTestId('arr-more').click()
  await expect(page.getByTestId('ctx-more-unfold-all')).toBeDisabled()
  await page.getByTestId('ctx-more-fold-all').click()
  await expect.poll(() => heights(page)).toEqual([22, 22, 22])
  await page.getByTestId('arr-more').click()
  await page.getByTestId('ctx-more-unfold-all').click()
  await expect(page.getByTestId('arr-lane')).toHaveCount(2)

  // Undo never sees a fold: it takes back the last edit, the mute switched off above.
  await core(page).run({ type: 'view.fold_track', track: a, folded: true })
  await page.keyboard.press('Control+z')
  await expect(row(page, 1).getByTestId('arr-mute')).toHaveAttribute('aria-pressed', 'true')
  await expect(row(page, 0)).toHaveAttribute('data-folded', 'true')
  expect(errors).toEqual([])
})

test('the fold is found again after a reload, a deleted track leaves nothing, and Automate unfolds', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const [a, b, c] = await start(page, 3)
  await core(page).run({ type: 'automation.lane.create', track: a, target: { mixer: { param: 'gain' } } })
  await row(page, 0).getByTestId('arr-automation-toggle').click()
  await expect(page.getByTestId('arr-lane')).toHaveCount(1)
  await core(page).run({ type: 'track.set_height', track: c, height: 120 })
  await row(page, 0).getByTestId('track-fold').click()
  await row(page, 2).getByTestId('track-fold').click()
  expect(await heights(page)).toEqual([22, 44, 22])
  // The folds reach the draft's `.faulk/session.json` by themselves: no edit of the project follows them.
  await expect.poll(() => savedFolds(page), { timeout: 30_000 }).toEqual([a, c].sort())
  await page.reload()
  await expect(rows(page)).toHaveCount(3)
  await expect.poll(() => heights(page)).toEqual([22, 44, 22])
  // A command needs the engine (as M and S do). Unfolded, each has what it had: the lanes, the height.
  await page.getByTestId('engine-state').getByRole('button', { name: 'Start audio' }).click()
  await engineUp(page, 'Web')
  expect(await heights(page)).toEqual([22, 44, 22])
  await row(page, 2).getByTestId('track-fold').click()
  await expect.poll(() => heights(page)).toEqual([22, 44, 120])
  await row(page, 0).getByTestId('track-fold').click()
  await expect(page.getByTestId('arr-lane')).toHaveCount(1)

  // A folded track whose automation is asked for from the mixer unfolds and shows it; the master's request folds nothing.
  await row(page, 0).getByTestId('track-fold').click()
  await expect(page.getByTestId('arr-lane')).toHaveCount(0)
  await page.getByTestId('nav-mixer').click()
  await page.getByTestId('mixer-automate-gain').first().click()
  await expect(page.getByTestId('arrangement')).toBeVisible()
  await expect(row(page, 0)).not.toHaveAttribute('data-folded', 'true')
  await expect(page.getByTestId('arr-lane')).toHaveCount(1)

  // A deleted track leaves nothing in the session; undone, it comes back unfolded.
  await row(page, 1).getByTestId('track-fold').click()
  await expect(row(page, 1)).toHaveAttribute('data-folded', 'true')
  await core(page).run({ type: 'track.delete', track: b })
  await expect(rows(page)).toHaveCount(2)
  expect((await core(page).view()).session.folded ?? []).toEqual([])
  await core(page).run({ type: 'history.undo' })
  await expect(rows(page)).toHaveCount(3)
  expect(await heights(page)).toEqual([44, 44, 120])
  expect(errors).toEqual([])
})

test('heights by name: the keys, the menu, the handle that holds, and all tracks in one undo', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const tracks = await start(page, 4)
  await clips(page, tracks)
  await row(page, 1).getByTestId('arr-track').click()
  // The keys step through compact, normal and large; the ends say so.
  const said = page.getByTestId('arr-said')
  await page.keyboard.press('Alt+Period')
  await expect.poll(() => heights(page)).toEqual([44, 96, 44, 44])
  await expect(said).toContainText('large height')
  await page.keyboard.press('Alt+Period')
  await expect(said).toContainText('already large')
  await level(page)
  await page.keyboard.press('Alt+Comma')
  await page.keyboard.press('Alt+Comma')
  await expect.poll(() => heights(page)).toEqual([44, 28, 44, 44])
  await page.keyboard.press('Alt+Comma')
  await expect(said).toContainText('already compact')
  await level(page)
  // Normal is no height of its own: the density decides.
  await page.keyboard.press('Alt+Period')
  expect((await core(page).view()).project.tracks[tracks[1]!]!.height ?? null).toBeNull()
  // Folded: shorter says so, taller unfolds and changes no height.
  await page.keyboard.press('Alt+KeyL')
  await page.keyboard.press('Alt+Comma')
  await expect(said).toContainText('already folded')
  await page.keyboard.press('Alt+Period')
  await expect.poll(() => heights(page)).toEqual([44, 44, 44, 44])

  // The menu: the current height is checked; a height picked on a folded track unfolds it.
  await row(page, 2).getByTestId('track-fold').click()
  await row(page, 2).click({ button: 'right', position: { x: 60, y: 10 } })
  await page.getByTestId('ctx-height').click()
  await expect(page.getByTestId('ctx-height-normal')).toContainText('✓')
  await expect(page.getByTestId('ctx-height-large')).not.toContainText('✓')
  await page.getByTestId('ctx-height-large').click()
  await expect.poll(() => heights(page)).toEqual([44, 44, 96, 44])

  // The handle holds at the compact, the normal and the large height, 3 px around, and nowhere else.
  const handle = row(page, 0).getByTestId('lane-resize')
  const box = (await handle.boundingBox())!
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (const [dy, height] of [
    [2, 44],
    [20, 64],
    [50, 96],
    [55, 96],
    [56, 100],
    [-15, 28],
  ] as const) {
    await page.mouse.move(x, y + dy)
    await expect(row(page, 0)).toHaveAttribute('data-height', String(height))
  }
  await page.mouse.move(x, y + 50)
  // Folded by an agent under the pointer: the drag ends with nothing changed, and unfolding shows the project's height.
  await core(page).run({ type: 'view.fold_track', track: tracks[0], folded: true })
  await expect(row(page, 0)).toHaveAttribute('data-height', '22')
  await page.mouse.move(x, y + 80)
  await page.mouse.up()
  await core(page).run({ type: 'view.fold_track', track: tracks[0], folded: false })
  await expect(row(page, 0)).toHaveAttribute('data-height', '44')

  // All tracks: the folded one stays folded, the heights are one history entry, undone at once.
  await core(page).run({ type: 'track.set_height', track: tracks[3], height: 150 })
  await row(page, 1).getByTestId('track-fold').click()
  await page.getByTestId('arr-more').click()
  await page.getByTestId('ctx-more-heights').click()
  await page.getByTestId('ctx-height-all-compact').click()
  await expect.poll(() => heights(page)).toEqual([28, 22, 28, 28])
  await expect(said).toContainText('All tracks: compact height')
  await level(page)
  await page.keyboard.press('Control+z')
  await expect.poll(() => heights(page)).toEqual([44, 22, 96, 150])
  await page.keyboard.press('Control+Shift+z')
  await expect.poll(() => heights(page)).toEqual([28, 22, 28, 28])
  // From the row's menu too.
  await row(page, 0).click({ button: 'right', position: { x: 60, y: 10 } })
  await page.getByTestId('ctx-height').click()
  await page.getByTestId('ctx-height-all').click()
  await page.getByTestId('ctx-height-all-normal').click()
  await expect.poll(() => heights(page)).toEqual([44, 22, 44, 44])
  // Another author's group is open (an agent's turn): refused out loud, nothing half done.
  await page.evaluate(() => (window as unknown as { __faulkRun(c: object): void }).__faulkRun({ type: 'history.begin_group' }))
  await page.getByTestId('arr-more').click()
  await page.getByTestId('ctx-more-heights').click()
  await page.getByTestId('ctx-height-all-large').click()
  await expect(page.getByTestId('refusal-toast')).toBeVisible()
  expect(await heights(page)).toEqual([44, 22, 44, 44])
  await core(page).run({ type: 'history.end_group' })
  expect(errors).toEqual([])
})

test('a track the launch grid holds keeps its way back on its one line', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const [a, b] = await start(page, 2)
  await core(page).run({ type: 'clip.create', track: a, at: { at: 'arrangement', start: 0 }, length: 4 * BAR })
  await core(page).run({ type: 'scene.create' })
  const scene = await page.evaluate(
    () => Object.keys((window as unknown as { __faulkView(): { project: { scenes: object } } }).__faulkView().project.scenes)[0]!,
  )
  await core(page).run({ type: 'clip.create', track: a, at: { at: 'slot', scene } })
  await core(page).run({ type: 'launch.scene', scene })
  const back = row(page, 0).getByTestId('arr-back-track')
  await expect(back).toBeVisible({ timeout: 15_000 })
  for (const [track, folded] of [
    [a, true],
    [a, false],
    [b, true],
  ] as const) {
    await core(page).run({ type: 'view.fold_track', track, folded })
    await level(page)
    await expect(back).toBeVisible()
  }
  await core(page).run({ type: 'view.fold_track', track: a, folded: true })
  await core(page).run({ type: 'track.arm', track: a, armed: true })
  await level(page)
  await core(page).run({ type: 'view.fold_track', track: a, folded: false })
  await core(page).run({ type: 'track.set_height', track: a, height: 28 })
  await level(page)
  await core(page).run({ type: 'view.fold_track', track: a, folded: true })
  await back.click()
  await expect(back).toHaveCount(0)
  expect(errors).toEqual([])
})

test('the clips are drawn, hit, moved and boxed at the place of their row, over mixed and folded rows', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const tracks = await start(page, 4)
  await clips(page, tracks)
  await core(page).run({ type: 'track.set_height', track: tracks[0], height: 28 })
  await core(page).run({ type: 'track.set_height', track: tracks[2], height: 130 })
  await core(page).run({ type: 'view.fold_track', track: tracks[1], folded: true })
  await expect.poll(() => heights(page)).toEqual([28, 22, 130, 44])
  await level(page)
  type Placed = { id: string; track: string; row: number; start: number }
  const blocks = async () => JSON.parse((await page.getByTestId('arrangement').getAttribute('data-blocks'))!) as Placed[]
  const selection = async () => JSON.parse((await page.getByTestId('arrangement').getAttribute('data-selection'))!) as string[]
  const cell = async (id: string) => (await page.locator(`[data-block="${id}"]`).boundingBox())!
  const of = async (track: string) => (await blocks()).find((b) => b.track === track)!
  const grid = (await page.getByTestId('arr-stage').boundingBox())!

  // A click on each clip selects that clip.
  for (const track of tracks) {
    const b = await of(track)
    const at = await cell(b.id)
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2)
    expect(await selection()).toEqual([b.id])
  }
  // The canvas has the clip's colour at the cell of the folded row's clip, and not on the free ground beside it.
  const inked = async (x: number, y: number) =>
    page.evaluate(
      ([px, py]) => {
        const canvas = document.querySelector<HTMLCanvasElement>('[data-testid=arr-stage] canvas')!
        const box = canvas.getBoundingClientRect()
        const k = canvas.width / box.width
        return [...canvas.getContext('2d')!.getImageData(Math.round((px! - box.left) * k), Math.round((py! - box.top) * k), 1, 1).data].join()
      },
      [x, y] as const,
    )
  const low = await cell((await of(tracks[1]!)).id)
  const y = low.y + low.height - 4
  expect(await inked(low.x + low.width / 2, y)).not.toBe(await inked(low.x + low.width + 40, y))

  // A clip dragged from the folded row onto the tall one lands on the tall one's track.
  const moving = await of(tracks[1]!)
  const from = await cell(moving.id)
  const tall = (await row(page, 2).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  // Past the clip already there (bars 3 to 4): five bars right.
  const perBar = (await cell((await of(tracks[2]!)).id)).x - from.x
  await page.mouse.move(from.x + from.width / 2 + 5 * perBar, tall.y + tall.height - 6, { steps: 8 })
  await page.mouse.up()
  const onTrack = async (i: number) => (await blocks()).filter((b) => b.track === tracks[i]).length
  await expect.poll(() => onTrack(2)).toBe(2)
  expect(await onTrack(1)).toBe(0)
  await page.keyboard.press('Control+z')
  await expect.poll(() => onTrack(1)).toBe(1)

  // A box around the folded and the tall rows takes their clips only.
  const last = await of(tracks[3]!)
  const right = (await cell(last.id)).x + (await cell(last.id)).width + 60
  const header = (await row(page, 1).boundingBox())!
  await page.mouse.move(right, tall.y + tall.height - 8)
  await page.mouse.down()
  await page.mouse.move(grid.x + 2, header.y + 8, { steps: 8 })
  await page.mouse.up()
  expect([...(await selection())].sort()).toEqual([(await of(tracks[1]!)).id, (await of(tracks[2]!)).id].sort())

  // The free cursor and the keyboard walk the rows at their places.
  await page.locator(`[data-block="${(await of(tracks[0]!)).id}"]`).focus()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('arr-cursor')).toBeFocused()
  for (let i = 1; i < 4; i++) {
    await page.keyboard.press('ArrowDown')
    const [cursor, head] = [(await page.getByTestId('arr-cursor').boundingBox())!, (await row(page, i).boundingBox())!]
    expect(cursor.y).toBeGreaterThanOrEqual(head.y)
    expect(cursor.y + cursor.height).toBeLessThanOrEqual(head.y + head.height)
  }
  // Folded, then scrolled to the end and all folded: the window never shows past the rows.
  await page.keyboard.press('Alt+Shift+KeyL')
  await expect.poll(async () => Number(await page.getByTestId('arr-stage').getAttribute('data-scroll-y'))).toBe(0)
  expect(errors).toEqual([])
})

test('a track folded while its lane is in use lets go of it: points, value field, ramp, drag, focus', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const [a] = await start(page, 2)
  await core(page).run({ type: 'automation.lane.create', track: a, target: { mixer: { param: 'gain' } } })
  await row(page, 0).getByTestId('arr-automation-toggle').click()
  const lane = page.getByTestId('arr-lane')
  await expect(lane).toHaveCount(1)
  const laneId = (await lane.getAttribute('data-lane'))!
  await core(page).run({
    type: 'automation.points.add',
    lane: laneId,
    points: [
      { tick: 0, value: 0, shape: 'linear' },
      { tick: 2 * BAR, value: -6, shape: 'linear' },
    ],
  })
  const points = async () => Object.keys((await core(page).view()).project.tracks[a!]!.automation as object).length
  const count = () => lane.getAttribute('data-points')
  if ((await count()) !== '2') throw new Error(`points: ${await count()}`)
  const fold = (folded: boolean) => core(page).run({ type: 'view.fold_track', track: a, folded })
  const cell = page.locator(`[data-point-lane="${laneId}"]`)

  // Points selected and the keyboard on one of them: folded, the keyboard is on the track's name, and Delete removes no point.
  await cell.first().focus()
  await page.keyboard.press('End')
  await fold(true)
  await expect(lane).toHaveCount(0)
  await expect(row(page, 0).getByTestId('arr-track')).toBeFocused()
  await page.getByTestId('arr-stage').getByTestId('timegrid').focus()
  await page.keyboard.press('Delete')
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Delete')
  await fold(false)
  await expect(lane).toHaveAttribute('data-points', '2')

  // A value field open on a point.
  await lane.getByTestId('arr-lane-point').click()
  await expect(page.locator('input:focus')).toHaveCount(1)
  await page.keyboard.type('-12')
  await fold(true)
  await expect(page.locator('.value-field, [data-testid=arr-value-editor]')).toHaveCount(0)
  await fold(false)
  await expect(lane).toHaveAttribute('data-points', '2')

  // The ramp dialog.
  await lane.getByTestId('arr-lane-ramp').click()
  await expect(page.locator('[aria-modal=true]')).toHaveCount(1)
  await fold(true)
  await expect(page.locator('[aria-modal=true]')).toHaveCount(0)
  await expect(row(page, 0).getByTestId('arr-track')).toBeFocused()
  await fold(false)
  await expect(page.locator('[aria-modal=true]')).toHaveCount(0)

  // A point being dragged.
  const at = (await cell.last().boundingBox())!
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
  await page.mouse.down()
  await page.mouse.move(at.x + 60, at.y + 10, { steps: 4 })
  await expect(page.getByTestId('arr-stage')).toHaveAttribute('data-gesture', 'point moved')
  await fold(true)
  await expect(page.getByTestId('arr-stage')).not.toHaveAttribute('data-gesture', /.*/)
  await page.mouse.up()
  await fold(false)
  await expect(lane).toHaveAttribute('data-points', '2')
  const ticks = await page.evaluate(
    ([t, l]) => {
      const view = (
        window as unknown as { __faulkView(): { project: { tracks: Record<string, { automation: Record<string, { points: object }> }> } } }
      ).__faulkView()
      return Object.keys(view.project.tracks[t!]!.automation[l!]!.points)
    },
    [a, laneId] as const,
  )
  expect(ticks).toEqual(['0', String(2 * BAR)])
  // A box being drawn on the lane.
  const head = (await lane.boundingBox())!
  const stage = (await page.getByTestId('arr-stage').boundingBox())!
  await page.mouse.move(stage.x + stage.width - 100, head.y + head.height / 2)
  await page.mouse.down()
  await page.mouse.move(stage.x + stage.width - 200, head.y + head.height / 2 + 10, { steps: 4 })
  await expect(page.getByTestId('arr-stage')).toHaveAttribute('data-gesture', 'box moved')
  await fold(true)
  await expect(page.getByTestId('arr-stage')).not.toHaveAttribute('data-gesture', /.*/)
  await page.mouse.up()
  expect(await points()).toBe(1)
  // The focus on a control the fold takes away (the row's meter or Rec) goes to the name as well.
  await fold(false)
  await row(page, 0).getByTestId('arr-arm').focus()
  await fold(true)
  await expect(row(page, 0).getByTestId('arr-track')).toBeFocused()
  expect(errors).toEqual([])
})

for (const theme of ['dark', 'light'] as const) {
  for (const width of [1440, 1100]) {
    test(`mixed heights at ${width} px in the ${theme} theme: nothing leaves its row, in English and in French`, async ({ page }) => {
      const { errors } = watch(page)
      await page.setViewportSize({ width, height: 900 })
      const tracks = await start(page, 6)
      await clips(page, tracks)
      await core(page).run({ type: 'view.set_theme', theme })
      const sizes = [null, 28, 44, 96, 176]
      for (const [i, height] of sizes.entries()) await core(page).run({ type: 'track.set_height', track: tracks[i], height })
      await core(page).run({ type: 'track.rename', track: tracks[0], name: 'A very long name for a track that is folded' })
      await core(page).run({ type: 'track.rename', track: tracks[1], name: 'A very long name for a track that is compact' })
      await core(page).run({ type: 'view.fold_track', track: tracks[0], folded: true })
      await core(page).run({ type: 'view.fold_track', track: tracks[5], folded: true })
      await core(page).run({ type: 'track.arm', track: tracks[5], armed: true })
      await core(page).run({ type: 'mixer.set_solo', track: tracks[1], solo: true })
      await expect.poll(() => heights(page)).toEqual([22, 28, 44, 96, 176, 22])
      await level(page)
      // On hover the volume shows: still nothing leaves the row.
      for (let i = 0; i < tracks.length; i++) {
        await row(page, i).hover()
        await level(page)
      }
      mkdirSync(SHOTS, { recursive: true })
      await page.mouse.move(width - 20, 20)
      await page.screenshot({ path: `${SHOTS}/${theme}-${width}.png` })
      // French: the same rows, the menus and their longer labels inside the window.
      await page.getByTestId('project-menu').click()
      await page.getByTestId('menu-lang-fr').click()
      await expect(row(page, 0).getByTestId('track-fold')).toHaveAccessibleName(/^Déplier /)
      await level(page)
      await page.getByTestId('arr-more').click()
      await expect(page.getByTestId('ctx-more-heights')).toContainText('Hauteur de toutes les pistes…')
      const menu = (await page.getByTestId('context-menu').boundingBox())!
      expect(menu.x).toBeGreaterThanOrEqual(0)
      expect(menu.x + menu.width).toBeLessThanOrEqual(width)
      expect(menu.y + menu.height).toBeLessThanOrEqual(900)
      await page.screenshot({ path: `${SHOTS}/${theme}-${width}-fr-menu.png` })
      await page.keyboard.press('Escape')
      await row(page, 1).click({ button: 'right', position: { x: 60, y: 10 } })
      await page.screenshot({ path: `${SHOTS}/${theme}-${width}-fr-row-menu.png` })
      await expect(page.getByTestId('ctx-fold')).toContainText('Replier')
      await page.getByTestId('ctx-height').click()
      await expect(page.getByTestId('ctx-height-compact')).toHaveText(/Compacte/)
      await page.keyboard.press('Escape')
      expect(errors).toEqual([])
    })
  }
}

test('32 tracks of mixed heights scroll at the screen’s pace', async ({ page }) => {
  test.setTimeout(120_000)
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const tracks = await start(page, 32)
  await page.evaluate(
    ([list, bar]) => {
      const run = (window as unknown as { __faulkRun(c: object): void }).__faulkRun
      for (const [i, track] of (list as string[]).entries()) {
        for (let k = 0; k < 8; k++) run({ type: 'clip.create', track, at: { at: 'arrangement', start: k * 2 * Number(bar) }, length: 2 * Number(bar) })
        run({ type: 'track.set_height', track, height: [null, 28, 64, 96, 176][i % 5] })
        if (i % 4 === 0) run({ type: 'automation.lane.create', track, target: { mixer: { param: 'gain' } } })
        if (i % 6 === 5) run({ type: 'view.fold_track', track, folded: true })
      }
    },
    [tracks, BAR] as const,
  )
  const noted = await page.evaluate(() => {
    const view = (window as unknown as { __faulkView(): { project: { tracks: Record<string, { clips: Record<string, object> }> } } }).__faulkView()
    const run = (window as unknown as { __faulkRun(c: object): void }).__faulkRun
    let n = 0
    for (const track of Object.values(view.project.tracks)) {
      for (const clip of Object.keys(track.clips)) {
        run({
          type: 'clip.notes.add',
          clip,
          notes: Array.from({ length: 16 }, (_, j) => ({ pitch: 40 + ((j * 7) % 24), start: j * 480, length: 360, velocity: 100 })),
        })
        n++
      }
    }
    return n
  })
  expect(noted).toBe(32 * 8)
  for (const i of [0, 4, 8]) await row(page, i).getByTestId('arr-automation-toggle').click()
  await expect(page.getByTestId('arr-lane')).toHaveCount(3)
  expect(new Set(await heights(page)).size).toBe(6)
  // The whole song in sight: every clip of every row in the window is drawn.
  await page.getByTestId('arr-fit-song').click()

  const sweep = () =>
    page.evaluate(
      () =>
        new Promise<{ intervals: number[]; draws: number[]; top: number }>((done) => {
          const stage = document.querySelector<HTMLElement>('[data-testid=arr-stage]')!
          const grid = stage.querySelector<HTMLElement>('[data-testid=timegrid]')!
          const intervals: number[] = []
          const draws: number[] = []
          let [frame, last, top, seen] = [0, 0, 0, -1]
          // Between two frames, as the browser delivers a wheel: down for half of them, up for the other half.
          const channel = new MessageChannel()
          channel.port1.onmessage = () => stage.dispatchEvent(new WheelEvent('wheel', { deltaY: frame <= 180 ? 11 : -11, bubbles: true, cancelable: true }))
          const step = (now: number) => {
            if (last) intervals.push(now - last)
            last = now
            const drawn = Number(grid.dataset.drawCount)
            if (drawn !== seen) draws.push(Number(grid.dataset.drawMs) + Number(grid.dataset.bodyMs ?? 0))
            seen = drawn
            top = Math.max(top, Number(stage.dataset.scrollY))
            if (frame >= 360) return done({ intervals, draws: draws.slice(1), top })
            channel.port2.postMessage(0)
            frame++
            requestAnimationFrame(step)
          }
          requestAnimationFrame(step)
        }),
    )
  // A first pass warms the page; the second is measured.
  await sweep()
  const result = await sweep()
  const sorted = (values: number[]) => [...values].sort((x, y) => x - y)
  const p95 = (values: number[]) => sorted(values)[Math.floor(values.length * 0.95)]!
  const mean = (values: number[]) => values.reduce((x, y) => x + y, 0) / values.length
  const slow = result.intervals.filter((ms) => ms > 20).length / result.intervals.length
  console.log(
    `timing: ${STRICT_TIMING ? 'STRICT' : 'ceiling'} 32 tracks of mixed heights, vertical scroll: ${result.intervals.length} frames, interval mean ${mean(result.intervals).toFixed(2)} ms (${(1000 / mean(result.intervals)).toFixed(1)} fps), p95 ${p95(result.intervals).toFixed(2)} ms, worst ${Math.max(...result.intervals).toFixed(2)} ms, ${(slow * 100).toFixed(1)} % over 20 ms; draw (${result.draws.length} frames) mean ${mean(result.draws).toFixed(2)} ms, p95 ${p95(result.draws).toFixed(2)} ms; furthest ${Math.round(result.top)} px`,
  )
  expect(result.top).toBeGreaterThan(1000)
  expect(result.draws.length).toBeGreaterThan(300)
  // As `timegrid.spec.ts`: the frame's pace is the machine's, held in strict mode; the cost of a draw is held everywhere.
  if (STRICT_TIMING) {
    expect(mean(result.intervals)).toBeLessThan(17.5)
    expect(slow).toBeLessThan(0.05)
  }
  expect(p95(result.draws)).toBeLessThan(STRICT_TIMING ? 4 : 12)

  // Every height at once, on 32 tracks: one action the hand does not wait for.
  const spent = await page.evaluate(async () => {
    document.querySelector<HTMLElement>('[data-testid=arr-more]')!.click()
    await new Promise((done) => requestAnimationFrame(done))
    document.querySelector<HTMLElement>('[data-testid=ctx-more-heights]')!.click()
    await new Promise((done) => requestAnimationFrame(done))
    const from = performance.now()
    document.querySelector<HTMLElement>('[data-testid=ctx-height-all-compact]')!.click()
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    return performance.now() - from
  })
  console.log(`timing: the compact height on 32 tracks: ${spent.toFixed(0)} ms to the next frame`)
  expect(new Set(await heights(page))).toEqual(new Set([22, 28]))
  expect(spent).toBeLessThan(2_000)
  expect(errors).toEqual([])
})
