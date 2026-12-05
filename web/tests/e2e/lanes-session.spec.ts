import { expect, test, type Page } from '@playwright/test'
import { engineUp, skipWithoutDevHooks, watch } from './support'

// #1114: the open automation lanes are the project's session's, set by the live commands `view.set_lanes_open`,
// `view.fold_all_lanes` and `view.reopen_lanes`: an agent runs them and the page follows, the state comes back when the project
// reopens, and what the browser's layout kept before then becomes the session's once. Real worklet, engine and core.

test.describe.configure({ timeout: 120_000 })
test.use({ storageState: { cookies: [], origins: [] } })

type Owner = 'master' | { track: string }
interface Shown {
  project: { id: string }
  session: { lanes_open?: Owner[]; lanes_closed?: Owner[] }
}
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): void }).__faulkRun(c), command)
const view = (page: Page) => page.evaluate(() => (window as unknown as { __faulkView(): Shown }).__faulkView())
const rows = (page: Page) => page.getByTestId('track-header')
const ids = (page: Page) => rows(page).evaluateAll((list) => list.map((r) => r.getAttribute('data-track')!))

/** The app on the arrangement with two tracks, each with two lanes, nothing open. */
async function start(page: Page) {
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button', { name: 'Start audio' }).click()
  await engineUp(page, 'Web')
  await skipWithoutDevHooks(page)
  await page.getByTestId('nav-arrangement').click()
  await expect(rows(page)).toHaveCount(1)
  await run(page, { type: 'track.create', kind: 'midi', instrument: 'faulk.drums' })
  await expect(rows(page)).toHaveCount(2)
  const tracks = await ids(page)
  for (const track of tracks) {
    await run(page, { type: 'automation.lane.create', track, target: { mixer: { param: 'gain' } } })
    await run(page, { type: 'automation.lane.create', track, target: { mixer: { param: 'pan' } } })
  }
  return tracks
}

/** The lanes the session files the browser keeps hold (the draft's). */
function savedLanes(page: Page): Promise<unknown[]> {
  return page.evaluate(async () => {
    type Entry = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> }
    const found: unknown[] = []
    const walk = async (dir: Entry) => {
      for await (const entry of dir.values()) {
        if (entry.kind === 'directory') await walk(entry as Entry)
        else if (entry.name === 'session.json') {
          const session = JSON.parse(await (await (entry as FileSystemFileHandle).getFile()).text()) as { lanes_open?: unknown[] }
          if (session.lanes_open) found.push(...session.lanes_open)
        }
      }
    }
    try {
      await walk((await navigator.storage.getDirectory()) as Entry)
    } catch {
      return []
    }
    return found
  })
}

test('an agent opens, folds and reopens the lanes, the page follows, and the project reopens with them', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const tracks = await start(page)
  const [a, b] = tracks as [string, string]
  await expect(page.getByTestId('arr-lane')).toHaveCount(0)

  // An agent opens the lanes of one track: the page shows them and the chevron says so.
  await run(page, { type: 'view.set_lanes_open', owner: { track: a }, open: true })
  await expect(page.getByTestId('arr-lane')).toHaveCount(2)
  await expect(rows(page).first().getByTestId('arr-automation-toggle')).toHaveAttribute('aria-expanded', 'true')
  expect((await view(page)).session.lanes_open).toEqual([{ track: a }])
  await run(page, { type: 'view.set_lanes_open', owner: { track: b }, open: true })
  await expect(page.getByTestId('arr-lane')).toHaveCount(4)

  // The user's chevron goes through the same state.
  await rows(page).nth(1).getByTestId('arr-automation-toggle').click()
  await expect(page.getByTestId('arr-lane')).toHaveCount(2)
  expect((await view(page)).session.lanes_open).toEqual([{ track: a }])
  await rows(page).nth(1).getByTestId('arr-automation-toggle').click()
  await expect(page.getByTestId('arr-lane')).toHaveCount(4)

  // Fold all by command: every lane closes, the session remembers who for "reopen".
  await run(page, { type: 'view.fold_all_lanes' })
  await expect(page.getByTestId('arr-lane')).toHaveCount(0)
  const folded = await view(page)
  expect(folded.session.lanes_open ?? []).toEqual([])
  expect(folded.session.lanes_closed).toEqual([{ track: a }, { track: b }])
  // The page's own entry, "Open the automation lanes again", has the same effect as the command.
  await run(page, { type: 'view.reopen_lanes' })
  await expect(page.getByTestId('arr-lane')).toHaveCount(4)
  expect((await view(page)).session.lanes_closed ?? []).toEqual([])
  // The user's Alt+Shift+A goes through the commands too: fold, then reopen.
  await page.getByTestId('arr-stage').click({ position: { x: 5, y: 5 } })
  await page.keyboard.press('Alt+Shift+A')
  await expect(page.getByTestId('arr-lane')).toHaveCount(0)
  expect((await view(page)).session.lanes_closed).toEqual([{ track: a }, { track: b }])
  await page.keyboard.press('Alt+Shift+A')
  await expect(page.getByTestId('arr-lane')).toHaveCount(4)

  // An owner that does not exist is refused, and nothing moves.
  await run(page, { type: 'view.set_lanes_open', owner: { track: 'trk_0000000000000000000000' }, open: true })
  await expect(page.getByTestId('arr-lane')).toHaveCount(4)

  // The state is written with the session and comes back when the project reopens, before audio starts.
  await run(page, { type: 'view.set_lanes_open', owner: { track: b }, open: false })
  await expect(page.getByTestId('arr-lane')).toHaveCount(2)
  await expect.poll(() => savedLanes(page), { timeout: 30_000 }).toEqual([{ track: a }])
  await page.reload()
  await expect(page.getByTestId('arr-lane')).toHaveCount(2)
  expect((await view(page)).session.lanes_open).toEqual([{ track: a }])
  expect(errors).toEqual([])
})

test('the lanes the browser’s layout kept before become the session’s once, and the layout lets go of them', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const [a, b] = (await start(page)) as [string, string]
  const id = (await view(page)).project.id
  // The draft is in the browser's storage with its project.
  await run(page, { type: 'view.set_lanes_open', owner: { track: a }, open: true })
  await expect.poll(() => savedLanes(page), { timeout: 30_000 }).toEqual([{ track: a }])
  await run(page, { type: 'view.set_lanes_open', owner: { track: a }, open: false })
  await expect.poll(() => savedLanes(page), { timeout: 30_000 }).toEqual([])
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key) !== null, `faulk.layout.${id}`), { timeout: 30_000 }).toBe(true)
  // As an earlier build left it: the layout holds the open lanes and the ones "fold all" closed, the session holds none.
  await page.addInitScript(
    ([project, open, closed]) => {
      if (sessionStorage.getItem('old-lanes')) return
      sessionStorage.setItem('old-lanes', '1')
      const key = `faulk.layout.${project}`
      const layout = JSON.parse(localStorage.getItem(key) ?? '{}') as { memory?: { arrangement?: object } }
      localStorage.setItem(
        key,
        JSON.stringify({ ...layout, memory: { ...layout.memory, arrangement: { ...layout.memory?.arrangement, open: [open], closed: [closed] } } }),
      )
    },
    [id, a, b],
  )
  await page.reload()
  await expect(page.getByTestId('arr-lane')).toHaveCount(2)
  const adopted = (await view(page)).session
  expect(adopted.lanes_open).toEqual([{ track: a }])
  expect(adopted.lanes_closed).toEqual([{ track: b }])
  // The layout no longer holds them: a later change of the session is not undone by an old copy.
  await run(page, { type: 'view.set_lanes_open', owner: { track: a }, open: false })
  await expect(page.getByTestId('arr-lane')).toHaveCount(0)
  await expect
    .poll(() => page.evaluate((key) => JSON.stringify(JSON.parse(localStorage.getItem(key) ?? '{}').memory?.arrangement ?? {}), `faulk.layout.${id}`), {
      timeout: 30_000,
    })
    .not.toMatch(/"open"|"closed"/)
  await page.reload()
  // The page has its project back (the session file's snapping is there before audio starts): nothing was adopted again.
  await expect(page.getByTestId('arr-snap')).toBeVisible()
  await expect(page.getByTestId('arr-lane')).toHaveCount(0)
  await page.getByTestId('engine-state').getByRole('button', { name: 'Start audio' }).click()
  await engineUp(page, 'Web')
  await expect.poll(async () => (await view(page).catch(() => null))?.session.lanes_open ?? null).toEqual(null)
  await expect(page.getByTestId('arr-lane')).toHaveCount(0)
  expect(errors).toEqual([])
})
