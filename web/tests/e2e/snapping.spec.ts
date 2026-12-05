import { mkdirSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { engineUp, skipWithoutDevHooks, watch } from './support'

// #194: the snapping is the project's session's (`view.set_snap`), one setting per view; Ctrl puts it aside everywhere; the
// section markers are dragged on the ruler by it, added where the ruler is clicked, and listed. Real worklet, engine and core.

test.describe.configure({ timeout: 120_000 })
test.use({ storageState: { cookies: [], origins: [] } })

const SHOTS = '../.qa/194-snapping'
const BAR = 3840
const BEAT = 960
const BAR_6_8 = 2880

interface Shown {
  project: { id: string; markers?: Record<string, { tick: number; name: string }> }
  session: { snap?: { arrangement: string; piano_roll: string } }
}
const run = (page: Page, command: object) => page.evaluate((c) => (window as unknown as { __faulkRun(c: object): void }).__faulkRun(c), command)
const view = (page: Page) => page.evaluate(() => (window as unknown as { __faulkView(): Shown }).__faulkView())
const snaps = async (page: Page) => (await view(page)).session.snap ?? null
const ticks = async (page: Page) =>
  Object.values((await view(page)).project.markers ?? {})
    .map((m) => m.tick)
    .sort((a, b) => a - b)
const marker = (page: Page, name: string) => page.getByTestId('arr-marker').filter({ hasText: name })

async function start(page: Page) {
  await page.goto('/app')
  await page.getByTestId('engine-state').getByRole('button').first().click()
  await engineUp(page, 'Web')
  await skipWithoutDevHooks(page)
  await page.getByTestId('nav-arrangement').click()
  const grid = page.getByTestId('arr-stage').getByTestId('timegrid')
  await expect.poll(async () => Number(await grid.getAttribute('data-draw-count'))).toBeGreaterThan(0)
}

/** Where a tick is on the page, and the ruler's height of the markers. */
async function ruler(page: Page) {
  const box = (await page.getByTestId('arr-stage').boundingBox())!
  const grid = page.getByTestId('arr-stage').getByTestId('timegrid')
  const ppt = Number(await grid.getAttribute('data-px-per-tick'))
  const scroll = Number(await grid.getAttribute('data-scroll-tick'))
  return { x: (tick: number) => box.x + (tick - scroll) * ppt, y: box.y + 21, top: box.y + 6, ppt, box }
}

/** Drags the marker `name` by `dx` ticks (pressed 4 px in its button); `key` held, `hold` called before the release. */
async function drag(page: Page, name: string, dx: number, options: { key?: string; hold?: () => Promise<void>; cancel?: boolean } = {}) {
  const r = await ruler(page)
  const box = (await marker(page, name).boundingBox())!
  const from = { x: box.x + 4, y: box.y + box.height / 2 }
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  if (options.key) await page.keyboard.down(options.key)
  await page.mouse.move(from.x + (dx * r.ppt) / 2, from.y, { steps: 4 })
  await page.mouse.move(from.x + dx * r.ppt, from.y, { steps: 4 })
  await options.hold?.()
  if (options.cancel) await page.keyboard.press('Escape')
  await page.mouse.up()
  if (options.key) await page.keyboard.up(options.key)
}

/** The snaps of the session files the browser keeps (the draft's). */
function savedSnaps(page: Page): Promise<unknown[]> {
  return page.evaluate(async () => {
    type Entry = FileSystemDirectoryHandle & { values(): AsyncIterable<FileSystemHandle> }
    const found: unknown[] = []
    const walk = async (dir: Entry) => {
      for await (const entry of dir.values()) {
        if (entry.kind === 'directory') await walk(entry as Entry)
        else if (entry.name === 'session.json') {
          const session = JSON.parse(await (await (entry as FileSystemFileHandle).getFile()).text()) as { snap?: unknown }
          if (session.snap) found.push(session.snap)
        }
      }
    }
    try {
      await walk((await navigator.storage.getDirectory()) as Entry)
    } catch {
      // A file being written: read again at the next poll.
      return []
    }
    return found
  })
}

test('the snapping is the session’s: one per view, not undone, kept over a reload, set before audio and by an agent', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  expect(await snaps(page)).toBeNull()
  await expect(page.getByTestId('arr-snap')).toHaveValue('auto')
  await run(page, { type: 'arrangement.marker.add', tick: 0, name: 'Intro' })
  await page.getByTestId('arr-snap').selectOption('half-bar')
  await page.getByTestId('panel-piano-roll').click()
  await page.getByTestId('roll-create-clip').click()
  await page.getByTestId('roll-snap').selectOption('eighth-triplet')
  const set = { arrangement: 'half-bar', piano_roll: 'eighth-triplet' }
  expect(await snaps(page)).toEqual(set)
  // Undo takes the clip back, then the marker: never the setting.
  await page.keyboard.press('Control+z')
  await page.keyboard.press('Control+z')
  await expect.poll(() => ticks(page)).toEqual([])
  expect(await snaps(page)).toEqual(set)
  await page.keyboard.press('Control+y')
  await page.keyboard.press('Control+y')

  // Back after a reload, from the session file, before audio starts; and it can be changed there.
  await expect.poll(() => savedSnaps(page), { timeout: 30_000 }).toEqual([set])
  await page.reload()
  await expect(page.getByTestId('arr-snap')).toHaveValue('half-bar')
  await page.getByTestId('arr-snap').selectOption('beat')
  await expect(page.getByTestId('arr-snap')).toHaveValue('beat')
  expect(await snaps(page)).toEqual({ ...set, arrangement: 'beat' })
  await page.getByTestId('engine-state').getByRole('button').first().click()
  await engineUp(page, 'Web')
  await expect(page.getByTestId('arr-snap')).toHaveValue('beat')
  await page.getByTestId('panel-piano-roll').click()
  await expect(page.getByTestId('roll-snap')).toHaveValue('eighth-triplet')

  // An agent's command shows in both views; a triplet in the arrangement is refused and changes nothing.
  await run(page, { type: 'view.set_snap', view: 'arrangement', snap: 'off' })
  await run(page, { type: 'view.set_snap', view: 'piano_roll', snap: 'bar' })
  await expect(page.getByTestId('arr-snap')).toHaveValue('off')
  await expect(page.getByTestId('roll-snap')).toHaveValue('bar')
  expect(errors).toEqual([])
  await run(page, { type: 'view.set_snap', view: 'arrangement', snap: 'eighth-triplet' })
  await expect(page.getByTestId('arr-snap')).toHaveValue('off')
})

test('a setting the browser’s layout kept before becomes the session’s, and never comes back over a later Auto', async ({ page }) => {
  const { errors } = watch(page)
  await start(page)
  await run(page, { type: 'arrangement.marker.add', tick: 0, name: 'Intro' })
  // The draft is in the browser's storage with its project.
  const id = (await view(page)).project.id
  await run(page, { type: 'view.set_snap', view: 'arrangement', snap: 'bar' })
  await expect.poll(() => savedSnaps(page), { timeout: 30_000 }).toHaveLength(1)
  await run(page, { type: 'view.set_snap', view: 'arrangement', snap: 'auto' })
  await expect.poll(() => savedSnaps(page), { timeout: 30_000 }).toHaveLength(0)
  // As an earlier build left it: the layout holds the snap, the session does not. Written once, before the page reads it.
  await page.addInitScript((project) => {
    if (sessionStorage.getItem('old-layout')) return
    sessionStorage.setItem('old-layout', '1')
    const key = `faulk.layout.${project}`
    const layout = JSON.parse(localStorage.getItem(key) ?? '{}') as { memory?: object }
    localStorage.setItem(key, JSON.stringify({ ...layout, memory: { ...layout.memory, 'arrangement-snap': 'half-beat', 'piano-roll-snap': 'bogus' } }))
  }, id)
  await page.reload()
  await expect(page.getByTestId('arr-snap')).toHaveValue('half-beat')
  expect(await snaps(page)).toEqual({ arrangement: 'half-beat', piano_roll: 'auto' })
  await page.getByTestId('arr-snap').selectOption('auto')
  await expect.poll(() => savedSnaps(page), { timeout: 30_000 }).toHaveLength(0)
  await page.reload()
  await expect(page.getByTestId('arr-markers').getByRole('button')).toHaveCount(1)
  await expect(page.getByTestId('arr-snap')).toHaveValue('auto')
  expect(errors).toEqual([])
})

for (const [locale, theme, words] of [
  ['en-US', 'light', { free: /^Snap: Free/, bar: 'Snap: Bar', moved: 'Marker Verse moved to bar 7 beat 1' }],
  ['fr-FR', 'dark', { free: /^Magnétisme : Libre/, bar: 'Magnétisme : Mesure', moved: 'Marqueur Verse déplacé à la mesure 7 temps 1' }],
] as const) {
  test.describe(`${locale}, ${theme}`, () => {
    test.use({ locale })
    test('a marker is dragged on the ruler by the snap, Ctrl frees it, one undo takes it back', async ({ page }) => {
      const { errors } = watch(page)
      await page.setViewportSize({ width: 1440, height: 900 })
      await start(page)
      await run(page, { type: 'view.set_theme', theme })
      await run(page, { type: 'arrangement.marker.add', tick: 4 * BAR, name: 'Verse' })
      await page.getByTestId('arr-snap').selectOption('bar')
      const said = page.getByTestId('arr-said')
      const position = page.getByTestId('transport-position')
      const label = page.getByTestId('gesture-label')

      // 1.8 bars later: the nearest bar line, shown and said; the playhead did not move.
      const before = await position.textContent()
      mkdirSync(SHOTS, { recursive: true })
      await drag(page, 'Verse', 1.8 * BAR, {
        hold: async () => {
          await expect(label).toContainText(words.bar)
          await page.screenshot({ path: `${SHOTS}/drag-${locale}-${theme}.png` })
          // Nothing is sent before the release.
          expect(await ticks(page)).toEqual([4 * BAR])
        },
      })
      await expect.poll(() => ticks(page)).toEqual([6 * BAR])
      await expect(said).toHaveText(words.moved)
      await expect(label).toHaveCount(0)
      expect(await position.textContent()).toBe(before)
      await page.keyboard.press('Control+z')
      await expect.poll(() => ticks(page)).toEqual([4 * BAR])
      await page.keyboard.press('Control+y')
      await expect.poll(() => ticks(page)).toEqual([6 * BAR])

      // Ctrl held: off the grid.
      await drag(page, 'Verse', 0.3 * BAR, { key: 'Control', hold: async () => expect(label.locator('span').nth(1)).toHaveText(words.free) })
      const [free] = await ticks(page)
      expect(free! % BEAT).not.toBe(0)
      expect(Math.abs(free! - 6.3 * BAR)).toBeLessThan(BEAT / 2)
      expect(errors).toEqual([])
    })

    test('the ruler’s menu adds a marker where it is clicked and lists them; the list is in the More menu too', async ({ page }) => {
      const { errors } = watch(page)
      await page.setViewportSize({ width: 1440, height: 900 })
      await start(page)
      await run(page, { type: 'view.set_theme', theme })
      await page.getByTestId('arr-snap').selectOption('half-bar')
      const menu = page.getByTestId('context-menu')
      const fr = locale === 'fr-FR'

      // No marker yet: the list is off.
      await page.getByTestId('arr-more').click()
      await expect(page.getByTestId('ctx-more-markers')).toBeDisabled()
      await page.keyboard.press('Escape')

      const r = await ruler(page)
      await page.mouse.click(r.x(2.55 * BAR), r.y, { button: 'right' })
      await expect(menu).toHaveAttribute('aria-label', fr ? 'Actions de la règle' : 'Ruler actions')
      await expect(page.getByTestId('ctx-ruler-marker')).toContainText(fr ? 'Ajouter un marqueur ici' : 'Add a marker here')
      await expect(page.getByTestId('ctx-ruler-marker')).toContainText(fr ? 'Mesure 3, temps 3' : 'Bar 3, beat 3')
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${SHOTS}/ruler-menu-${locale}-${theme}.png` })
      await page.getByTestId('ctx-ruler-marker').click()
      await expect.poll(() => ticks(page)).toEqual([2.5 * BAR])
      await expect(page.getByTestId('arr-said')).toHaveText(fr ? 'Marqueur Section 1 posé à la mesure 3 temps 3' : 'Marker Section 1 placed at bar 3 beat 3')
      await page.keyboard.press('Control+z')
      await expect.poll(() => ticks(page)).toEqual([])

      // The list, in timeline order, from the keyboard: the playhead goes there and the view shows it.
      await run(page, { type: 'arrangement.marker.add', tick: 120 * BAR, name: 'Outro' })
      await run(page, { type: 'arrangement.marker.add', tick: 8 * BAR, name: 'Verse' })
      await expect(marker(page, 'Outro')).toHaveCount(0)
      await page.getByTestId('arr-more').focus()
      await page.keyboard.press('Enter')
      await page.getByTestId('ctx-more-markers').focus()
      await page.keyboard.press('Enter')
      const entries = page.getByTestId('ctx-marker-go')
      await expect(entries).toHaveCount(2)
      await expect(entries.nth(0)).toContainText('Verse')
      await expect(entries.nth(1)).toContainText(fr ? 'Mesure 121, temps 1' : 'Bar 121, beat 1')
      await page.waitForTimeout(400)
      await page.screenshot({ path: `${SHOTS}/list-${locale}-${theme}.png` })
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('transport-position')).toContainText('121.1')
      await expect(marker(page, 'Outro')).toBeVisible()
      await expect(page.getByTestId('arr-said')).toHaveText(fr ? 'Marqueur Outro, mesure 121' : 'Marker Outro, bar 121')
      expect(errors).toEqual([])
    })
  })
}

test('a marker drag: another meter, the start, Escape, a click, a double click, a marker gone under it', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  await run(page, { type: 'arrangement.time_signature_change.set', tick: 2 * BAR, numerator: 6, denominator: 8 })
  await run(page, { type: 'arrangement.marker.add', tick: 2 * BAR, name: 'Verse' })
  await page.getByTestId('arr-snap').selectOption('bar')

  // After the change the bars are 6/8 bars; before it, 4/4 bars; the change itself is a line.
  await drag(page, 'Verse', BAR_6_8 + 400)
  await expect.poll(() => ticks(page)).toEqual([2 * BAR + BAR_6_8])
  await drag(page, 'Verse', -(BAR_6_8 - 300))
  await expect.poll(() => ticks(page)).toEqual([2 * BAR])
  await drag(page, 'Verse', -0.8 * BAR)
  await expect.poll(() => ticks(page)).toEqual([BAR])
  // Half a 6/8 bar is its three eighths.
  await page.getByTestId('arr-snap').selectOption('half-bar')
  await drag(page, 'Verse', BAR + BAR_6_8 / 2 + 200)
  await expect.poll(() => ticks(page)).toEqual([2 * BAR + BAR_6_8 / 2])

  // Never before the start.
  await drag(page, 'Verse', -20 * BAR)
  await expect.poll(() => ticks(page)).toEqual([0])
  await run(page, { type: 'history.undo' })
  await expect.poll(() => ticks(page)).toEqual([2 * BAR + BAR_6_8 / 2])

  // The view scrolled under the drag, the marker's own place out of sight: it stays under the pointer, and lands there.
  await page.getByTestId('arr-snap').selectOption('bar')
  await drag(page, 'Verse', BAR, {
    hold: async () => {
      await page.keyboard.down('Shift')
      await page.mouse.wheel(0, 900)
      await page.keyboard.up('Shift')
      await expect
        .poll(async () => Number(await page.getByTestId('arr-stage').getByTestId('timegrid').getAttribute('data-scroll-tick')))
        .toBeGreaterThan(8 * BAR)
      const box = (await page.getByTestId('arr-stage').boundingBox())!
      await page.mouse.move(box.x + 300, box.y + 21)
      await page.mouse.move(box.x + 310, box.y + 21)
    },
  })
  await expect.poll(async () => (await ticks(page))[0]!).toBeGreaterThan(8 * BAR)
  // On a 6/8 bar line, counted from the change.
  expect(((await ticks(page))[0]! - 2 * BAR) % BAR_6_8).toBe(0)
  await run(page, { type: 'history.undo' })
  await expect.poll(() => ticks(page)).toEqual([2 * BAR + BAR_6_8 / 2])
  await page.getByTestId('arr-stage').getByTestId('timegrid').focus()
  await page.keyboard.press('Home')
  await expect(marker(page, 'Verse')).toBeVisible()
  await page.getByTestId('arr-snap').selectOption('half-bar')

  // The line down the arrangement follows: the canvas is drawn again as the marker moves, with the transport stopped.
  const draws = async () => Number(await page.getByTestId('arr-stage').getByTestId('timegrid').getAttribute('data-draw-count'))
  let drawn = 0
  await drag(page, 'Verse', 3 * BAR, {
    hold: async () => {
      await page.waitForTimeout(100)
      drawn = await draws()
      const r = await ruler(page)
      await page.mouse.move(r.x(6 * BAR), r.y)
      await expect.poll(draws).toBeGreaterThan(drawn)
    },
    cancel: true,
  })
  // F2, Delete and Alt+arrows during the drag do nothing; the next press of the button is not a drag going on.
  await drag(page, 'Verse', 2 * BAR, {
    hold: async () => {
      for (const key of ['F2', 'Delete', 'Alt+ArrowRight']) await page.keyboard.press(key)
      await expect(page.getByTestId('arr-marker-field')).toHaveCount(0)
      expect(await ticks(page)).toEqual([2 * BAR + BAR_6_8 / 2])
    },
    cancel: true,
  })
  const hovered = (await marker(page, 'Verse').boundingBox())!
  await page.mouse.move(hovered.x + 4, hovered.y + 4)
  await page.mouse.move(hovered.x + 20, hovered.y + 4)
  expect(await ticks(page)).toEqual([2 * BAR + BAR_6_8 / 2])
  await expect(page.getByTestId('gesture-label')).toHaveCount(0)

  // Escape drops nothing, and the marker is drawn where it was.
  const at = (await marker(page, 'Verse').boundingBox())!.x
  await drag(page, 'Verse', 3 * BAR, { cancel: true })
  expect(await ticks(page)).toEqual([2 * BAR + BAR_6_8 / 2])
  expect((await marker(page, 'Verse').boundingBox())!.x).toBeCloseTo(at, 0)
  // A drag back to where it was sends nothing: the next undo is the last real move.
  const history = () => page.evaluate(() => (window as unknown as { __faulkView(): { project: object } }).__faulkView().project)
  const unmoved = JSON.stringify(await history())
  await drag(page, 'Verse', 100)
  expect(JSON.stringify(await history())).toBe(unmoved)

  // A click puts the playhead there (two presses in a row rename it).
  await marker(page, 'Verse').click()
  await expect(page.getByTestId('transport-position')).toContainText(/3\.4/)
  await page.waitForTimeout(600)
  await marker(page, 'Verse').dblclick()
  await page.getByTestId('arr-marker-field').fill('Drop')
  await page.keyboard.press('Enter')
  await expect(marker(page, 'Drop')).toHaveCount(1)
  // The keyboard activates it too.
  await run(page, { type: 'transport.seek', tick: 0 })
  await expect(page.getByTestId('transport-position')).toContainText('1.1')
  await marker(page, 'Drop').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('transport-position')).toContainText(/3\.4/)

  // An agent moves it, then deletes it, under a drag: the drag ends and does nothing.
  await drag(page, 'Drop', BAR, { hold: async () => run(page, { type: 'arrangement.marker.move', marker: await markerId(page), tick: 0 }) })
  expect(await ticks(page)).toEqual([0])
  await drag(page, 'Drop', BAR, { hold: async () => run(page, { type: 'arrangement.marker.delete', marker: await markerId(page) }) })
  expect(await ticks(page)).toEqual([])
  // And the next gesture works: the ruler's own loop drag, on the half bars.
  const r = await ruler(page)
  await page.mouse.move(r.x(0.1 * BAR), r.top)
  await page.mouse.down()
  await page.mouse.move(r.x(1.45 * BAR), r.top, { steps: 6 })
  await page.mouse.up()
  await expect(page.getByTestId('arrangement')).toHaveAttribute('data-loop', `0-${1.5 * BAR}`)
  expect(errors).toEqual([])
})

const markerId = async (page: Page) => Object.keys((await view(page)).project.markers ?? {})[0]!

test('piano roll: Ctrl frees a drawn note and the clip’s loop, and a trembling Ctrl click keeps the chosen length', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1400, height: 900 })
  await start(page)
  await page.getByTestId('panel-piano-roll').click()
  await page.getByTestId('roll-create-clip').click()
  const roll = page.getByTestId('piano-roll')
  await expect(roll).toHaveAttribute('data-note-count', '0')
  await page.getByTestId('roll-snap').selectOption('beat')
  const stage = page.getByTestId('roll-stage')
  await expect.poll(async () => Number(await stage.getByTestId('timegrid').getAttribute('data-draw-count'))).toBeGreaterThan(0)
  const box = (await stage.boundingBox())!
  const ppt = Number(await stage.getByTestId('timegrid').getAttribute('data-px-per-tick'))
  const x = (tick: number) => box.x + tick * ppt
  const notes = async () => JSON.parse((await roll.getAttribute('data-notes')) ?? '[]') as { start: number; length: number }[]
  const y = box.y + box.height * 0.5
  // The first click gives the roll the focus (#835).
  await page.mouse.click(x(BEAT * 3), y)

  // A press that trembles by a pixel, Ctrl held: a click, at the pointer, of the field's length.
  await page.keyboard.down('Control')
  await page.mouse.move(x(1200), y)
  await page.mouse.down()
  await page.mouse.move(x(1200) + 1, y)
  await page.mouse.up()
  await page.keyboard.up('Control')
  await expect.poll(async () => (await notes()).filter((n) => n.start < 3 * BEAT).length).toBe(1)
  const tap = (await notes()).find((n) => n.start < 3 * BEAT)!
  expect(tap.start % BEAT).not.toBe(0)
  expect(Math.abs(tap.start - 1200)).toBeLessThan(30)
  expect(tap.length).toBe(BEAT)
  await page.keyboard.press('Control+z')

  // A drag, Ctrl held: start and end at the pointer; without it, on the beats.
  await page.keyboard.down('Control')
  await page.mouse.move(x(1200), y + 48)
  await page.mouse.down()
  await page.mouse.move(x(2000), y + 48, { steps: 5 })
  await page.mouse.up()
  await page.keyboard.up('Control')
  await expect.poll(async () => (await notes()).filter((n) => n.start < 3 * BEAT).length).toBe(1)
  const drawn = (await notes()).find((n) => n.start < 3 * BEAT)!
  expect(Math.abs(drawn.start - 1200)).toBeLessThan(30)
  expect(Math.abs(drawn.length - 800)).toBeLessThan(40)

  // A Ctrl press on the ruler that trembles by a pixel sets no loop.
  const before = await roll.getAttribute('data-loop')
  await page.keyboard.down('Control')
  await page.mouse.move(x(1500), box.y + 8)
  await page.mouse.down()
  await page.mouse.move(x(1500) + 1, box.y + 8)
  await page.mouse.up()
  await page.keyboard.up('Control')
  expect(await roll.getAttribute('data-loop')).toBe(before)

  // The clip's loop: on the beats, then free.
  const loop = async (to: number) => {
    await page.mouse.move(x(0) + 1, box.y + 8)
    await page.mouse.down()
    await page.mouse.move(x(to), box.y + 8, { steps: 5 })
    await page.mouse.up()
    return Number((await roll.getAttribute('data-loop'))!.split('-')[1])
  }
  expect(await loop(2100)).toBe(2 * BEAT)
  await page.keyboard.down('Control')
  const end = await loop(2100)
  await page.keyboard.up('Control')
  expect(Math.abs(end - 2100)).toBeLessThan(30)
  expect(end % BEAT).not.toBe(0)
  expect(errors).toEqual([])
})

test('a clip dropped from the Clips panel lands on the snap, and where the pointer is with Ctrl', async ({ page }) => {
  const { errors } = watch(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await start(page)
  const track = (await page.getByTestId('track-header').first().getAttribute('data-track'))!
  await run(page, { type: 'clip.create', track, at: { at: 'arrangement', start: 0 } })
  await page.getByTestId('arr-snap').selectOption('bar')
  await page.getByTestId('panel-clips').click()
  const handle = page.getByTestId('pool-handle').first()
  const r = await ruler(page)
  const header = (await page.getByTestId('track-header').first().boundingBox())!
  const drop = async (tick: number, key?: string) => {
    const box = (await handle.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(r.x(tick) - 20, header.y + header.height / 2, { steps: 5 })
    if (key) await page.keyboard.down(key)
    await page.mouse.move(r.x(tick), header.y + header.height / 2, { steps: 3 })
    await page.mouse.up()
    if (key) await page.keyboard.up(key)
  }
  const starts = async () =>
    (JSON.parse((await page.getByTestId('arrangement').getAttribute('data-blocks')) ?? '[]') as { start: number }[]).map((b) => b.start).sort((a, b) => a - b)
  await drop(3.3 * BAR)
  await expect.poll(starts).toEqual([0, 3 * BAR])
  await drop(6.3 * BAR, 'Control')
  await expect.poll(async () => (await starts()).length).toBe(3)
  const free = (await starts())[2]!
  expect(Math.abs(free - 6.3 * BAR)).toBeLessThan(BEAT / 4)
  expect(free % BAR).not.toBe(0)
  expect(errors).toEqual([])
})
